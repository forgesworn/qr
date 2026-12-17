// Run against the built JS and its packaged binary, with the pinned photo cache.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { readPng } from '../test/png.ts'
import { createDecoder } from '../dist/index.js'
import { loadWasm, wasmUrl } from '../dist/wasm.js'
import { negativeFrames, rgba } from './comparison-fixtures.mjs'

const sha256 = data => createHash('sha256').update(data).digest('hex')
const photos = JSON.parse(readFileSync('vectors/photos.json')).photos
const binary = readFileSync(new URL(wasmUrl))
const wasm = await loadWasm(binary)
const ts = createDecoder(), rust = wasm.createDecoder()
const missed = []
let rejected = 0
try {
  assert.equal(photos.length, 184)
  for (const p of photos) {
    const grey = readPng(readFileSync('vectors/photos-cache/grey/' + p.id + '.png'))
    const label = readFileSync('vectors/photos-cache/raw/' + p.id + '.txt')
    assert.equal(sha256(grey.data), p.pixelsSha256, p.id)
    assert.equal(sha256(label), p.textSha256, p.id)
    const expected = new TextDecoder('utf-8', { fatal: true }).decode(label)
    const frame = rgba(grey)
    // Independent pictures. Do not transfer a tracked rectangle between them.
    ts.reset()
    rust.reset()
    const a = ts.decode(frame), b = rust.decode(frame)
    assert.equal(a?.text, b?.text, p.id)
    assert.deepEqual(a?.bytes, b?.bytes, p.id)
    if (!a) {
      assert(!p.typescript, 'Lost baseline photo ' + p.id)
      missed.push(p.id)
    } else assert(a.text === expected, 'Wrong text on ' + p.id)
  }
  assert(missed.length <= 4)
  for (const frame of negativeFrames()) {
    assert(!ts.decode(frame) && !rust.decode(frame), 'Unexpected read on ' + frame.name)
    rejected++
  }
  assert.equal(rejected, 64)
  console.log(JSON.stringify({ wasmSha256: sha256(binary), photos: photos.length, exact: photos.length - missed.length,
    missed, wrong: 0, rejected, disagreements: 0 }, null, 2))
} finally { wasm.dispose() }
