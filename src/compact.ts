import { imageLayout, type DecodeOptions, type ImageLike } from './image.js'
import { binarise, contrastThresholds, enlarge, invert, invertLuminance, levelBlocks, shrink, thresholds, toLuminance, type Luminance, type Thresholds } from './binarise.js'
import { edgesOf, finderTriples, findFinders, locate } from './locate.js'
import { agreementRead, formatAgrees, keep, secondLook, type Candidate } from './refine.js'
import { readSymbol, readVersion, type ModuleReader } from './symbol.js'
import { shiftedGrid, where, type DecodeResult } from './decode.js'

/**
 * Smaller tree-shaken picture reader. Uses the ordinary symbol checks and
 * a shorter search. Prefer decode when recovering difficult images matters.
 */
export function decodeCompact(image: ImageLike, options: DecodeOptions = {}): DecodeResult | undefined {
  const { width, height, stride, channels, inversion } = imageLayout(image, options)
  const grey = toLuminance(image.data, width, height, channels, stride)
  const blocks = levelBlocks(grey)
  const levels = thresholds(grey, blocks)
  if (levels.uniform) return undefined
  let small = false, shift = false

  // Keep this search independent of the full decoder's deferred recovery
  // queues so a bundle using only this entry can omit them entirely.
  function pass(plane: Luminance, t: Thresholds, scale: number, strict = true, inverse = false): DecodeResult | undefined {
    if (t.uniform) return undefined
    // Four passes × two triples × three sizes × at most six maps.
    let remaining = strict ? 30 : 144
    const bits = binarise(plane, t)
    const edges = edgesOf(bits)
    const candidates: Candidate[] = []
    search: for (const inverted of [false, true]) {
      if (inverse ? inverted : inversion === (inverted ? 'normal' : 'inverted')) continue
      const binary = inverted ? invert(bits) : bits
      for (const tolerance of [0.5, 0.8]) {
        const ranked = finderTriples(binary, findFinders(binary, tolerance, undefined, edges))
        for (const triple of ranked.slice(0, 2)) {
          if (!strict && triple.reduce((n, f) => n + f.moduleSize, 0) <= 7.5) small = true
          const first = locate(binary, triple, undefined, undefined, edges)
          if (!first.length) continue
          for (const delta of [0, -4, 4]) {
            if (remaining === 0) break search
            const maps = delta ? locate(binary, triple, first[0]!.size + delta, undefined, edges) : first
            for (const location of maps) {
              if (remaining === 0) break search
              remaining--
              const { size, project } = location
              const sample: ModuleReader = (x, y) => {
                const p = project(x, y)
                return p.x >= 0 && p.y >= 0 && p.x < plane.width && p.y < plane.height &&
                  binary.data[Math.floor(p.y) * plane.width + Math.floor(p.x)] === 1
              }
              const header = agreementRead(sample, size)
              if (strict && !header) continue
              const transpose: ModuleReader = (x, y) => sample(y, x)
              for (const mirrored of [false, true]) {
                const at = mirrored ? transpose : sample
                const result = readSymbol(at, size)
                if (result && (!strict || formatAgrees(at, size, result.ecc, result.mask))) {
                  return { ...result, mirrored, inverted: inverse || inverted, location: where(location, scale) }
                }
              }
              if (header) {
                const version = readVersion(header.mirrored ? transpose : sample, size)
                if (version === undefined || version * 4 + 17 === size) keep(candidates, { ...header, location, inverted })
              }
            }
          }
        }
      }
    }
    if (!strict && candidates.length) shift = true
    for (const candidate of candidates) {
      const result = secondLook(plane, t, candidate, undefined, strict)
      if (result) return { ...result, mirrored: candidate.mirrored, inverted: inverse || candidate.inverted,
        location: where(candidate.location, scale) }
    }
    return undefined
  }

  const direct = pass(grey, levels, 1, false)
  if (direct) return direct
  if (Math.min(width, height) >= 42) {
    const half = shrink(grey, 2)
    const reduced = pass(half, thresholds(half), 2)
    if (reduced) return reduced
  }
  if (inversion !== 'normal') {
    const negative = invertLuminance(grey)
    const inverted = pass(negative, thresholds(negative), 1, true, true)
    if (inverted) return inverted
  }
  const contrast = blocks && contrastThresholds(grey, blocks)
  if (contrast) {
    const result = pass(grey, contrast, 1)
    if (result) return result
  }
  if (small && width * height <= 512 * 512) {
    const large = enlarge(grey, 4)
    const enlarged = pass(large, thresholds(large), 0.25)
    if (enlarged) return enlarged
  }
  if (shift && blocks && width * height <= 512 * 512) {
    return shiftedGrid(grey, plane => pass(plane, thresholds(plane), 1))
  }
  return undefined
}
