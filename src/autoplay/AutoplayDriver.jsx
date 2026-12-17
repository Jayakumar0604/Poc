import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Box3, Vector3 } from 'three'
import { LANE_X, anomaly, bridge, emit, finish, history, log, markReady, params } from './core.js'
import { createBot } from './bot.js'
import { CHECKS } from './tests.js'

const FAR = -1e6 // parking spot for unused obstacle slots
const laneOf = (x) => LANE_X.reduce((best, lx, i) => (Math.abs(lx - x) < Math.abs(LANE_X[best] - x) ? i : best), 0)
const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let testStarted = false
let runAnnounced = false

const KEYS = { Space: { key: ' ', code: 'Space' }, p: { key: 'p', code: 'KeyP' } }
function sendKey(name, phase) {
  const { key, code } = KEYS[name] || { key: name, code: name }
  const types = phase === 'tap' ? ['keydown', 'keyup'] : [phase === 'down' ? 'keydown' : 'keyup']
  for (const type of types) window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }))
}

// Runs inside <Canvas>. Does nothing visible; it reads the scene refs, presses keys and writes the event log.
export default function AutoplayDriver({ playerRef, obstaclesRef, coinPositions, speedRef, playerStats, coinApi, flags }) {
  const { camera, gl } = useThree()
  const flagsRef = useRef(flags)
  const frames = useRef([])
  const lastFrame = useRef(0)
  const botTick = useRef(0)
  const secondMark = useRef(0)
  const lastScoreMark = useRef({ t: 0, score: 0 })
  const laneTaps = useRef([])
  const bot = useRef(null)
  const warmedUp = useRef(false)

  useEffect(() => { flagsRef.current = flags })

  const scene = useRef(null)
  if (!scene.current) {
    const getSnapshot = () => {
      const player = playerRef.current
      const ud = player?.userData ?? {}
      const pz = player ? player.position.z : 0
      const f = flagsRef.current
      const stats = playerStats.current
      return {
        t: stats.now,
        speed: speedRef.current,
        player: {
          x: player ? player.position.x : 0,
          y: player ? player.position.y : 0,
          z: pz,
          lane: laneOf(player ? player.position.x : 0),
          targetLane: laneOf(ud.targetX ?? (player ? player.position.x : 0)),
          grounded: ud.grounded ?? true,
          sliding: Boolean(ud.sliding),
          flying: Boolean(ud.flying),
        },
        obstacles: obstaclesRef.current
          .filter((o) => o.z > FAR / 10 && o.type !== 'empty')
          .map((o) => ({ ref: o, type: o.type, x: o.x, z: o.z, dz: pz - o.z, vd: o.vacuumDirection || 1, toyBroken: Boolean(o.toyBroken) })),
        cheese: [...coinPositions.current.values()].map((c) => ({ x: c.x, z: c.z, dz: pz - c.z, airborne: Boolean(c.isAirborne), value: c.value })),
        flags: {
          rocket: f.rocketActive,
          magnet: f.magnetActive,
          milk: f.invincibleTime > 0 || stats.invincibleUntil > stats.now,
          slipping: f.isSlipping,
          sugarRush: f.sugarRushActive,
        },
        hits: stats.hits,
        lastHitAgo: stats.now - stats.lastHitTime,
        app: { ...bridge.app },
      }
    }

    const park = (item) => {
      item.type = 'empty'
      item.z = FAR
      item.object = null
    }

    // Place one obstacle/pickup in `lane`, `ahead` units in front of the mouse. Waits until its model is mounted.
    const spawn = async (type, lane, ahead, opts = {}) => {
      const item = obstaclesRef.current.find((o) => o.z < FAR / 10)
      if (!item) throw new Error('no free obstacle slot')
      Object.assign(item, {
        object: null, nearMissDistance: Infinity, nearMissChecked: false, nearMissCollided: false,
        toyBroken: false, multiplierCollected: false, butterTriggered: false,
        type, x: opts.x ?? LANE_X[lane], vacuumDirection: opts.dir ?? 1,
      })
      const started = performance.now()
      while (type !== 'empty' && !item.object && performance.now() - started < 4000) await sleepMs(16)
      if (type !== 'empty' && !item.object) throw new Error(`the model for "${type}" did not mount`)
      item.z = playerRef.current.position.z - ahead
      emit('spawn', { type, lane, ahead })
      return item
    }

    const cheese = async (lane, ahead, airborne = false, tier = 'normal') => {
      coinApi.current.spawn(lane, ahead, airborne, tier)
      emit('spawn', { type: airborne ? 'cheese-air' : 'cheese', lane, ahead })
    }

    // Screen rectangles of the interesting objects (used by `./play look` to measure contrast).
    const regions = () => {
      const box = new Box3()
      const corner = new Vector3()
      const canvas = gl.domElement.getBoundingClientRect()
      const rectOf = (b) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
          corner.set(x, y, z).project(camera)
          if (corner.z > 1) return null
          const px = canvas.left + (corner.x * 0.5 + 0.5) * canvas.width
          const py = canvas.top + (-corner.y * 0.5 + 0.5) * canvas.height
          minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py)
        }
        const x = Math.max(0, minX), y = Math.max(0, minY)
        const w = Math.min(canvas.width, maxX) - x, h = Math.min(canvas.height, maxY) - y
        return w > 4 && h > 4 ? { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } : null
      }
      const out = []
      for (const o of obstaclesRef.current) {
        if (!o.object || o.z < FAR / 10 || o.z > 4) continue
        const rect = rectOf(box.setFromObject(o.object))
        if (rect) out.push({ name: o.type, ...rect })
      }
      if (playerRef.current) {
        const rect = rectOf(box.setFromObject(playerRef.current))
        if (rect) out.push({ name: 'mouse', ...rect })
      }
      for (const c of coinPositions.current.values()) {
        const y = c.isAirborne ? 2.5 : -0.27
        const rect = rectOf(box.set(new Vector3(c.x - 0.35, y - 0.3, c.z - 0.35), new Vector3(c.x + 0.35, y + 0.3, c.z + 0.35)))
        if (rect) out.push({ name: 'cheese', ...rect })
      }
      return out
    }

    scene.current = { getSnapshot, spawn, cheese, regions, park }
  }

  // ---- registration, test api, look stages -------------------------------------------------------
  useEffect(() => {
    const s = scene.current
    bridge.scene = s
    window.__autoplay_regions = s.regions
    const debug = gl.getContext().getExtension('WEBGL_debug_renderer_info')
    const renderer = debug ? gl.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unknown'
    log.stats.renderer = renderer
    if (!runAnnounced) {
      runAnnounced = true
      emit('run_started', { ...params, renderer, graphics: bridge.app.graphics, theme: bridge.app.theme })
    }
    if (params.mode === 'bot') bot.current = createBot(params.profile)
    return () => { if (bridge.scene === s) bridge.scene = null }
  }, [gl])

  useEffect(() => {
    if (params.mode === 'bot' || testStarted) return undefined
    testStarted = true
    const s = scene.current
    const snap = () => s.getSnapshot()
    const first = history.length
    const api = {
      speed: params.speed,
      snap,
      key: (name, phase = 'tap') => sendKey(name, phase),
      spawn: s.spawn,
      cheese: s.cheese,
      events: (name) => history.slice(first).filter((e) => e.event === name),
      wall: sleepMs,
      toggleGraphics: () => bridge.app.toggleGraphics(),
      sleep: (seconds) => {
        const until = snap().t + seconds
        return api.until((x) => x.t >= until, { timeout: seconds + 30, label: `${seconds}s of game time` })
      },
      until: (predicate, { timeout = 20, label = 'condition' } = {}) => new Promise((resolve, reject) => {
        const t0 = snap().t
        const wall0 = performance.now()
        const timer = setInterval(() => {
          const now = snap()
          let ok = false
          try { ok = predicate(now) } catch (error) { clearInterval(timer); reject(error); return }
          if (ok) { clearInterval(timer); resolve(now) }
          else if (now.t - t0 > timeout || performance.now() - wall0 > (timeout + 20) * 1000) {
            clearInterval(timer)
            reject(new Error(`timed out waiting for ${label}`))
          }
        }, 16)
      }),
    }

    const runCheck = async () => {
      const check = CHECKS.find((c) => c.name === params.test)
      if (!check) { finish('error', { name: params.test, detail: 'unknown check' }); return }
      obstaclesRef.current.forEach(s.park)
      await api.sleep(0.5)
      try {
        const detail = await check.run(api)
        finish('pass', { name: check.name, detail })
      } catch (error) {
        finish('fail', { name: check.name, detail: error.message })
      }
    }

    const look = async () => {
      obstaclesRef.current.forEach(s.park)
      await api.sleep(0.5)
      const stage = params.stage
      if (stage === 'run') {
        // every object in its own clear spot: nothing may stand in front of another one in the same lane
        await s.spawn('mousetrap', 0, 12)
        await s.spawn('yarn', 1, 15)
        await s.spawn('table', 2, 13)
        await s.spawn('book', 0, 19)
        await s.spawn('milkBowl', 0, 6)
        await s.cheese(1, 8)
        await s.cheese(1, 11)
        await s.cheese(2, 7)
        await sleepMs(900)
      } else if (stage === 'rocket') {
        await s.spawn('rocket', 1, 6)
        await api.until((x) => x.player.flying, { timeout: 10 })
        await s.spawn('yarn', 0, 10)
        await s.spawn('table', 2, 12)
        await s.cheese(1, 9, true)
        await s.cheese(1, 13, true)
        await sleepMs(1800)
      } else if (stage === 'gameover') {
        await s.spawn('mousetrap', 1, 4)
        await api.until((x) => x.app.screen === 'gameover', { timeout: 10 })
        await sleepMs(1500)
      }
      markReady()
    }

    // wait a moment so the first frames render before we start acting
    sleepMs(300).then(() => (params.mode === 'test' ? runCheck() : look())).catch((error) => finish('fail', { detail: error.message }))
    return undefined
  }, [obstaclesRef, coinApi])

  // ---- per-frame: frame stats, bot ticks, detectors ------------------------------------------------
  useFrame((_, delta) => {
    const nowMs = performance.now()
    const s = scene.current
    const app = bridge.app
    const running = app.screen === 'playing' && !app.paused
    if (running && lastFrame.current) {
      frames.current.push(nowMs - lastFrame.current)
      if (frames.current.length > 30000) frames.current.shift()
    }
    lastFrame.current = nowMs
    if (!running) return

    const snap = s.getSnapshot()
    if (!warmedUp.current && snap.t > 2) {
      warmedUp.current = true
      log.counters.bigDelta = 0 // shader compilation / asset loading in the first seconds is not a finding
    }

    if (params.mode === 'bot') {
      botTick.current += delta
      if (botTick.current >= params.tickMs / 1000) {
        botTick.current = 0
        const { actions, info } = bot.current.decide(snap)
        for (const action of actions) {
          sendKey(action.key, action.phase)
          emit('input', { key: action.key, phase: action.phase, reason: action.reason })
          if (action.key.startsWith('Arrow') && action.key !== 'ArrowDown') laneTaps.current.push(snap.t)
        }
        if (actions.length) emit('decision', { ...info, actions: actions.map((a) => a.reason) })
        laneTaps.current = laneTaps.current.filter((t) => snap.t - t < 1)
        if (laneTaps.current.length > 5) {
          anomaly('laneJitter', { taps: laneTaps.current.length })
          laneTaps.current = []
        }
      }
      if (snap.t >= params.maxSeconds) finishRun('survived', snap)
    }

    // once per game second: snapshot + detectors
    if (snap.t - secondMark.current >= 1) {
      secondMark.current = snap.t
      const recent = frames.current.slice(-60)
      const fps = recent.length ? Math.round(1000 / (recent.reduce((a, b) => a + b, 0) / recent.length)) : 0
      emit('snapshot', { score: app.score, speed: Number(snap.speed.toFixed(2)), lane: snap.player.lane, fps, obstacles: snap.obstacles.length, cheese: snap.cheese.length, hits: snap.hits })
      if (snap.cheese.length > 40) anomaly('cheeseFlood', { live: snap.cheese.length })
      if (!Number.isFinite(snap.player.x) || !Number.isFinite(snap.player.y) || !Number.isFinite(snap.speed)) anomaly('nan', {})
      const mark = lastScoreMark.current
      if (app.score > mark.score) lastScoreMark.current = { t: snap.t, score: app.score }
      else if (snap.t - mark.t > 6 && !app.caught) {
        anomaly('stalled', { seconds: Math.round(snap.t - mark.t), score: app.score })
        lastScoreMark.current = { t: snap.t, score: app.score }
      }
    }
  })

  function finishRun(status, snap) {
    const list = [...frames.current].sort((a, b) => a - b)
    const mean = list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0
    log.stats.fpsAvg = mean ? Math.round(1000 / mean) : 0
    log.stats.p95FrameMs = list.length ? Number(list[Math.floor(list.length * 0.95)].toFixed(1)) : 0
    finish(status, {
      score: bridge.app.score,
      cause: status === 'game_over' ? bridge.app.cause : undefined, // only a real death has a cause
      cheese: bridge.app.coinCount,
      durationS: Number(snap.t.toFixed(1)),
    })
  }

  // game over can also end a bot run: add the frame statistics to the result
  useEffect(() => {
    if (params.mode !== 'bot') return undefined
    const timer = setInterval(() => {
      if (bridge.app.screen === 'gameover' && !log.done) {
        const snap = scene.current.getSnapshot()
        finishRun('game_over', snap)
      }
    }, 100)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}
