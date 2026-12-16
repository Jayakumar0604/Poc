// Autoplay core: URL parameters, event log and a tiny bridge between the game and the bot.
// Everything here is inert unless the page URL contains ?autoplay=1.

export const LANE_X = [-2.4, 0, 2.4] // must match LANES in App.jsx

const query = typeof location === 'undefined' ? new URLSearchParams('') : new URLSearchParams(location.search)
const pick = (key, allowed, fallback = null) => (allowed.includes(query.get(key)) ? query.get(key) : fallback)
const number = (key, fallback) => {
  const raw = query.get(key)
  const value = Number(raw)
  return raw !== null && raw !== '' && Number.isFinite(value) ? value : fallback
}

export const params = {
  enabled: query.get('autoplay') === '1',
  mode: pick('mode', ['bot', 'test', 'look'], 'bot'),
  difficulty: pick('difficulty', ['Easy', 'Medium', 'Hard'], 'Easy'),
  graphics: pick('graphics', ['low', 'high']),
  theme: pick('theme', ['day', 'night']),
  seed: number('seed', 1),
  profile: query.get('profile') || 'good',
  tickMs: number('tickMs', 50),
  maxSeconds: number('maxSeconds', 60),
  test: query.get('test'),
  speed: number('speed', 8),
  stage: query.get('stage') || 'run',
}

// In test / look mode nothing spawns by itself: the test places every object.
export const manualSpawn = params.enabled && (params.mode === 'test' || params.mode === 'look')

export const bridge = { app: {}, scene: null }
export const history = []
let gameTime = 0
let sequence = 0
const startedAt = typeof performance === 'undefined' ? 0 : performance.now()

export const log = params.enabled && typeof window !== 'undefined'
  ? (window.__autoplay = {
    events: [],
    done: false,
    ready: false,
    result: null,
    stats: {},
    counters: { bigDelta: 0, anomalies: 0, errors: 0 },
    drain() {
      return this.events.splice(0, this.events.length)
    },
  })
  : null

export function setGameTime(value) {
  gameTime = value
}

export function setApp(partial) {
  Object.assign(bridge.app, partial)
}

export function emit(event, data = {}) {
  if (!log) return
  const entry = {
    schemaVersion: 1,
    sequence: ++sequence,
    elapsedMs: Math.round(performance.now() - startedAt),
    gameTime: Number(gameTime.toFixed(3)),
    event,
    data,
  }
  log.events.push(entry)
  if (log.events.length > 20000) log.events.shift()
  history.push(entry)
  if (history.length > 20000) history.shift()
}

export function anomaly(kind, data = {}) {
  if (!log) return
  log.counters.anomalies += 1
  emit('anomaly', { kind, ...data })
}

export function markReady() {
  if (log) log.ready = true
}

export function finish(status, data = {}) {
  if (!log || log.done) return
  emit('run_finished', { status, ...data, ...log.stats })
  log.done = true
  log.result = { status, ...data }
}

// Called by the game when the run really ends (the driver finishes the run so it can add frame statistics).
export function onGameOver(info) {
  emit('game_over', info)
}

if (log) {
  // Reproducible runs: replace Math.random with a seeded generator (mulberry32).
  let state = params.seed >>> 0
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  window.addEventListener('error', (event) => {
    log.counters.errors += 1
    emit('error', { message: String(event.message) })
  })
  window.addEventListener('unhandledrejection', (event) => {
    log.counters.errors += 1
    emit('error', { message: String(event.reason) })
  })
}
