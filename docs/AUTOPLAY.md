# Cheese Chase — Autoplay

> **Status: design only. Nothing here is built yet.**
> Based on the autoplay in `gd-math-godot` (same idea, different engine).

## 1. What it is

A **bot that plays the game by itself**, so we can:

1. **Watch** it play (demo).
2. **Test** the game without a human (find bugs, check balance).
3. Compare **Low vs High graphics**.

The bot is plain code (if/else rules). **Running it costs no AI credits.**

## 2. How you run it

One short command from the project folder:

```sh
./play e          # Easy
./play m          # Medium
./play h          # Hard
./play            # no argument = Easy
```

Add graphics and repeat count if you want:

| Command | What it does |
|---|---|
| `./play m low` | Medium, Low graphics |
| `./play m high` | Medium, High graphics |
| `./play m both` | Medium, both graphics, then compare |
| `./play m both 5` | same, 5 runs each (different seeds) |
| `./play all both` | Easy + Medium + Hard, both graphics |
| `./play m --fast` | no window (headless) |
| `./play test` | **check every obstacle and power-up** (section 8) |
| `./play test mousetrap` | check only one thing (use it to re-run a failure) |

Default when you give no graphics: `both`. Default: opens a window so you can watch.

You never type paths, ports, or browser flags. `./play` handles them.

## 3. How it works

Three parts:

| Part | What it is | Job |
|---|---|---|
| **Runner** | Node script (`scripts/autoplay.mjs`), started by `./play` | Opens the browser, starts the game, collects the result |
| **Remote control** | **CDP** (Chrome DevTools Protocol), built into Chrome and Edge | Lets the runner click, read the screen, and read logs |
| **Bot** | Code inside the game (`src/autoplay/`), only active with `?autoplay=1` | Looks at the game and presses keys |

```
./play m low
   │
   ▼
Runner starts the game server and opens Chrome (using the GPU)
   │   (via CDP)  "start game: Medium, Low graphics, autoplay on"
   ▼
Game runs. Every 0.05 s the bot:
   1. looks at what is ahead (traps, yarn, tables, cheese, power-ups)
   2. picks the safest lane
   3. presses a real key: ← → Space ↓
   4. writes what it did to the log
   │
   ▼
Game over (or time limit)
   │
   ▼
Runner reads the log and prints PASS / FAIL + a summary line
```

Rules:

- The bot presses **real keyboard keys**, exactly like a player. It never moves the mouse character directly, so input bugs are tested too.
- The bot only **reads** game state. It never changes it.
- Normal play is not affected. The bot loads only when the URL has `?autoplay=1`.

## 4. Bot strategy (simple)

| Obstacle | Bot does |
|---|---|
| `mousetrap` (instant death) | change lane (or jump) |
| `yarn`, `vacuum`, `book` | change lane or jump |
| `table`, `pencils` (overhead) | hold ↓ (slide) or change lane |
| `butter` (slip) | avoid it, plan the lane early |
| `milkBowl`, `magnet`, `rocket`, multipliers | steer into them |
| cheese | steer into it when safe |

Each tick the bot gives every lane a score (cheese is good, danger is bad) and moves to the best lane, if it has time. If every lane is blocked, it jumps or slides at the right moment.

Special cases: during **rocket flight** it follows the air cheese; with **milk shield** it ignores obstacles; during **butter slip** it cannot change lanes (only jump or slide).

Optional bot levels: `perfect`, `good`, `casual` (reaction delay and mistakes) to answer "is the game fair?" and "how long does a normal player last?".

## 5. Low vs High graphics

They run different code (`highQuality` flag):

| | High | Low |
|---|---|---|
| Shadows, SSAO | on | off |
| Particles | on | off |
| Rocket fire | particle effect | simple cone |
| Pixel ratio | 1–1.5 | 1 |

A bug can exist in one mode only, so tests run **both**. The summary shows the **FPS difference**, which proves the Graphics Quality feature helps.

Also tested: switching Low ↔ High **during a run** (`feature.txt` says it must work without restart).

## 6. What gets logged

One file per run in `autoplay-logs/`, one JSON line per event (same format as the Godot logs):

`run_started` → `decision` / `input` (what the bot chose and pressed) → `snapshot` (score, speed, FPS every second) → `hit`, `pickup`, `powerup`, `paused` → `run_finished` (`game_over`, `survived`, `stalled`, `anomaly`, `timeout`, `crashed`).

The log also records the **GPU name**, because FPS numbers only mean something for one GPU.

**Built-in bug detectors** (they would have caught bugs we found by hand):

| Detector | Catches |
|---|---|
| `tunnel` | obstacle passed the player without a collision check |
| `bigDelta` | a single frame was very long (slow GPU, tab switch) |
| `timerDrift` | power-up timer changed while paused |
| `hitWindow` | 2nd hit within 8 s not lethal, or a hit after 8 s lethal |
| `stalled` | score stopped increasing |
| `laneJitter` | bot flipping lanes too often (strategy bug) |
| `cheeseFlood` | too many cheese objects alive (lag) |

## 7. What counts as PASS

