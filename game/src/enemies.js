// Enemies telegraph. Every foe shows its next intent — LUNGE, SHOT, SLAM,
// STEAL, CALL — and the tiles that intent threatens glow red, one full turn
// before it lands. The tactical choice is never "do I fight?"; it is which
// price you pay to not be standing there, or to make the intent irrelevant.

export const ENEMY_TYPES = {
  wolf: {
    name: 'Pass Wolf', glyph: 'w', hp: 7, dmg: 2, speed: 1, aggro: 5,
    bribe: null, loot: 'ration', pack: true,
    desc: 'Circles, then lunges in a straight line. Shove it into water.',
    intents: [['stalk', 3], ['lunge', 4], ['bite', 3]],
  },
  crow: {
    name: 'Scree Crow', glyph: 'c', hp: 4, dmg: 2, speed: 1, aggro: 8,
    bribe: null, loot: 'stone', flies: true,
    desc: 'Drops stones along a telegraphed line. Wind ruins its aim; trees block it.',
    intents: [['circle', 2], ['shot', 5], ['circle', 2]],
  },
  bandit: {
    name: 'Toll Bandit', glyph: 'b', hp: 9, dmg: 2, speed: 1, aggro: 5,
    bribe: 'coin', loot: 'coin',
    desc: 'Wants 6 coins or a ration, not your life. Pay, fight, or shove him off his bridge.',
    intents: [['demand', 2], ['strike', 4], ['strike', 3], ['flee', 1]],
  },
  marmot: {
    name: 'Thief Marmot', glyph: 'm', hp: 3, dmg: 0, speed: 2, aggro: 7,
    bribe: 'ration', loot: 'coin',
    desc: 'Steals a ration or coins and bolts for its burrow. Pin it, feed it, or chase it.',
    intents: [['steal', 5], ['flee', 3]],
  },
  serpent: {
    name: 'Snow Serpent', glyph: 's', hp: 8, dmg: 3, speed: 1, aggro: 4,
    bribe: null, loot: 'tonic', coldBlooded: true,
    desc: 'Coils in snow, strikes two tiles. Salt blinds it; fire ends the argument.',
    intents: [['coil', 3], ['strike2', 4], ['bite', 2]],
  },
  wraith: {
    name: 'Rock Wraith', glyph: 'r', hp: 9, dmg: 2, speed: 1, aggro: 5,
    bribe: null, loot: 'flask', ghost: true,
    desc: 'Drifts through rock and curses the cold into you. A bell keeps it honest.',
    intents: [['drift', 3], ['curse', 4], ['touch', 3]],
  },
  yeti: {
    name: 'Old Yeti', glyph: 'Y', hp: 16, dmg: 4, speed: 1, aggro: 4,
    bribe: 'ration', loot: 'tonic',
    desc: 'Telegraphs a 3x3 SLAM. Slow, huge, and bribeable with food — barely.',
    intents: [['stomp', 2], ['slam', 4], ['strike', 3]],
  },
  beast: {
    name: 'The Great Beast', glyph: 'B', hp: 26, dmg: 5, speed: 1, aggro: 8,
    bribe: null, loot: null, boss: true,
    desc: 'The quest made flesh. Wound it, burn it or salt it until it breaks and runs.',
    intents: [['stalk', 2], ['lunge', 3], ['slam', 3], ['roar', 2]],
  },
};

export const INTENT_LABEL = {
  stalk: 'STALK — closing in',
  lunge: 'LUNGE — charges in a line',
  bite: 'BITE — adjacent strike',
  circle: 'CIRCLE — lining up a shot',
  shot: 'SHOT — stone falls on the red line',
  demand: 'DEMAND — pay the toll or else',
  strike: 'STRIKE — adjacent hit',
  flee: 'FLEE — making for safety',
  steal: 'STEAL — grabs food or coins, then bolts',
  coil: 'COIL — winding up',
  strike2: 'STRIKE — reaches 2 tiles',
  drift: 'DRIFT — through the rock',
  curse: 'CURSE — cold +3 if within 2',
  touch: 'TOUCH — adjacent, drains stamina',
  stomp: 'STOMP — closing in',
  slam: 'SLAM — 3x3 around the marked tile',
  roar: 'ROAR — calls wolves / shakes snow loose',
};

let nextId = 1;
export function makeEnemy(type, x, y, rng, scale = 0) {
  const t = ENEMY_TYPES[type];
  return {
    id: nextId++, type, name: t.name, glyph: t.glyph,
    x, y, hp: t.hp + scale, maxHp: t.hp + scale,
    intent: null, intentTile: null, rooted: 0, blind: 0,
    awake: false, fled: false, carrying: null, fear: 0,
  };
}

// Pick the next telegraphed intent from where the enemy stands relative to
// the player. Adjacent foes bite; distant wolves lunge; crows need a line.
export function chooseIntent(enemy, player, rng, dist) {
  const t = ENEMY_TYPES[enemy.type];
  if (enemy.rooted > 0) {
    enemy.intent = 'rooted';
    enemy.intentTile = null;
    return;
  }
  if (enemy.fear > 0) {
    enemy.intent = 'flee';
    enemy.intentTile = null;
    return;
  }
  let pool = t.intents;
  if (dist > 1) pool = pool.filter(([k]) => !['bite', 'strike', 'touch', 'steal'].includes(k));
  if (dist <= 1) pool = pool.filter(([k]) => !['lunge', 'shot', 'stalk', 'circle', 'drift', 'stomp'].includes(k));
  if (enemy.type === 'marmot' && enemy.carrying) pool = [['flee', 1]];
  if (enemy.type === 'bandit' && enemy.hp <= 3) pool = [['flee', 3], ['strike', 2]];
  if (!pool.length) pool = t.intents;
  enemy.intent = rng.weighted(pool);
  // Area intents mark the tile they will hit: where you stand NOW. Move.
  enemy.intentTile = (enemy.intent === 'slam' || enemy.intent === 'shot')
    ? { x: player.x, y: player.y }
    : null;
}

export function intentDamage(enemy) {
  const t = ENEMY_TYPES[enemy.type];
  switch (enemy.intent) {
    case 'lunge': return t.dmg + 1;
    case 'slam': return t.dmg + 1;
    case 'shot': return t.dmg;
    case 'curse': return 0; // cold, not HP
    case 'steal': case 'demand': case 'flee': case 'rooted': return 0;
    case 'stalk': case 'circle': case 'coil': case 'drift': case 'stomp': case 'roar': return 0;
    default: return t.dmg;
  }
}
