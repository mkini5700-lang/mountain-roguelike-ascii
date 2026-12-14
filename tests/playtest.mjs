// Headless play-tests: the game logic is DOM-free, so Node can drive whole
// runs. A greedy bot reads the same encounter ledger a player sees (bribe
// the bandit, shove into the stream, pin the lethal lunge, eat at low HP),
// fetches the clue and the gating gear, finishes the quest and walks home
// through the changed pass. Also: 9-region connectivity, seed determinism,
// quest distribution, objective reachability, and that death really happens.

import { newRun, passFingerprint, currentRegion } from '../game/src/state.js';
import { applyAction } from '../game/src/turn.js';
import { routeBetween, tilePath, tileAt } from '../game/src/world.js';
import { pricedOptions, nearestEnemy, dist } from '../game/src/combat.js';
import { toggleGear, wearing } from '../game/src/gear.js';

function wear(state, id) {
  const p = state.player;
  if (id in p.gear && p.gear[id] !== 'worn') toggleGear(p, id);
}

function dressForRegion(state) {
  const region = currentRegion(state);
  const p = state.player;
  if (region.kind === 'icefall') wear(state, 'crampons');
  else if (region.kind === 'summit' || region.kind === 'wolfden') wear(state, 'snowshoes');
  if (['summit', 'shrine', 'icefall'].includes(region.kind)) wear(state, 'cloak');
  if (region.kind === 'cave') wear(state, 'lantern');
  else if ('axe' in p.gear) wear(state, 'axe');
  if (region.kind === 'shrine') wear(state, 'bell');
  if (state.quest.kind === 'beast' && state.quest.weakness === 'salt') wear(state, 'salt');
  if (!p.carryingRelic) wear(state, 'rope');
}

function findItem(state, pred) {
  for (const region of state.regions) {
    const item = region.items.find(pred);
    if (item) return { region: region.id, x: item.x, y: item.y };
  }
  return null;
}

function botTarget(state) {
  const p = state.player;
  const home = state.regions.find((r) => r.kind === 'trailhead');
  if (state.quest.done) return { region: home.id, x: home.homeGate.x + 1, y: home.homeGate.y, home: true };
  if (!state.clue.found) {
    const clue = findItem(state, (i) => i.kind === 'clue');
    if (clue) return clue;
  }
  if (state.quest.kind === 'curse' && !('bell' in p.gear)) {
    const bell = findItem(state, (i) => i.kind === 'gear' && i.id === 'bell');
    if (bell) return bell;
  }
  if (state.quest.kind === 'beast' && state.quest.weakness === 'salt' && !('salt' in p.gear)) {
    const salt = findItem(state, (i) => i.kind === 'gear' && i.id === 'salt');
    if (salt) return salt;
  }
  // Grab crampons/cloak/lantern on the way if they are close to the route.
  for (const id of ['crampons', 'cloak', 'lantern', 'axe']) {
    if (!(id in p.gear)) {
      const item = findItem(state, (i) => i.kind === 'gear' && i.id === id);
      if (item && state.regions[item.region].dist <= state.regions[state.quest.targetRegion].dist) {
        const route = routeBetween(state.regions, p.region, state.quest.targetRegion) || [];
        if (route.includes(item.region)) return item;
      }
    }
  }
  const targetRegion = state.regions[state.quest.targetRegion];
  if (state.quest.kind === 'relic') {
    const relic = findItem(state, (i) => i.kind === 'relic');
    if (relic) return relic;
  }
  if (state.quest.kind === 'curse') {
    if (targetRegion.shrine) return { region: targetRegion.id, ...targetRegion.shrine, shrine: true };
  }
  if (state.quest.kind === 'beast') {
    const beast = targetRegion.enemies.find((e) => e.type === 'beast');
    if (beast) return { region: targetRegion.id, x: beast.x, y: beast.y };
  }
  return { region: targetRegion.id, x: 18, y: 9 };
}

