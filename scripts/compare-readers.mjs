// Node 24. Rivals and build tools live in an isolated directory outside the package.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus } from 'node:os'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { readPng } from '../test/png.ts'
import { rgba, summary, timingFrames, validationFrames } from './comparison-fixtures.mjs'

assert(process.argv[2], 'Supply an isolated benchmark dependency directory')
const dir = resolve(process.argv[2])
const build = resolve(process.argv[3] || 'dist')
const external = createRequire(dir + '/package.json')
const version = name => JSON.parse(readFileSync(dir + '/node_modules/' + name + '/package.json')).version
const versions = Object.fromEntries(['jsqr', 'qr', 'zxing-wasm', 'qrcode', 'esbuild'].map(n => [n, version(n)]))
assert.deepEqual(versions, { jsqr: '1.4.0', qr: '0.7.2', 'zxing-wasm': '3.1.9', qrcode: '1.5.4', esbuild: '0.27.0' })
const hash = data => createHash('sha256').update(data).digest('hex')
const jsqr = external('jsqr')
const miller = external('qr/decode.js').default
const millerEncode = external('qr').default
const qrcode = external('qrcode')
const esbuild = external('esbuild')
const js = await import(build + '/index.js')
const { loadWasm } = await import(build + '/wasm.js')
const bytes = readFileSync(build + '/qr.wasm')
const wasm = await loadWasm(bytes)
const exports = WebAssembly.Module.exports(new WebAssembly.Module(bytes)).map(e => e.name)
const preview = exports.includes('read_preview') ? await loadWasm(bytes, { search: 'preview' }) : undefined
const fast = exports.includes('read_fast') ? await loadWasm(bytes, { search: 'fast' }) : undefined
const modules = {}
const binaries = {}
for (const kind of ['reader', 'writer']) {
  const mod = await import(external.resolve('zxing-wasm/' + kind))
  const binary = readFileSync(external.resolve('zxing-wasm/' + kind + '/zxing_' + kind + '.wasm'))
  await mod.prepareZXingModule({ overrides: { wasmBinary: binary }, fireImmediately: true })
  modules[kind] = mod
  binaries[kind] = binary
}
const opts = { formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, textMode: 'Plain' }
const readMiller = (image, options) => {
  try { return miller(image, options) } catch (e) {
    if (!(e instanceof Error && /^(data|dimension|finder|format|alignment|rs|timing|version)$/.test(e.message))) throw e
  }
}
const readers = {
  wasm: image => wasm.decode(image)?.text,
  ...(preview ? { preview: image => preview.decode(image)?.text } : {}),
  ...(fast ? { fast: image => fast.decode(image)?.text } : {}),
  typescript: image => js.decode(image)?.text,
  ...(js.decodeCompact ? { compact: image => js.decodeCompact(image)?.text } : {}),
  zxing: async image => (await modules.reader.readBarcodes(image, opts))[0]?.text,
  jsqr: image => jsqr(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' })?.data,
  miller: image => readMiller(image),
  millerMax: image => readMiller(image, { effort: Infinity, timeLimit: Infinity }),
}
const encoders = {
  wasm: text => wasm.encode(text),
  typescript: text => js.encode(text),
  zxing: text => modules.writer.writeBarcode(text, { format: 'QRCode', scale: 1, addQuietZones: false, options: 'ecLevel=M' }),
  miller: text => millerEncode(text, 'raw', { ecc: 'medium', border: 1 }),
}
const identity = createHash('sha256')
for (const name of readdirSync(build).filter(n => n.endsWith('.js')).sort()) identity.update(name).update(readFileSync(build + '/' + name))
const report = {
  cpu: cpus()[0].model, node: process.version, versions, options: opts,
  javascript: identity.digest('hex'), wasm: hash(bytes), reader: hash(binaries.reader), writer: hash(binaries.writer),
  lock: hash(readFileSync(dir + '/package-lock.json')), harness: hash(readFileSync(new URL(import.meta.url))),
  footprint: {}, decode: {}, encode: {}, accuracy: {},
}
// Bundle the consumer's chosen API. Keep optional binaries as separate downloads.
for (const [name, path, api, asset] of [
  ['typescript', build + '/index.js', 'decode'], ['typescriptEncode', build + '/index.js', 'encode'],
  ...(js.decodeCompact ? [['compact', build + '/index.js', 'decodeCompact']] : []),
  ['wasm', build + '/wasm.js', 'loadWasm', bytes],
  ['jsqr', 'jsqr', 'default'], ['miller', 'qr/decode.js', 'default'], ['millerEncode', 'qr', 'default'],
  ['zxing', 'zxing-wasm/reader', 'readBarcodes', binaries.reader],
  ['zxingEncode', 'zxing-wasm/writer', 'writeBarcode', binaries.writer],
]) {
  const { outputFiles } = await esbuild.build({
    stdin: { contents: 'export { ' + api + ' as run } from ' + JSON.stringify(path), resolveDir: dir },
    platform: 'browser', format: 'esm', target: 'es2022', bundle: true, minify: true, write: false, legalComments: 'none',
  })
  const code = outputFiles[0].contents
  report.footprint[name] = { js: code.length, wasm: asset?.length ?? 0,
    gzip: gzipSync(code, { level: 9 }).length + (asset ? gzipSync(asset, { level: 9 }).length : 0) }
}
const rounds = 60
async function timings(implementations, input, check) {
  const names = Object.keys(implementations)
  const samples = Object.fromEntries(names.map(n => [n, []]))
  for (let i = 0; i < rounds + 15; i++) {
    for (let j = 0; j < names.length; j++) {
      const name = names[(i + j) % names.length]
      const start = performance.now()
      const result = await implementations[name](input)
      const elapsed = performance.now() - start
      check(name, result)
      if (i >= 15) samples[name].push(elapsed)
    }
  }
  return Object.fromEntries(names.map(n => [n, summary(samples[n])]))
}
const fixed = timingFrames(js.encode)
for (const image of fixed) {
  const before = hash(image.data)
  report.decode[image.name] = await timings(readers, image, (n, v) => assert.equal(v, image.expected, n + '/' + image.name))
  assert.equal(hash(image.data), before)
  report.decode[image.name].sha256 = before
}
for (const [kind, text] of [
  ['url', 'https://example.com/performance/0123456789'],
  ['mixed', 'test-only:' + '0123456789ACDEFGHJKLMNPQRSTUVWXYZ'.repeat(8)],
  ['numeric', '0123456789'.repeat(100)], ['large', 'a'.repeat(1200)],
]) {
  const sizes = {}
  const times = await timings(encoders, text, (name, value) => {
    if (sizes[name]) return
    let { modules, size } = value
    if (name === 'miller') { modules = value.slice(1, -1).flatMap(row => row.slice(1, -1)); size = value.length - 2 }
    if (name === 'zxing') {
      assert.equal(value.error, '')
      size = value.symbol.width
      modules = value.symbol.data.map(v => v === 0 ? 1 : 0)
    }
    const decoded = js.decodeModules(modules, size)
    assert.equal(decoded?.text, text, name + '/' + kind)
    assert.equal(decoded.ecc, 'M')
    sizes[name] = size
  })
  report.encode[kind] = { ...times, sizes }
}
console.error(JSON.stringify({ footprint: report.footprint, decode: report.decode, encode: report.encode }))
const photos = JSON.parse(readFileSync('vectors/photos.json')).photos.map(p => {
  const grey = readPng(readFileSync('vectors/photos-cache/grey/' + p.id + '.png'))
  const label = readFileSync('vectors/photos-cache/raw/' + p.id + '.txt')
  assert.equal(hash(grey.data), p.pixelsSha256)
  assert.equal(hash(label), p.textSha256)
  return { name: p.id, expected: new TextDecoder('utf-8', { fatal: true }).decode(label), ...rgba(grey) }
})
const synthetic = validationFrames((text, ecc) => {
  const qr = qrcode.create(text, { errorCorrectionLevel: ecc })
  return { size: qr.modules.size, modules: qr.modules.data }
})
let seed = 0x71cc6441
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24
const controls = Array.from({ length: 64 }, (_, i) => {
  const width = 320, height = 240
  const data = Uint8Array.from({ length: width * height }, (_, j) => {
    const x = j % width, y = Math.floor(j / width)
    switch (i % 4) {
      case 0: return random()
      case 1: return (x + y + i) % 256
      case 2: return (x >> (i % 5) ^ y >> (i % 4)) & 1 ? 30 : 200
      default: return (x < 80 || y < 60) ? 200 : 80 + (random() >> 2)
    }
  })
  return { name: 'negative-' + i, ...rgba({ data, width, height }) }
})
for (const [name, frames] of Object.entries({ photos, synthetic, controls })) {
  const digest = createHash('sha256')
  const scores = Object.fromEntries(Object.keys(readers).map(n => [n, { exact: 0, missed: [], wrong: [] }]))
  const samples = Object.fromEntries(Object.keys(readers).map(n => [n, []]))
  for (const [i, frame] of frames.entries()) {
    const before = hash(frame.data)
    digest.update(frame.name).update(frame.data)
    const names = Object.keys(readers)
    for (let j = 0; j < names.length; j++) {
      const n = names[(j + i) % names.length]
      const start = performance.now()
      const value = await readers[n](frame)
      samples[n].push(performance.now() - start)
      assert.equal(hash(frame.data), before)
      if (value === frame.expected) scores[n].exact++
      else if (value === undefined) scores[n].missed.push(frame.name)
      else scores[n].wrong.push(frame.name)
    }
  }
  for (const n in scores) scores[n].time = summary(samples[n])
  report.accuracy[name] = { count: frames.length, digest: digest.digest('hex'), scores }
  console.error(name, Object.fromEntries(Object.entries(scores).map(([n,v]) => [n, [v.exact, v.wrong.length]])))
}
fast?.dispose()
preview?.dispose()
wasm.dispose()
console.log(JSON.stringify(report, null, 2))
