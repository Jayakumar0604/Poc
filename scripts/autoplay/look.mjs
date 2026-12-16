// `./play look`: screenshots of Day/Night x Low/High, measured with plain pixel maths, written as one HTML report.
import fs from 'node:fs'
import path from 'node:path'
import { runPage, LOG_DIR } from './session.mjs'
import { decodePng, measureImage, regionContrast, imageDifference } from './png.mjs'

const STAGES = [
  { id: 'menu', title: 'Main menu', speed: 3 },
  { id: 'run', title: 'Running: trap, yarn, table, book, milk, cheese', speed: 1.5 },
  { id: 'rocket', title: 'Rocket flight', speed: 3 },
  { id: 'gameover', title: 'Game over', speed: 3 },
]
const THEMES = ['day', 'night']
const GRAPHICS = ['low', 'high']
const RANK = { PASS: 0, WARN: 1, FAIL: 2 }
const worse = (a, b) => (RANK[b] > RANK[a] ? b : a)

function judge(shot) {
  const notes = []
  let verdict = 'PASS'
  const add = (level, text) => { notes.push(`${level}: ${text}`); verdict = worse(verdict, level) }
  const m = shot.metrics
  if (m.mean < 6 || m.darkShare > 0.97) add('FAIL', `screen is almost black (brightness ${m.mean.toFixed(0)}/255)`)
  else if (m.topColorShare > 0.9) add('FAIL', `screen is one flat colour (${(m.topColorShare * 100).toFixed(0)}%) - nothing rendered?`)
  else if (shot.theme === 'night' && m.mean < 20) add('WARN', `very dark (brightness ${m.mean.toFixed(0)}/255)`)
  // Contrast is a heuristic (the box around an object also contains background), so it only ever warns.
  // Menu and game-over screens are skipped: the game-over overlay blurs everything behind it.
  if (shot.stage === 'run' || shot.stage === 'rocket') {
    for (const region of shot.regions) {
      if (region.contrast === null || region.contrast >= 0.12) continue
      add('WARN', `${region.name} is hard to see against the background (${(region.contrast * 100).toFixed(0)}% of its pixels differ)`)
    }
  }
  return { verdict, notes }
}

export async function runLook({ browser, base }) {
  const dir = path.join(LOG_DIR, `look-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`)
  fs.mkdirSync(dir, { recursive: true })
  await browser.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
  const shots = []
  for (const stage of STAGES) {
    for (const theme of THEMES) {
      for (const graphics of GRAPHICS) {
        const id = `${stage.id}-${theme}-${graphics}`
        const url = `${base}/?autoplay=1&mode=look&stage=${stage.id}&theme=${theme}&graphics=${graphics}&speed=${stage.speed}&seed=1`
        process.stdout.write(`  ${id.padEnd(24)}`)
        const shot = { id, stage: stage.id, theme, graphics, regions: [], image: `${id}.png` }
        let png = null
        const run = await runPage(browser, url, {
          name: `look-${id}`, timeoutMs: 60000,
          onReady: async () => {
            const regions = await browser.cdp.evaluate('window.__autoplay_regions ? window.__autoplay_regions() : []').catch(() => [])
            const shotData = await browser.cdp.send('Page.captureScreenshot', { format: 'png' })
            png = Buffer.from(shotData.data, 'base64')
            shot.rawRegions = regions
          },
        })
        if (!png) {
          shot.verdict = 'FAIL'; shot.notes = [`FAIL: no screenshot (${run.timedOut ? 'timed out' : 'page error'})`]; shot.metrics = { mean: 0, darkShare: 1, topColorShare: 1 }
          shots.push(shot); console.log('FAIL (no screenshot)'); continue
        }
        fs.writeFileSync(path.join(dir, shot.image), png)
        shot.img = decodePng(png)
        shot.metrics = measureImage(shot.img)
        shot.regions = (shot.rawRegions || []).map((r) => ({ ...r, contrast: regionContrast(shot.img, r) }))
        Object.assign(shot, judge(shot))
        if (run.pageErrors.length) { shot.verdict = 'FAIL'; shot.notes.push(`FAIL: page error: ${run.pageErrors[0]}`) }
        console.log(`${shot.verdict}  brightness ${shot.metrics.mean.toFixed(0)}`)
        shots.push(shot)
      }
    }
  }

  // Day must look different from Night. Low and High are compared for information.
  const compare = []
  for (const stage of STAGES) {
    for (const graphics of GRAPHICS) {
      const day = shots.find((s) => s.stage === stage.id && s.theme === 'day' && s.graphics === graphics)
      const night = shots.find((s) => s.stage === stage.id && s.theme === 'night' && s.graphics === graphics)
      if (!day?.img || !night?.img) continue
      const diff = imageDifference(day.img, night.img)
      const ok = diff !== null && diff >= 6
      compare.push({ stage: stage.id, graphics, diff, ok })
      if (!ok) { night.verdict = 'FAIL'; night.notes.push(`FAIL: looks the same as Day (difference ${diff?.toFixed(1)})`) }
    }
  }
  const lowHigh = []
  for (const stage of STAGES) for (const theme of THEMES) {
    const low = shots.find((s) => s.stage === stage.id && s.theme === theme && s.graphics === 'low')
    const high = shots.find((s) => s.stage === stage.id && s.theme === theme && s.graphics === 'high')
    if (!low?.img || !high?.img) continue
    const names = (s) => s.regions.map((r) => r.name).sort().join(',')
    const same = names(low) === names(high)
    lowHigh.push({ stage: stage.id, theme, diff: imageDifference(low.img, high.img), sameObjects: same })
    if (!same) { low.verdict = worse(low.verdict, 'WARN'); low.notes.push(`WARN: objects visible in High but not in Low: ${names(high)} vs ${names(low)}`) }
  }

  writeReport(dir, shots, compare, lowHigh)
  const counts = { PASS: 0, WARN: 0, FAIL: 0 }
  for (const shot of shots) counts[shot.verdict]++
  return { dir, shots, counts }
}

