// One keyboard turn: the player acts, the telegraphed intents land (or
// whiff, if you priced the step right), the cold keeps its own ledger, and
// a region you return to is not the region you left. Permadeath: HP 0 ends
// the run and the summary says what the mountain charged you.

import { tileAt, walkable, tilePath, OPPOSITE, W, H } from './world.js';
import { wearing, hasGear, maxStamina, GEAR } from './gear.js';
import { ENEMY_TYPES, chooseIntent } from './enemies.js';
import { dist, strikeDamage, shoveOutcome, bribePrice, nearestEnemy, threatenedTiles } from './combat.js';
import { log, currentRegion } from './state.js';

export function hurtPlayer(state, dmg, cause) {
  const p = state.player;
  if (dmg <= 0 || state.screen === 'dead') return;
  p.hp -= dmg;
  if (p.hp <= 0) {
    p.hp = 0;
    state.screen = 'dead';
    state.deathCause = cause;
    log(state, `You die: ${cause}. The mountain keeps the change.`, 'death');
  }
}

function killEnemy(state, region, enemy, how) {
  region.enemies = region.enemies.filter((e) => e !== enemy);
  state.stats.kills++;
  log(state, `${enemy.name} ${how}.`, 'kill');
  const loot = ENEMY_TYPES[enemy.type].loot;
  if (loot && how !== 'drowns in the stream, loot and all') {
    region.items.push({ x: enemy.x, y: enemy.y, kind: loot, amount: loot === 'coin' ? state.rng.range(4, 9) : undefined });
    log(state, `It drops: ${loot}.`, 'loot');
  }
  if (enemy.carrying) {
    region.items.push({ x: enemy.x, y: enemy.y, kind: enemy.carrying });
    log(state, `Recovered: ${enemy.carrying}.`, 'loot');
  }
  checkBeastBroken(state, enemy, true);
}

function checkBeastBroken(state, enemy, dead = false) {
  if (enemy.type !== 'beast' || state.quest.kind !== 'beast' || state.quest.done) return;
  if (dead || enemy.hp <= 9 || enemy.fear >= 2) {
    state.quest.done = true;
    const region = currentRegion(state);
    region.enemies = region.enemies.filter((e) => e !== enemy);
    state.banner = 'THE BEAST BREAKS AND RUNS — now get home. The pass has changed behind you.';
    log(state, 'The Great Beast breaks and flees over the ridge. Quest done — return to the trailhead (<).', 'quest');
    markPassChanged(state);
  }
}

export function markPassChanged(state) {
  for (const r of state.regions) {
    if (r.visited && !r.changed) r.pendingChange = true;
  }
}

