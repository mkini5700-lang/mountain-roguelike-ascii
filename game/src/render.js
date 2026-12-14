// Rendering: the map must read at a glance — one glyph per tile, colour per
// terrain, red where a telegraphed intent will land, and panels that name
// the seed, the region (n of 9), the quest, the true clue, the gear with
// its trade, and the encounter ledger with every answer priced.

import { TERRAIN, tileAt, W, H, routeBetween } from './world.js';
import { GEAR, wearing, maxStamina } from './gear.js';
import { INTENT_LABEL } from './enemies.js';
import { threatenedTiles, pricedOptions, nearestEnemy, dist } from './combat.js';
import { currentRegion } from './state.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function regionNumber(state, region) {
  const ordered = [...state.regions].sort((a, b) => a.dist - b.dist || a.id - b.id);
  return ordered.findIndex((r) => r.id === region.id) + 1;
}

const ITEM_STYLE = {
  coin: ['$', '#ffd94d'], ration: ['%', '#e8a2c8'], tonic: ['!', '#7dffb0'],
  flask: ['F', '#ff7a4d'], stone: ['*', '#cfd8e3'], piton: ['p', '#9fd8ff'],
  relic: ['&', '#ffe94d'], clue: ['?', '#9fe8a8'],
};

function renderMap(state) {
  const region = currentRegion(state);
  const p = state.player;
  const red = threatenedTiles(state);
  const dark = region.kind === 'cave' && !wearing(p, 'lantern');
  const blizzard = region.weather === 'blizzard';
  const viewR = dark ? 4 : blizzard ? 8 : 99;
  const foeAt = new Map(region.enemies.map((e) => [`${e.x},${e.y}`, e]));
  const itemAt = new Map(region.items.map((i) => [`${i.x},${i.y}`, i]));
  let html = '';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const key = `${x},${y}`;
      const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
      if (d > viewR) {
        html += '<span class="dim"> </span>';
        continue;
      }
      let glyph;
      let color;
      let cls = '';
      const foe = foeAt.get(key);
      const item = itemAt.get(key);
      if (x === p.x && y === p.y) {
        glyph = '@';
        color = '#14202b';
        cls = 'me';
      } else if (foe) {
        glyph = foe.glyph;
        color = foe.type === 'beast' ? '#ff4d4d' : foe.awake ? '#ffb35c' : '#c98a5a';
        cls = foe.awake ? 'foe' : '';
      } else if (item) {
        if (item.kind === 'gear') {
          glyph = GEAR[item.id].glyph.toUpperCase();
          color = '#ffd94d';
          cls = 'foe';
        } else {
          [glyph, color] = ITEM_STYLE[item.kind] || ['?', '#fff'];
        }
      } else {
        glyph = tileAt(region, x, y);
        color = (TERRAIN[glyph] || {}).color || '#888';
      }
      if ((red.get(key) || 0) > 0 && cls !== 'me') cls = 'red';
      if ((red.get(key) || 0) > 0 && cls === 'me') cls = 'me red';
      html += `<span class="${cls}" style="color:${color}">${esc(glyph)}</span>`;
    }
    html += '\n';
  }
  return html;
}

function renderQuest(state) {
  const region = currentRegion(state);
  const n = regionNumber(state, region);
  const q = state.quest;
  const home = state.regions.find((r) => r.kind === 'trailhead');
  const route = q.done ? routeBetween(state.regions, region.id, home.id) : null;
  const routeText = route
    ? `<div class="clue">Way home: ${route.map((id) => esc(state.regions[id].name)).join(' -&gt; ')} — changed behind you.</div>`
    : '';
  const clue = state.clue.found
    ? `<div class="clue">True clue: ${esc(state.clue.text)}</div>`
    : `<div class="clue">True clue: not yet found — a hermit (?) waits in ${esc(state.regions[state.clue.region].name)}.</div>`;
  return `<h3>Seed ${esc(state.seed)} · Region ${n}/9 · ${esc(region.name)}${region.weather !== 'clear' ? ` · ${region.weather}` : ''}</h3>
    <div class="qtitle">${esc(q.title)}${q.done ? ' — DONE, get home' : ''}${state.player.carryingRelic ? ' · relic (&) in hand' : ''}</div>
    <div class="qverb">${esc(q.verb)}</div>${clue}${routeText}`;
}

function renderLedger(state) {
  const region = currentRegion(state);
  const foe = nearestEnemy(state, 7);
  const awake = region.enemies.filter((e) => e.awake);
  const foeLines = awake.slice(0, 3).map((e) =>
    `<div class="foe-line"><b>${e.glyph} ${esc(e.name)}</b> HP ${e.hp}/${e.maxHp} · ${dist(state.player, e)} tiles · <span class="intent">${esc(INTENT_LABEL[e.intent] || e.intent)}</span></div>`,
  ).join('');
  if (!foe) {
    const p = state.player;
    const tile = tileAt(region, p.x, p.y);
    return `<h3>Encounter ledger — no foe near</h3>
      <div class="foe-line">You stand on <b>${esc((TERRAIN[tile] || {}).name || tile)}</b>: ${esc((TERRAIN[tile] || {}).desc || '')}.</div>
      <div class="opt"><span class="key">i</span><span class="name">GEAR</span><span>wear for the next region, not the last: every piece trades one danger for another.</span></div>
      <div class="opt"><span class="key">&gt;</span><span class="name">GATE</span><span>${esc(region.hazard)}.</span></div>`;
  }
  const { options } = pricedOptions(state, foe);
  const rows = options.map((o) =>
    `<div class="opt${o.ok ? '' : ' off'}"><span class="key">${esc(o.key)}</span><span class="name">${esc(o.name)}</span><span>${esc(o.text)}</span></div>`,
  ).join('');
  return `<h3>Ordinary encounter — every answer priced</h3>${foeLines}${rows}`;
}

