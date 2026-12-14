// The pass: nine connected regions on a 3x3 graph — never a straight line.
// A seeded spanning tree plus two shortcut edges means every seed has a
// branch, a loop, and a different best way home. Each region is one screen
// of ASCII terrain with its own hazard that a piece of gear prices.

import { makeEnemy } from './enemies.js';

export const W = 36;
export const H = 19;

export const TERRAIN = {
  '.': { name: 'trail', walk: true, color: '#c9b18c', desc: 'packed trail, safe footing' },
  ',': { name: 'grass', walk: true, color: '#7fae5a', desc: 'alpine grass' },
  'T': { name: 'pine', walk: false, color: '#3f9e57', desc: 'pine: blocks crow shots and sight' },
  '#': { name: 'rock', walk: false, color: '#9aa3ad', desc: 'bare rock wall' },
  '^': { name: 'crag', walk: true, color: '#e8c476', desc: 'high ground: +1 strike, -1 taken, costs stamina' },
  '~': { name: 'stream', walk: true, color: '#4db8e8', desc: 'icy stream: +cold, shoved foes drown' },
  '=': { name: 'bridge', walk: true, color: '#d99a4e', desc: 'plank bridge: narrow, shoves are lethal here' },
  '*': { name: 'snow', walk: true, color: '#f4f8ff', desc: 'deep snow: +stamina, +cold without snowshoes' },
  ':': { name: 'scree', walk: true, color: '#b08968', desc: 'loose scree: crampons skate, shoves slide further' },
  'i': { name: 'ice', walk: true, color: '#aee9ff', desc: 'ice sheet: slip without crampons, slide when shoved' },
  '+': { name: 'shrine', walk: true, color: '#ffd94d', desc: 'old shrine: rest here, ring the bell here' },
  '%': { name: 'rubble', walk: false, color: '#8d7d6b', desc: 'avalanche rubble: the pass, changed' },
  '>': { name: 'gate', walk: true, color: '#ff9d5c', desc: 'gate to the next region' },
  '<': { name: 'trailhead', walk: true, color: '#8dff9a', desc: 'the way home. Reach it with the quest done.' },
  'o': { name: 'burrow', walk: true, color: '#c98a5a', desc: 'marmot burrow' },
};

const REGION_KINDS = [
  { kind: 'trailhead', names: ['Trailhead Pines', 'The First Pines'], base: ',', hazard: 'none — learn the prices here', foes: [] },
  { kind: 'pinewood', names: ['Pinewood Hollow', 'The Listening Pines'], base: ',', hazard: 'crows shoot down the clearings; pines block them', foes: ['crow', 'marmot'] },
  { kind: 'ford', names: ['The Toll Ford', 'Knee-Deep Crossing'], base: ',', hazard: 'icy stream; a bandit holds the bridge', foes: ['bandit', 'marmot'] },
  { kind: 'scree', names: ['Howling Scree', 'The Loose Slope'], base: ':', hazard: 'scree slides; wolves lunge along it', foes: ['wolf', 'crow'] },
  { kind: 'icefall', names: ['The Icefall', 'Glass Stair'], base: 'i', hazard: 'ice slips you without crampons; serpents coil', foes: ['serpent', 'crow'] },
  { kind: 'cave', names: ['Hollow Cave', 'The Mountain\'s Mouth'], base: '.', hazard: 'dark without a lantern; wraiths drift', foes: ['wraith', 'marmot'] },
  { kind: 'wolfden', names: ['Wolfden Shoulder', 'The Pack\'s Table'], base: '*', hazard: 'the pack hunts lantern-light', foes: ['wolf', 'wolf'] },
  { kind: 'shrine', names: ['Shrine Heights', 'The Bell Terrace'], base: '*', hazard: 'wraiths guard the shrine; cold bites', foes: ['wraith', 'yeti'] },
  { kind: 'summit', names: ['The Summit Pass', 'Where the Mountain Calls'], base: '*', hazard: 'blizzard cold; whatever the quest names lives here', foes: ['serpent'] },
];

