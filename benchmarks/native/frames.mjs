// Test-only frame pack. Keep the source photographs in the local cache.
import { createHash } from 'node:crypto'
import { readFileSync, writeSync } from 'node:fs'
import assert from 'node:assert/strict'
import { readPng } from '../../test/png.ts'
import { encode } from '../../dist/index.js'
import { timingFrames } from '../../scripts/comparison-fixtures.mjs'
import { loadWasm } from '../../dist/wasm.js'

function write(data) {
  while (data.length) data = data.subarray(writeSync(1, data))
}
function word(n) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32LE(n)
  write(bytes)
}
function frame({ width, height, data }, expected, payload) {
  assert.equal(data.length, width * height)
  for (const n of [width, height, expected.length, payload.length]) word(n)
  for (const bytes of [data, expected, payload]) write(bytes)
}
for (const f of timingFrames(encode)) {
  const bytes = Buffer.from(f.expected ?? '')
  frame({ ...f, data: f.data.filter((_, i) => i % 4 === 0) }, bytes, bytes)
}
const hash = data => createHash('sha256').update(data).digest('hex')
const wasm = await loadWasm(readFileSync('wasm/qr.wasm'))
const { photos } = JSON.parse(readFileSync('vectors/photos.json'))
assert.equal(photos.length, 184)
for (const p of photos) {
  const grey = readPng(new Uint8Array(readFileSync('vectors/photos-cache/grey/' + p.id + '.png')))
  const expected = readFileSync('vectors/photos-cache/raw/' + p.id + '.txt')
  assert.equal(hash(grey.data), p.pixelsSha256)
  assert.equal(hash(expected), p.textSha256)
  const reference = wasm.decode(grey)
  if (reference) assert.equal(reference.text, new TextDecoder().decode(expected))
  frame(grey, expected, reference?.bytes ?? Buffer.alloc(0))
}
wasm.dispose()
