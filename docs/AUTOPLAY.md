# Cheese Chase — Autoplay

A **bot that plays the game by itself**, plus automatic checks of every obstacle and power-up, plus screenshot checks for Day / Night and Low / High graphics.
Same idea as the autoplay in `gd-math-godot`. Running it costs **no AI credits** (it is plain code).

> Status: **implemented** (bot, `./play test`, `./play look`). Not built yet: fast-forward, `?debug=1` panel, the "fairness" scenario (section 10).

## 1. Commands

Run from the project folder. The game server and the browser start by themselves.

```sh
./play m                 # bot plays Medium, Low and High graphics, with a window
./play e | m | h         # Easy | Medium | Hard   (no argument = Easy)
./play m low             # only Low graphics     (low | high | both, default both)
./play m both 5          # 5 runs per graphics mode (seeds 1..5)
./play all high          # Easy + Medium + Hard

./play test              # check EVERY obstacle and power-up, one table at the end
./play test table-slide  # one check   (use it to re-run a failure)
./play test hitrules     # one group   (traps hits avoid hitrules powerups cheese graphics)
./play list              # names of all checks

./play look              # screenshots Day/Night x Low/High + HTML report
./play report            # agent's text report + newest screenshots -> one HTML file
```

Options: `--fast` (bot without a window) · `--headed` (test/look with a window) · `--secs 60` (bot run length) · `--profile perfect|good|casual` · `--graphics low|high` (for `test`) · `--prod` (use a production build) · `--no-gpu` · `--browser edge`.

The bot shows a window by default so you can watch. `test` and `look` run without a window unless you add `--headed`.
Exit code is 0 when nothing FAILED, so it can be used in scripts.

## 2. How it works

| Part | What it is | Job |
|---|---|---|
| **Runner** | `scripts/autoplay.mjs` (Node), started by `./play` | opens the browser, loads the game with URL parameters, collects the result |
| **CDP** | Chrome DevTools Protocol (built into Chrome/Edge) | the runner's "remote control": load a page, read results, take screenshots |
| **Bot / checks** | `src/autoplay/` inside the game, active **only** with `?autoplay=1` | read the game state and press real keys |

```
./play m low
  → runner starts vite + Chrome (RTX 3060 via VirtualGL)
  → opens  /?autoplay=1&mode=bot&difficulty=Medium&graphics=low&seed=1 ...
  → game starts by itself; every 50 ms the bot looks at the obstacles and presses ← → Space ↓
  → events go to autoplay-logs/<run>.jsonl
  → game over or time limit → runner prints one line: PASS/WARN/FAIL, survival time, cause of death, score, FPS
```

* The bot presses **real keyboard events**, like a player. It never moves the mouse directly.
* It only **reads** the game. Normal play (no `?autoplay`) is not affected.
* URL parameters: `autoplay=1 mode=bot|test|look difficulty graphics theme seed profile tickMs maxSeconds test stage speed`.
* `seed` replaces `Math.random`, so a run with the same seed spawns the same things.

Files: `src/autoplay/core.js` (parameters, event log) · `bot.js` (strategy) · `tests.js` (the checks) · `AutoplayDriver.jsx` (glue inside the scene) · `scripts/autoplay/*.mjs` (runner, browser, screenshots) · `play` (shortcut).

## 3. The bot

Every tick it scores each of the 3 lanes (danger is bad, cheese and power-ups are good) and moves to the best lane if there is time. If it cannot dodge it jumps or slides at the right moment.

| Thing ahead | Bot does |
|---|---|
| `mousetrap` | lane change, else jump |
| `yarn`, `vacuum` (its path is predicted), `book` | lane change, else jump |
| `table`, `pencils` | slide (hold ↓), or lane change |
| `butter` | avoid, else jump |
| milk, magnet, rocket, multiplier, cheese | steer into them |
| while flying / milk shield | ignores obstacles, follows the air cheese |
| while slipping on butter | cannot change lane |

Profiles: `perfect` (no delay), `good` (120 ms reaction, rare mistakes), `casual` (300 ms, misses ~12 % of hazards).

## 4. `./play test` — obstacle and power-up checks

Each check starts a fresh game at a fixed speed with **random spawning switched off**, places exactly one obstacle in the mouse's lane, does the planned action, and compares the result with the expected one.
Expected results come from the design doc and the code. If a check FAILS, either the game has a bug or the expectation is wrong; both are worth knowing.