function botStep(state) {
  const p = state.player;
  const region = currentRegion(state);
  dressForRegion(state);
  if (p.hp <= 13 && p.pack.ration > 0 && !nearestEnemy(state, 1)) return applyAction(state, { type: 'eat' });
  if (p.hp <= 8 && p.pack.tonic > 0) return applyAction(state, { type: 'tonic' });
  if (p.stamina <= 1) return applyAction(state, { type: 'wait' });

  const foe = nearestEnemy(state, 4);
  if (foe && foe.awake) {
    const { options } = pricedOptions(state, foe);
    const get = (name) => options.find((o) => o.name === name);
    if (foe.type === 'beast' && dist(p, foe) <= 4) {
      if (state.quest.weakness === 'salt' && wearing(p, 'salt')) {
        return applyAction(state, { type: 'throw', kind: 'salt', enemy: foe });
      }
      if (p.pack.flask > 0) return applyAction(state, { type: 'throw', kind: 'flask', enemy: foe });
    }
    if (dist(p, foe) <= 1) {
      const bribe = get('BRIBE');
      if (bribe?.ok && (foe.type === 'bandit' || p.hp <= 12)) return applyAction(state, { type: 'bribe', enemy: foe });
      const shove = get('SHOVE');
      if (shove?.ok && /drowns|stunned|slides/.test(shove.text)) return applyAction(state, { type: 'shove', enemy: foe });
      const strike = get('STRIKE');
      if (strike && /dies before/.test(strike.text)) return applyAction(state, { type: 'strike', enemy: foe });
      const pin = get('PIN');
      if (pin?.ok && strike && strike.price >= p.hp - 2) return applyAction(state, { type: 'pin', enemy: foe });
      if (p.hp <= 7 && p.pack.piton > 0) return applyAction(state, { type: 'pin', enemy: foe });
      // Step off the red when the intent is dear and a safe tile exists:
      // the exact decision the ledger exists to price.
      const step = get('STEP');
      if (strike && strike.price >= 3 && step?.ok && /is safe/.test(step.text)) {
        const dirs = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0], northeast: [1, -1], northwest: [-1, -1], southeast: [1, 1], southwest: [-1, 1] };
        const dirName = Object.keys(dirs).find((d) => step.text.startsWith(d));
        if (dirName && p.hp <= 16) {
          const [dx, dy] = dirs[dirName];
          return applyAction(state, { type: 'move', dx, dy });
        }
      }
      return applyAction(state, { type: 'strike', enemy: foe });
    }
  }

  const target = botTarget(state);
  if (target.shrine && p.region === target.region && tileAt(region, p.x, p.y) === '+') {
    return applyAction(state, { type: 'ring' });
  }
  let dest = target;
  if (target.region !== p.region) {
    const route = routeBetween(state.regions, p.region, target.region);
    if (!route || route.length < 2) return applyAction(state, { type: 'wait' });
    const nextId = route[1];
    const dir = Object.keys(region.links).find((d) => region.links[d] === nextId);
    dest = region.gates[dir];
  }
  if (target.home && p.region === target.region && Math.abs(p.x - dest.x) <= 1 && p.y === dest.y) {
    return applyAction(state, { type: 'move', dx: -1, dy: 0 });
  }
  const blocked = new Set(region.enemies.map((e) => `${e.x},${e.y}`));
  const path = tilePath(region, p.x, p.y, dest.x, dest.y, blocked);
  if (!path || path.length < 2) {
    // Blocked by a foe or rubble: wait a turn, or shove through.
    const adj = nearestEnemy(state, 1);
    if (adj) return applyAction(state, { type: 'strike', enemy: adj });
    return applyAction(state, { type: 'wait' });
  }
  const [nx, ny] = path[1];
  return applyAction(state, { type: 'move', dx: Math.sign(nx - p.x), dy: Math.sign(ny - p.y) });
}

