// Exercise live-preview filtering on QR symbols hidden in random luminance.
// node scripts/compare-interference.mjs /path/to/baseline/dist /path/to/candidate/dist
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [before, after] = process.argv.slice(2).map(p => pathToFileURL(resolve(p) + '/'))
assert(before && after, 'Supply the baseline and candidate build directories')
const { encode } = await import(new URL('index.js', before))
const { loadWasm: loadOld } = await import(new URL('wasm.js', before))
const { loadWasm } = await import(new URL('wasm.js', after))
const bytes = dir => readFileSync(new URL('qr.wasm', dir))
const previous = await loadOld(bytes(before))
const full = await loadWasm(bytes(after))
const preview = await loadWasm(bytes(after), { search: 'preview' })
const fast = await loadWasm(bytes(after), { search: 'fast' })
const { loadVideoReader } = await import(new URL('video.js', after))
const video = await loadVideoReader(readFileSync(new URL('video.wasm', after)))
const suites = [
  ['development', '12345', 7654321, 321, 241, [1, 2, 3, 4, 5, 1.1, 1.25, 1.4, 1.5, 1.75], [0, 63, 95, 119, 127], 24, 0],
  ['fractional', 'SAND-822', 0x87a647b4, 193, 177, [1.05, 1.15, 1.2, 1.33, 1.45, 1.6, 1.85], [88, 110, 125], 16, 0.5],
  ['additional', 'PAPER-933', 0xd2e30112, 211, 165, [1, 1.12, 1.22, 1.38, 1.67, 2.25, 3], [70, 98, 120], 16, 0.25],
]
const report = {}
for (const [set, text, seed, width, height, pitches, levels, positions, phase] of suites) {
  let state = seed
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 24
  const qr = encode(text)
  const digest = createHash('sha256')
  const scores = { frames: 0, previous: 0, full: 0, preview: 0, fast: 0, video: 0, lostFast: 0, lostVideo: 0, lostFull: [], lostPreview: [], wrong: [] }
  for (const pitch of pitches) for (const margin of [0, 1, 4]) for (const grain of levels) {
    for (let k = 0; k < positions; k++) {
      const data = Uint8Array.from({ length: width * height }, random)
      const angle = k < 8 ? 0 : (k - 7 - phase) * Math.PI / 64
      const c = Math.cos(angle), s = Math.sin(angle)
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const rx = x - 35 - k - qr.size * pitch / 2, ry = y - 26 - k - qr.size * pitch / 2
        const dx = Math.floor((rx * c + ry * s) / pitch + qr.size / 2)
        const dy = Math.floor((ry * c - rx * s) / pitch + qr.size / 2)
        if (dx < -margin || dy < -margin || dx >= qr.size + margin || dy >= qr.size + margin) continue
        const dark = dx >= 0 && dy >= 0 && dx < qr.size && dy < qr.size && qr.modules[dy * qr.size + dx]
        const v = random() * (grain + 1) >> 8
        data[y * width + x] = !!dark === !!(k & 1) ? 255 - v : v
      }
      digest.update(data)
      const frame = { width, height, data }
      const id = [pitch, margin, grain, k]
      const a = previous.decode(frame)?.text, b = full.decode(frame)?.text, d = preview.decode(frame)?.text
      const e = fast.decode(frame)?.text, f = video.decode(frame)?.text
      scores.frames++
      scores.previous += Number(a === text)
      scores.full += Number(b === text)
      scores.preview += Number(d === text)
      scores.fast += Number(e === text)
      scores.video += Number(f === text)
      scores.lostVideo += Number(b === text && f !== text)
      scores.lostFast += Number(b === text && e !== text)
      if (a === text && b !== text) scores.lostFull.push(id)
      if (b === text && d !== text) scores.lostPreview.push(id)
      if ([a, b, d, e, f].some(v => v !== undefined && v !== text)) scores.wrong.push(id)
    }
  }
  report[set] = { ...scores, sha256: digest.digest('hex') }
}
for (const reader of [previous, full, preview, fast]) reader.dispose()
console.log(JSON.stringify(report, null, 2))
for (const result of Object.values(report)) {
  assert.deepEqual(result.wrong, [])
  assert.deepEqual(result.lostFull, [])
}