// The changed pass: each revisited region gets one seeded change, announced
// in a banner, that reprices the way home — rubble, a broken span, a new
// pack, a blizzard. Never blocks every route: rubble is checked against
// gate-to-gate paths before it falls.
export function applyRegionChange(state, region) {
  if (region.changed) return;
  region.changed = true;
  region.pendingChange = false;
  const rng = state.rng;
  let kind = rng.pick(['avalanche', 'pack', 'blizzard', 'rockfall']);
  if (region.kind === 'ford') kind = 'bridge';
  if (region.kind === 'cave') kind = 'cavein';
  region.changeKind = kind;
  let text = '';
  if (kind === 'bridge') {
    let broke = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (region.grid[y][x] === '=' && rng.chance(0.92)) { region.grid[y][x] = '~'; broke++; }
    }
    text = broke
      ? `THE PASS HAS CHANGED: the ford planks are gone (${broke} tiles of icy stream). Ford it (+cold), rope it (safe), or find another way.`
      : 'THE PASS HAS CHANGED: the ford runs higher and colder than before.';
  } else if (kind === 'blizzard') {
    region.weather = 'blizzard';
    text = `THE PASS HAS CHANGED: a blizzard has settled on ${region.name}. Cold climbs fast; crow shots go wide.`;
  } else if (kind === 'pack') {
    const type = region.kind === 'pinewood' ? 'crow' : rng.pick(['wolf', 'wolf', 'bandit']);
    for (let i = 0; i < 2; i++) {
      const x = rng.range(3, W - 4);
      const y = rng.range(3, H - 4);
      if (walkable(region, x, y)) {
        region.enemies.push({
          id: 9000 + state.turn * 2 + i, type, name: ENEMY_TYPES[type].name,
          glyph: ENEMY_TYPES[type].glyph, x, y,
          hp: ENEMY_TYPES[type].hp, maxHp: ENEMY_TYPES[type].hp,
          intent: 'stalk', intentTile: null, rooted: 0, blind: 0,
          awake: true, fled: false, carrying: null, fear: 0,
        });
      }
    }
    text = `THE PASS HAS CHANGED: something new hunts ${region.name} now. It was not here on the way in.`;
  } else {
    // Avalanche / rockfall / cave-in: rubble that never seals the route.
    let placed = 0;
    for (let tries = 0; tries < 60 && placed < 9; tries++) {
      const x = rng.range(2, W - 3);
      const y = rng.range(2, H - 3);
      const tile = region.grid[y][x];
      if (['>', '<', '+', '='].includes(tile) || !walkable(region, x, y)) continue;
      if (Math.abs(x - state.player.x) + Math.abs(y - state.player.y) < 3) continue;
      region.grid[y][x] = '%';
      const gates = Object.values(region.gates);
      const sealed = gates.some((g) => !tilePath(region, state.player.x, state.player.y, g.x, g.y));
      if (sealed) { region.grid[y][x] = tile; continue; }
      placed++;
    }
    text = `THE PASS HAS CHANGED: ${kind === 'cavein' ? 'a cave-in' : 'an avalanche'} has dropped rubble (%) across ${region.name}. The old line is gone; find a new one.`;
  }
  state.banner = text;
  log(state, text, 'change');
}

function pickupAt(state, region) {
  const p = state.player;
  const idx = region.items.findIndex((i) => i.x === p.x && i.y === p.y);
  if (idx < 0) return;
  const item = region.items[idx];
  if (item.kind === 'clue') {
    region.items.splice(idx, 1);
    if (!state.clue.found) {
      state.clue.found = true;
      state.banner = 'TRUE CLUE — read the quest panel. It changes what you should carry.';
      log(state, state.clue.text, 'clue');
    }
    return;
  }
  if (item.kind === 'relic') {
    region.items.splice(idx, 1);
    p.carryingRelic = true;
    state.quest.done = true;
    state.banner = 'RELIC IN HAND — now get home. The pass has changed behind you.';
    log(state, 'You take the Sun Relic (&). It is heavy, warm, and everyone on the way home will want it.', 'quest');
    markPassChanged(state);
    return;
  }
  if (item.kind === 'gear') {
    region.items.splice(idx, 1);
    if (!(item.id in p.gear)) {
      p.gear[item.id] = 'carried';
      state.banner = `GEAR: ${GEAR[item.id].name} — ${GEAR[item.id].plus}; but ${GEAR[item.id].minus}. Press i to wear it.`;
      log(state, `Found ${GEAR[item.id].name}. ${GEAR[item.id].plus}; but ${GEAR[item.id].minus}. (i to wear)`, 'gear');
    }
    return;
  }
  region.items.splice(idx, 1);
  const amount = item.amount || 1;
  p.pack[item.kind] = (p.pack[item.kind] || 0) + amount;
  log(state, `Picked up ${amount > 1 ? `${amount} ` : ''}${item.kind}.`, 'loot');
}

