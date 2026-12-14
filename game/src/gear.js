// Gear is the decision layer. Every piece is a trade, never a straight
// upgrade: wearing it opens one danger and prices another. Gear is toggled
// worn/carried in the pack (i), so the choice is made per region, per fight —
// crampons before the icefall, off again on the scree where they skate.

export const GEAR = {
  crampons: {
    name: 'Crampons', glyph: 'c', slot: 'feet',
    plus: 'ice never slips you; +1 strike on ice & snow',
    minus: 'on scree and bare rock they skate: +1 stamina per step',
    gate: 'the Icefall',
  },
  snowshoes: {
    name: 'Snowshoes', glyph: 'n', slot: 'feet',
    plus: 'deep snow costs no extra stamina; cold rises slower in snow',
    minus: 'clumsy in a fight: shoves cost +1 stamina, streams soak them (+cold)',
    gate: 'the Summit snows',
  },
  cloak: {
    name: 'Heavy Cloak', glyph: 'k', slot: 'body',
    plus: 'cold rises at half rate; blizzards cannot freeze you outright',
    minus: 'a big, slow silhouette: beasts notice you 2 tiles sooner',
    gate: 'the high cold',
  },
  lantern: {
    name: 'Storm Lantern', glyph: 'L', slot: 'hand',
    plus: 'see the whole cave; enemy intents read from any distance',
    minus: 'the light is a promise: wolves and the Beast hunt it (+aggro)',
    gate: 'the Hollow Cave',
  },
  rope: {
    name: 'Climbing Rope', glyph: 'r', slot: 'pack',
    plus: 'fords and broken bridges are safe; fleeing always works',
    minus: 'heavy coil: max stamina -2 while worn on the shoulder',
    gate: 'the Ford & the broken span',
  },
  axe: {
    name: 'Ice Axe', glyph: 'a', slot: 'hand',
    plus: '+2 strike damage; shoves into rock crack for +3',
    minus: 'both hands busy: no lantern, and bribes look like threats',
    gate: 'anything with a skull',
  },
  bell: {
    name: 'Shrine Bell', glyph: 'B', slot: 'pack',
    plus: 'wraiths will not cross its sound; rings a curse loose',
    minus: 'it chimes when you run: bandits and marmots hear you coming',
    gate: 'the curse & the wraiths',
  },
  salt: {
    name: 'Salt Pouch', glyph: 's', slot: 'pack',
    plus: 'serpents and the Beast hate it; a thrown handful blinds',
    minus: 'useless weight against anything with boots or wings',
    gate: 'the Beast & the serpents',
  },
  chalk: {
    name: 'Chalk & Pitons', glyph: 'p', slot: 'pack',
    plus: 'pin an enemy in place, cancelling its telegraphed intent',
    minus: 'every pin spends a piton you may want on the way home',
    gate: 'the lunge you cannot dodge',
  },
};

// Consumables: also priced. A ration is food, a bribe, and a marmot decoy.
export const CONSUMABLES = {
  ration: { name: 'Ration', glyph: '%', use: 'eat: +6 HP, +4 stamina. Or bribe with it.' },
  tonic: { name: 'Fir Tonic', glyph: '!', use: 'drink: +10 HP, but -3 stamina (it burns going down).' },
  flask: { name: 'Fire Flask', glyph: 'F', use: 'throw (t): fire 3x3, melts ice, beasts fear it.' },
  stone: { name: 'Throwing Stone', glyph: '*', use: 'throw (t): 3 damage at range 4, knocks crows down.' },
  piton: { name: 'Piton', glyph: 'p', use: 'pin (g): root an adjacent enemy, cancel its intent.' },
  coin: { name: 'Coin', glyph: '$', use: 'bribe (b): bandits take coins. Wolves do not.' },
};

export function wornGear(player) {
  return Object.keys(player.gear).filter((id) => player.gear[id] === 'worn');
}
export function hasGear(player, id) {
  return id in player.gear;
}
export function wearing(player, id) {
  return player.gear[id] === 'worn';
}

// Two pieces fight over the same hands/feet: wearing one unwears the other,
// which is itself a decision the ledger can price.
export function toggleGear(player, id) {
  if (!(id in player.gear)) return null;
  if (player.gear[id] === 'worn') {
    player.gear[id] = 'carried';
    return `${GEAR[id].name} stowed.`;
  }
  const slot = GEAR[id].slot;
  let swapped = null;
  if (slot === 'feet' || slot === 'hand') {
    for (const other of Object.keys(player.gear)) {
      if (other !== id && player.gear[other] === 'worn' && GEAR[other].slot === slot) {
        player.gear[other] = 'carried';
        swapped = GEAR[other].name;
      }
    }
  }
  player.gear[id] = 'worn';
  return swapped
    ? `${GEAR[id].name} worn; ${swapped} stowed (same ${slot}).`
    : `${GEAR[id].name} worn. ${GEAR[id].plus}; but ${GEAR[id].minus}.`;
}

export function maxStamina(player) {
  return wearing(player, 'rope') ? 8 : 10;
}
