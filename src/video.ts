import { imageLayout, type DecodeOptions, type ImageLike } from './image.js'
import { invert } from './binarise.js'
import { finderTriples, findFinders, locate, type Edges, type Location } from './locate.js'
import { keep, secondLook, type Candidate } from './refine.js'
import { singleFormatAgreement, readSymbol, readVersion, type ModuleReader } from './symbol.js'
import type { DecodeResult } from './decode.js'

/** Resolve the matching pixel module. Loading the entry point performs no I/O. */
export const videoUrl: string = new URL('./video.wasm', import.meta.url).href

/** A short search for independent video frames. There is no tracking between calls. */
export interface VideoReader {
  /** Read one frame synchronously, returning undefined when the search fails. */
  decode(image: ImageLike, options?: DecodeOptions): DecodeResult | undefined
  /** Drop the current pixel workspace. The reader can be used again. */
  reset(): void
}

interface Pixels extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  plane(base: number, width: number, height: number, channels: number, levels: number): number
  edges(row: number, width: number, output: number): number
}

/** Supply the trusted module from videoUrl. Each reader owns its WebAssembly memory. */
export async function loadVideoReader(bytes: ArrayBuffer | Uint8Array): Promise<VideoReader> {
  const module = await WebAssembly.compile(new Uint8Array(bytes))
  function create(): Pixels {
    const pixels = new WebAssembly.Instance(module).exports as Pixels
    if (!(pixels.memory instanceof WebAssembly.Memory) || typeof pixels.plane !== 'function' || typeof pixels.edges !== 'function') {
      throw new TypeError('Expected video.wasm')
    }
    return pixels
  }
  let pixels = create()
  return {
    reset() { pixels = create() },
    decode(image, options = {}) { return scan(pixels, image, options) },
  }
}

function points({ topLeft, topRight, bottomLeft, alignment }: Location): DecodeResult['location'] {
  return { topLeft, topRight, bottomLeft, alignment }
}

const PAGE = 65536

function scan({ memory, plane, edges }: Pixels, image: ImageLike, options: DecodeOptions): DecodeResult | undefined {
  const { width, height, stride, channels, inversion } = imageLayout(image, options)
  const n = width * height
  const across = Math.ceil(width / 8), down = Math.ceil(height / 8)
  // The first page belongs to the module. RGBA contracts in place before
  // we write the binary plane, two f64 tile grids and up to n i32 edges.
  const levelsAt = PAGE + Math.ceil(2 * n / 8) * 8
  let next = levelsAt + across * down * 16
  const end = next + n * 4
  if (end > 0x7fffffff) throw new RangeError('Frame too large')
  const extra = end - memory.buffer.byteLength
  if (extra > 0) memory.grow(Math.ceil(extra / PAGE))
  const buffer = memory.buffer
  const input = new Uint8Array(buffer, PAGE, n * channels)
  if (stride === width) input.set(image.data.subarray(0, input.length))
  else for (let y = 0; y < height; y++) {
    const start = y * stride * channels
    input.set(image.data.subarray(start, start + width * channels), y * width * channels)
  }

  const flags = plane(PAGE, width, height, channels, levelsAt)
  if (flags < 0) return undefined
  const inverseFirst = !!(flags & 1), global = !!(flags & 2)
  const grey = { width, height, data: new Uint8Array(buffer, PAGE, n) }
  const bits = { width, height, data: new Uint8Array(buffer, PAGE + n, n) }
  const levels = { across, down, values: new Float64Array(buffer, levelsAt, across * down), uniform: false, invertedFallback: false }
  // A change of polarity leaves the edge positions unchanged.
  // Match the ordinary two-line step on smaller frames as well, unless
  // the pixel module saw possible small finders in interference.
  const thin = height < 400 && !(flags & 4)
  const skipped = new Int32Array(0)
  const rows = new Array<Int32Array | undefined>(height)
  const changes: Edges = {
    row(y) {
      if (thin && y % 2 === 0) return skipped
      const row = rows[y]
      if (row) return row
      const count = edges(PAGE + n + y * width, width, next)
      const found = new Int32Array(buffer, next, count)
      next += count * 4
      return rows[y] = found
    },
  }
  const candidates: Candidate[] = []
  search: for (const inverted of [inverseFirst, !inverseFirst]) {
    if (inversion === (inverted ? 'normal' : 'inverted')) continue
    const binary = inverted ? invert(bits) : bits
    for (const tolerance of [0.5, 0.8]) {
      const [triple] = finderTriples(binary, findFinders(binary, tolerance, undefined, changes, thin ? 2 : 1))
      if (!triple) continue
      const first = locate(binary, triple, undefined, undefined, changes)
      if (!first.length) continue
      for (const delta of [0, -4, 4]) {
        if (delta && global && triple.every(p => p.moduleSize > 2.5)) break
        const maps = delta ? locate(binary, triple, first[0]!.size + delta, undefined, changes) : first
        for (const location of maps) {
          const { size, project } = location
          const sample: ModuleReader = (x, y) => {
            const p = project(x, y)
            return p.x >= 0 && p.y >= 0 && p.x < width && p.y < height &&
              binary.data[Math.floor(p.y) * width + Math.floor(p.x)] === 1
          }
          // The two format copies must agree in the orientation we
          // actually decode. Only sample the payload of an eligible map.
          let header: Candidate | undefined
          const transpose: ModuleReader = (x, y) => sample(y, x)
          for (const mirrored of [false, true]) {
            const at = mirrored ? transpose : sample
            const format = singleFormatAgreement(at, size)
            if (!format) continue
            const result = readSymbol(at, size)
            if (result) return { ...result, inverted, mirrored, location: points(location) }
            if (!header || format.distance < header.distance) header = { ...format, mirrored, location, inverted }
          }
          if (!header) continue
          const version = readVersion(header.mirrored ? transpose : sample, size)
          if (version === undefined || version * 4 + 17 === size) keep(candidates, header)
        }
        // A size with agreeing format copies and a compatible version
        // justifies refinement ahead of more sizes or polarities.
        if (candidates.length) break search
      }
    }
  }
  for (const candidate of candidates.slice(0, 2)) {
    const result = secondLook(grey, levels, candidate, undefined, global)
    if (result) return { ...result, inverted: candidate.inverted, mirrored: candidate.mirrored, location: points(candidate.location) }
  }
  return undefined
}
