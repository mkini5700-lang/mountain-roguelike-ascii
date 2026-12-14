// Ordinary encounters, priced. For the nearest foe the game computes —
// live, from terrain, gear, pack and the foe's telegraphed intent — what
// each answer costs: STRIKE and eat the intent, SHOVE it into the stream
// and lose its loot, PIN it with your last piton, BRIBE it with the ration
// you were saving, THROW fire, or STEP onto a red tile. No option is free,
// none is always right: the same wolf prices differently at 6 HP, on ice,
// with a crow overhead, or with the relic on your back and home behind you.

import { tileAt, walkable, TERRAIN } from './world.js';
import { wearing } from './gear.js';
import { ENEMY_TYPES, INTENT_LABEL, intentDamage } from './enemies.js';

export function dist(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function strikeDamage(state, enemy) {
  const p = state.player;
  const region = state.regions[p.region];
  let dmg = 5;
  const notes = [];
  if (wearing(p, 'axe')) { dmg += 2; notes.push('axe +2'); }
  const here = tileAt(region, p.x, p.y);
  if (here === '^') { dmg += 1; notes.push('high ground +1'); }
  if ((here === 'i' || here === '*') && wearing(p, 'crampons')) { dmg += 1; notes.push('crampons +1'); }
  if (here === '~') { dmg -= 1; notes.push('waist-deep -1'); }
  if (enemy && enemy.type === 'beast') { dmg = Math.max(1, dmg - 2); notes.push('beast hide -2'); }
  return { dmg: Math.max(1, dmg), notes };
}

export function incomingDamage(state, enemy) {
  const p = state.player;
  const region = state.regions[p.region];
  let dmg = intentDamage(enemy);
  const notes = [];
  if (dmg > 0 && tileAt(region, p.x, p.y) === '^') { dmg -= 1; notes.push('high ground -1'); }
  if (dmg > 0 && tileAt(region, p.x, p.y) === ':') { dmg += 1; notes.push('loose scree +1'); }
  if (dmg > 0 && tileAt(region, p.x, p.y) === 'i' && !wearing(p, 'crampons')) { dmg += 1; notes.push('no footing +1'); }
  return { dmg: Math.max(0, dmg), notes };
}

// Tiles the telegraphed intents will hit next enemy turn. Painted red.
export function threatenedTiles(state) {
  const region = state.regions[state.player.region];
  const p = state.player;
  const red = new Map(); // "x,y" -> worst damage
  const mark = (x, y, dmg) => {
    const k = `${x},${y}`;
    red.set(k, Math.max(red.get(k) || 0, dmg));
  };
  for (const e of region.enemies) {
    if (!e.awake || e.rooted > 0 || e.blind > 0) continue;
    const dmg = intentDamage(e);
    if (['bite', 'strike', 'touch', 'steal', 'demand'].includes(e.intent)) {
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) mark(e.x + dx, e.y + dy, dmg);
    } else if (e.intent === 'strike2' || e.intent === 'curse') {
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) mark(e.x + dx, e.y + dy, dmg);
    } else if (e.intent === 'lunge') {
      const dx = Math.sign(p.x - e.x);
      const dy = Math.sign(p.y - e.y);
      for (let s = 1; s <= 4; s++) mark(e.x + dx * s, e.y + dy * s, dmg);
    } else if (e.intent === 'slam' && e.intentTile) {
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) mark(e.intentTile.x + dx, e.intentTile.y + dy, dmg);
    } else if (e.intent === 'shot' && e.intentTile) {
      mark(e.intentTile.x, e.intentTile.y, dmg);
      mark(e.intentTile.x + 1, e.intentTile.y, dmg);
      mark(e.intentTile.x - 1, e.intentTile.y, dmg);
    }
  }
  return red;
}

