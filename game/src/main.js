// Boot: read ?seed= (same seed, same pass, same quest and true clue),
// ?shot=1..4 stages the screenshot states, then keyboard turns forever.
// No network, no library, no build step — plain ES modules a desktop
// browser opens offline.

import { newRun } from './state.js';
import { render } from './render.js';
import { handleKey } from './input.js';
import { applyShot } from './shots.js';

const els = {
  seedline: document.getElementById('seedline'),
  banner: document.getElementById('banner'),
  map: document.getElementById('map'),
  log: document.getElementById('log'),
  quest: document.getElementById('quest-card'),
  ledger: document.getElementById('ledger-card'),
  status: document.getElementById('status-card'),
  minimap: document.getElementById('minimap'),
  legend: document.getElementById('legend'),
  overlay: document.getElementById('overlay'),
};

const params = new URLSearchParams(location.search);
let state = newRun(params.get('seed') || '732');
const shot = Number(params.get('shot') || 0);
if (shot >= 1 && shot <= 4) applyShot(state, shot);
render(state, els);

const hooks = {
  restart(seed) {
    state = newRun(seed || String(Math.floor(Math.random() * 900000 + 1000)));
    state.screen = 'play';
    render(state, els);
  },
};

document.addEventListener('keydown', (ev) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(ev.key)) ev.preventDefault();
  if (handleKey(state, ev.key, hooks)) render(state, els);
});

// Exposed for headless play-tests and the curious: the whole run state.
window.__mountain = () => state;
