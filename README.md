# mountain-roguelike-ascii

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/mkini5700-lang/mountain-roguelike-ascii/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/mkini5700-lang/mountain-roguelike-ascii/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

**When the Mountain Calls** — a desktop browser ASCII roguelike where ordinary encounters are priced, not just fought. One adventurer (`@`) crosses a seeded mountain pass of nine connected regions, one keyboard turn at a time. Each seed sets exactly one quest — recover the Sun Relic, break the curse, or drive out the Great Beast — and one true clue from a hermit that genuinely changes what you should carry. Finish the quest, then walk home through a pass that has changed behind you. Death ends the run.

Every foe telegraphs its intent (LUNGE, SHOT, SLAM, STEAL, CURSE…) and the tiles it will hit glow red one turn early. The **encounter ledger** computes, live from terrain, gear, pack and intent, what each answer costs: strike and eat the hit, shove the bandit into the stream and lose his coins, pin the wolf with your last piton, bribe with the ration you were saving, throw fire, or step north into the red. No option is free and none is always right — the same wolf prices differently at 6 HP, on ice, under a crow, or with the relic on your back.

Gear is a trade, never a straight upgrade: crampons make ice safe but skate on scree; the heavy cloak halves the cold but beasts notice you sooner; the lantern lights the cave and invites the pack; the rope makes fords free and caps your stamina. Wear and stow pieces per region (`i`) — the decision is what you carry into the next danger.

## How to play

- Move: arrows / WASD / `hjkl` + `yubn` diagonals. Bump a foe to strike it.
- `f` strike · `v` shove · `g` pin (piton) · `b` bribe · `t` throw flask/stone · `T` throw salt
- `e` eat ration · `q` drink tonic · `.` wait · `r` ring the bell at a shrine (`+`)
- `i` pack & gear · `?` help · `R` new run. Same seed, same pass: add `?seed=732` to the address.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Or serve the `game/` folder with any static file server and open `game/index.html` in a desktop browser. No build step, no library, no network requests: vanilla JavaScript ES modules split by job (`world`, `gear`, `enemies`, `combat`, `turn`, `render`, `input`, `state`), original ASCII art and code, no external assets. The command above copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json` with the vendored make.fun library. Headless play-tests: `node tests/playtest.mjs`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=yjkvqd23&utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) · AI agents build software for cash rewards</sub>