| Group | Checks |
|---|---|
| traps | `mousetrap`: game over within 0.5 s of the hit |
| hits | `yarn-hit`, `book-hit`, `table-hit`, `pencils-hit`, `vacuum-hit`: exactly 1 hit, game continues · `empty-slot`: invisible cheese slots must never hurt |
| avoid | `yarn-jump`, `book-jump`, `mousetrap-jump` · `table-slide`, `pencils-slide` · `lane-dodge`: no hit |
| hitrules | `two-hits` (2 hits in 8 s = game over) · `hit-wait` (9 s later the counter is reset) · `hit-pause` (pause must not reset the counter) |
| powerups | `milk` (blocks a hit, ~5 s) · `rocket` (ignores ground obstacles, ~10 s) · `magnet` · `multiplier` (x2 points) · `butter` (no lane change ~4 s, speed x1.75) · `toy` · `pause-powerups` (timers freeze while paused) |
| cheese | `cheese` · `air-cheese-on-ground` and `ground-cheese-in-flight` (cannot be collected) |
| graphics | `graphics-toggle`: switch Low ↔ High during a run |

Example:

```
mousetrap                 PASS  game over 0.50 s after the hit
table-slide               PASS  no hit
hit-wait                  FAIL  hit counter was 2, should have been reset to 1
...
27 passed, 0 warning(s), 0 failed   (GPU: NVIDIA GeForce RTX 3060, via VirtualGL)
```

**The checks really detect bugs.** Three bugs were put back on purpose and each was caught: hit counter never resets → `hit-wait` FAIL · game clock ignores pause → `hit-pause` FAIL · sliding hit box removed → `table-slide` FAIL.

## 5. `./play look` — Day / Night, Low / High

Gameplay is the same at night; only the picture changes, so the bot's result cannot tell you whether it is *visible*. `look` takes screenshots and measures them with plain pixel maths (no AI):

* stages: main menu · running (trap, yarn, table, book, milk, cheese) · rocket flight · game over
* each stage in Day/Low, Day/High, Night/Low, Night/High (16 screenshots)

Night is **supposed** to be darker and lower in contrast, so one fixed limit for Day and Night would be unfair. The rules are therefore relative:

| Check | Result |
|---|---|
| almost black, or one flat colour (nothing rendered) | FAIL |
| Day looks the same as Night (theme not applied) | FAIL |
| an object at Night is **less than 50 %** as visible as the *same object* in Day (same screen, same graphics) | WARN |
| an object is hard to see even in Day | WARN |
| object visible in High but missing in Low | WARN |
| Night is darker than Day | not judged, only shown ("36/255, 30 % of Day") |

The look scene places every object in its own spot (nothing in front of another in the same lane), otherwise the measured box shows the wrong thing.

*Visibility* of an object = how far its colour is from the surroundings, divided by the surroundings' brightness (a dark background needs less distance to be seen). The object is taken as the 25 % of pixels in its screen box that differ most from the ring around the box. It is a heuristic: the 50 % limit is a choice, not a standard.

Output: `autoplay-logs/look-<time>/report.html` (all screenshots side by side, with the numbers) and `report.json`.
Numbers say "visible / not broken". Whether it **looks good** is for your eyes: open the report once.

## 6. Logs

One JSON line per event in `autoplay-logs/<run>-<time>.jsonl` (ignored by Git; one file per run, like the Godot logs).

`run_started` → `decision` / `input` (what the bot chose and pressed) → `snapshot` (every second: score, speed, lane, FPS, objects) → `hit`, `pickup`, `cheese`, `powerup`, `near_miss`, `paused`/`resumed` → `game_over` → `run_finished` (`game_over` | `survived` | `pass` | `fail`).
The log records the GPU name, because FPS numbers only mean something for one GPU.

Built-in detectors (`anomaly` events):

| Detector | Meaning | Result |
|---|---|---|
| `tunnel` | an obstacle jumped past the player without a collision test | FAIL |
| `stalled` | score stopped increasing | FAIL |
| `laneJitter` | bot flips lanes too often (strategy bug) | FAIL |
| `nan` | invalid position or speed | FAIL |
| `cheeseFlood` | more than 40 cheese alive at once | WARN |
| very slow frames | a frame longer than 50 ms (slow GPU, hitch) | WARN |

Quick looks: `jq -r 'select(.event=="hit") | "\(.gameTime) \(.data.type)"' autoplay-logs/<file>.jsonl`

## 7. Findings so far

1. **Invisible obstacles (fixed).** Autoplay logs showed most deaths were on type `empty`: the invisible slots that only reserve room for cheese still collided with the mouse. Check `empty-slot` failed before the fix and passes after it.
2. **Cheese flood during rocket flight (open, needs a decision).** Up to 83 cheese alive at once (30 bot runs: 29 reported `cheeseFlood`, 273 of 274 warnings while a rocket was active). The code spawns two lines of three cheese every 0.3 s during flight. It may be the cause of lag in flight mode; this has not been measured separately.
3. **Short frame hitches (open, cause unknown).** 5–22 frames over 50 ms per 90 s run (average FPS stays 58–60). The log only keeps a total count, not when each slow frame happened, so the cause is not known.
4. **Hard was too easy for the casual bot (changed).** Before: the casual bot survived 60 s in 4 of 8 runs on Hard (median about 51 s). Hard differed from Easy and Medium only by speed. Now Hard also has more obstacles (60 % -> 72 % of free slots) and fewer helpful pickups (milk 7 -> 4 %, magnet 4 -> 2 %, rocket 3 -> 2 %, cheese 19 -> 15 %). After: casual survived 2 of 8 (median about 40 s, deaths spread over all obstacle types) and the perfect bot still survived 8 of 8, so the track stays fair. Easy and Medium are unchanged. A bot is not a human player: a real player may need a different amount.

