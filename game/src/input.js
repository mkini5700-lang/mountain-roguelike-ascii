// Keyboard only, desktop-first: arrows/WASD/vi-keys (hjkl + yubn diagonals),
// one key per priced answer (f strike, v shove, g pin, b bribe, t throw),
// pack and help as overlays. Every key that spends a turn goes through
// applyAction; pack management is free, because the decision is what to
// wear into the next region, not how fast you can dress.

import { applyAction } from './turn.js';
import { toggleGear, GEAR } from './gear.js';
import { log } from './state.js';

const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: null, n: [1, 1], // b is bribe; southwest is 'z' below
  z: [-1, 1],
};

export function handleKey(state, key, hooks) {
  if (state.screen === 'title') {
    if (key === 'Enter' || key === ' ') state.screen = 'play';
    return true;
  }
  if (state.screen === 'dead' || state.screen === 'won') {
    if (key === 'R') hooks.restart(null);
    else if (key === 'Enter') hooks.restart(state.seed);
    return true;
  }
  if (state.screen === 'help') {
    if (key === '?' || key === 'Escape' || key === 'Enter') state.screen = 'play';
    return true;
  }
  if (state.screen === 'pack') {
    if (key === 'Escape' || key === 'i' || key === 'Enter') {
      state.screen = 'play';
      return true;
    }
    const idx = Number(key) - 1;
    const ids = Object.keys(GEAR);
    if (idx >= 0 && idx < ids.length && ids[idx] in state.player.gear) {
      const msg = toggleGear(state.player, ids[idx]);
      if (msg) {
        state.stats.gearSwaps++;
        log(state, msg, 'gear');
      }
    }
    return true;
  }
  // play screen
  if (key === '?') { state.screen = 'help'; return true; }
  if (key === 'i') { state.screen = 'pack'; return true; }
  if (key === 'R') { hooks.restart(null); return true; }
  if (MOVES[key]) {
    const [dx, dy] = MOVES[key];
    applyAction(state, { type: 'move', dx, dy });
    return true;
  }
  switch (key) {
    case '.': applyAction(state, { type: 'wait' }); break;
    case 'f': applyAction(state, { type: 'strike' }); break;
    case 'v': applyAction(state, { type: 'shove' }); break;
    case 'g': applyAction(state, { type: 'pin' }); break;
    case 'b': applyAction(state, { type: 'bribe' }); break;
    case 't': applyAction(state, { type: 'throw' }); break;
    case 'T': applyAction(state, { type: 'throw', kind: 'salt' }); break;
    case 'e': applyAction(state, { type: 'eat' }); break;
    case 'q': applyAction(state, { type: 'tonic' }); break;
    case 'r': applyAction(state, { type: 'ring' }); break;
    default: return false;
  }
  return true;
}
