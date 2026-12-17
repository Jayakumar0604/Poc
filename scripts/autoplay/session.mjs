// Starts the game server and a browser (on the GPU when VirtualGL is available) and runs one page to completion.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { connect } from './cdp.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const LOG_DIR = path.join(ROOT, 'autoplay-logs')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const which = (name) => { try { return execFileSync('which', [name], { encoding: 'utf8' }).trim() } catch { return null } }
const children = []

export function cleanup() {
  for (const child of children.splice(0)) { try { child.kill('SIGTERM') } catch { /* gone */ } }
}
process.on('exit', cleanup)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { cleanup(); process.exit(130) })

async function up(url) {
  try { return (await fetch(url)).ok } catch { return false }
}

// Use a server that is already running on 5173, otherwise start one (dev server, or a production build with --prod).
export async function ensureServer({ prod }) {
  if (prod) {
    console.log('Building production bundle ...')
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'], { cwd: ROOT, stdio: 'inherit' })
    const base = 'http://127.0.0.1:4173'
    if (!(await up(base))) {
      children.push(spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { cwd: ROOT, stdio: 'ignore' }))
    }
    for (let i = 0; i < 60 && !(await up(base)); i++) await sleep(250)
    return base
  }
  const base = 'http://127.0.0.1:5173'
  if (!(await up(base))) {
    console.log('Starting the game server (vite) ...')
    children.push(spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { cwd: ROOT, stdio: 'ignore' }))
    for (let i = 0; i < 80 && !(await up(base)); i++) await sleep(250)
  }
  if (!(await up(base))) throw new Error('game server did not start')
  return base
}

export async function openBrowser({ headed, gpu = true, browser = 'chrome' }) {
  const port = 9300 + Math.floor(Math.random() * 400)
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cheese-autoplay-'))
  const binary = browser === 'edge' ? 'microsoft-edge' : 'google-chrome'
  if (!which(binary)) throw new Error(`${binary} not found`)
  const flags = [
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check',
    '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu-rasterization',
    '--autoplay-policy=no-user-gesture-required', '--mute-audio',
    // a window hidden behind others must not be throttled
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=1280,800', ...(headed ? [] : ['--headless=new']), 'about:blank',
  ]
  const viaVgl = gpu && which('vglrun')
  const child = viaVgl
    ? spawn('vglrun', ['-d', 'egl', binary, ...flags], { stdio: 'ignore' })
    : spawn(binary, flags, { stdio: 'ignore' })
  children.push(child)
  const cdp = await connect(port)
  await cdp.send('Runtime.enable')
  await cdp.send('Page.enable')
  const pageErrors = []
  cdp.on('Runtime.exceptionThrown', (e) => pageErrors.push(e.exceptionDetails?.exception?.description || e.exceptionDetails?.text || 'exception'))
  return { cdp, pageErrors, viaVgl: Boolean(viaVgl), close() { cdp.close(); child.kill('SIGTERM') } }
}

let counter = 0
// Load `url` (with autoplay parameters), copy the events into a JSONL file, wait until the page says it is done.
export async function runPage(browser, url, { name, timeoutMs, onReady }) {
  const runId = `${Date.now().toString(36)}${++counter}`
  fs.mkdirSync(LOG_DIR, { recursive: true })
  const file = path.join(LOG_DIR, `${name.replace(/[^\w.-]+/g, '_')}-${Math.round(Date.now() / 1000)}-${counter}.jsonl`)
  const out = fs.createWriteStream(file)
  browser.pageErrors.length = 0
  await browser.cdp.send('Page.navigate', { url: `${url}&run=${runId}` })
  const poll = `(() => { const a = window.__autoplay; if (!a || !location.search.includes('run=${runId}')) return null;
    return { events: a.drain(), done: a.done, ready: a.ready, result: a.result, counters: a.counters, stats: a.stats } })()`
  const anomalies = []
  const started = Date.now()
  let state = null
  let readyHandled = false
  let timedOut = false
  while (Date.now() - started < timeoutMs) {
    await sleep(250)
    try { state = (await browser.cdp.evaluate(poll)) || state } catch { continue }
    if (!state) continue
    for (const event of state.events) {
      out.write(JSON.stringify({ runId: name, ...event }) + '\n')
      if (event.event === 'anomaly') anomalies.push(event.data)
    }
    if (state.ready && !readyHandled && onReady) { readyHandled = true; await onReady() }
    if (state.done) break
    if (state.ready && onReady && readyHandled) break
  }
  if (!state || (!state.done && !(onReady && readyHandled))) timedOut = true
  // wait until everything is really on disk: the runner calls process.exit() right after the last run
  await new Promise((resolve) => out.end(resolve))
  return { file, state, anomalies, timedOut, pageErrors: [...browser.pageErrors] }
}