function enterRegion(state, regionId, fromDir) {
  const p = state.player;
  const old = currentRegion(state);
  old.lastLeftTurn = state.turn;
  p.region = regionId;
  const region = currentRegion(state);
  const gate = region.gates[OPPOSITE[fromDir]];
  if (gate) {
    p.x = gate.x + (fromDir === 'E' ? 1 : fromDir === 'W' ? -1 : 0);
    p.y = gate.y + (fromDir === 'S' ? 1 : fromDir === 'N' ? -1 : 0);
    p.x = Math.max(1, Math.min(W - 2, p.x));
    p.y = Math.max(1, Math.min(H - 2, p.y));
    if (!walkable(region, p.x, p.y)) { p.x = gate.x; p.y = gate.y; }
  }
  const firstTime = !region.visited;
  region.visited = true;
  if (firstTime) {
    state.stats.regionsSeen++;
    log(state, `${region.name} — ${region.hazard}.`, 'head');
    state.banner = `${region.name.toUpperCase()} — ${region.hazard}`;
  } else if (region.pendingChange || (state.quest.done && !region.changed)) {
    applyRegionChange(state, region);
  } else if (!region.changed && state.turn - (region.lastLeftTurn || 0) > 60) {
    applyRegionChange(state, region);
  }
  for (const e of region.enemies) chooseIntent(e, p, state.rng, dist(p, e));
  pickupAt(state, region);
}

function movePlayer(state, dx, dy) {
  const p = state.player;
  const region = currentRegion(state);
  const nx = p.x + dx;
  const ny = p.y + dy;
  const foe = region.enemies.find((e) => e.x === nx && e.y === ny);
  if (foe) return strike(state, foe); // bump-attack is one option, priced like the rest
  const tile = tileAt(region, nx, ny);
  if (tile === '<') {
    if (state.quest.done) {
      state.screen = 'won';
      log(state, 'Home. The mountain lets you go — this time.', 'quest');
      return true;
    }
    log(state, 'The trailhead. Not yet: the quest is unfinished, and the mountain knows it.', 'warn');
    return false;
  }
  if (!walkable(region, nx, ny)) {
    log(state, `The ${tile === 'T' ? 'pine' : tile === '%' ? 'rubble' : 'rock'} blocks you.`, 'warn');
    return false;
  }
  const red = threatenedTiles(state);
  const wasAdjacent = region.enemies.some((e) => e.awake && dist(p, e) <= 1);
  p.x = nx;
  p.y = ny;
  if ((red.get(`${nx},${ny}`) || 0) > 0) state.stats.redSteps++;
  if (wasAdjacent && !region.enemies.some((e) => e.awake && dist(p, e) <= 1)) state.stats.flees++;

  // Terrain prices the step.
  if (tile === 'i' && !wearing(p, 'crampons') && state.rng.chance(0.45)) {
    p.stamina = Math.max(0, p.stamina - 2);
    log(state, 'You slip on the ice (-2 stamina). Crampons would price this at zero.', 'warn');
    if (state.rng.chance(0.4)) hurtPlayer(state, 1, 'a fall on the icefall');
  }
  if (tile === ':' && wearing(p, 'crampons')) p.stamina = Math.max(0, p.stamina - 1);
  if (tile === '*' && !wearing(p, 'snowshoes')) p.stamina = Math.max(0, p.stamina - (state.rng.chance(0.5) ? 1 : 0));
  if (tile === '^') p.stamina = Math.max(0, p.stamina - 1);
  if (tile === '~') {
    if (wearing(p, 'rope')) log(state, 'Rope taut, you ford safely.', '');
    else {
      p.cold = Math.min(12, p.cold + 2);
      log(state, 'Icy water to the knees (+2 cold). A rope would make this free.', 'warn');
    }
    if (wearing(p, 'snowshoes')) p.cold = Math.min(12, p.cold + 1);
  }
  if (tile === '>') {
    const dir = Object.keys(region.gates).find((d) => region.gates[d].x === nx && region.gates[d].y === ny);
    if (dir) {
      enterRegion(state, region.gates[dir].to, dir);
      return true;
    }
  }
  pickupAt(state, region);
  return true;
}

function strike(state, enemy) {
  const p = state.player;
  const region = currentRegion(state);
  enemy.awake = true;
  const { dmg, notes } = strikeDamage(state, enemy);
  enemy.hp -= dmg;
  state.stats.strikes++;
  log(state, `You strike ${enemy.name} for ${dmg}${notes.length ? ` (${notes.join(', ')})` : ''}. (${Math.max(0, enemy.hp)}/${enemy.maxHp} HP)`, 'hit');
  if (enemy.hp <= 0) killEnemy(state, region, enemy, 'falls');
  else checkBeastBroken(state, enemy);
  return true;
}

