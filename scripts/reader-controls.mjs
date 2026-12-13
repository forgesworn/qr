// Paired decisions for the all-zero rejection rule in SPEC.md, decoder
// step 6. Each version, level and mask gets exactly the same three tests.
import assert from 'node:assert/strict'
import { rgba } from './comparison-fixtures.mjs'

export function * readerControls({ Grid, encode }) {
  for (const version of [1, 2, 7]) for (const ecc of ['L', 'M', 'Q', 'H']) for (let mask = 0; mask < 8; mask++) {
    const grid = new Grid(version)
    const { size } = grid
    // A fresh grid has no message or check symbols. Rendering adds the
    // function patterns and mask. Unmasking therefore gives all zeros.
    const texture = grid.render(ecc, mask)
    const random = texture.slice()
    let state = 0x518c753a ^ (version << 16) ^ (ecc.charCodeAt(0) << 8) ^ mask
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (grid.isReserved(x, y)) continue
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      random[y * size + x] = state >>> 31
    }
    const empty = encode('', { version, ecc, mask }).modules
    assert.notDeepEqual(texture, empty)
    for (const [kind, modules] of Object.entries({ texture, random, empty })) {
      const width = (size + 8) * 4
      const data = new Uint8Array(width * width).fill(246)
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules[y * size + x]) {
        const start = (y + 4) * 4 * width + (x + 4) * 4
        for (let dy = 0; dy < 4; dy++) data.fill(17, start + dy * width, start + dy * width + 4)
      }
      yield { kind, id: [version, ecc, mask].join('-'), image: rgba({ data, width, height: width }) }
    }
  }
}
