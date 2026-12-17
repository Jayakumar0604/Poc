#!/usr/bin/env node
// Cheese Chase autoplay runner. Use it through ./play (see docs/AUTOPLAY.md).
import path from 'node:path'
import { CHECKS, GROUPS } from '../src/autoplay/tests.js'
import { ensureServer, openBrowser, runPage, cleanup, LOG_DIR, ROOT } from './autoplay/session.mjs'
import { runLook } from './autoplay/look.mjs'
import { buildReport } from './autoplay/report.mjs'

const HELP = `Cheese Chase autoplay

  ./play e|m|h|all [low|high|both] [N]    bot plays Easy / Medium / Hard (default: Easy, both graphics, 1 run)
  ./play test [name|group|all]            check every obstacle and power-up (groups: ${GROUPS.join(', ')})
  ./play look                             screenshots Day/Night x Low/High + visual report
  ./play list                             list the checks
  ./play report                           turn autoplay-logs/agent-report.md + the newest screenshots into ONE HTML file

options:
  --fast       headless (no window)        --headed   show the window (test / look run headless by default)
  --secs S     bot run length, game seconds (default 60)
  --profile P  perfect | good | casual     (default good)
  --graphics G low | high for \`test\`       (default low)
  --prod       measure against a production build
  --no-gpu     do not use VirtualGL        --browser edge
`

const args = process.argv.slice(2)
const flags = { secs: 60, profile: 'good', graphics: 'low', browser: 'chrome', fast: false, headed: false, prod: false, gpu: true }
const words = []
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (a === '--fast') flags.fast = true
  else if (a === '--headed') flags.headed = true
  else if (a === '--prod') flags.prod = true
  else if (a === '--no-gpu') flags.gpu = false
  else if (a === '--secs') flags.secs = Number(args[++i])
  else if (a === '--profile') flags.profile = args[++i]
  else if (a === '--graphics') flags.graphics = args[++i]
  else if (a === '--browser') flags.browser = args[++i]
  else if (a === '-h' || a === '--help') { console.log(HELP); process.exit(0) }
  else words.push(a.toLowerCase())
}

const DIFFICULTY = { e: 'Easy', easy: 'Easy', m: 'Medium', medium: 'Medium', h: 'Hard', hard: 'Hard' }
const FAIL_ANOMALIES = new Set(['tunnel', 'nan', 'stalled', 'laneJitter']) // cheeseFlood / bigDelta only warn
const pad = (text, n) => String(text).padEnd(n)

function verdictOf(run, extraFail = [], { slowFrames = true } = {}) {
  const reasons = [...extraFail]
  if (run.timedOut) reasons.push('timed out')
  if (run.pageErrors.length) reasons.push(`page error: ${run.pageErrors[0].slice(0, 80)}`)
  if (run.state?.counters?.errors) reasons.push(`${run.state.counters.errors} error event(s)`)
  const kinds = [...new Set(run.anomalies.map((a) => a.kind))]
  const failing = kinds.filter((k) => FAIL_ANOMALIES.has(k))
  if (failing.length) reasons.push(`anomaly: ${failing.join(', ')}`)
  if (reasons.length) return { verdict: 'FAIL', reasons }
  const warn = kinds.filter((k) => !FAIL_ANOMALIES.has(k))
  const bigDelta = slowFrames ? run.state?.counters?.bigDelta || 0 : 0
  if (warn.length || bigDelta) return { verdict: 'WARN', reasons: [bigDelta ? `${bigDelta} very slow frame(s)` : '', ...warn].filter(Boolean) }
  return { verdict: 'PASS', reasons: [] }
}

