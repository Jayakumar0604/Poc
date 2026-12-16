// Obstacle / power-up checks. Each check gets ONE obstacle (or pickup) placed in the mouse's lane
// and an `api` to act and observe. A check returns a short detail string (PASS) or throws (FAIL).
// This file has no browser imports so the Node runner can import it just to list the checks.
//
// api: speed, snap(), key(key, phase), spawn(type, lane, ahead, opts), cheese(lane, ahead, airborne, tier),
//      sleep(gameSeconds), wall(ms), until(predicate, { timeout }), events(name), gone(item), toggleGraphics()

const fail = (message) => { throw new Error(message) }
const expect = (condition, message) => { if (!condition) fail(message) }
const gone = (item) => item.z > 2.5 || item.z < -1e5
const waitGone = (api, item, timeout = 12) => api.until(() => gone(item), { timeout, label: 'obstacle to pass' })
const hitsSoFar = (api) => api.events('hit')
const stillPlaying = (api) => api.snap().app.screen === 'playing'
const approx = (value, min, max) => value >= min && value <= max

// jump when the obstacle is ~0.4 s away so the mouse is at the top of the arc over it
const jumpOver = async (api, type, lane = 1) => {
  const item = await api.spawn(type, lane, 18)
  await api.until((s) => s.player.z - item.z <= api.speed * 0.4, { label: 'jump point' })
  api.key('Space')
  await waitGone(api, item)
  await api.sleep(0.3)
  return item
}
const slideUnder = async (api, type) => {
  const item = await api.spawn(type, 1, 18)
  await api.until((s) => s.player.z - item.z <= 7, { label: 'slide point' })
  api.key('ArrowDown', 'down')
  await api.until(() => item.z > 3 || item.z < -1e5, { label: 'pass overhead obstacle' })
  api.key('ArrowDown', 'up')
  await api.sleep(0.3)
  return item
}
const hitOnce = async (api, type, spawnOptions = {}, ahead = 18) => {
  const item = await api.spawn(type, 1, ahead, spawnOptions)
  await api.until(() => hitsSoFar(api).length >= 1 || api.snap().app.screen === 'gameover', { timeout: 10, label: `a hit from ${type}` })
  return item
}
const getRocket = async (api) => {
  await api.spawn('rocket', 1, 18)
  await api.until((s) => s.player.flying, { timeout: 8, label: 'rocket take-off' })
}

