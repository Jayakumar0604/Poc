// `./play report`: turns the agent's text report (autoplay-logs/agent-report.md) plus the newest
// screenshots (./play look) into ONE self-contained HTML file you can open or send: no AI, no network.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { LOG_DIR, ROOT } from './session.mjs'
import { CHECKS } from '../../src/autoplay/tests.js'

const esc = (text) => String(text).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

// ---- tiny markdown -> html (headings, tables, lists, quotes, code, bold/italic/strike/code/links) ----
function inline(text) {
  let out = esc(text)
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  out = out.replace(/~~([^~]+)~~/g, '<s>$1</s>')
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
  return out
}

export function markdownToHtml(md) {
  const lines = md.replace(/\r/g, '').split('\n')
  const html = []
  let i = 0
  const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l)
  while (i < lines.length) {
    const line = lines[i]
    if (/^```/.test(line)) {
      const code = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++])
      i++
      html.push(`<pre>${esc(code.join('\n'))}</pre>`)
    } else if (/^#{1,4}\s/.test(line)) {
      const level = line.match(/^#+/)[0].length
      html.push(`<h${level}>${inline(line.replace(/^#+\s*/, ''))}</h${level}>`)
      i++
    } else if (isTableRow(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
      const head = cells(line)
      i += 2
      const rows = []
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]))
      html.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
    } else if (/^>\s?/.test(line)) {
      const quote = []
      while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ''))
      html.push(`<blockquote>${quote.map(inline).join('<br>')}</blockquote>`)
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items = []
      while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''))
      html.push(`<${ordered ? 'ol' : 'ul'}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`)
    } else if (/^---+\s*$/.test(line)) {
      html.push('<hr>')
      i++
    } else if (line.trim() === '') {
      i++
    } else {
      const para = []
      while (i < lines.length && lines[i].trim() !== '' && !/^(```|#{1,4}\s|>|\s*([-*]|\d+\.)\s|---+\s*$)/.test(lines[i]) && !isTableRow(lines[i])) para.push(lines[i++])
      html.push(`<p>${para.map(inline).join('<br>')}</p>`)
    }
  }
  return html.join('\n')
}

function git(...args) {
  try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim() } catch { return '' }
}

// small JPEG copy of a screenshot (keeps the single HTML file light); falls back to the PNG
function embedImage(file) {
  try {
    const jpeg = execFileSync('convert', [file, '-resize', '720x', '-quality', '82', 'jpg:-'], { maxBuffer: 20 * 1024 * 1024 })
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`
  } catch {
    return `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`
  }
}

function newest(prefix) {
  if (!fs.existsSync(LOG_DIR)) return null
  const dirs = fs.readdirSync(LOG_DIR).filter((d) => d.startsWith(prefix) && fs.statSync(path.join(LOG_DIR, d)).isDirectory()).sort()
  return dirs.length ? path.join(LOG_DIR, dirs[dirs.length - 1]) : null
}

const STAGE_TITLES = { menu: 'Main menu', run: 'Running (trap, yarn, table, book, milk, cheese)', rocket: 'Rocket flight', gameover: 'Game over' }

function gallery(dir) {
  if (!dir) return '<p><i>No screenshots yet: run <code>./play look</code>.</i></p>'
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8'))
  const counts = report.shots.reduce((a, s) => ({ ...a, [s.verdict]: (a[s.verdict] || 0) + 1 }), {})
  const colour = { PASS: '#2e7d32', WARN: '#b26a00', FAIL: '#c62828' }
  const rows = Object.keys(STAGE_TITLES).map((stage) => {
    const cells = ['day', 'night'].flatMap((theme) => ['low', 'high'].map((graphics) => {
      const shot = report.shots.find((s) => s.stage === stage && s.theme === theme && s.graphics === graphics)
      if (!shot) return '<td></td>'
      return `<td><span class="tag" style="background:${colour[shot.verdict]}">${shot.verdict}</span> <b>${theme} / ${graphics}</b>
        <img src="${embedImage(path.join(dir, shot.image))}" alt="${shot.id}">
        <div class="small">brightness ${shot.metrics.mean.toFixed(0)}/255${shot.brightnessVsDay ? ` (${(shot.brightnessVsDay * 100).toFixed(0)}% of Day)` : ''}</div>
        ${(shot.notes || []).map((n) => `<div class="note">${esc(n)}</div>`).join('')}</td>`
    })).join('')
    return `<h3>${esc(STAGE_TITLES[stage])}</h3><table class="shots"><tr>${cells}</tr></table>`
  }).join('\n')
  return `<p><b>${counts.PASS || 0} PASS · ${counts.WARN || 0} WARN · ${counts.FAIL || 0} FAIL</b> (${report.shots.length} screenshots, folder <code>${esc(path.basename(dir))}</code>).
    Night is expected to be darker than Day; each object at Night is compared with the same object in Day (WARN below 50 %).</p>${rows}`
}

const CSS = `body{font:15px/1.5 system-ui,Segoe UI,sans-serif;max-width:1200px;margin:24px auto;padding:0 16px;color:#222;background:#fafafa}
h1{margin-bottom:0}h1+p{color:#666;margin-top:4px}h2{border-bottom:2px solid #e0b34a;padding-bottom:4px;margin-top:36px}
table{border-collapse:collapse;margin:12px 0;width:100%}th,td{border:1px solid #ddd;padding:6px 10px;text-align:left;vertical-align:top}th{background:#f1ede2}
code{background:#eee;padding:1px 5px;border-radius:3px;font-size:13px}pre{background:#272822;color:#eee;padding:12px;border-radius:6px;overflow:auto}
blockquote{border-left:4px solid #e0b34a;margin:12px 0;padding:6px 14px;background:#fff7e0}
table.shots td{width:25%;border:none;background:#fff;box-shadow:0 1px 3px #0002;border-radius:6px;padding:8px}img{width:100%;display:block;margin:6px 0;border-radius:4px}
.tag{color:#fff;padding:1px 8px;border-radius:4px;font-weight:700;font-size:12px}.small{color:#666;font-size:12px}.note{color:#b26a00;font-size:12px;margin-top:3px}`

export function buildReport() {
  const mdFile = path.join(LOG_DIR, 'agent-report.md')
  if (!fs.existsSync(mdFile)) throw new Error('autoplay-logs/agent-report.md not found: run ./agent first')
  const md = fs.readFileSync(mdFile, 'utf8')
  const lookDir = newest('look-')
  const stamp = new Date().toLocaleString('en-GB', { hour12: false })
  const checks = CHECKS.map((c) => `<tr><td><code>${c.name}</code></td><td>${c.group}</td><td>${esc(c.desc)}</td></tr>`).join('')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Cheese Chase QA report</title><style>${CSS}</style></head><body>
<h1>Cheese Chase: QA report</h1>
<p>Generated ${esc(stamp)} · branch <code>${esc(git('branch', '--show-current'))}</code> · commit <code>${esc(git('rev-parse', '--short', 'HEAD'))}</code> · tools: bot, checks and screenshots run by <code>./agent</code> (see docs/AUTOPLAY.md)</p>
<h2>Agent report</h2>
${markdownToHtml(md)}
<h2>Screenshots: Day / Night x Low / High</h2>
${gallery(lookDir)}
<h2>What the ${CHECKS.length} automatic checks cover</h2>
<table><thead><tr><th>Check</th><th>Group</th><th>What it proves</th></tr></thead><tbody>${checks}</tbody></table>
</body></html>`
  const out = path.join(LOG_DIR, 'agent-report.html')
  fs.writeFileSync(out, html)
  return { out, bytes: html.length }
}