const esc = (text) => String(text).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

function writeReport(dir, shots, compare, lowHigh) {
  const colour = { PASS: '#2e7d32', WARN: '#b26a00', FAIL: '#c62828' }
  const rows = STAGES.map((stage) => {
    const cells = THEMES.flatMap((theme) => GRAPHICS.map((graphics) => {
      const s = shots.find((x) => x.id === `${stage.id}-${theme}-${graphics}`)
      if (!s) return ''
      const regions = s.regions.filter((r) => r.contrast !== null).map((r) => `${r.name} ${(r.contrast * 100).toFixed(0)}%`).join(' · ')
      return `<td><div class="tag" style="background:${colour[s.verdict]}">${s.verdict}</div> <b>${theme} / ${graphics}</b>
        <a href="${s.image}"><img src="${s.image}" loading="lazy"></a>
        <div class="m">brightness ${s.metrics.mean.toFixed(0)}/255${regions ? `<br>distinct from background: ${esc(regions)}` : ''}</div>
        ${s.notes.map((n) => `<div class="n">${esc(n)}</div>`).join('')}</td>`
    })).join('')
    return `<h2>${esc(stage.title)}</h2><table><tr>${cells}</tr></table>`
  }).join('\n')
  const counts = shots.reduce((acc, s) => ({ ...acc, [s.verdict]: (acc[s.verdict] || 0) + 1 }), {})
  const dayNight = compare.map((c) => `${c.stage}/${c.graphics}: ${c.diff?.toFixed(1)} ${c.ok ? 'ok' : 'SAME!'}`).join(' · ')
  const lh = lowHigh.map((c) => `${c.stage}/${c.theme}: ${c.diff?.toFixed(1)}${c.sameObjects ? '' : ' (objects differ)'}`).join(' · ')
  const html = `<!doctype html><meta charset="utf-8"><title>Cheese Chase look report</title>
<style>body{font:14px system-ui;background:#1d1a18;color:#eee;margin:20px}table{width:100%;table-layout:fixed;border-spacing:8px}
td{background:#2a2522;padding:8px;vertical-align:top;border-radius:6px}img{width:100%;display:block;margin:6px 0}.tag{display:inline-block;color:#fff;padding:1px 8px;border-radius:4px;font-weight:700}
.m{color:#bbb;font-size:12px}.n{color:#ffb74d;font-size:12px;margin-top:4px}h2{margin:22px 0 0}</style>
<h1>Cheese Chase: visual check</h1>
<p><b>${counts.PASS || 0} PASS · ${counts.WARN || 0} WARN · ${counts.FAIL || 0} FAIL</b> (${shots.length} screenshots). Numbers only say "visible / not broken"; whether it <i>looks good</i> is for your eyes.</p>
<p class="m">Day vs Night difference (must be ≥ 6): ${esc(dayNight)}<br>Low vs High difference (information): ${esc(lh)}</p>
${rows}`
  fs.writeFileSync(path.join(dir, 'report.html'), html)
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify({ shots: shots.map((shot) => ({ ...shot, img: undefined, rawRegions: undefined })), compare, lowHigh }, null, 2))
}
