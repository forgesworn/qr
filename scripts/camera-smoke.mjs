// Same camera entry and worker as a consumer, including CSP inheritance.
// Only replace the physical source. Play, draw, transfer and stop are real.
import { start } from '../dist/camera.js'
import { drawCanvas, encode } from '../dist/index.js'

const canvas = document.createElement('canvas')
const video = document.createElement('video')
document.body.append(video)
const text = 'QR CAMERA 0427'
drawCanvas(canvas, encode(text), { width: 348, margin: 4 })
const stream = canvas.captureStream(15)
const timer = setInterval(() => canvas.getContext('2d').drawImage(canvas, 0, 0), 80)
Object.defineProperty(navigator, 'mediaDevices', { value: {
  async getUserMedia({ audio, video }) {
    if (audio !== false || video.facingMode.ideal !== 'environment') throw Error('Unexpected constraints')
    return stream
  },
} })
const expected = document.body.dataset.backend
const timeout = setTimeout(() => finish({ error: 'Timeout' }), 15000)
const camera = start(video, (value, frame) => {
  if (value !== text || frame.backend !== expected) finish({ error: 'Wrong text or backend' })
  else finish({ backend: frame.backend, exact: true })
}, { onError: error => finish({ error: String(error) }) })

function finish(result) {
  clearTimeout(timeout)
  clearInterval(timer)
  camera.stop()
  if (video.srcObject || stream.getTracks().some(track => track.readyState !== 'ended')) result.error = 'Live track after stop'
  void fetch('result', { method: 'POST', body: JSON.stringify(result) })
}