const checks = [
  // ---- traps / hits: hit it on purpose -------------------------------------------------
  {
    name: 'mousetrap', group: 'traps', desc: 'hit a mousetrap -> game over right away',
    run: async (api) => {
      await hitOnce(api, 'mousetrap')
      const hitAt = api.events('hit')[0].gameTime
      await api.until((s) => s.app.screen === 'gameover', { timeout: 4, label: 'game over' })
      const delay = api.events('game_over')[0].gameTime - hitAt
      expect(api.events('hit')[0].data.lethal, 'hit was not marked lethal')
      expect(delay < 1.5, `game over took ${delay.toFixed(2)} s`)
      return `game over ${delay.toFixed(2)} s after the hit`
    },
  },
  ...['yarn', 'book', 'table', 'pencils'].map((type) => ({
    name: `${type}-hit`, group: 'hits', desc: `hit ${type} -> 1 hit, game continues`,
    run: async (api) => {
      await hitOnce(api, type)
      await api.sleep(1.5)
      const hits = hitsSoFar(api)
      expect(hits.length === 1, `expected 1 hit, got ${hits.length}`)
      expect(!hits[0].data.lethal, 'a single hit must not be lethal')
      expect(stillPlaying(api), 'game ended after a single hit')
      return `1 hit on ${type}, game continues`
    },
  })),
  {
    name: 'vacuum-hit', group: 'hits', desc: 'hit the patrolling vacuum -> 1 hit, game continues',
    run: async (api) => {
      // starts in the left lane, drifting right: it is exactly in the middle lane when it reaches the mouse
      await hitOnce(api, 'vacuum', { x: -2.4, dir: 1 }, 6)
      await api.sleep(1.5)
      expect(hitsSoFar(api).length === 1, `expected 1 hit, got ${hitsSoFar(api).length}`)
      expect(stillPlaying(api), 'game ended after a single hit')
      return '1 hit on vacuum, game continues'
    },
  },

  {
    name: 'empty-slot', group: 'hits', desc: 'an empty (cheese) slot is invisible and must never hurt',
    run: async (api) => {
      const item = await api.spawn('empty', 1, 18)
      await waitGone(api, item)
      await api.sleep(0.5)
      expect(hitsSoFar(api).length === 0, `the mouse was hit by an invisible "${api.events('hit')[0]?.data.type}" slot`)
      return 'passed through, no hit'
    },
  },

  // ---- avoid it ------------------------------------------------------------------------
  ...['yarn', 'book', 'mousetrap'].map((type) => ({
    name: `${type}-jump`, group: 'avoid', desc: `jump over ${type} -> no hit`,
    run: async (api) => {
      await jumpOver(api, type)
      expect(hitsSoFar(api).length === 0, `jumping over ${type} still registered a hit`)
      expect(stillPlaying(api), 'game ended')
      return 'no hit'
    },
  })),
  ...['table', 'pencils'].map((type) => ({
    name: `${type}-slide`, group: 'avoid', desc: `slide under ${type} -> no hit`,
    run: async (api) => {
      await slideUnder(api, type)
      expect(hitsSoFar(api).length === 0, `sliding under ${type} still registered a hit`)
      expect(stillPlaying(api), 'game ended')
      return 'no hit'
    },
  })),
  {
    name: 'lane-dodge', group: 'avoid', desc: 'change lane around a yarn ball -> no hit',
    run: async (api) => {
      const item = await api.spawn('yarn', 1, 18)
      await api.until((s) => s.player.z - item.z <= 10, { label: 'dodge point' })
      api.key('ArrowLeft')
      await waitGone(api, item)
      expect(hitsSoFar(api).length === 0, 'changing lane still registered a hit')
      expect(api.snap().player.lane === 0, 'mouse did not end up in the left lane')
      return 'no hit, mouse moved to the left lane'
    },
  },

  // ---- hit rules -----------------------------------------------------------------------
  {
    name: 'two-hits', group: 'hitrules', desc: '2 hits within 8 s -> game over',
    run: async (api) => {
      await hitOnce(api, 'yarn')
      await api.spawn('yarn', 1, 24)
      await api.until((s) => s.app.screen === 'gameover', { timeout: 10, label: 'game over after 2nd hit' })
      expect(hitsSoFar(api).length === 2, `expected 2 hits, got ${hitsSoFar(api).length}`)
      return 'game over after the second hit'
    },
  },
  {
    name: 'hit-wait', group: 'hitrules', desc: '1 hit, wait 9 s, hit again -> game continues (counter reset)',
    run: async (api) => {
      await hitOnce(api, 'yarn')
      await api.sleep(9)
      const item = await api.spawn('yarn', 1, 20)
      await waitGone(api, item)
      await api.sleep(1.5)
      const hits = hitsSoFar(api)
      expect(hits.length === 2, `expected 2 hits, got ${hits.length}`)
      expect(hits[1].data.hits === 1, `hit counter was ${hits[1].data.hits}, should have been reset to 1`)
      expect(stillPlaying(api), 'game ended: hit counter was not reset after 8 s')
      return 'counter reset, game continues'
    },
  },
  {
    name: 'hit-pause', group: 'hitrules', desc: '1 hit, pause 12 s, hit again -> game over (pause must not reset the counter)',
    run: async (api) => {
      await hitOnce(api, 'yarn')
      api.key('p')
      await api.wall(12000)
      api.key('p')
      await api.spawn('yarn', 1, 24)
      await api.until((s) => s.app.screen === 'gameover', { timeout: 10, label: 'game over after 2nd hit' })
      return 'pause did not reset the hit counter'
    },
  },

  // ---- power-ups / specials ----------------------------------------------------------
  {
    name: 'milk', group: 'powerups', desc: 'milk shield blocks a hit and lasts about 5 s',
    run: async (api) => {
      await api.spawn('milkBowl', 1, 18)
      await api.until((s) => s.app.invincibleTime > 0, { timeout: 8, label: 'milk pickup' })
      const start = api.snap().t
      const yarn = await api.spawn('yarn', 1, 20)
      await waitGone(api, yarn)
      expect(hitsSoFar(api).length === 0, 'milk shield did not block the hit')
      await api.until((s) => s.app.invincibleTime === 0, { timeout: 8, label: 'shield to end' })
      const duration = api.snap().t - start
      expect(approx(duration, 4, 6.5), `shield lasted ${duration.toFixed(1)} s (expected ~5)`)
      return `no hit, shield lasted ${duration.toFixed(1)} s`
    },
  },
  {
    name: 'rocket', group: 'powerups', desc: 'rocket flight ignores ground obstacles and lasts about 10 s',
    run: async (api) => {
      await getRocket(api)
      const start = api.snap().t
      const yarn = await api.spawn('yarn', 1, 16)
      const trap = await api.spawn('mousetrap', 1, 30)
      await waitGone(api, yarn)
      await waitGone(api, trap)
      expect(hitsSoFar(api).length === 0, 'flying mouse was hit by a ground obstacle')
      await api.until((s) => !s.player.flying, { timeout: 14, label: 'flight to end' })
      const duration = api.snap().t - start
      expect(approx(duration, 8.5, 12.5), `flight lasted ${duration.toFixed(1)} s (expected ~10)`)
      return `no hit, flight lasted ${duration.toFixed(1)} s`
    },
  },
  {
    name: 'magnet', group: 'powerups', desc: 'magnet pulls cheese from the side lanes',
    run: async (api) => {
      await api.spawn('magnet', 1, 14)
      await api.until((s) => s.app.magnetTime > 0, { timeout: 8, label: 'magnet pickup' })
      await api.cheese(0, 26)
      await api.cheese(2, 26)
      await api.until(() => api.events('cheese').length >= 2, { timeout: 8, label: 'both cheese pulled in' })
      expect(api.snap().player.lane === 1, 'mouse had to leave its lane')
      return 'both side-lane cheese collected without steering'
    },
  },
  {
    name: 'multiplier', group: 'powerups', desc: 'multiplier x2 doubles cheese points',
    run: async (api) => {
      await api.spawn('multiplier2', 1, 14)
      await api.until((s) => s.app.multiplier === 2, { timeout: 8, label: 'multiplier pickup' })
      await api.cheese(1, 18, false, 'normal')
      await api.until(() => api.events('cheese').length >= 1, { timeout: 8, label: 'cheese pickup' })
      const value = api.events('cheese')[0].data.value
      expect(value === 10, `normal cheese gave ${value} points, expected 10 (5 x 2)`)
      return 'normal cheese = 10 points (5 x 2)'
    },
  },
  {
    name: 'butter', group: 'powerups', desc: 'butter blocks lane changes for ~4 s and speeds the mouse up',
    run: async (api) => {
      const before = api.snap().speed
      await api.spawn('butter', 1, 14)
      await api.until((s) => s.app.isSlipping, { timeout: 8, label: 'butter slip' })
      const start = api.snap().t
      api.key('ArrowLeft')
      await api.sleep(0.6)
      const during = api.snap()
      expect(during.player.targetLane === 1, 'lane changed while slipping')
      expect(during.speed > before * 1.5, `speed ${during.speed.toFixed(1)} while slipping (normal ${before.toFixed(1)})`)
      await api.until((s) => !s.app.isSlipping, { timeout: 8, label: 'slip to end' })
      const duration = api.snap().t - start
      expect(approx(duration, 3.3, 4.7), `slip lasted ${duration.toFixed(1)} s (expected ~4)`)
      await api.sleep(0.3) // the game needs a moment to re-enable the lane keys
      api.key('ArrowLeft')
      await api.sleep(0.4)
      expect(api.snap().player.targetLane === 0, 'lane change still blocked after the slip')
      return `lane locked ${duration.toFixed(1)} s, speed x${(during.speed / before).toFixed(2)}`
    },
  },
  {
    name: 'toy', group: 'powerups', desc: 'toy breaks, no damage',
    run: async (api) => {
      const item = await api.spawn('toy', 1, 18)
      await waitGone(api, item)
      expect(item.toyBroken, 'toy did not break')
      expect(hitsSoFar(api).length === 0, 'toy caused a hit')
      return 'toy broke, no hit'
    },
  },
  {
    name: 'pause-powerups', group: 'powerups', desc: 'pausing freezes milk and rocket timers',
    run: async (api) => {
      await api.spawn('milkBowl', 1, 12)
      await api.spawn('rocket', 1, 24)
      await api.until((s) => s.app.invincibleTime > 0 && s.app.rocketTime > 0, { timeout: 12, label: 'milk and rocket' })
      api.key('p')
      await api.wall(300)
      const a = api.snap().app
      await api.wall(6000)
      const b = api.snap().app
      api.key('p')
      expect(a.rocketTime === b.rocketTime, `rocket timer ${a.rocketTime} -> ${b.rocketTime} during pause`)
      expect(a.invincibleTime === b.invincibleTime, `milk timer ${a.invincibleTime} -> ${b.invincibleTime} during pause`)
      expect(b.paused, 'game was not paused')
      return `rocket ${b.rocketTime}s and milk ${b.invincibleTime}s stayed frozen for 6 s`
    },
  },
  {
    name: 'cheese', group: 'cheese', desc: 'ground cheese is collected on the ground',
    run: async (api) => {
      await api.cheese(1, 14)
      await api.until(() => api.events('cheese').length >= 1, { timeout: 8, label: 'cheese pickup' })
      return `collected ${api.events('cheese')[0].data.value} points`
    },
  },
  {
    name: 'air-cheese-on-ground', group: 'cheese', desc: 'cheese in the air cannot be collected from the ground',
    run: async (api) => {
      await api.cheese(1, 14, true)
      await api.sleep(3.5)
      expect(api.events('cheese').length === 0, 'airborne cheese was collected from the ground')
      return 'ignored, as designed'
    },
  },
  {
    name: 'ground-cheese-in-flight', group: 'cheese', desc: 'ground cheese cannot be collected while flying',
    run: async (api) => {
      await getRocket(api)
      await api.cheese(1, 14, false)
      await api.sleep(3.5)
      expect(api.events('cheese').length === 0, 'ground cheese was collected while flying')
      return 'ignored, as designed'
    },
  },

  // ---- graphics --------------------------------------------------------------------------
  {
    name: 'graphics-toggle', group: 'graphics', desc: 'switch Low <-> High during a run, game keeps running',
    run: async (api) => {
      const start = api.snap().app.graphics
      const flip = async (label) => {
        const scoreBefore = api.snap().app.score
        api.toggleGraphics()
        await api.sleep(3)
        const now = api.snap().app
        expect(now.graphics !== label, `graphics did not change from ${label}`)
        expect(now.score > scoreBefore, 'score stopped increasing after the switch')
        expect(now.screen === 'playing', 'game is not running after the switch')
        return now.graphics
      }
      await api.sleep(2)
      const second = await flip(start)
      const third = await flip(second)
      expect(third === start, 'did not return to the starting graphics')
      expect(api.events('error').length === 0, `${api.events('error').length} page error(s) during the switch`)
      return `${start} -> ${second} -> ${third}, no errors`
    },
  },
]

export const CHECKS = checks
export const GROUPS = [...new Set(checks.map((check) => check.group))]