function shove(state, enemy) {
  const p = state.player;
  const region = currentRegion(state);
  const out = shoveOutcome(state, enemy);
  if (p.stamina < out.stamina) {
    log(state, `Too spent to shove (needs ${out.stamina} stamina). Wait (.) or eat.`, 'warn');
    return false;
  }
  p.stamina -= out.stamina;
  state.stats.shoves++;
  enemy.awake = true;
  if (out.kind === 'drown') {
    log(state, `You shove ${enemy.name} into the stream. It drowns, loot and all.`, 'hit');
    killEnemy(state, region, enemy, 'drowns in the stream, loot and all');
    return true;
  }
  if (walkable(region, out.x, out.y) && !region.enemies.some((e) => e !== enemy && e.x === out.x && e.y === out.y)) {
    enemy.x = out.x;
    enemy.y = out.y;
  }
  enemy.hp -= out.dmg;
  enemy.rooted = Math.max(enemy.rooted, 1); // stunned: intent cancelled
  enemy.intent = 'rooted';
  log(state, `You shove ${enemy.name} ${out.text.split(':')[0]} for ${out.dmg}. Intent cancelled.`, 'hit');
  if (out.kind === 'bridge' && ENEMY_TYPES[enemy.type].hp >= 15) {
    region.grid[enemy.y][enemy.x] = '~';
    log(state, 'The span breaks under its weight! That bridge tile is stream now — for you too.', 'change');
  }
  if (enemy.hp <= 0) killEnemy(state, region, enemy, 'falls');
  else checkBeastBroken(state, enemy);
  return true;
}

function pin(state, enemy) {
  const p = state.player;
  if (p.pack.piton <= 0) {
    log(state, 'No pitons left. That price was paid earlier.', 'warn');
    return false;
  }
  p.pack.piton--;
  state.stats.pins++;
  enemy.awake = true;
  enemy.rooted = 2;
  enemy.intent = 'rooted';
  log(state, `Piton through its shadow: ${enemy.name} is pinned 2 turns, intent cancelled. (${p.pack.piton} pitons left)`, 'hit');
  return true;
}

function bribe(state, enemy) {
  const p = state.player;
  const price = bribePrice(state, enemy);
  if (!price || !price.ok) {
    log(state, price ? `Cannot pay: ${price.pay}.` : `${enemy.name} cannot be bribed.`, 'warn');
    return false;
  }
  if (enemy.type === 'bandit' && p.pack.coin >= 6) p.pack.coin -= 6;
  else if (enemy.type === 'yeti') p.pack.ration -= 2;
  else p.pack.ration -= 1;
  state.stats.bribes++;
  const region = currentRegion(state);
  log(state, `You pay ${price.pay}. ${enemy.name} takes it and leaves you to the mountain.`, 'bribe');
  if (enemy.carrying) region.items.push({ x: enemy.x, y: enemy.y, kind: enemy.carrying });
  region.enemies = region.enemies.filter((e) => e !== enemy);
  return true;
}

