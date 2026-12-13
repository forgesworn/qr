// The conformance pack: vectors/conformance.json and the pictures it names.
// It is what a port in another language checks itself against, stage by
// stage, without reading this code: greyscale conversion, reading a module
// grid, and for each picture the binarised image, the reduced sizes, the
// finder patterns, the result and the work counted. QR_WRITE_CONFORMANCE=1
// regenerates it from this decoder. vectors/README.md describes the format.
// Every payload is made up.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { binarise, contrastThresholds, enlarge, levelBlocks, shrink, thresholds, toLuminance } from '../src/binarise.js'
import { decodeCounted, decodeModules } from '../src/decode.js'
import { blocksFor, encode, FORMAT_COORDS, Grid, type ErrorCorrection } from '../src/encode.js'
import { ALIGNMENT_CENTRES, EC_BLOCKS } from '../src/tables.js'
import { estimateSize, findFinders, finderTriples, locate, type Work } from '../src/locate.js'
import { seg, symbol } from './builder.js'
import { bent, photograph, prng } from './photo.js'
import { readPng, writePng } from './png.js'
import { versionHintPicture } from './version-hint-fixture.js'
import { overflowPicture } from './overflow-fixture.js'
import { meshBoundaryPicture } from './mesh-boundary-fixture.js'
import { meshReadingPicture } from './mesh-reading-fixture.js'
import { starvedCurvaturePicture } from './starved-curvature-fixture.js'
import { headerConflictPicture } from './header-conflict-fixture.js'
import { ordinaryCurvaturePicture } from './ordinary-curvature-fixture.js'
import { versionPeerPicture } from './version-peer-fixture.js'
import { alternateGridPicture } from './alternate-grid-fixture.js'
import { headerRediscoveryPicture } from './header-rediscovery-fixture.js'
import { selectedMeshPicture } from './selected-mesh-fixture.js'
import { quadraticMeshPicture } from './quadratic-mesh-fixture.js'
import { lowResolutionPicture } from './low-resolution-fixture.js'
import { contrastPicture } from './contrast-thresholds-fixture.js'
import { intermediatePicture } from './intermediate-reduction-fixture.js'
import { shiftedGridPicture } from './shifted-grid-fixture.js'

const VECTORS = new URL('../vectors/', import.meta.url)
const PACK = new URL('conformance.json', VECTORS)
const OWN = 'conformance/'

interface Grey { data: Uint8Array; width: number; height: number }
type XY = [number, number]

interface Reading {
  bytes: string
  text: string
  version: number
  ecc: ErrorCorrection
  mask: number
  eci: number[]
  corrected: number
  mirrored: boolean
}

interface Pack {
  note: string
  tables: { blocks: number[][][]; alignment: number[][] }
  luminance: { width: number; height: number; rgba: string; grey: string }[]
  enlargement: { width: number; height: number; factor: number; grey: string; enlarged: string }[]
  contrast: { width: number; height: number; grey: string; thresholds: number[]; contrast: number[] | null }[]
  symbols: { name: string; size: number; rows: string[]; result: Reading | null }[]
  frames: {
    file: string
    width: number
    height: number
    luminance: string
    bits: string
    reduced: Record<'2' | '4' | '8', string | null>
    finders: Record<'0.5' | '0.8', [number, number, number, number][]>
    triples: Record<'0.5' | '0.8', { finders: [number, number, number]; size: number | null }[]>
    placements: { size: number; alignment: XY | null; matrix: (number | null)[] }[]
    result: (Reading & { inverted: boolean; location: { topLeft: XY; topRight: XY; bottomLeft: XY; alignment: XY | null } }) | null
    work: Required<Work>
  }[]
}

const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => Uint8Array.from({ length: s.length / 2 }, (_, i) => parseInt(s.slice(2 * i, 2 * i + 2), 16))
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const counter = (): Required<Work> => ({ steps: 0, compared: 0, scanned: 0, maps: 0, second: 0, meshes: 0, probed: 0, reduced: 0 })

/** Rows of a module grid, most significant bit first, padded with zeros to whole bytes, as in encode-vectors.json. */
function rowsOf(modules: ArrayLike<number>, size: number): string[] {
  const out: string[] = []
  for (let y = 0; y < size; y++) {
    const row: number[] = []
    for (let x = 0; x < size; x += 8) {
      let b = 0
      for (let k = 0; k < 8; k++) b = (b << 1) | (x + k < size ? modules[y * size + x + k]! : 0)
      row.push(b)
    }
    out.push(hex(row))
  }
  return out
}

