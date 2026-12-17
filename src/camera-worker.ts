import { createDecoder, type Decoder } from './scanner.js'
import { loadWasm } from './wasm.js'
import type { CameraFrame } from './camera.js'
import { readCodes } from './camera-codes.js'

type Init = { wasm: string | Uint8Array | undefined }
type Frame = { data: Uint8ClampedArray; width: number; height: number; maxCodes: number }
let decoder: Decoder
let backend: CameraFrame['backend'] = 'typescript'

async function initialise(wasm: Init['wasm']): Promise<void> {
  if (typeof AbortController === 'undefined') {
    decoder = createDecoder()
    return
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    if (wasm && typeof WebAssembly !== 'undefined') {
      let bytes: Uint8Array | ArrayBuffer
      if (typeof wasm === 'string') {
        const response = await fetch(wasm, { redirect: 'error', credentials: 'omit', signal: controller.signal })
        if (!response.ok) throw new Error('Cannot load QR module')
        bytes = await response.arrayBuffer()
      } else bytes = wasm
      decoder = (await loadWasm(bytes)).createDecoder()
      backend = 'wasm'
    }
  } catch {
    // Blocked compilation, unavailable bytes or unsupported module.
  } finally {
    clearTimeout(timeout)
  }
  decoder ??= createDecoder()
}

self.onmessage = async ({ data }: MessageEvent<Init | Frame>) => {
  if ('wasm' in data) {
    await initialise(data.wasm)
    self.postMessage({ ready: true })
    return
  }
  try {
    let hits
    try {
      hits = readCodes(decoder, data, data.maxCodes)
    } catch (error) {
      if (backend !== 'wasm') throw error
      decoder = createDecoder()
      backend = 'typescript'
      hits = readCodes(decoder, data, data.maxCodes)
    }
    self.postMessage({ hits, width: data.width, height: data.height, backend } satisfies CameraFrame)
  } catch {
    self.postMessage({ failed: true })
  }
}