function runBot(seed, maxTurns = 1600) {
  const state = newRun(seed);
  state.screen = 'play';
  let steps = 0;
  while (state.screen === 'play' && steps < maxTurns) {
    botStep(state);
    steps++;
  }
  return { state, steps, outcome: state.screen === 'won' ? 'won' : state.screen === 'dead' ? 'dead' : 'timeout' };
}

// --- checks -------------------------------------------------------------
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};

// Connectivity + determinism + quest spread over 200 seeds.
const questCounts = { relic: 0, curse: 0, beast: 0 };
let connected = 0;
let deterministic = 0;
let objectiveReachable = 0;
for (let seed = 1; seed <= 200; seed++) {
  const a = newRun(String(seed));
  const b = newRun(String(seed));
  if (passFingerprint(a) === passFingerprint(b)) deterministic++;
  questCounts[a.quest.kind]++;
  const home = a.regions.find((r) => r.kind === 'trailhead');
  if (a.regions.every((r) => routeBetween(a.regions, home.id, r.id))) connected++;
  // Objective tile reachable inside its region from a gate (ignoring foes).
  const tr = a.regions[a.quest.targetRegion];
  const gate = Object.values(tr.gates)[0];
  let dest = { x: 18, y: 9 };
  if (a.quest.kind === 'relic') dest = tr.items.find((i) => i.kind === 'relic') || dest;
  if (a.quest.kind === 'curse') dest = tr.shrine || dest;
  if (a.quest.kind === 'beast') {
    const beast = tr.enemies.find((e) => e.type === 'beast');
    if (beast) dest = { x: beast.x, y: beast.y };
  }
  if (gate && tilePath(tr, gate.x, gate.y, dest.x, dest.y)) objectiveReachable++;
}
check('9 regions connected (200 seeds)', connected === 200, `${connected}/200`);
check('seed determinism (fingerprint)', deterministic === 200, `${deterministic}/200`);
check('objective reachable in-region', objectiveReachable === 200, `${objectiveReachable}/200`);
check('all three quests occur', Object.values(questCounts).every((n) => n > 30), JSON.stringify(questCounts));

// Greedy bot full runs.
const outcomes = { won: 0, dead: 0, timeout: 0 };
const byQuest = {};
let crashes = 0;
let totalTurns = 0;
const N = 90;
for (let seed = 1; seed <= N; seed++) {
  try {
    const { state, steps, outcome } = runBot(String(seed * 37 + 11));
    outcomes[outcome]++;
    totalTurns += steps;
    byQuest[state.quest.kind] = byQuest[state.quest.kind] || { won: 0, dead: 0, timeout: 0 };
    byQuest[state.quest.kind][outcome]++;
  } catch (err) {
    crashes++;
    console.log(`crash seed ${seed}: ${err.message}`);
  }
}
check('bot runs crash-free', crashes === 0, `${crashes} crashes / ${N} runs`);
console.log(`bot outcomes over ${N} seeds: ${JSON.stringify(outcomes)} avg turns ${(totalTurns / N).toFixed(0)}`);
console.log(`by quest: ${JSON.stringify(byQuest)}`);
check('quest completable (bot wins some)', outcomes.won >= 10, `${outcomes.won} wins`);
check('death happens (permadeath is real)', outcomes.dead >= 3, `${outcomes.dead} deaths`);

// Random walker should usually die: the mountain is not a corridor.
let randomDeaths = 0;
for (let seed = 1; seed <= 30; seed++) {
  const state = newRun(String(seed * 101));
  state.screen = 'play';
  const rng = state.rng;
  for (let t = 0; t < 1400 && state.screen === 'play'; t++) {
    // Biased uphill (east/north) so the walker actually meets the mountain.
    applyAction(state, { type: 'move', dx: rng.weighted([[1, 3], [0, 2], [-1, 1]]), dy: rng.weighted([[-1, 3], [0, 2], [1, 1]]) });
  }
  if (state.screen === 'dead') randomDeaths++;
}
console.log(`random walker deaths: ${randomDeaths}/30`);
check('random play is punished', randomDeaths >= 3, `${randomDeaths}/30 died`);

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
