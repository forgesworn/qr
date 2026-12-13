import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { binarise, toLuminance } from '../src/binarise.js'
import { Grid, encode } from '../src/encode.js'
import { edgesOf } from '../src/locate.js'
import { loadVideoReader } from '../src/video.js'

const bytes = readFileSync(new URL('../wasm/video.wasm', import.meta.url))

function draw({ size, modules }: { size: number; modules: Uint8Array }, scale = 5, padding = 0, mirror = false) {
  const width = (size + 8) * scale
  const stride = width + padding
  const data = new Uint8Array((width - 1) * stride + width).fill(240)
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const a = Math.floor(x / scale) - 4, b = Math.floor(y / scale) - 4
    if (a < 0 || b < 0 || a >= size || b >= size) continue
    if (modules[mirror ? a * size + b : b * size + a]) data[y * stride + x] = 12
  }
  return { width, height: width, data }
}

it('reads all 40 versions as the workspace grows across page boundaries', async () => {
  const reader = await loadVideoReader(bytes)
  const levels = ['L', 'M', 'Q', 'H'] as const
  for (let version = 1; version <= 40; version++) {
    const text = 'Test ' + version, mask = version % 8, ecc = levels[version % 4]!
    const qr = encode(text, { version, mask, ecc })
    expect(reader.decode(draw(qr, 3))).toMatchObject({ version, mask, ecc, text })
  }
})

it('reads mirrored greyscale and transparent RGBA with unpadded final rows and explicit polarity', async () => {
  const reader = await loadVideoReader(bytes)
  const text = 'https://example.com/video'
  const frame = draw(encode(text, { ecc: 'Q' }), 5, 7, true)
  const rowStride = frame.width + 7
  for (const channels of [1, 4] as const) for (const inverted of [true, false]) {
    const data = new Uint8ClampedArray(frame.data.length * channels + 1).subarray(1)
    for (const [i, v] of frame.data.entries()) {
      const grey = inverted ? 255 - v : v
      if (channels === 1) data[i] = grey
      else data.set([3, 18, 14, grey < 128 ? 250 : 0], i * 4)
    }
    const original = data.slice()
    const image = { ...frame, data }
    const options = { channels, rowStride }
    const found = reader.decode(image, options)
    expect(found).toMatchObject({ text, inverted, mirrored: true, ecc: 'Q' })
    expect(reader.decode(image, { ...options, inversion: inverted ? 'normal' : 'inverted' })).toBeUndefined()
    expect(reader.decode(image, { ...options, inversion: inverted ? 'inverted' : 'normal' })).toEqual(found)
    expect(data.every((v, i) => v === original[i])).toBe(true)
    expect(() => reader.decode({ ...image, data: data.subarray(1) }, options)).toThrow(RangeError)
  }
})

it('distinguishes an empty segment from an unpopulated masked grid for all masks', async () => {
  const reader = await loadVideoReader(bytes)
  for (let mask = 0; mask < 8; mask++) {
    const grid = new Grid(1)
    expect(reader.decode(draw({ size: grid.size, modules: grid.render('M', mask) }))).toBeUndefined()
    expect(reader.decode(draw(encode('', { mask })))?.text).toBe('')
  }
})

it('does not retain results through blank frames, workspace growth or reset', async () => {
  const reader = await loadVideoReader(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const image = draw(encode('first'))
  const first = reader.decode(image)
  expect(first?.text).toBe('first')
  for (const width of [1, 7, 8, 15, 39, 41, 71, 192, 1031]) {
    const blank = { width, height: width + 3, data: new Uint8Array(width * (width + 3)).fill(85) }
    expect(reader.decode(blank)).toBeUndefined()
    for (let i = 0; i < blank.data.length; i++) blank.data[i] = (i % width) & 1 ? 255 : 0
    expect(reader.decode(blank)).toBeUndefined()
  }
  expect(reader.decode(draw(encode('other'), 11))?.text).toBe('other')
  reader.reset()
  expect(reader.decode(image)).toEqual(first)
  expect(new TextDecoder().decode(first?.bytes)).toBe('first')
  expect(() => reader.decode(image, { rowStride: 1 })).toThrow(RangeError)
  expect(() => reader.decode({ ...image, data: new Uint16Array(1) as unknown as Uint8Array })).toThrow(TypeError)
  await expect(loadVideoReader(readFileSync(new URL('../wasm/qr.wasm', import.meta.url)))).rejects.toThrow()
  await expect(loadVideoReader(new Uint8Array())).rejects.toThrow()
})

it('matches the TypeScript greyscale, local thresholds and edge lists on partial tiles and repeated rows', () => {
  const pixels = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as {
    memory: WebAssembly.Memory
    plane(p: number, w: number, h: number, channels: number, levels: number): number
    edges(row: number, width: number, out: number): number
  }
  pixels.memory.grow(2)
  const base = 65536
  for (let width = 40; width <= 55; width++) {
    const height = width + 3, n = width * height
    let seed = width
    const rgba = Uint8Array.from({ length: n * 4 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed >>> 24
    })
    // Keep some fully opaque rows. On others, put the first translucent
    // pixel at either position of a pair or on an odd final pixel.
    for (let y = 0; y < height; y++) {
      const opaque = [width, width - 1, 6, 7, 0][y % 5]!
      for (let x = 0; x < opaque; x++) rgba[4 * (y * width + x) + 3] = 255
    }
    rgba.copyWithin(width * 8, width * 4, width * 8)
    const buffer = pixels.memory.buffer
    new Uint8Array(buffer, base, rgba.length).set(rgba)
    const flags = pixels.plane(base, width, height, 4, base + 16384)
    expect(flags === 0 || flags === 1).toBe(true)
    const grey = toLuminance(rgba, width, height, 4)
    const bits = binarise(grey)
    expect(new Uint8Array(buffer, base, n)).toEqual(grey.data)
    expect(new Uint8Array(buffer, base + n, n)).toEqual(bits.data)
    const expected = edgesOf(bits)
    for (let y = 0; y < height; y++) {
      const count = pixels.edges(base + n + width * y, width, base + 32768)
      expect(new Int32Array(buffer, base + 32768, count)).toEqual(expected.row(y))
    }
  }
})

it('protects a one-pixel finder at the bottom-right limit of a noisy frame', () => {
  const pixels = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as {
    memory: WebAssembly.Memory
    plane(p: number, w: number, h: number, channels: number, levels: number): number
  }
  pixels.memory.grow(2)
  const width = 193, height = 177, base = 65536
  const data = new Uint8Array(pixels.memory.buffer, base, width * height)
  let seed = 723
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  const classify = () => pixels.plane(base, width, height, 1, base + 70000)
  expect(classify()).toBe(-1)
  for (const inverse of [false, true]) {
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      const centreOrEdge = Math.min(x, y, 6 - x, 6 - y) !== 1
      data[(height - 7 + y) * width + width - 7 + x] = centreOrEdge === inverse ? 255 : 0
    }
    expect(classify()).toBeGreaterThanOrEqual(4)
  }
})
