export { readCodes } from './camera-codes.js'

/** A decoded text and its estimated bounding box in the sampled image. */
export interface CameraHit { text: string; cx: number; cy: number; w: number; h: number }
export interface CameraFrame {
  readonly backend: 'wasm' | 'typescript'
  readonly width: number
  readonly height: number
  readonly hits: readonly CameraHit[]
}
export interface CameraOptions {
  /** Video constraints merged over a preference for the rear camera. Audio is always off. */
  video?: MediaTrackConstraints
  /** Longest sampled side, in pixels. Default 1280. */
  maxSide?: number
  /** Wait after a completed read, in milliseconds. Default 80. */
  interval?: number
  /** Try further masked reads, up to four codes in total. Default one. */
  maxCodes?: number
  /** Return a source crop, false to skip a frame, or undefined for the full picture. */
  region?: (video: HTMLVideoElement) => { sx: number; sy: number; sw: number; sh: number } | false | undefined
  /** Supply packaged bytes for offline bundles, or false to use TypeScript. */
  wasm?: Uint8Array | false
  /** Called after shutdown if permission, playback, capture or the worker fails. */
  onError?: (error: unknown) => void
  /** Includes misses. Elapsed time covers transfer and the worker reply. */
  onFrame?: (frame: CameraFrame, elapsedMs: number) => void
  /** Called once after playback starts, for example to configure focus. */
  onStream?: (stream: MediaStream) => void
}

export interface Camera { stop(): void }

/**
 * Start immediately, returning a handle that can cancel even a pending
 * permission request. The callback receives the first text and all hits.
 */
export function start(video: HTMLVideoElement, onRead: (text: string, frame: CameraFrame) => void, options: CameraOptions = {}): Camera {
  const { maxSide = 1280, interval = 80, maxCodes = 1 } = options
  if (!Number.isSafeInteger(maxSide) || maxSide < 1 || maxSide > 4096 ||
      !Number.isFinite(interval) || interval < 0 || interval > 2147483647 ||
      !Number.isInteger(maxCodes) || maxCodes < 1 || maxCodes > 4) throw new RangeError('Invalid camera limits')

  let stream: MediaStream | undefined
  let worker: Worker | undefined
  let url: string | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const release = (opened: MediaStream) => {
    for (const track of opened.getTracks()) track.stop()
  }
  function stop(): void {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
    if (stream) {
      release(stream)
      if (video.srcObject === stream) {
        video.pause()
        video.srcObject = null
      }
    }
  }
  function fail(error: unknown): void {
    if (stopped) return
    stop()
    options.onError?.(error)
  }
  async function open(): Promise<void> {
    const opened = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, ...options.video },
    })
    if (stopped) { release(opened); return }
    stream = opened
    for (const track of stream.getTracks()) {
      track.addEventListener('ended', () => fail(new Error('Camera disconnected')), { once: true })
    }
    video.muted = true
    video.playsInline = true
    video.srcObject = opened
    await video.play()
    if (stopped) return
    options.onStream?.(opened)
    if (stopped) return
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Camera capture unavailable')
    url = URL.createObjectURL(new Blob(['__QR_WORKER__'], { type: 'text/javascript' }))
    const reader = worker = new Worker(url)
    let submitted = 0
    const sample = () => {
      if (stopped) return
      try {
        if (video.srcObject !== opened) { stop(); return }
        const { videoWidth, videoHeight } = video
        const region = video.readyState >= 2 && videoWidth && videoHeight ? options.region?.(video) : false
        if (stopped) return
        if (region === false) { timer = setTimeout(sample, Math.max(interval, 32)); return }
        const { sx, sy, sw, sh } = region ?? { sx: 0, sy: 0, sw: videoWidth, sh: videoHeight }
        const scale = Math.min(1, maxSide / Math.max(sw, sh))
        const width = Math.max(1, Math.round(sw * scale)), height = Math.max(1, Math.round(sh * scale))
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        context.drawImage(video, sx, sy, sw, sh, 0, 0, width, height)
        const { data } = context.getImageData(0, 0, width, height)
        // Only a reply from the worker schedules the next capture.
        submitted = performance.now()
        reader.postMessage({ width, height, data, maxCodes }, [data.buffer])
      } catch (error) { fail(error) }
    }
    reader.onerror = reader.onmessageerror = () => fail(new Error('Camera worker unavailable'))
    reader.onmessage = ({ data }: MessageEvent<CameraFrame | { ready: true } | { failed: true }>) => {
      if (stopped) return
      if ('failed' in data) { fail(new Error('Camera decode failed')); return }
      if ('ready' in data) { sample(); return }
      try {
        options.onFrame?.(data, performance.now() - submitted)
        if (!stopped && data.hits[0]) onRead(data.hits[0].text, data)
      } catch (error) { fail(error); return }
      if (!stopped) timer = setTimeout(sample, interval)
    }
    let wasm: string | Uint8Array | undefined = options.wasm || undefined
    if (options.wasm === undefined) {
      try { wasm = new URL('./qr.wasm', import.meta.url).href } catch { /* Non-module bundle */ }
    }
    reader.postMessage({ wasm })
  }
  void open().catch(fail)
  return { stop }
}