function throwItem(state, enemy, kind) {
  const p = state.player;
  const region = currentRegion(state);
  if (kind === 'salt') {
    if (!wearing(p, 'salt')) { log(state, 'Wear the salt pouch (i) to throw salt.', 'warn'); return false; }
  } else if (p.pack[kind] <= 0) {
    log(state, `No ${kind}s left to throw.`, 'warn');
    return false;
  }
  if (kind !== 'salt') p.pack[kind]--;
  state.stats.throws++;
  enemy.awake = true;
  if (kind === 'flask') {
    let hit = 0;
    for (const e of [...region.enemies]) {
      if (Math.abs(e.x - enemy.x) <= 1 && Math.abs(e.y - enemy.y) <= 1) {
        e.hp -= 5;
        hit++;
        if (e.type === 'wolf' || e.type === 'beast' || e.type === 'serpent') e.fear += 1;
        if (e.hp <= 0) killEnemy(state, region, e, 'burns');
        else checkBeastBroken(state, e);
      }
    }
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const x = enemy.x + dx;
      const y = enemy.y + dy;
      if (tileAt(region, x, y) === 'i') region.grid[y][x] = '~';
    }
    log(state, `Fire flask: ${hit} foe(s) burn for 5, ice melts to stream. Beasts remember fire.`, 'hit');
    if (enemy.type === 'beast' && state.quest.weakness === 'fire') enemy.fear += 1;
    checkBeastBroken(state, enemy);
  } else if (kind === 'salt') {
    enemy.blind = 2;
    enemy.intent = 'rooted';
    if (enemy.type === 'beast' || enemy.type === 'serpent') enemy.fear += 1;
    if (enemy.type === 'beast' && state.quest.weakness === 'salt') enemy.fear += 1;
    log(state, `Salt in its eyes: ${enemy.name} is blinded 2 turns${enemy.fear ? ' and afraid' : ''}.`, 'hit');
    checkBeastBroken(state, enemy);
  } else {
    enemy.hp -= 3;
    log(state, `Stone cracks ${enemy.name} for 3. (${Math.max(0, enemy.hp)}/${enemy.maxHp} HP)`, 'hit');
    if (enemy.type === 'crow' && enemy.hp > 0) { enemy.rooted = 1; enemy.intent = 'rooted'; log(state, 'The crow drops, stunned.', 'hit'); }
    if (enemy.hp <= 0) killEnemy(state, region, enemy, 'falls');
    else checkBeastBroken(state, enemy);
  }
  return true;
}

function stepToward(state, enemy, tx, ty, avoidPlayer = true) {
  const region = currentRegion(state);
  const blocked = new Set(region.enemies.filter((e) => e !== enemy).map((e) => `${e.x},${e.y}`));
  if (avoidPlayer) blocked.add(`${state.player.x},${state.player.y}`);
  const path = tilePath(region, enemy.x, enemy.y, tx, ty, blocked);
  if (path && path.length > 1) {
    const [nx, ny] = path[1];
    if (!(nx === state.player.x && ny === state.player.y)) {
      enemy.x = nx;
      enemy.y = ny;
      return true;
    }
  }
  return false;
}

