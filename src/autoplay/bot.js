// The bot: reads a game snapshot and returns the keys a player would press.
// Pure logic, no DOM access. Lane x positions: -2.4, 0, +2.4 (lane index 0, 1, 2).
import { LANE_X } from './core.js'

const WEIGHT = { mousetrap: 100, yarn: 10, vacuum: 10, book: 8, table: 10, pencils: 10, butter: 5 }
const GROUND = new Set(['mousetrap', 'yarn', 'vacuum', 'book', 'butter']) // jump over
const OVERHEAD = new Set(['table', 'pencils']) // slide under
const PICKUP = { milkBowl: 3, magnet: 3, rocket: 4, multiplier2: 3, multiplier3: 3.5 }

export const PROFILES = {
  perfect: { reactionMs: 0, mistake: 0 },
  good: { reactionMs: 120, mistake: 0.02 },
  casual: { reactionMs: 300, mistake: 0.12 },
}

// Where a patrolling vacuum will be after `t` seconds (3.2 u/s, bounces off the outer lanes).
function predictVacuum(x, direction, t) {
  let dir = direction || 1
  let pos = x
  let left = t * 3.2
  while (left > 0) {
    const edge = dir > 0 ? LANE_X[2] - pos : pos - LANE_X[0]
    if (left <= edge) {
      pos += dir * left
      left = 0
    } else {
      pos += dir * edge
      left -= edge
      dir = -dir
    }
  }
  return pos
}

export function createBot(profileName = 'good', random = Math.random) {
  const profile = PROFILES[profileName] || PROFILES.good
  const ignored = new WeakMap() // casual mistakes: hazards the bot "does not see"
  const lastZ = new WeakMap()
  let holdingDown = false
  let lastLaneTap = -9
  let lastJump = -9
  let buffer = []

  const sees = (obstacle) => {
    const previous = lastZ.get(obstacle.ref)
    lastZ.set(obstacle.ref, obstacle.z)
    if (!ignored.has(obstacle.ref) || (previous !== undefined && obstacle.z < previous - 10)) {
      ignored.set(obstacle.ref, random() < profile.mistake)
    }
    return !ignored.get(obstacle.ref)
  }

  function decide(live) {
    const actions = []
    const now = live.t
    const app = live.app
    const releaseDown = (reason) => {
      if (!holdingDown) return
      holdingDown = false
      actions.push({ key: 'ArrowDown', phase: 'up', reason })
    }
    if (app.paused || app.caught || app.screen !== 'playing') {
      releaseDown('idle')
      return { actions, info: null }
    }

    // A human sees the world a moment late: obstacles come from a slightly stale snapshot.
    buffer.push({ t: now, snap: live })
    while (buffer.length > 1 && now - buffer[1].t >= profile.reactionMs / 1000) buffer.shift()
    const view = buffer[0].snap

    const v = Math.max(live.speed, 1)
    const player = live.player
    const cur = player.targetLane
    const flying = player.flying
    const invulnerable = live.flags.milk || flying
    const horizon = Math.max(14, v * 1.8)
    const lanes = [0, 1, 2].map(() => ({ cost: 0, gain: 0, first: Infinity, hazards: [] }))

    for (const o of view.obstacles) {
      if (o.dz < -1.3 || o.dz > horizon) continue
      const weight = WEIGHT[o.type]
      const gain = PICKUP[o.type]
      if (weight === undefined && gain === undefined) continue
      if (!sees(o)) continue
      const t = Math.max(o.dz, 0) / v
      const x = o.type === 'vacuum' ? predictVacuum(o.x, o.vd, t) : o.x
      for (let lane = 0; lane < 3; lane++) {
        if (Math.abs(x - LANE_X[lane]) >= 1.1) continue
        if (weight !== undefined) {
          lanes[lane].hazards.push({ type: o.type, t, dz: o.dz })
          if (o.dz > -0.9) {
            if (!invulnerable) lanes[lane].cost += weight / (0.3 + t)
            lanes[lane].first = Math.min(lanes[lane].first, t)
          }
        } else if (o.dz > 0) {
          lanes[lane].gain += gain / (1 + o.dz / 10)
        }
      }
    }
    for (const c of view.cheese) {
      if (c.dz < 0 || c.dz > 26 || c.airborne !== flying) continue
      const lane = LANE_X.findIndex((x) => Math.abs(x - c.x) < 1.1)
      if (lane >= 0) lanes[lane].gain += ((c.value || 5) / 5) * 0.4 / (1 + c.dz / 8)
    }

    // 1) choose a lane
    const score = (lane) => lanes[lane].gain - lanes[lane].cost - 0.25 * Math.abs(lane - cur)
    let target = cur
    let tapped = false
    if (!live.flags.slipping) {
      let best = cur
      let bestScore = score(cur)
      for (let lane = 0; lane < 3; lane++) {
        if (lane === cur) continue
        let s = score(lane)
        if (Math.abs(lane - cur) === 2 && lanes[1].first < 0.6) s -= 50 // the middle lane is blocked right now
        if (lanes[lane].first < 0.2 + 0.1 * Math.abs(lane - cur)) s -= 50 // too late to get there
        if (s > bestScore) {
          bestScore = s
          best = lane
        }
      }
      const margin = lanes[cur].cost > 0 ? 0.2 : 1.0
      if (best !== cur && bestScore - score(cur) > margin && now - lastLaneTap > 0.14) {
        const direction = Math.sign(best - cur)
        actions.push({ key: direction < 0 ? 'ArrowLeft' : 'ArrowRight', phase: 'tap', reason: `lane ${cur}->${cur + direction}` })
        lastLaneTap = now
        target = cur + direction
        tapped = true
      }
    }

    // 2) cannot dodge: jump or slide
    if (!flying && !invulnerable) {
      let nearest = null
      for (const h of lanes[target].hazards) if (h.dz > -1 && (!nearest || h.t < nearest.t)) nearest = h
      if (nearest) {
        if (OVERHEAD.has(nearest.type)) {
          if (nearest.t < 0.55 && !holdingDown && player.grounded) {
            holdingDown = true
            actions.push({ key: 'ArrowDown', phase: 'down', reason: `slide under ${nearest.type}` })
          }
        } else if (GROUND.has(nearest.type) && !tapped) {
          if (player.grounded && !player.sliding && nearest.t <= 0.42 && nearest.t >= 0.12 && now - lastJump > 0.5) {
            lastJump = now
            actions.push({ key: 'Space', phase: 'tap', reason: `jump over ${nearest.type}` })
          }
        }
      }
    }
    if (holdingDown) {
      const stillNeeded = lanes[target].hazards.some((h) => OVERHEAD.has(h.type) && h.t < 1.2)
      if (!stillNeeded) releaseDown('overhead passed')
    }

    return { actions, info: { lane: cur, target, costs: lanes.map((l) => Number(l.cost.toFixed(2))) } }
  }

  return { decide, reset: () => { buffer = []; holdingDown = false } }
}
