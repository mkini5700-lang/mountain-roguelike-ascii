// A run: one seed sets exactly one quest — recover the relic, break the
// curse, or drive out the Beast — plus one true clue that genuinely changes
// a decision (a weakness, a location, a requirement), gear placed so the
// piece you need is findable before the danger it prices, and a pass that
// will not be the same on the way home. Death ends the run; so does home.

import { makeRng, hashSeed } from './rng.js';
import { buildPass, regionOfKind, routeBetween, walkable, W, H } from './world.js';
import { GEAR } from './gear.js';
import { makeEnemy, chooseIntent } from './enemies.js';

export const QUESTS = {
  relic: {
    title: 'Recover the Relic',
    verb: 'Take the Sun Relic (&) from the Summit Pass, then bring it home to the trailhead (<).',
  },
  curse: {
    title: 'Break the Curse',
    verb: 'Ring the Shrine Bell at the shrine (+) on Shrine Heights, then return home (<).',
  },
  beast: {
    title: 'Drive Out the Beast',
    verb: 'Break the Great Beast (B) at the Summit Pass until it flees, then return home (<).',
  },
};

function placeItem(region, rng, item) {
  for (let tries = 0; tries < 300; tries++) {
    const x = rng.range(2, W - 3);
    const y = rng.range(2, H - 3);
    if (!walkable(region, x, y)) continue;
    if (region.items.some((i) => i.x === x && i.y === y)) continue;
    if (region.enemies.some((e) => e.x === x && e.y === y)) continue;
    region.items.push({ x, y, ...item });
    return { x, y };
  }
  return null;
}

function neighbourOf(regions, region, rng, preferKinds = []) {
  const ids = Object.values(region.links);
  const sorted = ids
    .map((id) => regions[id])
    .sort((a, b) => (preferKinds.includes(b.kind) ? 1 : 0) - (preferKinds.includes(a.kind) ? 1 : 0));
  return sorted[0] || region;
}