async function main() {
  const mode = words[0] === 'test' || words[0] === 'look' || words[0] === 'list' ? words[0] : 'bot'
  if (words[0] === 'report') {
    const { out, bytes } = buildReport()
    console.log(`Report: ${path.relative(ROOT, out)} (${(bytes / 1024).toFixed(0)} KB, one self-contained file)`)
    return 0
  }
  if (mode === 'list') {
    for (const c of CHECKS) console.log(`${pad(c.name, 26)}${pad(c.group, 10)}${c.desc}`)
    return 0
  }
  const rest = mode === 'bot' ? words : words.slice(1)

  let checks = []
  let difficulties = []
  let graphicsList = []
  let repeats = 1
  if (mode === 'bot') {
    for (const w of rest) {
      if (w === 'all') difficulties = ['Easy', 'Medium', 'Hard']
      else if (DIFFICULTY[w]) difficulties.push(DIFFICULTY[w])
      else if (w === 'both') graphicsList = ['low', 'high']
      else if (w === 'low' || w === 'high') graphicsList = [w]
      else if (/^\d+$/.test(w)) repeats = Number(w)
      else { console.error(`Unknown argument: ${w}\n\n${HELP}`); return 2 }
    }
    if (!difficulties.length) difficulties = ['Easy']
    if (!graphicsList.length) graphicsList = ['low', 'high']
  } else if (mode === 'test') {
    const want = rest[0] || 'all'
    checks = want === 'all' ? CHECKS : CHECKS.filter((c) => c.name === want || c.group === want)
    if (!checks.length) { console.error(`No check or group called "${want}". Try ./play list`); return 2 }
  }

  const headed = mode === 'bot' ? !flags.fast : flags.headed
  const base = await ensureServer({ prod: flags.prod })
  const browser = await openBrowser({ headed, gpu: flags.gpu, browser: flags.browser })
  let renderer = 'unknown'
  const rows = []
  try {
    if (mode === 'bot') {
      let n = 0
      const total = difficulties.length * graphicsList.length * repeats
      for (const difficulty of difficulties) {
        for (const graphics of graphicsList) {
          for (let seed = 1; seed <= repeats; seed++) {
            n++
            const url = `${base}/?autoplay=1&mode=bot&difficulty=${difficulty}&graphics=${graphics}&seed=${seed}&profile=${flags.profile}&maxSeconds=${flags.secs}`
            const label = `${difficulty.toLowerCase()}-${graphics}-s${seed}`
            process.stdout.write(`[${n}/${total}] ${pad(difficulty, 7)}${pad(graphics, 5)}${repeats > 1 ? `seed ${seed}  ` : ''}`)
            const run = await runPage(browser, url, { name: label, timeoutMs: (flags.secs * 4 + 60) * 1000 })
            const r = run.state?.result || {}
            const s = run.state?.stats || {}
            renderer = s.renderer || renderer
            const v = verdictOf(run)
            const outcome = r.status === 'game_over' ? `died on ${r.cause || '?'}` : r.status === 'survived' ? 'survived' : r.status || 'no result'
            console.log(`${v.verdict}  ${pad(`${r.durationS ?? '?'}s`, 7)}${pad(outcome, 18)}score ${pad(r.score ?? '?', 6)}fps ${pad(s.fpsAvg ?? '?', 4)}p95 ${pad(`${s.p95FrameMs ?? '?'}ms`, 9)}${v.reasons.join('; ')}`)
            rows.push({ label, ...v, fps: s.fpsAvg, file: run.file })
          }
        }
      }
    } else if (mode === 'test') {
      console.log(`Running ${checks.length} check(s), ${flags.graphics} graphics, ${headed ? 'with window' : 'headless'}\n`)
      for (const check of checks) {
        const url = `${base}/?autoplay=1&mode=test&test=${check.name}&graphics=${flags.graphics}&speed=8&seed=1`
        process.stdout.write(`${pad(check.name, 26)}`)
        const run = await runPage(browser, url, { name: `test-${check.name}`, timeoutMs: 120000 })
        const r = run.state?.result
        renderer = run.state?.stats?.renderer || renderer
        const failed = !r || r.status !== 'pass'
        const v = verdictOf(run, failed ? [r?.detail || 'no result'] : [], { slowFrames: false })
        console.log(`${pad(v.verdict, 6)}${v.verdict === 'FAIL' ? v.reasons.join('; ') : r?.detail || ''}${v.verdict === 'WARN' ? `  (${v.reasons.join('; ')})` : ''}`)
        rows.push({ label: check.name, ...v, file: run.file })
      }
    } else if (mode === 'look') {
      console.log('Taking screenshots (Day/Night x Low/High) ...\n')
      const look = await runLook({ browser, base })
      rows.push(...look.shots.map((s) => ({ label: s.id, verdict: s.verdict, reasons: s.notes })))
      console.log(`\nReport: ${path.relative(ROOT, path.join(look.dir, 'report.html'))}`)
      renderer = (await browser.cdp.evaluate('window.__autoplay?.stats?.renderer').catch(() => null)) || renderer
    }
  } finally {
    browser.close()
  }

  const counts = { PASS: 0, WARN: 0, FAIL: 0 }
  for (const r of rows) counts[r.verdict]++
  console.log(`\n${counts.PASS} passed, ${counts.WARN} warning(s), ${counts.FAIL} failed   (GPU: ${renderer}${browser.viaVgl ? ', via VirtualGL' : ''})`)
  console.log(`Logs: ${path.relative(ROOT, LOG_DIR)}/`)
  return counts.FAIL ? 1 : 0
}

main().then((code) => { cleanup(); process.exit(code) }).catch((error) => { console.error(error.message); cleanup(); process.exit(2) })