function gridOf(rows: string[], size: number): Uint8Array {
  const modules = new Uint8Array(size * size)
  rows.forEach((row, y) => {
    const bytes = unhex(row)
    for (let x = 0; x < size; x++) modules[y * size + x] = (bytes[x >> 3]! >> (7 - (x & 7))) & 1
  })
  return modules
}

function reading(r: NonNullable<ReturnType<typeof decodeModules>>): Reading {
  return { bytes: hex(r.bytes), text: r.text, version: r.version, ecc: r.ecc, mask: r.mask, eci: [...r.eci], corrected: r.corrected, mirrored: r.mirrored }
}

function symbolEntry(name: string, modules: ArrayLike<number>, size: number): Pack['symbols'][number] {
  const got = decodeModules(modules, size)
  return { name, size, rows: rowsOf(modules, size), result: got ? reading(got) : null }
}

function frameEntry(file: string, image: Grey): Pack['frames'][number] {
  const luminance = toLuminance(image.data, image.width, image.height, 1)
  const bits = binarise(luminance)
  const reduced = {} as Pack['frames'][number]['reduced']
  for (const f of [2, 4, 8] as const) {
    reduced[`${f}`] = Math.floor(image.width / f) >= 1 && Math.floor(image.height / f) >= 1 ? sha(shrink(luminance, f).data) : null
  }
  const finders = {} as Pack['frames'][number]['finders']
  const triples = {} as Pack['frames'][number]['triples']
  let placements: Pack['frames'][number]['placements'] = []
  for (const t of [0.5, 0.8] as const) {
    const found = findFinders(bits, t)
    finders[`${t}`] = found.map((f) => [f.x, f.y, f.moduleSize, f.count])
    const three = finderTriples(bits, found)
    triples[`${t}`] = three.map((triple) => ({
      finders: triple.map((f) => found.indexOf(f)) as [number, number, number],
      size: estimateSize(bits, triple) ?? null,
    }))
    // The sampling maps of the first triple of the strict scan, at its own size.
    if (t === 0.5 && three.length > 0) {
      placements = locate(bits, three[0]!).map((l) => ({
        size: l.size,
        alignment: l.alignment ? [l.alignment.x, l.alignment.y] : null,
        matrix: l.matrix!.map((v) => (Number.isFinite(v) ? v : null)),
      }))
    }
  }
  const work = counter()
  const got = decodeCounted(image, {}, work)
  const at = (p: { x: number; y: number }): XY => [p.x, p.y]
  return {
    file,
    width: image.width,
    height: image.height,
    luminance: sha(luminance.data),
    bits: sha(bits.data),
    reduced,
    finders,
    triples,
    placements,
    result: got
      ? {
          ...reading({ ...got, mirrored: got.mirrored }),
          inverted: got.inverted,
          location: {
            topLeft: at(got.location.topLeft),
            topRight: at(got.location.topRight),
            bottomLeft: at(got.location.bottomLeft),
            alignment: got.location.alignment ? at(got.location.alignment) : null,
          },
        }
      : null,
    work,
  }
}

/** Module positions of each codeword, in the order the bit stream is placed. */
function codewords(version: number): XY[][] {
  const grid = new Grid(version)
  const size = grid.size
  const [ec, g1, d1, g2] = blocksFor(version, 'L')
  const total = g1 * d1 + g2 * (d1 + 1) + (g1 + g2) * ec
  const bits: XY[] = []
  let upward = true
  for (let right = size - 1; right >= 1 && bits.length < total * 8; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step
      for (let i = 0; i < 2; i++) if (!grid.isReserved(right - i, y) && bits.length < total * 8) bits.push([right - i, y])
    }
    upward = !upward
  }
  return Array.from({ length: total }, (_, k) => bits.slice(8 * k, 8 * k + 8))
}

/** A copy of `modules` with one module turned over in each of the first `n` codewords. */
function damage(modules: Uint8Array, size: number, version: number, n: number): Uint8Array {
  const out = Uint8Array.from(modules)
  const places = codewords(version)
  for (let k = 0; k < n; k++) {
    const [x, y] = places[k]![3]!
    out[y * size + x]! ^= 1
  }
  return out
}

function fill(width: number, height: number, f: (x: number, y: number) => number): Grey {
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = f(x, y)
  return { data, width, height }
}

