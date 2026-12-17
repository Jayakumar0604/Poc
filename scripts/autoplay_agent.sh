#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SKILL_FILE="$ROOT/.agents/skills/cheese-chase-autoplay-agent/SKILL.md"

usage() {
  cat <<'USAGE'
Cheese Chase QA agent. Runs the autoplay tests, analyses the results, fixes clear bugs,
asks you before design / balance / visual changes, and tells you how playable the game is.

Usage:
  ./agent [all|test|play|look] [extra instructions...] [--dry-run]

  ./agent                  everything: tests + playability + visual check
  ./agent test             only the obstacle / power-up checks (and fix what is clearly a bug)
  ./agent play             only "is the game playable?" (Easy / Medium / Hard, casual and perfect bot)
  ./agent look             only the Day / Night x Low / High screenshots
  ./agent test "focus on pause and timers"     extra instructions are passed to the agent
  --dry-run                print what would be sent to the agent and exit

Needs the Pi CLI and a configured model (running the agent uses AI credits; ./play itself does not).
USAGE
}

DRY_RUN=0
SCOPE="all"
EXTRA=()
FIRST=1
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    --dry-run) DRY_RUN=1 ;;
    all|test|play|look)
      if [[ "$FIRST" -eq 1 ]]; then SCOPE="$arg"; else EXTRA+=("$arg"); fi
      FIRST=0 ;;
    *) EXTRA+=("$arg"); FIRST=0 ;;
  esac
done

if [[ ! -f "$SKILL_FILE" ]]; then
  printf 'Agent skill not found: %s\n' "$SKILL_FILE" >&2
  exit 2
fi

case "$SCOPE" in
  all)  TASK="Run the complete workflow: (1) all obstacle and power-up checks (./play test), (2) the playability assessment for Easy, Medium and Hard, (3) the Day/Night x Low/High visual check (./play look)." ;;
  test) TASK="Run only the obstacle and power-up checks (./play test). Do not run the playability assessment or the visual check." ;;
  play) TASK="Run only the playability assessment: is the game playable on Easy, Medium and Hard (casual and perfect bot, 5 seeds each)? Do not run the other checks." ;;
  look) TASK="Run only the visual check (./play look) and analyse its report." ;;
esac

PROMPT="You are the Cheese Chase QA agent. Follow the loaded skill exactly. ${TASK} Triage every FAIL and WARN with evidence before changing code. Fix only clear bugs and verify each fix (re-run the affected check, the whole ./play test, npx oxlint, npx vite build). For anything about difficulty, balance, speed, spawn rates or looks, do NOT change it: explain it and ask me. Write the final report to autoplay-logs/agent-report.md and then run ./play report to build the HTML report (details in the skill). Do not commit or push. Tell me before each run what you are running, and at the end give the final report from the skill, including a plain verdict on how playable the game is."
if [[ "${#EXTRA[@]}" -gt 0 ]]; then
  PROMPT="${PROMPT} Extra instructions from the user: ${EXTRA[*]}"
fi

if [[ "$DRY_RUN" -eq 1 ]]; then
  printf 'skill : %s\nprompt: %s\n' "$SKILL_FILE" "$PROMPT"
  exit 0
fi

PI_BIN="${PI_BIN:-pi}"
if ! command -v "$PI_BIN" >/dev/null 2>&1; then
  printf 'Pi CLI not found: %s\nInstall/configure Pi, or set PI_BIN to its executable.\n' "$PI_BIN" >&2
  exit 127
fi

cd "$ROOT"
# Interactive regular mode keeps the agent's progress visible in the terminal.
exec "$PI_BIN" --skill "$SKILL_FILE" --tui-mode regular "$PROMPT"
