import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { encode } from '../src/index.js'
import { loadVideoReader } from '../src/video.js'
import { loadWasm } from '../src/wasm.js'

it('keeps tiny symbols of both polarities in an otherwise noisy preview', async () => {
  const bytes = readFileSync(new URL('../wasm/qr.wasm', import.meta.url))
  const video = await loadVideoReader(readFileSync(new URL('../wasm/video.wasm', import.meta.url)))
  const full = await loadWasm(bytes)
  const preview = await loadWasm(bytes, { search: 'preview' })
  try {
    const qr = encode('12345')
    let seed = 723
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24
    const width = 193, height = 177
    for (const inverted of [true, false]) for (const pitch of [1, 1.25, 2]) {
      const data = Uint8Array.from({ length: width * height }, random)
      const image = { data, width, height }
      expect(preview.decode(image)).toBeUndefined()
      expect(video.decode(image)).toBeUndefined()
      for (let y = -1; y < (qr.size + 1) * pitch; y++) for (let x = -1; x < (qr.size + 1) * pitch; x++) {
        const dx = Math.floor(x / pitch), dy = Math.floor(y / pitch)
        const dark = dx >= 0 && dy >= 0 && dx < qr.size && dy < qr.size && qr.modules[dy * qr.size + dx]
        const v = random() * 96 >> 8
        data[(y + 26) * width + x + 35] = !!dark === inverted ? 255 - v : v
      }
      const expected = full.decode(image)
      expect(expected?.text, String(pitch)).toBe('12345')
      expect(preview.decode(image)).toEqual(expected)
      expect(video.decode(image)?.text, String(pitch)).toBe('12345')
    }
  } finally {
    full.dispose()
    preview.dispose()
  }
})

it('supports bounded live reads with inversion, reflection, padding and session reuse', async () => {
  const bytes = readFileSync(new URL('../wasm/qr.wasm', import.meta.url))
  const fast = await loadWasm(bytes, { search: 'fast' })
  try {
    const text = 'https://example.com/live'
    const qr = fast.encode(text, { ecc: 'M' })
    expect(fast.decodeModules(qr.modules, qr.size)?.text).toBe(text)
    for (const pitch of [1, 4]) for (const inverted of [false, true]) {
      const width = (qr.size + 8) * pitch, stride = width + 11
      const data = new Uint8Array((width - 1) * stride + width).fill(inverted ? 12 : 226)
      for (let y = 0; y < qr.size * pitch; y++) for (let x = 0; x < qr.size * pitch; x++) {
        if (qr.modules[Math.floor(x / pitch) * qr.size + Math.floor(y / pitch)]) {
          data[(4 * pitch + y) * stride + 4 * pitch + x] = inverted ? 226 : 12
        }
      }
      const before = data.slice(), image = { data, width, height: width }
      const opts = { rowStride: stride }
      const session = fast.createDecoder()
      expect(fast.decode(image, opts)).toMatchObject({ text, mirrored: true, inverted })
      expect(fast.decode(image, { ...opts, inversion: inverted ? 'normal' : 'inverted' })).toBeUndefined()
      expect(session.decode(image, opts)?.text).toBe(text)
      expect(session.decode(image, opts)?.text).toBe(text)
      fast.reset()
      expect(data).toEqual(before)
    }
    for (const width of [1, 11, 39, 97, 192]) {
      expect(fast.decode({ width, height: 37, data: new Uint8Array(width * 37) })).toBeUndefined()
    }
  } finally { fast.dispose() }
  await expect(loadWasm(bytes, { search: 'other' as 'fast' })).rejects.toThrow(RangeError)
})
