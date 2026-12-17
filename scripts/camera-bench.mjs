// Serve from the built repository root. This page runs entirely on synthetic
// pixels. It never opens a physical camera or transmits image or QR data.
import { encode } from '../dist/index.js'
import { start } from '../dist/camera.js'

const sampleCount = 40, warmup = 8
const text = 'CAMERA FIXTURE 0427 ' + '0123456789'.repeat(10)
const qr = encode(text, { ecc: 'M' })
const canvas = document.createElement('canvas')
const ctx = canvas.getContext('2d')
// Provide an identical canvas as the drawImage source on both browsers.
// This bypasses video playback and any platform-specific colour conversion.
const video = Object.assign(canvas, {
  play: async () => {}, pause: () => {}, readyState: 2,
})
video.style.width = '240px'
document.body.append(video)
Object.defineProperty(navigator, 'mediaDevices', { value: {
  getUserMedia: () => Promise.resolve({ getTracks: () => [] }),
} })

// Time the packaged worker from transferable submission to reply. This
// excludes playback, frame capture, module loading and the sample interval.
let record
window.Worker = class extends Worker {
  constructor(...args) {
    super(...args)
    this.addEventListener('message', ({ data }) => {
      if (!data.ready) record(data, performance.now() - this.sent)
    })
  }
  postMessage(data, ...args) {
    this.sent = performance.now()
    super.postMessage(data, ...args)
  }
}
function trial(width, height, backend, blank) {
  video.videoWidth = canvas.width = width
  video.videoHeight = canvas.height = height
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, height)
  const scale = Math.floor(height / (qr.size + 8) * 0.55)
  ctx.fillStyle = 'black'
  if (!blank) for (let i = 0; i < qr.modules.length; i++) {
    if (qr.modules[i]) ctx.fillRect(Math.floor(width / 2 + (i % qr.size - qr.size / 2) * scale),
      Math.floor(height / 2 + (Math.floor(i / qr.size) - qr.size / 2) * scale), scale, scale)
  }
  return new Promise((resolve, reject) => {
    const samples = []
    const timer = setTimeout(() => fail(Error('Camera timeout')), 45000)
    function fail(error) { clearTimeout(timer); camera.stop(); reject(error) }
    record = (frame, elapsed) => {
      if (frame.backend !== backend || frame.width !== width || frame.height !== height ||
          frame.hits.length !== (blank ? 0 : 1) || (!blank && frame.hits[0].text !== text)) {
        fail(Error('Unexpected frame or reader ' + [frame.backend, width, height, blank]))
        return
      }
      samples.push(elapsed)
      if (samples.length < warmup + sampleCount) return
      clearTimeout(timer)
      camera.stop()
      const ms = samples.slice(warmup).map(n => Number(n.toFixed(3)))
      const ordered = [...ms].sort((a, b) => a - b)
      resolve({ width, height, backend, blank, ms, median: (ordered[19] + ordered[20]) / 2, p95: ordered[37] })
    }
    const camera = start(video, () => {}, { interval: 0, wasm: backend === 'wasm' ? undefined : false, onError: fail })
  })
}
const status = document.querySelector('pre')
const results = []
try {
  for (const [width, height] of [[640, 480], [1280, 720]]) {
    for (const blank of [false, true]) for (const backend of ['wasm', 'typescript']) {
      status.textContent = 'QR worker benchmark ' + (results.length + 1) + '/8'
      results.push(await trial(width, height, backend, blank))
    }
  }
  status.textContent = 'QR worker benchmark complete. You can close this tab.'
  await fetch('result', { method: 'POST', body: JSON.stringify({ userAgent: navigator.userAgent, warmup, sampleCount, results }) })
} catch (error) {
  status.textContent = String(error)
  await fetch('result', { method: 'POST', body: JSON.stringify({ error: String(error) }) })
}
