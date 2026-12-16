// PNG decoding + image measurements for `./play look` (no dependencies: uses zlib from Node).
import zlib from 'node:zlib'

export function decodePng(buffer) {
  let pos = 8
  let width = 0, height = 0, depth = 0, colorType = 0
  const idat = []
  while (pos < buffer.length) {
    const length = buffer.readUInt32BE(pos)
    const type = buffer.toString('ascii', pos + 4, pos + 8)
    const body = buffer.subarray(pos + 8, pos + 8 + length)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; colorType = body[9]
      if (body[12] !== 0) throw new Error('interlaced PNG not supported')
    } else if (type === 'IDAT') idat.push(body)
    pos += 12 + length
  }
  if (depth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error(`unsupported PNG (depth ${depth}, type ${colorType})`)
  const channels = colorType === 6 ? 4 : 3
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const out = Buffer.alloc(width * height * 4)
  let prev = Buffer.alloc(stride)
  let line = Buffer.alloc(stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0
      const b = prev[i]
      const c = i >= channels ? prev[i - channels] : 0
      let value = src[i]
      if (filter === 1) value += a
      else if (filter === 2) value += b
      else if (filter === 3) value += (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      line[i] = value & 255
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      out[o] = line[x * channels]; out[o + 1] = line[x * channels + 1]; out[o + 2] = line[x * channels + 2]
      out[o + 3] = channels === 4 ? line[x * channels + 3] : 255
    }
    ;[prev, line] = [line, prev]
  }
  return { width, height, data: out }
}

const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b

// Whole-image numbers: brightness, share of near-black pixels, share of the single most common colour.
export function measureImage(img) {
  const { width, height, data } = img
  let sum = 0, dark = 0, count = 0
  const bins = new Map()
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const o = (y * width + x) * 4
      const l = luminance(data[o], data[o + 1], data[o + 2])
      sum += l
      if (l < 12) dark++
      count++
      const key = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4)
      bins.set(key, (bins.get(key) || 0) + 1)
    }
  }
  return { mean: sum / count, darkShare: dark / count, topColorShare: Math.max(...bins.values()) / count }
}

const median = (values) => values.sort((a, b) => a - b)[values.length >> 1]

// How visible is an object? `rect` is the box the game reports for it.
//  - background colour = median colour of a ring around the box
//  - the object = the 25 % of pixels inside the box that differ most from that background
//  - dist = how far (0-255 colour units) those pixels are from the background
//  - rel  = dist / (background brightness + 10): a dark background needs less distance to be seen,
//           so Day and Night can be compared fairly (rel is "distance relative to the surroundings")
export function regionVisibility(img, rect) {
  const { width, height, data } = img
  const pad = Math.max(12, Math.round(Math.max(rect.w, rect.h) * 0.5))
  const x0 = Math.max(0, rect.x - pad), y0 = Math.max(0, rect.y - pad)
  const x1 = Math.min(width, rect.x + rect.w + pad), y1 = Math.min(height, rect.y + rect.h + pad)
  const rs = [], gs = [], bs = []
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      if (x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h) continue
      const o = (y * width + x) * 4
      rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2])
    }
  }
  if (!rs.length) return null
  const ring = [median(rs), median(gs), median(bs)]
  const distances = []
  for (let y = Math.max(0, rect.y); y < Math.min(height, rect.y + rect.h); y++) {
    for (let x = Math.max(0, rect.x); x < Math.min(width, rect.x + rect.w); x++) {
      const o = (y * width + x) * 4
      distances.push(Math.hypot(data[o] - ring[0], data[o + 1] - ring[1], data[o + 2] - ring[2]))
    }
  }
  if (!distances.length) return null
  distances.sort((a, b) => b - a)
  const top = distances.slice(0, Math.max(1, Math.floor(distances.length * 0.25)))
  const dist = top.reduce((a, b) => a + b, 0) / top.length
  const backgroundBrightness = luminance(ring[0], ring[1], ring[2])
  return { dist, backgroundBrightness, rel: dist / (backgroundBrightness + 10) }
}

// Mean absolute difference between two images (0-255), sampled.
export function imageDifference(a, b) {
  if (a.width !== b.width || a.height !== b.height) return null
  let sum = 0, count = 0
  for (let y = 0; y < a.height; y += 3) {
    for (let x = 0; x < a.width; x += 3) {
      const o = (y * a.width + x) * 4
      sum += (Math.abs(a.data[o] - b.data[o]) + Math.abs(a.data[o + 1] - b.data[o + 1]) + Math.abs(a.data[o + 2] - b.data[o + 2])) / 3
      count++
    }
  }
  return sum / count
}