| Test | Pass when |
|---|---|
| Smoke | runs 60 s, no crash, no anomaly |
| Fairness | *perfect* bot survives 120 s on Easy and Medium (a death means an unavoidable pattern = game bug) |
| Obstacle tests | every check in section 8 passes |
| Graphics | Low and High both pass; toggle mid-run works |
| Performance | no `tunnel` / `bigDelta`; live cheese under the cap |

Reports (not pass/fail): survival time per difficulty, causes of death, FPS Low vs High.

## 8. Obstacle and power-up tests (`./play test`)

**Goal:** prove that every obstacle and power-up behaves correctly, for example: *hit a mousetrap, the game must end*.

### One command checks everything

```sh
./play test                # runs ALL checks below, prints one table
./play test mousetrap      # only one (optional: re-run a single failure)
./play test traps          # a group: traps | overhead | powerups | hitrules
```

You do **not** type one command per obstacle. `./play test` runs the whole list and prints a table at the end.

### How one check works

```
1. Game starts with random spawning OFF.
2. The test places exactly ONE obstacle in the mouse's lane, ~15 units ahead.
3. The bot does the planned action (hit it / jump / slide / change lane).
4. The test compares the result with the expected result.
5. PASS or FAIL (with what it saw).
```

This needs a small **test hook** in the game (place obstacle X in lane Y at distance Z). It exists only in test mode (`?autoplay=1&test=...`) and does not affect normal play.

### The checks

Expected results come from reading the code and the design doc. The test confirms them. If a check FAILS, either the game has a bug or the expectation is wrong; both are worth knowing.

**Obstacles: hit it on purpose**

| Check | Bot action | Expected |
|---|---|---|
| mousetrap | hit it | game over right away (about 0.5 s) |
| yarn, vacuum, book | hit it | 1 hit, game continues, cat comes close |
| table, pencils | hit it (no slide) | 1 hit, game continues |

**Obstacles: avoid it**

| Check | Bot action | Expected |
|---|---|---|
| yarn, book | jump over | no hit |
| table, pencils | slide under (hold ↓) | no hit |
| any ground obstacle | change lane | no hit |

**Hit rules**

| Check | Expected |
|---|---|
| 2 hits within 8 s | game over |
| 1 hit, wait 9 s, hit again | game continues (hit counter reset) |
| 1 hit, pause for 20 s, resume, hit again within 8 s of game time | game over (pause does not reset the counter) |

**Power-ups and specials**

| Check | Expected |
|---|---|
| milk, then hit yarn | no hit; shield lasts 5 s of game time |
| rocket, fly through a ground obstacle | no hit; flight lasts 10 s |
| magnet | cheese in all lanes is pulled in; lasts 8 s |
| multiplier | cheese worth x2 or x3 for 10 s |
| butter | lane change blocked for 4 s, speed up |
| toy | breaks, no damage |
| pause with each power-up active | its timer freezes, continues after resume |
| airborne cheese on the ground / ground cheese in flight | cannot be collected |

### Example output

```
./play test

mousetrap            PASS   game over after 0.5 s
yarn (hit)           PASS   hits=1, game continues
table (hit)          FAIL   expected 1 hit, got none        <- a bug (or a wrong expectation)
table (slide)        PASS   no hit
2 hits within 8 s    PASS   game over
hit, wait 9 s, hit   PASS   game continues
milk + yarn          PASS   no hit
rocket + yarn        PASS   no hit
...
18 passed, 1 failed   (GPU: NVIDIA GeForce RTX 3060)
```

On a FAIL, re-run just that check to look at it:

```sh
./play test table --headed       # opens a window so you can watch the failing case
```

### Watch it by hand (optional dev panel)

With `?debug=1` the game shows a small panel: **Mousetrap, Yarn, Table, Milk, Rocket, ...**. Click one and it appears in your lane, ahead of you, so you can hit or dodge it yourself. Same test hook as above, but you are the player.

## 9. Cost

| Task | AI credits? |
|---|---|
| Running `./play ...` | **No** |
| Reading logs yourself (`jq`) | **No** |
| Writing the bot (one time) | Yes |
| AI agent reading logs and fixing bugs (`autoplay_agent.sh`) | Yes |

## 10. This machine (GPU)

The remote desktop draws WebGL on the **CPU** (about 0–1 FPS). The **RTX 3060** works through VirtualGL. `./play` launches the browser like this automatically:

```sh
vglrun -d egl google-chrome --use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist
```

Verified: renderer becomes `NVIDIA GeForce RTX 3060`, about 30–50 FPS with High graphics.

## 11. Build plan

| Phase | What | Check |
|---|---|---|
| **0 (done)** | hit rule fix, pause-aware timers, frame delta clamp | lint, build, manual runs |
| **1** | bot, event log, runner, `./play e/m/h`, low/high/both, logs folder | smoke + fairness on Easy, both graphics |
| **1b** | test hook + `./play test` (section 8) | all checks run and print one table |
| **2** | seeded random numbers, game-time timers, fast-forward | same seed gives same log |
| **3** | all detectors, `?debug=1` panel, agent skill | whole suite green |

Notes:

- **Fast-forward is not proven.** It needs game-time timers first (phase 2). Never speed up by making one frame longer: that brings back the "obstacle jumps through the player" bug.
- A perfect bot may die at Hard top speed (obstacles only 0.21 s apart). That is a **game finding**, not a bot bug.
- Measure FPS against `vite preview` (production build), not the dev server.