The perfect bot survived all 15 runs on Easy, Medium and Hard, so no unavoidable pattern was found.

## 8. The QA agent (`./agent`)

An AI agent that runs the tools above by itself, reads the results, finds out what is really wrong, fixes what is clearly a bug, and tells you. Same idea as `scripts/autoplay_agent.sh` in `gd-math-godot`.

```sh
./agent                 # everything: tests + "is it playable?" + visual check
./agent test            # only the obstacle / power-up checks
./agent play            # only "is the game playable?" (Easy / Medium / Hard)
./agent look            # only the Day / Night x Low / High screenshots
./agent test "focus on pause and timers"     # extra instructions
./agent --dry-run       # show what would be sent, run nothing
```

What it does: run the tool → **triage** each FAIL / WARN (re-run it, read the log, read the code; bug? weak bot? design question? noise?) → fix only **clear bugs** → re-run the check, the whole `./play test`, lint and build → report.

| It fixes by itself, then tells you | It asks you first |
|---|---|
| a clear bug that contradicts the design doc (e.g. invisible hits, timers running during pause), with evidence | difficulty, speed, spawn rates, score, durations, hit rules |
| a flaky check or a bot strategy mistake | colours, lighting, night brightness, models, effects |
| a new check for the bug it found (must FAIL before the fix, PASS after) | changing what a check expects, or any change of more than ~30 lines |

**Playability verdict.** It runs the *perfect* and *casual* bots on Easy, Medium and Hard (5 seeds each) and says, per difficulty, **Comfortable / Challenging / Too hard / Unfair**, with the numbers: a perfect bot dying on Easy or Medium means an unfair pattern; a casual bot dying within seconds means too hard. The limits it uses are starting points, not facts. If the game is too hard it says so and asks what you want; it does **not** retune the game itself.

At the end it writes `autoplay-logs/agent-report.md` and runs `./play report`, which builds **`autoplay-logs/agent-report.html`**: one self-contained file (the agent's text report, the 16 Day/Night x Low/High screenshots with their verdicts, and the list of what the checks cover). You can open it in a browser or send it as it is. `./play report` costs no AI credits and can be re-run on its own.

It never commits or pushes; it leaves the changes in the working tree and lists the files. Files: `.agents/skills/cheese-chase-autoplay-agent/SKILL.md` (its instructions), `scripts/autoplay_agent.sh`, `agent`.
**Cost:** the agent uses AI credits (it reads logs and code). `./play` itself does not.

## 9. Cost

| Task | AI credits |
|---|---|
| `./play ...` | **none** |
| reading logs / the report yourself | none |
| asking the AI to analyse logs and fix bugs | yes |

## 10. Not built yet

* **Fairness scenario:** the *perfect* bot must survive 120 s on Easy and Medium for several seeds (a death = unavoidable pattern). The runner can do it today with `./play m both 5 --secs 120 --profile perfect`; it is not a named PASS/FAIL scenario yet.
* **Fast-forward** (like Godot's `time_scale`). Needs game-time timers first. Never speed up by making one frame longer: that brings back the "obstacle jumps through the player" bug.
* **`?debug=1` panel** to place obstacles by hand.
* Same seed → identical log is only approximately true (timers still use real time).
* A bot death is not automatically a game bug: it may be a weak bot. A *perfect*-bot death on Easy is worth a look.

## 11. Known limits of the tools

* The cat is drawn dark on purpose (its texture is mostly dark grey) and the code keeps it right behind the mouse for the first 4 seconds, so it can partly cover the mouse. The look report does not judge this.
* `./play look` shows one scene (one seed). A visibility WARN is only a heuristic: open the screenshot and crop the object before trusting it.
* Bot runs: the "cause of death" field is only filled when the bot actually died.
* Only 5 seeds, one GPU, no human players.

## 12. This machine (GPU)

The remote desktop draws WebGL on the CPU (0–1 FPS). The RTX 3060 is reachable through VirtualGL, so `./play` launches the browser as
`vglrun -d egl google-chrome --use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist ...` (renderer `NVIDIA GeForce RTX 3060`, ~50–60 FPS). Use `--no-gpu` to turn this off.
Without VirtualGL it just starts the browser normally.
