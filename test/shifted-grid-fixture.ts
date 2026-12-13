import { encode } from '../src/encode.js'
import { photograph } from './photo.js'

export function shiftedGridPicture() {
  const qr = encode('GRID-SHIFT', { version: 3, ecc: 'M' })
  return photograph(qr.modules, qr.size, {
    scale: 3.5, angle: 5, perspective: 0.36, noise: 60, shade: 0.6, seed: 220, mirror: true,
  })
}
