// Node 24. Pass the isolated rival directory, a previous dist and the current dist.
// No rival code or test data is used by the published package.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, loadavg } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { summary } from './comparison-fixtures.mjs'

const [dir, before, after] = process.argv.slice(2).map(p => resolve(p))
assert(dir && before && after, 'Supply the rival, previous and current build directories')
const external = createRequire(resolve(dir, 'package.json'))
const hash = data => createHash('sha256').update(data).digest('hex')
const versions = Object.fromEntries(['qr', 'zxing-wasm'].map(name => [
  name, JSON.parse(readFileSync(resolve(dir, 'node_modules', name, 'package.json'))).version,
]))
assert.deepEqual(versions, { qr: '0.7.2', 'zxing-wasm': '3.1.9' })
function identity(build) {
  const digest = createHash('sha256')
  for (const name of readdirSync(build).filter(n => n.endsWith('.js')).sort()) {
    digest.update(name).update(readFileSync(resolve(build, name)))
  }
  return digest.digest('hex')
}
const previous = await import(pathToFileURL(resolve(before, 'index.js')))
const current = await import(pathToFileURL(resolve(after, 'index.js')))
const { loadWasm } = await import(pathToFileURL(resolve(after, 'wasm.js')))
const bytes = readFileSync(resolve(after, 'qr.wasm'))
const wasm = await loadWasm(bytes)
const miller = external('qr').default
const writer = await import(pathToFileURL(external.resolve('zxing-wasm/writer')))
const binary = readFileSync(external.resolve('zxing-wasm/writer/zxing_writer.wasm'))
await writer.prepareZXingModule({ overrides: { wasmBinary: binary }, fireImmediately: true })
const encoders = {
  previous: text => previous.encode(text),
  typescript: text => current.encode(text),
  wasm: text => wasm.encode(text),
  miller: text => miller(text, 'raw', { ecc: 'medium', border: 1 }),
  zxing: text => writer.writeBarcode(text, { format: 'QRCode', scale: 1, addQuietZones: false, options: 'ecLevel=M' }),
}
const names = Object.keys(encoders)
const warmup = 40, rounds = 200
const report = {
  cpu: cpus()[0].model, node: process.version, versions, warmup, rounds,
  previous: identity(before), javascript: identity(after), wasm: hash(bytes), writer: hash(binary),
  lock: hash(readFileSync(resolve(dir, 'package-lock.json'))), harness: hash(readFileSync(new URL(import.meta.url))),
  loadBefore: loadavg(), encode: {},
}

let state = 0xc047215d
function sample(count, alphabet) {
  let text = ''
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    text += alphabet[Math.floor(state / 2 ** 32 * alphabet.length)]
  }
  return text
}
const digits = '0123456789', letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const inputs = {
  url: () => 'https://example.com/performance/' + sample(10, digits),
  mixed: () => 'test-only:' + sample(264, digits + letters),
  numeric: () => sample(1000, digits),
  large: () => sample(1200, letters.toLowerCase()),
}

try {
  for (const [name, generate] of Object.entries(inputs)) {
    const texts = Array.from({ length: warmup + rounds }, generate)
    assert.equal(new Set(texts).size, texts.length)
    const times = Object.fromEntries(names.map(n => [n, []]))
    const sizes = Object.fromEntries(names.map(n => [n, {}]))
    for (const [i, text] of texts.entries()) {
      const output = {}
      for (let j = 0; j < names.length; j++) {
        const key = names[(i + j) % names.length]
        const start = performance.now()
        const value = await encoders[key](text)
        const elapsed = performance.now() - start
        if (i >= warmup) times[key].push(elapsed)
        output[key] = value
      }
      // Check outside the timed section. Every message changes and every
      // matrix must read back, including the warm-up rounds.
      assert.deepEqual(output.typescript, output.previous)
      for (const [key, value] of Object.entries(output)) {
        let { modules, size } = value
        if (key === 'miller') {
          size = value.length - 2
          modules = value.slice(1, -1).flatMap(row => row.slice(1, -1))
        } else if (key === 'zxing') {
          assert.equal(value.error, '')
          size = value.symbol.width
          modules = value.symbol.data.map(v => v === 0 ? 1 : 0)
        }
        const result = current.decodeModules(modules, size)
        assert.equal(result?.text, text, name + '/' + key)
        assert.equal(result.ecc, 'M')
        if (i >= warmup) sizes[key][size] = (sizes[key][size] ?? 0) + 1
      }
    }
    report.encode[name] = {
      digest: hash(JSON.stringify(texts)), sizes,
      ...Object.fromEntries(names.map(n => [n, summary(times[n])])),
    }
  }
  console.log(JSON.stringify({ ...report, loadAfter: loadavg() }, null, 2))
} finally {
  wasm.dispose()
}