/** Modules drawn straight, `scale` pixels each, four modules of quiet zone; `lines` adds a dark row every third. */
function straight(modules: ArrayLike<number>, size: number, scale: number, lines = false): Grey {
  return fill((size + 8) * scale, (size + 8) * scale, (x, y) => {
    const mx = Math.floor(x / scale) - 4
    const my = Math.floor(y / scale) - 4
    const dark = (mx >= 0 && my >= 0 && mx < size && my < size && modules[my * size + mx] === 1) || (lines && y % 3 === 0)
    return dark ? 40 : 215
  })
}

function build(write: boolean): Pack {
  if (write) {
    rmSync(new URL(OWN, VECTORS), { recursive: true, force: true })
    mkdirSync(new URL(OWN, VECTORS), { recursive: true })
  }
  // Greyscale from RGBA: (77 R + 150 G + 29 B) >> 8, blended onto white by alpha.
  const random = prng(8128)
  const luminance: Pack['luminance'] = []
  for (const [width, height, opaque] of [[4, 2, true], [5, 3, false], [1, 1, false], [16, 4, false]] as const) {
    const rgba = Uint8Array.from({ length: width * height * 4 }, (_, i) => (opaque && i % 4 === 3 ? 255 : Math.floor(random() * 256)))
    luminance.push({ width, height, rgba: hex(rgba), grey: hex(toLuminance(rgba, width, height, 4).data) })
  }
  luminance.push({ width: 3, height: 1, rgba: 'ffffff00' + '000000ff' + '00000000', grey: hex(toLuminance(unhex('ffffff00000000ff00000000'), 3, 1, 4).data) })
  const enlargement: Pack['enlargement'] = []
  for (const [width, height, factor, bytes] of [
    [2, 2, 4, [0, 4, 0, 4]], [2, 2, 2, [0, 100, 200, 255]],
    [1, 2, 4, [4, 0]], [2, 2, 4, [0, 80, 170, 255]],
  ] as const) {
    const grey = Uint8Array.from(bytes)
    enlargement.push({ width, height, factor, grey: hex(grey), enlarged: hex(enlarge({ data: grey, width, height }, factor).data) })
  }
  // Contrast-only thresholds: faint content on flat paper, then noise and
  // black print, where no pixel would change side and the result is null.
  const contrastRandom = prng(2311)
  const contrast: Pack['contrast'] = []
  for (const [width, height, kind] of [[48, 48, 'faint'], [61, 45, 'faint'], [80, 41, 'faint'], [44, 40, 'noise'], [72, 48, 'print']] as const) {
    const grey = fill(width, height, (x, y) => {
      if (kind === 'noise') return Math.floor(contrastRandom() * 256)
      if (kind === 'print') return x > 15 && x < width - 16 && y > 15 && y < height - 16 && x % 7 < 3 && y % 9 < 6 ? 10 : 245
      return x > 13 && y > 11 && x < width - 17 && y < height - 9 ? 150 + Math.floor(contrastRandom() * 60) : 200
    })
    const blocks = levelBlocks(grey)!
    const changed = contrastThresholds(grey, blocks)
    contrast.push({ width, height, grey: hex(grey.data), thresholds: [...thresholds(grey, blocks).values], contrast: changed ? [...changed.values] : null })
  }

  // Module grids.
  const symbols: Pack['symbols'] = []
  const one = encode('CONFORMANCE 1', { ecc: 'L', version: 1 })
  symbols.push(symbolEntry('version 1-L, clean', one.modules, one.size))
  symbols.push(symbolEntry('version 1-L, an error in each of two codewords: corrected', damage(one.modules, one.size, 1, 2), one.size))
  symbols.push(symbolEntry('version 1-L, an error in each of three codewords: past the Table 9 capacity, no read', damage(one.modules, one.size, 1, 3), one.size))
  const two = encode('https://example.com/conformance', { ecc: 'M' })
  const transposed = Uint8Array.from({ length: two.size * two.size }, (_, i) => two.modules[(i % two.size) * two.size + Math.floor(i / two.size)]!)
  symbols.push(symbolEntry('mirrored: the grid transposed', transposed, two.size))
  const zero = new Grid(1)
  zero.placeData(new Uint8Array(26))
  symbols.push(symbolEntry('every data codeword zero: no read', zero.render('M', 0), zero.size))
  const seven = encode('https://example.com/conformance/version-seven/' + '0123456789'.repeat(6), { ecc: 'M', version: 7 })
  const blind = Uint8Array.from(seven.modules)
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) blind[(seven.size - 11 + j) * seven.size + i] = blind[i * seven.size + seven.size - 11 + j] = 0
  symbols.push(symbolEntry('version 7 with both version blocks blank: read from its size', blind, seven.size))
  const format = Uint8Array.from(two.modules)
  for (let i = 0; i < 3; i++) format[FORMAT_COORDS[i]![1] * two.size + FORMAT_COORDS[i]![0]]! ^= 1
  symbols.push(symbolEntry('three modules of one format copy turned over: read from the other', format, two.size))
  const built = (name: string, bits: number[]) => {
    const s = symbol(bits, 2, 'L', 1)
    symbols.push(symbolEntry(name, s.modules, s.size))
  }
  built('ECI 23, Windows 1252: the euro sign', [...seg.eci(23), ...seg.bytes(Uint8Array.of(0x80, 0x31), 8)])
  built('ECI 26, UTF-8, around a kanji segment', [...seg.eci(26), ...seg.bytes(Uint8Array.of(0xc3, 0xa9), 8), ...seg.kanji([0x0d9f], 8), ...seg.bytes(Uint8Array.of(0xc3, 0xa9), 8)])
  built('an ECI that names no character set this decoder knows: no text is guessed', [...seg.eci(900), ...seg.bytes(Uint8Array.of(0x68, 0x69), 8)])
  built('kanji mode', seg.kanji([0x0d9f, 0x1aaa], 8))
  built('hanzi mode, GB2312', seg.hanzi([0x122f, 0x0f23], 8))
  built('hanzi mode with another subset: no read', seg.hanzi([0x122f], 8, 2))
  built('numeric, alphanumeric and byte segments together', [...seg.numeric('0123456789', 10), ...seg.alnum('AB-12', 9), ...seg.bytes(Uint8Array.of(0x61, 0x62), 8)])

  // Pictures: the synthetic photographs already in decode-frames/, then ones made here for the paths those do not reach.
  const frames: Pack['frames'] = []
  const listed = (JSON.parse(readFileSync(new URL('decode-frames.json', VECTORS), 'utf8')) as { frames: { file: string }[] }).frames
  for (const f of listed) frames.push(frameEntry(`decode-frames/${f.file}`, readPng(new Uint8Array(readFileSync(new URL(`decode-frames/${f.file}`, VECTORS))))))
  const own = (name: string, image: Grey) => {
    const file = `${OWN}${name}.png`
    if (write) writeFileSync(new URL(file, VECTORS), writePng(image))
    frames.push(frameEntry(file, write ? image : readPng(new Uint8Array(readFileSync(new URL(file, VECTORS))))))
  }
  const noise = prng(1729)
  own('blank', fill(96, 64, () => 200))
  own('gradient', fill(120, 90, (x, y) => Math.floor((x * 255) / 120 + (y * 40) / 90) & 255))
  own('noise', fill(160, 120, () => Math.floor(noise() * 256)))
  own('finder-tiles', fill(200, 160, (x, y) => {
    const i = Math.floor((x % 20) / 2)
    const j = Math.floor((y % 20) / 2)
    return i < 7 && j < 7 && Math.max(Math.abs(i - 3), Math.abs(j - 3)) !== 2 ? 20 : 230
  }))
  const tiny = encode('7', { ecc: 'L', version: 1 })
  own('under-40-pixels', straight(tiny.modules, tiny.size, 1))
  const plain = encode('https://example.com/close-up', { ecc: 'M' })
  own('close-up-scan-lines', straight(plain.modules, plain.size, 24, true))
  const gated = Uint8Array.from(plain.modules)
  for (let i = 0; i < 3; i++) gated[FORMAT_COORDS[i]![1] * plain.size + FORMAT_COORDS[i]![0]]! ^= 1
  own('close-up-format-damaged', straight(gated, plain.size, 24, true))
  const lens = encode('https://example.com/m/' + 'conformance0123456789abcdefghijklmnopqrs', { ecc: 'M', version: 12 })
  own('bent-version-12', bent(lens.modules, lens.size, 4, 0.04))
  const curved = encode('https://example.com/s4', { ecc: 'M', version: 4 })
  own('bent-version-4', bent(curved.modules, curved.size, 4, 0.09))
  const nothing = new Grid(2)
  nothing.placeData(new Uint8Array(44))
  own('zero-codewords', straight(nothing.render('M', 0), nothing.size, 6))
  // Flat-block thresholds depend on polarity. These used to miss despite
  // the luminance inverse being readable; the small frame needs reduction.
  const inverted = encode('https://example.com/inverted/0123456789')
  for (const [name, scale, angle, mirror] of [
    ['inverted-flat-blocks', 3, 17, false],
    ['inverted-flat-blocks-mirrored', 3, 17, true],
    ['inverted-flat-blocks-small', 2, 0, false],
  ] as const) {
    const image = photograph(inverted.modules, inverted.size, { scale, angle, mirror, invert: true, shade: 0.7 })
    image.data = Uint8Array.from(image.data, (v) => Math.round(90 + v / 3))
    own(name, image)
  }
  // New recovery coverage: both BCH version copies identify 40 although the
  // original module-size estimate is 165; the hinted map needs a second look.
  own('version-hint-blur-40', versionHintPicture())
  // The true triple ranks seventh; agreeing headers admit a late exact-size map.
  own('overflow-perspective-40', overflowPicture())
  // Boundary continuation recovers these sheets without extra mesh searches.
  for (const scale of [2, 3] as const) own(`mesh-boundary-${scale}`, meshBoundaryPicture(scale).image)
  // The saved mesh reads only after all earlier paths fail, including at reduced size.
  for (const index of [16, 87] as const) own(`mesh-reading-${index}`, meshReadingPicture(index).image)
  for (const index of [32, 84, 89] as const) own(`starved-curvature-${index}`, starvedCurvaturePicture(index).image)

  // Separate conflicting-header retry: strong, weak, priority and sixth-attempt cases.
  for (const index of [32, 42, 72, 76] as const) own(`header-conflict-${index}`, headerConflictPicture(index).image)

  // Ordinary-only retained maps need the late alignment pass after earlier failures.
  for (const index of [73, 79, 88] as const) own(`ordinary-curvature-${index}`, ordinaryCurvaturePicture(index).image)
  for (const index of [120, 122] as const) own(`version-peer-${index}`, versionPeerPicture(index).image)
  // The same sampled geometry supports a retained mirrored format hypothesis.
  own('alternate-grid-90', alternateGridPicture().image)
  // Refined headers identify a different strict hypothesis without resampling.
  for (const index of [6, 122] as const) own(`header-rediscovery-${index}`, headerRediscoveryPicture(index).image)
  // A failed final-grid read can still use its existing same-call mesh.
  for (const index of [42, 39] as const) own(`selected-mesh-${index}`, selectedMeshPicture(index).image)
  // A fully measured sparse lattice supplies one terminal quadratic grid.
  for (const [group, index] of [['starvation', 16], ['alternate', 16], ['alternate', 18], ['header', 16], ['header', 18]] as const) {
    own(`quadratic-mesh-${group}-${index}`, quadraticMeshPicture(group, index).image)
  }
  // Repeated low-pitch finder sightings admit one terminal enlarged search.
  for (const index of [10, 46, 51, 92, 94] as const) own(`low-resolution-${index}`, lowResolutionPicture(index).image)
  // Faint codes on flat paper read only once flat blocks leave the mixed
  // averages, one of them by that search's second look, and a faint decoy.
  for (const name of ['dark', 'light', 'second-look', 'decoy', 'format-gate'] as const) own(`contrast-thresholds-${name}`, contrastPicture(name).image)
  own('intermediate-reduction-normal', intermediatePicture(false))
  own('intermediate-reduction-inverted', intermediatePicture(true))
  own('shifted-grid', shiftedGridPicture())

  const note =
    'Conformance vectors for ports of this encoder and decoder; vectors/README.md describes every field. ' +
    'Generated from the TypeScript implementation; the Kotlin port passes them unchanged. All payloads are made up.'
  // The standard's Table 9 and Annex E, so that a port need not own a copy of it.
  const tables = {
    blocks: EC_BLOCKS.map((levels) => levels.map((b) => [...b])),
    alignment: ALIGNMENT_CENTRES.map((centres) => [...centres]),
  }
  return { note, tables, luminance, enlargement, contrast, symbols, frames }
}