function enemyTurn(state) {
  const p = state.player;
  const region = currentRegion(state);
  for (const enemy of [...region.enemies]) {
    if (state.screen === 'dead') return;
    const t = ENEMY_TYPES[enemy.type];
    const d = dist(p, enemy);
    let aggro = t.aggro;
    if (wearing(p, 'lantern') && (enemy.type === 'wolf' || enemy.type === 'beast')) aggro += 3;
    if (wearing(p, 'cloak')) aggro += 2;
    if (wearing(p, 'bell') && enemy.type === 'wraith') aggro = 0;
    if (wearing(p, 'bell') && (enemy.type === 'bandit' || enemy.type === 'marmot')) aggro += 2;
    if (p.carryingRelic) aggro += 1;
    if (!enemy.awake && d <= aggro) {
      enemy.awake = true;
      log(state, `${enemy.name} notices you. Intent: ${enemy.intent.toUpperCase()}.`, 'warn');
    }
    if (!enemy.awake) continue;
    if (enemy.rooted > 0) {
      enemy.rooted--;
      chooseIntent(enemy, p, state.rng, dist(p, enemy));
      continue;
    }
    if (enemy.blind > 0) {
      enemy.blind--;
      log(state, `${enemy.name} paws at its salted eyes.`, '');
      chooseIntent(enemy, p, state.rng, dist(p, enemy));
      continue;
    }
    const intent = enemy.intent;
    if (intent === 'stalk' || intent === 'stomp' || intent === 'circle' || intent === 'drift' || intent === 'coil') {
      const steps = enemy.type === 'wraith' ? 2 : 1;
      for (let s = 0; s < steps; s++) {
        if (dist(p, enemy) <= 1) break;
        if (enemy.type === 'wraith') {
          // Drifts through rock toward you.
          const dx = Math.sign(p.x - enemy.x);
          const dy = Math.sign(p.y - enemy.y);
          const nx = enemy.x + (Math.abs(p.x - enemy.x) >= Math.abs(p.y - enemy.y) ? dx : 0);
          const ny = enemy.y + (Math.abs(p.x - enemy.x) >= Math.abs(p.y - enemy.y) ? 0 : dy);
          if (!(nx === p.x && ny === p.y)) { enemy.x = nx; enemy.y = ny; }
        } else stepToward(state, enemy, p.x, p.y);
      }
    } else if (intent === 'lunge') {
      const dx = Math.sign(p.x - enemy.x);
      const dy = Math.sign(p.y - enemy.y);
      let hit = false;
      for (let s = 0; s < 3; s++) {
        const nx = enemy.x + dx;
        const ny = enemy.y + dy;
        if (nx === p.x && ny === p.y) { hit = true; break; }
        if (!walkable(region, nx, ny)) break;
        enemy.x = nx;
        enemy.y = ny;
      }
      if (hit || dist(p, enemy) <= 1 && (Math.sign(p.x - enemy.x) === dx)) {
        const dmg = t.dmg + 1 - (tileAt(region, p.x, p.y) === '^' ? 1 : 0);
        log(state, `${enemy.name} lunges into you for ${Math.max(1, dmg)}!`, 'hurt');
        hurtPlayer(state, Math.max(1, dmg), `a ${enemy.name.toLowerCase()}'s lunge`);
      } else {
        log(state, `${enemy.name} lunges through empty air. The red line was honest.`, '');
      }
    } else if (['bite', 'strike', 'touch'].includes(intent)) {
      if (d <= 1) {
        let dmg = t.dmg - (tileAt(region, p.x, p.y) === '^' ? 1 : 0);
        if (tileAt(region, p.x, p.y) === ':') dmg += 1;
        log(state, `${enemy.name} hits you for ${Math.max(1, dmg)}.`, 'hurt');
        hurtPlayer(state, Math.max(1, dmg), `a ${enemy.name.toLowerCase()}`);
        if (intent === 'touch') p.stamina = Math.max(0, p.stamina - 2);
      } else {
        stepToward(state, enemy, p.x, p.y);
        log(state, `${enemy.name} strikes where you stood.`, '');
      }
    } else if (intent === 'strike2') {
      if (d <= 2) {
        log(state, `${enemy.name} strikes from the snow for ${t.dmg}!`, 'hurt');
        hurtPlayer(state, t.dmg, `a ${enemy.name.toLowerCase()}`);
      } else stepToward(state, enemy, p.x, p.y);
    } else if (intent === 'slam') {
      const c = enemy.intentTile || { x: p.x, y: p.y };
      if (Math.abs(p.x - c.x) <= 1 && Math.abs(p.y - c.y) <= 1) {
        log(state, `${enemy.name} SLAMS the marked ground: ${t.dmg + 1} damage!`, 'hurt');
        hurtPlayer(state, t.dmg + 1, `a ${enemy.name.toLowerCase()}'s slam`);
      } else {
        log(state, `${enemy.name} slams empty ground. You read the red square right.`, '');
      }
      if (dist(p, enemy) > 1) stepToward(state, enemy, p.x, p.y);
    } else if (intent === 'shot') {
      const c = enemy.intentTile || { x: p.x, y: p.y };
      const onMark = Math.abs(p.x - c.x) <= 1 && p.y === c.y;
      const sheltered = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(region, p.x + dx, p.y + dy) === 'T');
      if (onMark && region.weather === 'blizzard') {
        log(state, 'The crow\'s stone vanishes into the blizzard. Weather is a shield too.', '');
      } else if (onMark && sheltered) {
        log(state, 'The crow\'s stone shatters in the pines above you.', '');
      } else if (onMark) {
        log(state, `A stone drops from the crow: ${t.dmg} damage!`, 'hurt');
        hurtPlayer(state, t.dmg, 'a scree crow\'s stone');
      } else {
        log(state, 'The crow\'s stone cracks the marked tile. Not you.', '');
      }
    } else if (intent === 'steal') {
      if (d <= 1 && !enemy.carrying) {
        if (p.pack.ration > 0) { p.pack.ration--; enemy.carrying = 'ration'; log(state, 'The marmot steals a ration and bolts! Pin it, bribe it, or chase it.', 'warn'); }
        else if (p.pack.coin >= 3) { p.pack.coin -= 3; enemy.carrying = 'coin'; log(state, 'The marmot steals 3 coins and bolts!', 'warn'); }
        else log(state, 'The marmot finds nothing worth stealing and sulks.', '');
      } else stepToward(state, enemy, p.x, p.y);
    } else if (intent === 'demand') {
      if (d <= 2) log(state, '"Toll! 6 coins or a ration (b) — or we do this the other way."', 'warn');
      else stepToward(state, enemy, p.x, p.y);
    } else if (intent === 'curse') {
      if (d <= 2) {
        if (wearing(p, 'bell')) log(state, 'The wraith\'s curse breaks on the bell\'s sound.', '');
        else {
          p.cold = Math.min(12, p.cold + 3);
          log(state, 'The wraith curses the cold into your bones (+3 cold).', 'hurt');
        }
      } else stepToward(state, enemy, p.x, p.y);
    } else if (intent === 'roar') {
      log(state, 'The Beast roars; snow shakes loose and the pack answers somewhere.', 'warn');
      if (region.enemies.filter((e) => e.type === 'wolf').length < 2 && state.rng.chance(0.6)) {
        const x = Math.max(2, Math.min(W - 3, enemy.x + state.rng.range(-6, 6)));
        const y = Math.max(2, Math.min(H - 3, enemy.y + state.rng.range(-4, 4)));
        if (walkable(region, x, y)) {
          region.enemies.push({
            id: 8000 + state.turn, type: 'wolf', name: 'Pass Wolf', glyph: 'w',
            x, y, hp: 7, maxHp: 7, intent: 'stalk', intentTile: null,
            rooted: 0, blind: 0, awake: true, fled: false, carrying: null, fear: 0,
          });
        }
      }
    } else if (intent === 'flee') {
      const steps = ENEMY_TYPES[enemy.type].speed;
      for (let s = 0; s < steps; s++) {
        stepToward(state, enemy, enemy.x + Math.sign(enemy.x - p.x) * 6, enemy.y + Math.sign(enemy.y - p.y) * 6, false);
      }
      if (enemy.x <= 1 || enemy.y <= 1 || enemy.x >= W - 2 || enemy.y >= H - 2) {
        region.enemies = region.enemies.filter((e) => e !== enemy);
        log(state, `${enemy.name} escapes${enemy.carrying ? ` with your ${enemy.carrying}` : ''}.`, 'warn');
        continue;
      }
    }
    if (enemy.fear > 0 && state.rng.chance(0.5)) enemy.fear--;
    chooseIntent(enemy, p, state.rng, dist(p, enemy));
  }
}

