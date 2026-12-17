// Cross-check the public comparisons against the two pinned release runs.
// This does not rerun the benchmarks or set performance gates for new releases.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const raw = read('benchmarks/2026-12-13-m4/qr-0.3.18-m4.json')
assert.equal(createHash('sha256').update(raw).digest('hex'), '9de24b5b264d7eb2bcf3baa4eb83afc1a490cb877dfbc2fd841a849bfbc265a7')
const { readers, encoders, browser } = JSON.parse(raw)
const current = read('benchmarks/2026-12-17-browser/qr-0.3.21-browser.json')
assert.equal(createHash('sha256').update(current).digest('hex'), 'd3c6dff3b2cc83e0d6bd489e3a9098a63d1f8ab27bfd069fddd817f8546d38d7')
const { readers: published, tag } = JSON.parse(current)
const { photos, synthetic, controls } = published.accuracy
for (const key of ['photos', 'synthetic', 'controls']) {
  assert.equal(published.accuracy[key].digest, readers.accuracy[key].digest)
}
const { compact, zxing } = published.footprint
const reduction = Math.round(100 * (1 - compact.gzip / zxing.gzip))
const ratio = Math.round(zxing.gzip / compact.gzip)
assert.equal(photos.scores.compact.exact - photos.scores.zxing.exact, 9)
assert.equal(photos.scores.compact.wrong.length, 0)
assert.equal(published.versions['zxing-wasm'], '3.1.9')
const home = read('docs/index.md')
const comparison = read('docs/CHOOSING.md')
const rivals = { zxing: 'ZXing-WASM 3.1.9', jsqr: 'jsQR 1.4.0', miller: 'Paul Miller’s qr 0.7.2' }
const version = tag.slice(1)
const guide = read('README.md')
const docs = [home, guide, read('llms.txt')]
for (const text of docs) {
  const prose = text.replaceAll('**', '').replace(/\s+/g, ' ')
  assert(prose.includes(version), 'Name the benchmarked version')
  assert(prose.includes(`${photos.scores.typescript.exact} of ${photos.count}`), 'Stale photo result')
  assert(prose.includes(`${reduction}%`) && prose.includes(`${ratio}×`), 'Stale download comparison')
  assert(prose.includes(`${(compact.gzip / 1000).toFixed(1)} kB`), 'Stale compact headline')
  for (const key of ['compact', 'video', 'zxing']) {
    const size = published.footprint[key].gzip.toLocaleString('en-GB')
    assert(prose.includes(size), `Stale ${key} size`)
  }
}
const names = {
  typescript: 'ForgeSworn TypeScript', compact: 'ForgeSworn compact', video: 'ForgeSworn video',
  wasm: 'ForgeSworn WASM full', fast: 'ForgeSworn WASM fast', ...rivals,
  millerMax: 'Miller with unlimited effort and time',
}
function checkRow(text, cells) {
  const row = '| ' + cells.join(' | ') + ' |'
  assert(text.includes(row), 'Missing release measurement: ' + row)
}
for (const [key, name] of Object.entries(names)) {
  const photo = photos.scores[key]
  const score = [photo.exact, photo.missed.length, photo.wrong.length]
  const bundle = { fast: 'wasm', millerMax: 'miller' }[key] ?? key
  const bytes = published.footprint[bundle].gzip.toLocaleString('en-GB')
  checkRow(comparison, [name, ...score, synthetic.scores[key].exact, bytes])
  if (key === 'compact' || key === 'typescript' || key === 'zxing') {
    const label = key === 'typescript' ? 'full TypeScript' : 'compact'
    checkRow(guide, [rivals[key] ?? `ForgeSworn QR ${version} ${label}`, bytes + ' bytes', photo.exact, photo.wrong.length])
  }
  if (key in rivals || key === 'typescript' || key === 'compact') {
    checkRow(home, [key === 'typescript' ? 'ForgeSworn full' : name, bytes, ...score])
  }
  assert.equal(controls.scores[key].exact, 64)
}

assert(comparison.includes((zxing.gzip - compact.gzip).toLocaleString('en-GB') + ' bytes'))

// The Chrome, Node and encoder timing claims still refer to the 0.3.18 M4 run.
const times = value => value.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
for (const [key, name] of Object.entries({ video: names.video, typescript: 'ForgeSworn full TypeScript', ...rivals })) {
  checkRow(comparison, [name, ...browser.timings.map(frame => times(frame[key].medianMs) + ' / ' + times(frame[key].p95Ms))])
}
const workloads = [
  ...browser.timings, ...Object.values(readers.decode),
  ...Object.values(readers.accuracy).map(set => Object.fromEntries(Object.entries(set.scores).map(([key, score]) => [key, score.time]))),
  readers.steady.photos, readers.steady.synthetic, readers.steady.controls,
]
for (const metric of ['medianMs', 'p95Ms']) {
  for (const frame of workloads) {
    for (const rival of Object.keys(rivals)) assert(frame.video[metric] < frame[rival][metric])
  }
  for (const payload of [...Object.values(readers.encode), ...Object.values(encoders.encode)]) {
    for (const rival of ['zxing', 'miller']) assert(payload.wasm[metric] < payload[rival][metric])
  }
}
console.log('Release photo counts, sizes, Chrome timings and comparison claims checked')
