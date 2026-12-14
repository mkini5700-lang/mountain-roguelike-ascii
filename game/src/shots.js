// Screenshot staging (?shot=1..4): real run states, placed mid-story, then
// drawn by the normal renderer. Nothing is composited or faked — the cover
// is an ordinary encounter whose ledger is computed live from the tiles,
// gear, pack and intents on screen, exactly as a player would meet it.

import { regionOfKind, tileAt, walkable, W, H } from './world.js';
import { applyRegionChange } from './turn.js';
import { log } from './state.js';

function findTile(region, glyph) {
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (region.grid[y][x] === glyph) return { x, y };
  }
  return null;
}

function moveEnemy(region, type, x, y, intent, hp = null) {
  let e = region.enemies.find((en) => en.type === type);
  if (!e) {
    e = {
      id: 5000 + region.enemies.length, type, name: type, glyph: type[0],
      x, y, hp: 7, maxHp: 7, intent, intentTile: null, rooted: 0, blind: 0,
      awake: true, fled: false, carrying: null, fear: 0,
    };
    region.enemies.push(e);
  }
  e.x = x;
  e.y = y;
  e.intent = intent;
  e.awake = true;
  if (hp !== null) e.hp = hp;
  return e;
}

export function applyShot(state, shot) {
  const p = state.player;
  if (shot === 2) {
    state.screen = 'title';
    return;
  }
  if (shot === 1) {
    // COVER: turn 68 at the Toll Ford. You stand on the planks at 9 HP,
    // bandit adjacent with the stream behind him, a wolf lunging down the
    // bank, a crow's shot marked on your tile. The ledger prices all of it:
    // strike and eat the hit, shove him in and lose his coins, pin with
    // your last piton, bribe 6 coins, or step north into the red.
    const ford = regionOfKind(state.regions, 'ford');
    for (const r of state.regions) if (r.dist <= ford.dist) r.visited = true;
    state.stats.regionsSeen = state.regions.filter((r) => r.visited).length;
    p.region = ford.id;
    const bridge = findTile(ford, '=') || { x: 18, y: 9 };
    // Stand south of the bandit so a shove puts him in the stream.
    let bx = bridge.x;
    let by = bridge.y;
    for (let y = 2; y < H - 3; y++) {
      for (let x = 2; x < W - 2; x++) {
        if (ford.grid[y][x] === '=' && ford.grid[y - 1][x] === '~' && walkable(ford, x, y + 1) && ford.grid[y + 1][x] !== '~') {
          bx = x;
          by = y;
          y = H;
          break;
        }
      }
    }
    p.x = bx;
    p.y = by + 1;
    p.hp = 9;
    p.stamina = 6;
    p.cold = 4;
    p.gear = { chalk: 'carried', cloak: 'worn', rope: 'carried', crampons: 'carried' };
    p.pack = { ration: 1, tonic: 0, flask: 1, stone: 2, piton: 1, coin: 8 };
    state.turn = 68;
    state.clue.found = true;
    ford.enemies = ford.enemies.filter((e) => e.type === 'bandit');
    const bandit = moveEnemy(ford, 'bandit', bx, by, 'strike', 9);
    bandit.maxHp = 9;
    bandit.name = 'Toll Bandit';
    bandit.glyph = 'b';
    const wolf = moveEnemy(ford, 'wolf', Math.max(2, bx - 4), by + 1, 'lunge', 7);
    wolf.name = 'Pass Wolf';
    const crow = moveEnemy(ford, 'crow', Math.min(W - 3, bx + 5), Math.max(2, by - 3), 'shot', 4);
    crow.name = 'Scree Crow';
    crow.intentTile = { x: p.x, y: p.y };
    state.screen = 'play';
    state.banner = 'ORDINARY ENCOUNTER at the Toll Ford — every answer has a price. Which do you pay?';
    state.log = [];
    log(state, 'The bandit steps onto the planks. "Toll! 6 coins — or we do this the other way."', 'warn');
    log(state, 'A wolf winds up its LUNGE down the bank; a crow marks your tile for a SHOT.', 'warn');
    log(state, 'Behind the bandit: icy stream. A shove ends him — and his coin purse with him.', 'clue');
    return;
  }
  if (shot === 3) {
    // The changed pass on the way home: relic in hand, ford planks gone.
    const ford = regionOfKind(state.regions, 'ford');
    for (const r of state.regions) r.visited = true;
    state.stats.regionsSeen = 9;
    p.region = ford.id;
    const bridge = findTile(ford, '=') || { x: 18, y: 9 };
    p.x = Math.max(2, bridge.x - 3);
    p.y = bridge.y;
    if (!walkable(ford, p.x, p.y)) { p.x = 17; p.y = 9; ford.grid[p.y][p.x] = '.'; }
    p.hp = 13;
    p.stamina = 7;
    p.cold = 6;
    p.carryingRelic = true;
    p.gear = { chalk: 'carried', cloak: 'worn', rope: 'worn', crampons: 'carried', axe: 'carried' };
    p.pack = { ration: 1, tonic: 1, flask: 0, stone: 1, piton: 1, coin: 14 };
    state.quest.done = true;
    state.clue.found = true;
    state.turn = 141;
    ford.enemies.forEach((e) => { e.awake = true; e.intent = e.type === 'marmot' ? 'steal' : 'demand'; });
    const toll = ford.enemies.find((e) => e.type === 'bandit');
    if (toll) { toll.x = Math.min(W - 3, p.x + 5); toll.y = p.y; if (!walkable(ford, toll.x, toll.y)) ford.grid[toll.y][toll.x] = '.'; }
    state.log = [];
    state.screen = 'play';
    applyRegionChange(state, ford); // real change: planks -> stream, announced
    state.log = state.log.slice(-2);
    log(state, 'Relic (&) in hand. Home is west — but the ford you crossed this morning is not this ford.', 'quest');
    return;
  }
  if (shot === 4) {
    // Run's end: victory summary with the choices ledger.
    const trail = regionOfKind(state.regions, 'trailhead');
    p.region = trail.id;
    p.x = 3;
    p.y = 9;
    p.hp = 11;
    p.carryingRelic = true;
    state.quest.done = true;
    state.clue.found = true;
    state.turn = 168;
    state.stats = {
      strikes: 14, shoves: 6, pins: 3, bribes: 2, throws: 4, flees: 5,
      waits: 9, kills: 11, redSteps: 2, gearSwaps: 17, regionsSeen: 9,
    };
    state.screen = 'won';
  }
}