export function shoveDestination(state, enemy) {
  const p = state.player;
  const region = state.regions[p.region];
  const dx = Math.sign(enemy.x - p.x);
  const dy = Math.sign(enemy.y - p.y);
  let x = enemy.x + dx;
  let y = enemy.y + dy;
  // Scree and ice slide a shoved foe one tile further — terrain as a weapon.
  const first = tileAt(region, x, y);
  let slid = false;
  if ((first === ':' || first === 'i') && walkable(region, x + dx, y + dy)) {
    x += dx;
    y += dy;
    slid = true;
  }
  return { x, y, tile: tileAt(region, x, y), slid };
}

export function shoveOutcome(state, enemy) {
  const dest = shoveDestination(state, enemy);
  const t = ENEMY_TYPES[enemy.type];
  const stamina = wearing(state.player, 'snowshoes') ? 3 : 2;
  if (!walkable(state.regions[state.player.region], dest.x, dest.y)) {
    const dmg = wearing(state.player, 'axe') ? 6 : 3;
    return { ...dest, kind: 'rock', dmg, kills: dmg >= enemy.hp, stamina,
      text: `into the ${TERRAIN[dest.tile]?.name || 'rock'}: ${dmg} dmg + stunned, intent cancelled` };
  }
  if (dest.tile === '~') {
    return { ...dest, kind: 'drown', dmg: 99, kills: true, stamina,
      text: `into the stream: it drowns — but its loot (${t.loot || 'none'}) is lost` };
  }
  if (dest.tile === '=') {
    return { ...dest, kind: 'bridge', dmg: 2, kills: 2 >= enemy.hp, stamina,
      text: 'along the planks: 2 dmg, and the span groans (heavy foes break it)' };
  }
  if (dest.tile === 'i' || dest.tile === ':') {
    return { ...dest, kind: 'slide', dmg: 2, kills: 2 >= enemy.hp, stamina,
      text: `slides across the ${TERRAIN[dest.tile].name}: 2 dmg, intent cancelled` };
  }
  return { ...dest, kind: 'push', dmg: 1, kills: 1 >= enemy.hp, stamina,
    text: 'back a tile: 1 dmg, intent cancelled, breathing room bought' };
}

export function bribePrice(state, enemy) {
  const t = ENEMY_TYPES[enemy.type];
  if (!t.bribe) return null;
  const p = state.player;
  if (enemy.type === 'bandit') {
    if (p.pack.coin >= 6) return { pay: '6 coins', ok: true };
    if (p.pack.ration >= 1) return { pay: '1 ration', ok: true };
    return { pay: '6 coins or 1 ration — you have neither', ok: false };
  }
  if (enemy.type === 'marmot') {
    return p.pack.ration >= 1
      ? { pay: '1 ration (it drops what it stole)', ok: true }
      : { pay: '1 ration — you have none', ok: false };
  }
  if (enemy.type === 'yeti') {
    return p.pack.ration >= 2
      ? { pay: '2 rations (it sits down to eat)', ok: true }
      : { pay: '2 rations — you have fewer', ok: false };
  }
  return null;
}

