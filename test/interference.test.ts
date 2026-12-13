import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { encode } from '../src/index.js'
import { loadWasm } from '../src/wasm.js'

it('keeps tiny symbols of both polarities in an otherwise noisy preview', async () => {
  const bytes = readFileSync(new URL('../wasm/qr.wasm', import.meta.url))
  const full = await loadWasm(bytes)
  const preview = await loadWasm(bytes, { skipInterference: true })
  try {
    const qr = encode('12345')
    let seed = 723
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24
    const width = 193, height = 177
    for (const inverted of [true, false]) for (const pitch of [1, 1.25, 2]) {
      const data = Uint8Array.from({ length: width * height }, random)
      const image = { data, width, height }
      expect(preview.decode(image)).toBeUndefined()
      for (let y = -1; y < (qr.size + 1) * pitch; y++) for (let x = -1; x < (qr.size + 1) * pitch; x++) {
        const dx = Math.floor(x / pitch), dy = Math.floor(y / pitch)
        const dark = dx >= 0 && dy >= 0 && dx < qr.size && dy < qr.size && qr.modules[dy * qr.size + dx]
        const v = random() * 96 >> 8
        data[(y + 26) * width + x + 35] = !!dark === inverted ? 255 - v : v
      }
      const expected = full.decode(image)
      expect(expected?.text, String(pitch)).toBe('12345')
      expect(preview.decode(image)).toEqual(expected)
    }
  } finally {
    full.dispose()
    preview.dispose()
  }
})
