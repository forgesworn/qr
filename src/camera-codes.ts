import type { Decoder } from './scanner.js'
import type { CameraHit } from './camera.js'
import type { ImageLike } from './image.js'

/** Read one to four separate codes from an unpadded RGBA image using a supplied decoder. */
// Finder centres sit 3.5 modules inside the symbol. Estimate the outside
// corners under an affine projection for framing and a second, masked read.
export function readCodes(decoder: Decoder, frame: ImageLike, limit = 1): CameraHit[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4) throw new RangeError('Expected one to four codes')
  if (frame.data.length !== frame.width * frame.height * 4) throw new RangeError('Expected unpadded RGBA')
  const hits: CameraHit[] = []
  let image = frame
  while (hits.length < limit) {
    const result = decoder.decode(image)
    if (!result) break
    const { topLeft: a, topRight: b, bottomLeft: c } = result.location
    const scale = 1 + 7 / (10 + 4 * result.version)
    const cx = (b.x + c.x) / 2, cy = (b.y + c.y) / 2
    const w = (Math.abs(b.x - a.x) + Math.abs(c.x - a.x)) * scale
    const h = (Math.abs(b.y - a.y) + Math.abs(c.y - a.y)) * scale
    hits.push({ text: result.text, cx, cy, w, h })
    if (hits.length === limit) break
    if (image === frame) image = { ...frame, data: frame.data.slice() }
    const left = Math.max(0, Math.floor(cx - w / 2)), right = Math.min(image.width, Math.ceil(cx + w / 2))
    const top = Math.max(0, Math.floor(cy - h / 2)), bottom = Math.min(image.height, Math.ceil(cy + h / 2))
    for (let y = top; y < bottom; y++) {
      const row = y * image.width
      image.data.fill(255, (row + left) * 4, (row + right) * 4)
    }
  }
  return hits
}