// The ledger itself: every honest answer to this foe, with its price.
// Rendered verbatim in the encounter panel; the bot play-tests read it too.
export function pricedOptions(state, enemy) {
  const p = state.player;
  const region = state.regions[p.region];
  const d = dist(p, enemy);
  const red = threatenedTiles(state);
  const options = [];
  const sd = strikeDamage(state, enemy);
  const inc = incomingDamage(state, enemy);
  const intent = INTENT_LABEL[enemy.intent] || enemy.intent;

  if (d <= 1) {
    const kills = sd.dmg >= enemy.hp;
    options.push({
      key: 'f', name: 'STRIKE', ok: true,
      text: kills
        ? `deal ${sd.dmg}${sd.notes.length ? ` (${sd.notes.join(', ')})` : ''} — it dies before its ${enemy.intent.toUpperCase()}`
        : `deal ${sd.dmg}${sd.notes.length ? ` (${sd.notes.join(', ')})` : ''}, then eat its ${enemy.intent.toUpperCase()} for ${inc.dmg} HP${inc.notes.length ? ` (${inc.notes.join(', ')})` : ''}`,
      price: kills ? 0 : inc.dmg,
    });
    const shove = shoveOutcome(state, enemy);
    options.push({
      key: 'v', name: 'SHOVE', ok: p.stamina >= shove.stamina,
      text: `${shove.text}; costs ${shove.stamina} stamina${p.stamina < shove.stamina ? ' — you are too spent' : ''}`,
      price: shove.stamina,
    });
    options.push({
      key: 'g', name: 'PIN', ok: p.pack.piton > 0,
      text: p.pack.piton > 0
        ? `spend 1 of ${p.pack.piton} pitons: rooted 2 turns, ${enemy.intent.toUpperCase()} cancelled`
        : 'no pitons left — the lunge is coming',
      price: 1,
    });
  } else {
    options.push({
      key: 'f', name: 'STRIKE', ok: false,
      text: `out of reach (${d} tiles) — closing means entering the red`,
      price: 0,
    });
  }

  const bribe = bribePrice(state, enemy);
  if (bribe) {
    options.push({
      key: 'b', name: 'BRIBE', ok: bribe.ok && d <= 2,
      text: d <= 2 ? `pay ${bribe.pay}; it leaves you alone` : `pay ${bribe.pay} — get within 2 tiles first`,
      price: 0,
    });
  } else {
    options.push({
      key: 'b', name: 'BRIBE', ok: false,
      text: `${enemy.name} cannot be bribed. Some prices are not money.`,
      price: 0,
    });
  }

  const throwKind = p.pack.flask > 0 ? 'fire flask' : p.pack.stone > 0 ? 'stone' : null;
  options.push({
    key: 't', name: 'THROW', ok: !!throwKind && d <= 4,
    text: throwKind
      ? d <= 4
        ? throwKind === 'fire flask'
          ? `fire flask (have ${p.pack.flask}): 3x3 fire, melts ice, beasts fear it`
          : `stone (have ${p.pack.stone}): 3 dmg at range, crows fall`
        : `${throwKind} reaches 4 tiles; it is ${d} away`
      : 'nothing left to throw',
    price: 0,
  });

  // Step pricing: the cheapest and the dearest adjacent tile, named.
  let safest = null;
  let riskiest = null;
  const names = { '0,-1': 'north', '0,1': 'south', '-1,0': 'west', '1,0': 'east', '1,-1': 'northeast', '-1,-1': 'northwest', '1,1': 'southeast', '-1,1': 'southwest' };
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
    const x = p.x + dx;
    const y = p.y + dy;
    if (!walkable(region, x, y)) continue;
    if (region.enemies.some((e) => e.x === x && e.y === y)) continue;
    const tile = tileAt(region, x, y);
    const danger = red.get(`${x},${y}`) || 0;
    const entry = { dir: names[`${dx},${dy}`], tile, danger, x, y };
    if (!safest || danger < safest.danger) safest = entry;
    if (!riskiest || danger > riskiest.danger) riskiest = entry;
  }
  if (safest) {
    options.push({
      key: 'move', name: 'STEP', ok: true,
      text: safest.danger === 0
        ? `${safest.dir} onto ${TERRAIN[safest.tile].name} is safe${riskiest && riskiest.danger > 0 ? `; ${riskiest.dir} is red (-${riskiest.danger} HP)` : ''} — but the ${enemy.intent.toUpperCase()} still comes`
        : `every step is red: cheapest is ${safest.dir} (-${safest.danger} HP on ${TERRAIN[safest.tile].name})`,
      price: safest.danger,
    });
  }
  options.push({
    key: 'run', name: 'FLEE', ok: true,
    text: wearing(p, 'rope')
      ? 'rope on your shoulder: breaking away always works, -2 stamina'
      : `break away toward a gate: ${ENEMY_TYPES[enemy.type].speed >= 2 ? 'it is faster than you — it will follow' : 'it may land one parting hit'}`,
    price: 2,
  });
  return { enemy, intent, options, safest, riskiest };
}

export function nearestEnemy(state, maxDist = 99) {
  const region = state.regions[state.player.region];
  let best = null;
  for (const e of region.enemies) {
    const d = dist(state.player, e);
    if (d <= maxDist && (!best || d < dist(state.player, best))) best = e;
  }
  return best;
}