export function newRun(seedText) {
  const seed = String(seedText ?? Math.floor(Math.random() * 900000 + 1000));
  const rng = makeRng(hashSeed(seed));
  const regions = buildPass(rng);
  const trailhead = regionOfKind(regions, 'trailhead');
  const summit = regionOfKind(regions, 'summit');
  const shrineRegion = regionOfKind(regions, 'shrine');

  const questKind = rng.pick(['relic', 'curse', 'beast']);
  const weakness = rng.pick(['fire', 'salt']);
  const quest = {
    kind: questKind,
    title: QUESTS[questKind].title,
    verb: QUESTS[questKind].verb,
    done: false,
    weakness,
    targetRegion: questKind === 'curse' ? shrineRegion.id : summit.id,
  };

  // Gear caches: the gating piece sits in a region BEFORE its danger, so
  // finding it is a route decision, not luck. The rest scatter by seed.
  const guaranteed = [
    ['crampons', neighbourOf(regions, regionOfKind(regions, 'icefall'), rng)],
    ['lantern', neighbourOf(regions, regionOfKind(regions, 'cave'), rng)],
    ['cloak', neighbourOf(regions, summit, rng)],
    ['bell', neighbourOf(regions, shrineRegion, rng)],
    ['salt', neighbourOf(regions, regionOfKind(regions, 'wolfden'), rng)],
  ];
  const placedGear = new Set();
  for (const [id, region] of guaranteed) {
    if (placedGear.has(id)) continue;
    placeItem(region, rng, { kind: 'gear', id });
    placedGear.add(id);
  }
  const restGear = rng.shuffle(Object.keys(GEAR).filter((g) => !placedGear.has(g) && g !== 'chalk'));
  const cacheRegions = rng.shuffle(regions.filter((r) => r.kind !== 'trailhead'));
  restGear.forEach((id, i) => {
    placeItem(cacheRegions[i % cacheRegions.length], rng, { kind: 'gear', id });
  });
  // Consumable caches: food, fire, coins — bribe money is found, not given.
  for (const region of regions) {
    if (region.kind === 'trailhead') continue;
    placeItem(region, rng, { kind: rng.pick(['ration', 'flask', 'stone', 'piton', 'tonic']) });
    if (rng.chance(0.6)) placeItem(region, rng, { kind: 'coin', amount: rng.range(3, 7) });
  }

  // The objective itself.
  if (questKind === 'relic') {
    placeItem(summit, rng, { kind: 'relic', id: 'relic' });
  }
  if (questKind === 'beast') {
    const p = placeItem(summit, rng, { kind: 'marker', id: 'beast-lair' });
    summit.items = summit.items.filter((i) => i.kind !== 'marker');
    const beast = makeEnemy('beast', p ? p.x : 18, p ? p.y : 9, rng, 0);
    summit.enemies.push(beast);
    quest.beastId = beast.id;
  }

  // One true clue, early enough to act on: a hermit (?) one region out.
  const clueRegions = regions.filter((r) => r.dist === 1);
  const clueRegion = rng.pick(clueRegions.length ? clueRegions : [trailhead]);
  const cluePos = placeItem(clueRegion, rng, { kind: 'clue', id: 'hermit' });
  const route = routeBetween(regions, trailhead.id, quest.targetRegion) || [];
  const routeNames = route.map((id) => regions[id].name).join(' -> ');
  const bellRegion = regions.find((r) => r.items.some((i) => i.kind === 'gear' && i.id === 'bell'));
  const saltRegion = regions.find((r) => r.items.some((i) => i.kind === 'gear' && i.id === 'salt'));
  const cramponRegion = regions.find((r) => r.items.some((i) => i.kind === 'gear' && i.id === 'crampons'));
  let clueText;
  if (questKind === 'relic') {
    clueText = `Hermit: "The Sun Relic (&) lies in ${summit.name}. Crampons wait in ${cramponRegion ? cramponRegion.name : 'the low regions'} — the ice will not forgive bare boots. And mind: the pass changes behind you. Keep a piton for the way home." Route: ${routeNames}.`;
  } else if (questKind === 'curse') {
    clueText = `Hermit: "Steel won't break this curse. The Shrine Bell lies in ${bellRegion ? bellRegion.name : 'the low regions'}; ring it standing on the shrine (+) in ${shrineRegion.name}. Wraiths fear its sound — wear it and they keep their distance." Route: ${routeNames}.`;
  } else if (weakness === 'fire') {
    clueText = `Hermit: "The Beast's hide turns blades, but it fears FIRE. Two fire flasks (F) in its face and it will break and run — you need not kill it. Wolves hunt lantern-light, so douse yours near the den." Route: ${routeNames}.`;
  } else {
    clueText = `Hermit: "The Beast cannot abide SALT. The pouch lies in ${saltRegion ? saltRegion.name : 'the low regions'}; throw salt (t with the pouch worn) twice, or wound it past breaking, and it flees. You need not kill it." Route: ${routeNames}.`;
  }

  const player = {
    region: trailhead.id,
    x: Math.floor(W / 2),
    y: Math.floor(H / 2),
    hp: 30, maxHp: 30,
    stamina: 10, cold: 0,
    gear: { chalk: 'carried' },
    pack: { ration: 2, tonic: 0, flask: 1, stone: 3, piton: 2, coin: 8 },
    carryingRelic: false,
  };
  trailhead.visited = true;

  const state = {
    seed, rng, regions, quest, player,
    clue: { found: false, text: clueText, region: clueRegion.id, pos: cluePos },
    turn: 0, screen: 'title', // title | play | help | pack | dead | won
    log: [],
    banner: null,
    stats: {
      strikes: 0, shoves: 0, pins: 0, bribes: 0, throws: 0, flees: 0,
      waits: 0, kills: 0, redSteps: 0, gearSwaps: 0, regionsSeen: 1,
    },
    deathCause: null,
    objectiveAnnounced: false,
  };
  log(state, `Seed ${seed}. Quest: ${quest.title}. ${quest.verb}`, 'head');
  log(state, 'A hermit (?) one region out knows something true. Find them.', 'clue');
  for (const region of regions) {
    for (const e of region.enemies) {
      chooseIntent(e, player, rng, 99);
    }
  }
  return state;
}

export function log(state, text, kind = '') {
  state.log.push({ text, kind, turn: state.turn });
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
}

export function currentRegion(state) {
  return state.regions[state.player.region];
}

// Deterministic fingerprint of the generated pass (play-tests + ?seed proof).
export function passFingerprint(state) {
  const parts = [state.seed, state.quest.kind];
  for (const r of state.regions) {
    parts.push(r.kind, r.name, Object.values(r.links).sort().join('-'));
    parts.push(r.grid.map((row) => row.join('')).join('/'));
    parts.push(r.items.map((i) => `${i.kind}:${i.id || ''}@${i.x},${i.y}`).sort().join(';'));
    parts.push(r.enemies.map((e) => `${e.type}@${e.x},${e.y}`).sort().join(';'));
  }
  let h = 2166136261 >>> 0;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h.toString(16).padStart(8, '0');
}