describe('conformance pack', () => {
  const writing = process.env.QR_WRITE_CONFORMANCE === '1'
  if (writing) writeFileSync(PACK, `${JSON.stringify(build(true), null, 1)}\n`)
  const pack = JSON.parse(readFileSync(PACK, 'utf8')) as Pack

  it('reaches every path of the decoder', () => {
    const f = pack.frames
    // The ordinary read, the second look, the mesh, the reduced sizes (a read and a refusal), and no read at all.
    expect(f.filter((x) => x.result && x.work.second === 0 && x.work.reduced === 0).length).toBeGreaterThan(30)
    expect(f.some((x) => x.result && x.work.second > 0)).toBe(true)
    expect(f.some((x) => x.result && x.work.second > 0 && x.work.meshes === 0)).toBe(true)
    expect(f.some((x) => x.result && x.work.meshes > 0)).toBe(true)
    expect(f.filter((x) => x.triples['0.5'].length > 0 && x.placements.length > 1).length).toBeGreaterThan(30)
    expect(f.some((x) => x.placements.some((p) => p.alignment))).toBe(true)
    expect(f.some((x) => x.result && x.work.reduced > 0)).toBe(true)
    expect(f.some((x) => !x.result && x.work.reduced > 0)).toBe(true)
    expect(f.some((x) => x.result?.inverted)).toBe(true)
    expect(f.some((x) => x.result?.mirrored)).toBe(true)
    expect(f.some((x) => x.result?.location.alignment)).toBe(true)
    expect(pack.symbols.some((s) => s.result === null)).toBe(true)
    expect(pack.symbols.some((s) => s.result?.corrected === 2)).toBe(true)
  })

  it('holds the tables of every version', () => {
    expect(pack.tables.blocks.length).toBe(40)
    expect(pack.tables.alignment.length).toBe(40)
    for (let version = 1; version <= 40; version++) {
      const size = 17 + 4 * version
      const centres = pack.tables.alignment[version - 1]!
      expect(centres.length, `version ${version}`).toBe(version === 1 ? 0 : Math.floor(version / 7) + 2)
      if (centres.length > 0) expect([centres[0], centres[centres.length - 1]]).toEqual([6, size - 7])
      // Every level's blocks hold the version's codewords between them.
      const totals = pack.tables.blocks[version - 1]!.map(([ec, g1, d1, g2]) => g1! * d1! + g2! * (d1! + 1) + (g1! + g2!) * ec!)
      expect(new Set(totals).size, `version ${version}`).toBe(1)
      ;(['L', 'M', 'Q', 'H'] as const).forEach((ecc, i) => expect(blocksFor(version, ecc)).toEqual(pack.tables.blocks[version - 1]![i]))
    }
  })

  it('converts RGBA to greyscale as recorded', () => {
    for (const v of pack.luminance) expect(hex(toLuminance(unhex(v.rgba), v.width, v.height, 4).data), `${v.width} x ${v.height}`).toBe(v.grey)
  })

  it('enlarges with the same interpolation and half-up rounding', () => {
    for (const v of pack.enlargement) {
      const enlarged = enlarge({ data: unhex(v.grey), width: v.width, height: v.height }, v.factor)
      expect(hex(enlarged.data), `${v.width} x ${v.height} by ${v.factor}`).toBe(v.enlarged)
    }
  })

  it('leaves flat blocks out of mixed threshold averages as recorded', () => {
    expect(pack.contrast.filter((v) => v.contrast !== null).length).toBeGreaterThanOrEqual(3)
    for (const v of pack.contrast) {
      const grey = { data: unhex(v.grey), width: v.width, height: v.height }
      const blocks = levelBlocks(grey)!
      expect([...thresholds(grey, blocks).values], `${v.width} x ${v.height}`).toEqual(v.thresholds)
      const changed = contrastThresholds(grey, blocks)
      expect(changed ? [...changed.values] : null, `${v.width} x ${v.height}`).toEqual(v.contrast)
    }
  })

  it('reads every module grid as recorded', () => {
    for (const v of pack.symbols) {
      const got = decodeModules(gridOf(v.rows, v.size), v.size)
      expect(got ? reading(got) : null, v.name).toEqual(v.result)
    }
  })

  it('gives every recorded stage, result and work count for each picture', () => {
    for (const v of pack.frames) {
      const image = readPng(new Uint8Array(readFileSync(new URL(v.file, VECTORS))))
      expect(frameEntry(v.file, image), v.file).toEqual(v)
    }
  })

  it('is what this decoder generates', () => {
    expect(build(false)).toEqual(pack)
  })
})