const DIRS = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };
export const OPPOSITE = { N: 'S', S: 'N', W: 'E', E: 'W' };

function blob(grid, rng, glyph, count, size) {
  for (let n = 0; n < count; n++) {
    let x = rng.range(2, W - 3);
    let y = rng.range(2, H - 3);
    for (let s = 0; s < size; s++) {
      if (x > 0 && x < W - 1 && y > 0 && y < H - 1) grid[y][x] = glyph;
      x += rng.range(-1, 1);
      y += rng.range(-1, 1);
      x = Math.max(1, Math.min(W - 2, x));
      y = Math.max(1, Math.min(H - 2, y));
    }
  }
}

function carvePath(grid, rng, x0, y0, x1, y1) {
  // A drunkard's corridor: guarantees gates and features connect, and the
  // trail itself reads as a route the eye can follow at a glance.
  let x = x0;
  let y = y0;
  let guard = 0;
  while ((x !== x1 || y !== y1) && guard++ < 400) {
    if (TERRAIN[grid[y][x]] && !TERRAIN[grid[y][x]].walk) grid[y][x] = '.';
    if (grid[y][x] === '~') grid[y][x] = '=';
    if (rng.chance(0.65)) {
      if (x !== x1) x += Math.sign(x1 - x);
      else if (y !== y1) y += Math.sign(y1 - y);
    } else if (y !== y1) y += Math.sign(y1 - y);
    else if (x !== x1) x += Math.sign(x1 - x);
    x = Math.max(1, Math.min(W - 2, x));
    y = Math.max(1, Math.min(H - 2, y));
  }
  if (TERRAIN[grid[y][x]] && !TERRAIN[grid[y][x]].walk) grid[y][x] = '.';
}

function genTerrain(kindDef, rng) {
  const grid = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      row.push(x === 0 || y === 0 || x === W - 1 || y === H - 1 ? '#' : kindDef.base);
    }
    grid.push(row);
  }
  switch (kindDef.kind) {
    case 'trailhead':
      blob(grid, rng, 'T', 7, 9); blob(grid, rng, '#', 3, 6); blob(grid, rng, '^', 2, 4);
      break;
    case 'pinewood':
      blob(grid, rng, 'T', 13, 12); blob(grid, rng, '#', 3, 7); blob(grid, rng, ',', 4, 8);
      break;
    case 'ford': {
      blob(grid, rng, 'T', 11, 11); blob(grid, rng, '#', 4, 7); blob(grid, rng, ':', 3, 8); blob(grid, rng, '^', 2, 5);
      const riverX = rng.range(14, 21);
      for (let y = 1; y < H - 1; y++) {
        grid[y][riverX] = '~';
        grid[y][riverX + 1] = '~';
        if (rng.chance(0.3)) grid[y][riverX - 1] = '~';
      }
      const bridgeY = rng.range(5, H - 6);
      for (let x = riverX - 1; x <= riverX + 2; x++) grid[bridgeY][x] = '=';
      break;
    }
    case 'scree':
      blob(grid, rng, '#', 6, 9); blob(grid, rng, '^', 5, 6); blob(grid, rng, 'T', 3, 6);
      blob(grid, rng, ':', 6, 14);
      break;
    case 'icefall':
      blob(grid, rng, '#', 5, 8); blob(grid, rng, '*', 6, 12); blob(grid, rng, '^', 3, 5);
      blob(grid, rng, 'i', 7, 14);
      break;
    case 'cave':
      blob(grid, rng, '#', 14, 13); blob(grid, rng, '^', 2, 4);
      break;
    case 'wolfden':
      blob(grid, rng, 'T', 7, 10); blob(grid, rng, '#', 4, 7); blob(grid, rng, ':', 3, 8);
      break;
    case 'shrine':
      blob(grid, rng, '#', 5, 8); blob(grid, rng, '^', 4, 6); blob(grid, rng, 'T', 3, 6);
      break;
    case 'summit':
      blob(grid, rng, '#', 6, 9); blob(grid, rng, 'i', 4, 10); blob(grid, rng, '^', 4, 6);
      break;
    default:
      break;
  }
  return grid;
}