function bar(value, max, color) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<span class="bar"><div style="width:${pct}%;background:${color}"></div></span>`;
}

function renderStatus(state) {
  const p = state.player;
  const wornIds = Object.keys(p.gear).filter((id) => p.gear[id] === 'worn');
  const carriedIds = Object.keys(p.gear).filter((id) => p.gear[id] !== 'worn');
  const gearLines = (wornIds.map((id) =>
    `<div class="gear-line"><span class="worn">[worn] ${esc(GEAR[id].name)}</span> — ${esc(GEAR[id].plus)}; <i>but</i> ${esc(GEAR[id].minus)}</div>`,
  ).join('') + (carriedIds.length
    ? `<div class="gear-line"><span class="carried">[pack] ${carriedIds.map((id) => esc(GEAR[id].name)).join(' · ')}</span> — i to swap; each trades one danger for another</div>`
    : '')) || '<div class="gear-line">No gear yet. Gold letters on the map are caches.</div>';
  return `<h3>@ the adventurer · turn ${state.turn}</h3>
    <div class="bars">HP ${p.hp}/${p.maxHp} ${bar(p.hp, p.maxHp, p.hp > 8 ? '#66bb6a' : '#e05252')}
    &nbsp; Stamina ${p.stamina}/${maxStamina(p)} ${bar(p.stamina, maxStamina(p), '#e0a92c')}
    &nbsp; Cold ${p.cold}/12 ${bar(p.cold, 12, '#4db8e8')}</div>
    <div class="pack">pack: ration x${p.pack.ration} (e) · tonic x${p.pack.tonic} (q) · flask x${p.pack.flask} · stone x${p.pack.stone} · piton x${p.pack.piton} · coin $${p.pack.coin}</div>
    ${gearLines}`;
}

function renderMinimap(state) {
  const p = state.player;
  const cell = (gx, gy) => {
    const r = state.regions.find((x) => x.gx === gx && x.gy === gy);
    const n = regionNumber(state, r);
    const mark = r.id === p.region ? '@' : r.id === state.quest.targetRegion && !state.quest.done ? '*' : r.changed ? '%' : ' ';
    const name = r.visited || r.id === state.quest.targetRegion ? r.kind.slice(0, 4) : '????';
    const cls = r.id === p.region ? 'here' : r.id === state.quest.targetRegion ? 'goal' : '';
    return `<span class="${cls}">[${n}${mark}${name}]</span>`;
  };
  const linkH = (gx, gy) => {
    const a = state.regions.find((x) => x.gx === gx && x.gy === gy);
    return a.links.E !== undefined ? '---' : '   ';
  };
  const linkV = (gx, gy) => {
    const a = state.regions.find((x) => x.gx === gx && x.gy === gy);
    return a.links.S !== undefined ? '  |    ' : '       ';
  };
  let out = '';
  for (let gy = 0; gy < 3; gy++) {
    out += `${cell(0, gy)}${linkH(0, gy)}${cell(1, gy)}${linkH(1, gy)}${cell(2, gy)}\n`;
    if (gy < 2) out += `${linkV(0, gy)}   ${linkV(1, gy)}   ${linkV(2, gy)}\n`;
  }
  return out;
}

const LEGEND = '@ you · red = intent lands there · &gt; gate &lt; home · T pine # rock ^ high ~ stream = bridge * snow : scree i ice + shrine % rubble ? hermit &amp; relic · gold = gear · w wolf c crow b bandit m marmot s serpent r wraith Y yeti B Beast';

function overlayHtml(state) {
  const s = state.stats;
  const choices = `strikes ${s.strikes} · shoves ${s.shoves} · pins ${s.pins} · bribes ${s.bribes} · throws ${s.throws} · flees ${s.flees} · red tiles stepped on ${s.redSteps} · kills ${s.kills}`;
  if (state.screen === 'title') {
    return `<div class="sheet"><h2>WHEN THE MOUNTAIN CALLS</h2>
      <div class="mountain">        /\\          /\\
       /  \\   /\\   /  \\      @  one adventurer
      / /\\ \\ /  \\ / /\\ \\     9  seeded regions
     /_/  \\_\\____/_/  \\_\\    1  quest, 1 true clue</div>
      <p><b>Seed ${esc(state.seed)} — ${esc(state.quest.title)}.</b> ${esc(state.quest.verb)}</p>
      <p>Every foe telegraphs its intent; red tiles are where it lands. The encounter
      ledger prices every answer — strike, shove, pin, bribe, throw, step — in HP,
      stamina, pitons and loot. Gear trades one danger for another. The pass changes
      on the way home. Death ends the run.</p>
      <p class="small">Arrows/WASD/hjkl move · f strike · v shove · g pin · b bribe · t throw · i pack &amp; gear · ? help</p>
      <p><b>Press Enter to climb.</b> Same seed, same pass: add ?seed=732 to the address.</p>
      <p class="small">Original ASCII art and code; no external assets. Built for make.fun.</p></div>`;
  }
  if (state.screen === 'help') {
    return `<div class="sheet"><h2>HOW THE PRICES WORK</h2>
      <table>
      <tr><td>move</td><td>arrows / WASD / hjkl + yubn diagonals. Bump a foe to strike it.</td></tr>
      <tr><td>f / v / g</td><td>strike / shove (into stream, rock, scree) / pin with a piton, cancelling the intent.</td></tr>
      <tr><td>b / t / T</td><td>bribe (bandit, marmot, yeti) / throw flask or stone / throw salt (pouch worn).</td></tr>
      <tr><td>e / q / .</td><td>eat ration / drink tonic / wait and recover stamina.</td></tr>
      <tr><td>i</td><td>pack: wear or stow gear. Crampons, cloak, lantern, rope, axe, bell, salt — each a trade.</td></tr>
      <tr><td>r</td><td>at a shrine (+): ring the bell. Breaks the curse; clears cold.</td></tr>
      <tr><td>red</td><td>tiles a telegraphed intent will hit next turn. Step off, pin it, or pay.</td></tr>
      <tr><td>home</td><td>finish the quest, then return to &lt; at the trailhead. The pass will have changed.</td></tr>
      </table><p><b>Press ? or Esc to return.</b></p></div>`;
  }
  if (state.screen === 'pack') {
    const p = state.player;
    const rows = Object.keys(GEAR).map((id, i) => {
      const have = id in p.gear;
      const worn = have && p.gear[id] === 'worn';
      return `<tr><td>${have ? String(i + 1) : '-'}</td><td><b>${esc(GEAR[id].name)}</b> ${have ? (worn ? '[worn]' : '[pack]') : `[not found — gates ${esc(GEAR[id].gate)}]`}<br>${esc(GEAR[id].plus)}; <i>but</i> ${esc(GEAR[id].minus)}</td></tr>`;
    }).join('');
    return `<div class="sheet"><h2>PACK &amp; GEAR — every piece a trade</h2>
      <p class="small">Press a number to wear/stow. Feet and hands hold one piece each: swapping is the decision.</p>
      <table>${rows}</table>
      <p class="small">ration x${p.pack.ration} · tonic x${p.pack.tonic} · flask x${p.pack.flask} · stone x${p.pack.stone} · piton x${p.pack.piton} · coin $${p.pack.coin} &nbsp; <b>Esc / i to return.</b></p></div>`;
  }
  if (state.screen === 'dead' || state.screen === 'won') {
    const won = state.screen === 'won';
    return `<div class="sheet"><h2>${won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU'}</h2>
      <div class="mountain">${won ? '   @  home, with the quest done\n  /\\  the pass, changed, behind you' : '   x  here the run ends\n  /\\  permadeath: no reload, only a new seed'}</div>
      <p>${won
        ? `<b>${esc(state.quest.title)} — complete.</b> Seed ${esc(state.seed)}, ${state.turn} turns, ${s.regionsSeen}/9 regions seen, HP ${state.player.hp}/${state.player.maxHp} to spare.`
        : `<b>Death by ${esc(state.deathCause || 'the mountain')}.</b> Seed ${esc(state.seed)}, ${state.turn} turns, ${s.regionsSeen}/9 regions seen, quest: ${esc(state.quest.title)}${state.quest.done ? ' (done — home was so close)' : ''}.`}</p>
      <p class="choices">How you paid: ${choices}</p>
      <p><b>Press R for a new run</b> (new seed), or Enter to retry seed ${esc(state.seed)} — same pass, wiser prices.</p>
      <p class="small">Original ASCII art and code; no external assets. Built for make.fun.</p></div>`;
  }
  return '';
}

export function render(state, els) {
  const region = currentRegion(state);
  els.seedline.textContent = `seed ${state.seed} · turn ${state.turn}`;
  els.banner.textContent = state.banner || '';
  els.map.innerHTML = renderMap(state);
  els.log.innerHTML = state.log.slice(-6).map((l) => `<div class="${esc(l.kind)}">${esc(l.text)}</div>`).join('');
  els.quest.innerHTML = renderQuest(state);
  els.ledger.innerHTML = renderLedger(state);
  els.status.innerHTML = renderStatus(state);
  els.minimap.innerHTML = renderMinimap(state);
  els.legend.textContent = LEGEND.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  const overlay = overlayHtml(state);
  els.overlay.innerHTML = overlay;
  els.overlay.className = overlay ? 'show' : '';
}
