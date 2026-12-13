import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createDecoder, decode, decodeCompact } from '../src/index.js'
import { loadWasm } from '../src/wasm.js'
import { shiftedGridPicture } from './shifted-grid-fixture.js'

it('keeps the original finder coordinates when the threshold grid moves', async () => {
  const image = shiftedGridPicture()
  const original = image.data.slice()
  const wasm = await loadWasm(readFileSync(new URL('../wasm/qr.wasm', import.meta.url)))
  try {
    for (const read of [decode, decodeCompact, wasm.decode, createDecoder().decode, wasm.createDecoder().decode]) {
      expect(read(image, { inversion: 'normal' })).toMatchObject({
        text: 'GRID-SHIFT', mirrored: true, inverted: false, corrected: 6,
        location: {
          topLeft: { x: 73.5, y: 47.375 }, topRight: { x: 126.5, y: 52 },
          bottomLeft: { x: 59.5, y: 120.5 }, alignment: { x: 118.75, y: 113 },
        },
      })
      expect(read(image, { inversion: 'inverted' })).toBeUndefined()
    }
    expect(image.data).toEqual(original)
  } finally { wasm.dispose() }
})