export function tileAt(region, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return '#';
  return region.grid[y][x];
}
export function walkable(region, x, y) {
  const t = TERRAIN[tileAt(region, x, y)];
  return !!t && t.walk;
}

function freeTile(region, rng, near = null, minDist = 0) {
  for (let tries = 0; tries < 300; tries++) {
    const x = rng.range(2, W - 3);
    const y = rng.range(2, H - 3);
    if (!walkable(region, x, y)) continue;
    if (region.items.some((i) => i.x === x && i.y === y)) continue;
    if (region.enemies.some((e) => e.x === x && e.y === y)) continue;
    if (near && Math.abs(x - near.x) + Math.abs(y - near.y) < minDist) continue;
    return { x, y };
  }
  return { x: Math.floor(W / 2), y: Math.floor(H / 2) };
}

export function buildPass(rng) {
  // Place kinds on the 3x3: trailhead bottom-left, summit top-right, the
  // other seven shuffled by seed. Graph: spanning tree + 2 shortcut edges.
  const cells = [];
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) cells.push({ gx, gy });
  const middle = rng.shuffle(REGION_KINDS.slice(1, 8));
  const kindAt = new Map();
  kindAt.set('0,2', REGION_KINDS[0]);
  kindAt.set('2,0', REGION_KINDS[8]);
  const restCells = cells.filter((c) => !(c.gx === 0 && c.gy === 2) && !(c.gx === 2 && c.gy === 0));
  restCells.forEach((c, i) => kindAt.set(`${c.gx},${c.gy}`, middle[i]));

  const regions = cells.map((c, id) => {
    const def = kindAt.get(`${c.gx},${c.gy}`);
    return {
      id, kind: def.kind, name: rng.pick(def.names), hazard: def.hazard,
      gx: c.gx, gy: c.gy, grid: genTerrain(def, rng),
      gates: {}, enemies: [], items: [], visited: false,
      changed: false, changeKind: null, weather: 'clear',
      foesDef: def.foes,
    };
  });
  const byCell = (gx, gy) => regions.find((r) => r.gx === gx && r.gy === gy);
  const edges = [];
  for (const r of regions) {
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const n = byCell(r.gx + dx, r.gy + dy);
      if (n && r.id < n.id) edges.push([r.id, n.id, dir]);
    }
  }
  // Random spanning tree (Prim) so all nine connect, then shortcuts.
  const inTree = new Set([regions.find((r) => r.kind === 'trailhead').id]);
  const chosen = [];
  while (inTree.size < 9) {
    const frontier = edges.filter(([a, b]) => inTree.has(a) !== inTree.has(b));
    const e = rng.pick(frontier);
    chosen.push(e);
    inTree.add(e[0]);
    inTree.add(e[1]);
  }
  const extra = rng.shuffle(edges.filter((e) => !chosen.includes(e))).slice(0, 2);
  const links = [...chosen, ...extra];
  for (const [a, b, dir] of links) {
    regions[a].links = regions[a].links || {};
    regions[b].links = regions[b].links || {};
    regions[a].links[dir] = b;
    regions[b].links[OPPOSITE[dir]] = a;
  }
  for (const r of regions) r.links = r.links || {};

  // Gates on the shared edges, corridors carved gate-to-gate via the centre.
  for (const r of regions) {
    const cx = Math.floor(W / 2);
    const cy = Math.floor(H / 2);
    if (!walkable(r, cx, cy)) r.grid[cy][cx] = '.';
    for (const [dir, nid] of Object.entries(r.links)) {
      let gx;
      let gy;
      if (dir === 'N') { gx = rng.range(8, W - 9); gy = 0; }
      if (dir === 'S') { gx = rng.range(8, W - 9); gy = H - 1; }
      if (dir === 'W') { gx = 0; gy = rng.range(4, H - 5); }
      if (dir === 'E') { gx = W - 1; gy = rng.range(4, H - 5); }
      r.gates[dir] = { x: gx, y: gy, to: nid };
      r.grid[gy][gx] = '>';
      const ix = dir === 'W' ? 1 : dir === 'E' ? W - 2 : gx;
      const iy = dir === 'N' ? 1 : dir === 'S' ? H - 2 : gy;
      carvePath(r.grid, rng, ix, iy, cx, cy);
    }
    if (r.kind === 'trailhead') {
      r.homeGate = { x: 0, y: Math.floor(H / 2) };
      r.grid[r.homeGate.y][0] = '<';
      carvePath(r.grid, rng, 1, r.homeGate.y, cx, cy);
    }
    if (r.kind === 'shrine' || r.kind === 'summit') {
      const s = freeTile(r, rng);
      r.shrine = s;
      r.grid[s.y][s.x] = '+';
      carvePath(r.grid, rng, s.x, s.y, cx, cy);
    }
    if (r.kind === 'pinewood' || r.kind === 'wolfden') {
      const b = freeTile(r, rng);
      r.grid[b.y][b.x] = 'o';
    }
  }

  // Distances from the trailhead drive quest placement and enemy scaling.
  const start = regions.find((r) => r.kind === 'trailhead');
  const dist = { [start.id]: 0 };
  const queue = [start.id];
  while (queue.length) {
    const id = queue.shift();
    for (const nid of Object.values(regions[id].links)) {
      if (!(nid in dist)) {
        dist[nid] = dist[id] + 1;
        queue.push(nid);
      }
    }
  }
  for (const r of regions) r.dist = dist[r.id];

  // Enemies, scaled a little with distance. The summit keeps its guardians;
  // the quest may add the Beast there (state.js decides).
  for (const r of regions) {
    for (const type of r.foesDef) {
      const p = freeTile(r, rng, { x: Math.floor(W / 2), y: Math.floor(H / 2) }, 4);
      r.enemies.push(makeEnemy(type, p.x, p.y, rng, Math.max(0, r.dist - 2)));
    }
    delete r.foesDef;
  }
  return regions;
}