function environmentTurn(state) {
  const p = state.player;
  const region = currentRegion(state);
  // Weather drifts in the high regions.
  if (state.turn % 16 === 0 && ['summit', 'shrine', 'icefall', 'scree'].includes(region.kind)) {
    region.weather = state.rng.weighted([['clear', 4], ['wind', 3], ['blizzard', region.kind === 'summit' ? 3 : 1]]);
    if (region.weather !== 'clear') log(state, `Weather over ${region.name}: ${region.weather}.`, 'warn');
  }
  let coldRate = 0;
  if (['summit', 'shrine'].includes(region.kind)) coldRate = 1;
  if (region.weather === 'blizzard') coldRate += 1;
  if (tileAt(region, p.x, p.y) === '*' && !wearing(p, 'snowshoes')) coldRate += state.rng.chance(0.4) ? 1 : 0;
  if (wearing(p, 'cloak')) coldRate = Math.floor(coldRate / 2);
  if (tileAt(region, p.x, p.y) === '+') coldRate = 0;
  p.cold = Math.max(0, Math.min(12, p.cold + coldRate));
  if (p.cold >= 10) {
    log(state, 'The cold is in your teeth. It costs 2 HP — cloak, shrine, or descend.', 'hurt');
    hurtPlayer(state, 2, 'the mountain cold');
    p.cold = 7;
  }
  if (p.stamina < maxStamina(p) && state.rng.chance(0.5)) p.stamina++;
  if (tileAt(region, p.x, p.y) === '+' && p.hp < p.maxHp && state.rng.chance(0.5)) {
    p.hp++;
    p.cold = Math.max(0, p.cold - 2);
  }
}

