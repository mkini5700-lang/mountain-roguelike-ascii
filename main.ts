// When the Mountain Calls — an ASCII roguelike of priced choices, handed
// in for make.fun (Node 22, standard library only).
//
// One adventurer (@) crosses a seeded mountain pass of nine connected
// regions, one keyboard turn at a time. Each seed sets exactly one quest
// (recover the Sun Relic, break the curse, or drive out the Great Beast),
// one true clue from a hermit, and gear that trades one danger for another:
// crampons against ice but skating on scree, a cloak against cold that
// beasts notice sooner, a lantern that lights the cave and invites the
// pack. Every foe telegraphs its intent, red tiles show where it lands,
// and the encounter ledger prices each answer — strike, shove, pin, bribe,
// throw, step — in HP, stamina, pitons and lost loot before you pay it.
// Finish the quest and the pass has changed on the way home: planks gone,
// rubble fallen, a new pack hunting. Death ends the run.
//
// The game is the game/ folder beside this file: static files a desktop
// browser opens offline (game/index.html plus ES modules split by job —
// world, gear, enemies, combat, turn, render, input, state — no library,
// no network, original ASCII art). This program is only the courier: it
// copies game/ and screenshots/ to /output and writes /output/dossier.json
// with the vendored make.fun library in vendor/makefun-game.ts, unchanged,
// so the gate rebuilding the dossier gets byte-identical output.
//
// Outside the grader:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// To play: serve game/ with any static server and open index.html; add
// ?seed=<number> for a reproducible pass, ?shot=1..4 for the staged
// screenshot states. Headless play-tests: node tests/playtest.mjs.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Preflight in plain sentences: a mislaid entry should fail here, with the
// fix named, not deep inside the copy. The dossier gate refuses the same
// shapes (3-4 screenshots, each at most 256 KiB, plain names), so checking
// them up front keeps local runs and the gate in agreement.
function preflight(): string[] {
  const problems: string[] = [];
  if (!existsSync(join(here, 'game', 'index.html'))) {
    problems.push('game/index.html is missing; the game must live in game/ with index.html at its root.');
  }
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing; it must hold 3 or 4 PNG screenshots, the first by name the cover.');
    return problems;
  }
  const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`screenshots/ holds ${shots.length} images; the gate takes 3 or 4.`);
  }
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(`screenshots/${name}: names are letters, digits and . _ -, not starting with . or -.`);
    }
    const bytes = lstatSync(join(shotsDir, name)).size;
    if (bytes > 262144) {
      problems.push(`screenshots/${name} is ${bytes} bytes; the cap is 262144 (256 KiB).`);
    }
  }
  return problems;
}

const problems = preflight();
if (problems.length > 0) {
  for (const problem of problems) console.error(`main.ts: ${problem}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps, mirrored so a local run refuses what the gate refuses.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function treeTotals(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile()) {
        files += 1;
        bytes += lstatSync(path).size;
      }
    }
  }
  return { files, bytes };
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const game = treeTotals(join(out, 'game'));
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
  const shotList = shots
    .map((name) => `${name} (${lstatSync(join(out, 'screenshots', name)).size} bytes)`)
    .join(', ');
  console.log(
    `When the Mountain Calls handed in: game/ ${game.files} files (${game.bytes} bytes), ` +
    `screenshots/ ${shots.length} files [${shotList}], cover ${shots[0] ?? 'none'}, ` +
    `dossier.json ${Buffer.byteLength(dossier)} bytes written to ${out}.`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: buildDossier refuses this entry: ${err.message}`);
  process.exitCode = 1;
}