export function regionOfKind(regions, kind) {
  return regions.find((r) => r.kind === kind);
}

// BFS over the region graph: the route home, and proof the nine connect.
export function routeBetween(regions, fromId, toId) {
  const prev = { [fromId]: null };
  const queue = [fromId];
  while (queue.length) {
    const id = queue.shift();
    if (id === toId) break;
    for (const nid of Object.values(regions[id].links)) {
      if (!(nid in prev)) {
        prev[nid] = id;
        queue.push(nid);
      }
    }
  }
  if (!(toId in prev)) return null;
  const route = [];
  let cur = toId;
  while (cur !== null && cur !== undefined) {
    route.unshift(cur);
    cur = prev[cur];
  }
  return route;
}

// Tile BFS inside one region (bot + flee pricing + connectivity checks).
export function tilePath(region, sx, sy, tx, ty, blocked = new Set()) {
  const key = (x, y) => `${x},${y}`;
  const prev = new Map([[key(sx, sy), null]]);
  const queue = [[sx, sy]];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === tx && y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (prev.has(key(nx, ny))) continue;
      if (!walkable(region, nx, ny) && !(nx === tx && ny === ty)) continue;
      if (blocked.has(key(nx, ny)) && !(nx === tx && ny === ty)) continue;
      prev.set(key(nx, ny), [x, y]);
      queue.push([nx, ny]);
    }
  }
  if (!prev.has(key(tx, ty))) return null;
  const path = [];
  let cur = [tx, ty];
  while (cur) {
    path.unshift(cur);
    cur = prev.get(key(cur[0], cur[1]));
  }
  return path;
}