// Returns true when a turn was consumed.
export function applyAction(state, action) {
  if (state.screen !== 'play') return false;
  const p = state.player;
  const region = currentRegion(state);
  let consumed = false;
  state.banner = null;

  if (action.type === 'move') consumed = movePlayer(state, action.dx, action.dy);
  else if (action.type === 'wait') {
    state.stats.waits++;
    p.stamina = Math.min(maxStamina(p), p.stamina + 3);
    log(state, tileAt(region, p.x, p.y) === '+'
      ? 'You rest at the shrine. Warmth, of a kind. (+3 stamina)'
      : 'You wait, breathing hard. (+3 stamina; the intents still land)', '');
    consumed = true;
  } else if (action.type === 'strike' || action.type === 'shove' || action.type === 'pin' || action.type === 'bribe') {
    const enemy = action.enemy || nearestEnemy(state, action.type === 'bribe' ? 2 : 1);
    if (!enemy) log(state, 'No foe in reach for that. The ledger prices the nearest one.', 'warn');
    else if (action.type === 'strike') consumed = strike(state, enemy);
    else if (action.type === 'shove') consumed = shove(state, enemy);
    else if (action.type === 'pin') consumed = pin(state, enemy);
    else consumed = bribe(state, enemy);
  } else if (action.type === 'throw') {
    const enemy = action.enemy || nearestEnemy(state, 4);
    if (!enemy) log(state, 'Nothing in throwing range (4 tiles).', 'warn');
    else {
      const kind = action.kind || (p.pack.flask > 0 ? 'flask' : 'stone');
      consumed = throwItem(state, enemy, kind);
    }
  } else if (action.type === 'eat') {
    if (p.pack.ration <= 0) log(state, 'No rations. The marmot sends its regards.', 'warn');
    else {
      p.pack.ration--;
      p.hp = Math.min(p.maxHp, p.hp + 8);
      p.stamina = Math.min(maxStamina(p), p.stamina + 4);
      log(state, 'You eat a ration (+6 HP, +4 stamina). One less bribe in the pack.', 'loot');
      consumed = true;
    }
  } else if (action.type === 'tonic') {
    if (p.pack.tonic <= 0) log(state, 'No tonic.', 'warn');
    else {
      p.pack.tonic--;
      p.hp = Math.min(p.maxHp, p.hp + 10);
      p.stamina = Math.max(0, p.stamina - 3);
      log(state, 'Fir tonic: +10 HP, -3 stamina. It burns going down.', 'loot');
      consumed = true;
    }
  } else if (action.type === 'ring') {
    if (tileAt(region, p.x, p.y) !== '+') log(state, 'No shrine underfoot. The bell needs the shrine (+).', 'warn');
    else if (!hasGear(p, 'bell')) log(state, 'The shrine waits for a bell you do not carry. The hermit knew where it lies.', 'warn');
    else if (state.quest.kind === 'curse' && !state.quest.done) {
      state.quest.done = true;
      state.banner = 'THE CURSE BREAKS — now get home. The pass has changed behind you.';
      log(state, 'You ring the Shrine Bell. The curse comes loose like ice off a roof. Return home (<).', 'quest');
      markPassChanged(state);
      consumed = true;
    } else {
      p.cold = 0;
      log(state, 'The bell rings clear. Cold leaves your bones.', 'quest');
      consumed = true;
    }
  }

  if (!consumed) return false;
  if (state.screen === 'won' || state.screen === 'dead') return true;
  state.turn++;
  enemyTurn(state);
  if (state.screen !== 'dead') environmentTurn(state);
  return true;
}
