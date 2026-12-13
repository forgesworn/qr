import { expect, it } from 'vitest'
import { decodeCompact, encode } from '../src/index.js'

it('reads a padded, mirrored symbol in both polarities without changing the input', () => {
  const text = 'https://example.com/compact'
  const qr = encode(text, { ecc: 'Q' })
  const width = (qr.size + 8) * 5, stride = width + 13
  for (const inverted of [false, true]) {
    const data = new Uint8Array((width - 1) * stride + width).fill(inverted ? 0 : 255)
    for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
      const a = Math.floor(y / 5) - 4, b = Math.floor(x / 5) - 4
      if (a >= 0 && b >= 0 && a < qr.size && b < qr.size && qr.modules[b * qr.size + a]) {
        data[y * stride + x] = inverted ? 255 : 0
      }
    }
    const image = { data, width, height: width }
    const original = data.slice()
    const options = { rowStride: stride }
    expect(decodeCompact(image, options)).toMatchObject({ text, ecc: 'Q', inverted, mirrored: true })
    expect(decodeCompact(image, { ...options, inversion: inverted ? 'normal' : 'inverted' })).toBeUndefined()
    expect(data).toEqual(original)
    expect(() => decodeCompact({ ...image, data: data.subarray(1) }, options)).toThrow(RangeError)
  }
})

it('rejects blank, tiny and unstructured inputs', () => {
  for (const width of [1, 15, 39, 65, 192]) {
    const image = { data: new Uint8Array(width * width), width, height: width }
    expect(decodeCompact(image)).toBeUndefined()
    for (let i = 0; i < image.data.length; i++) image.data[i] = i * 97
    expect(decodeCompact(image)).toBeUndefined()
  }
})
