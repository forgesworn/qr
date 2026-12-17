import { afterEach, describe, expect, it, vi } from 'vitest'
import { readCodes, start } from '../src/camera.js'
import { createDecoder, encode } from '../src/index.js'

function setup() {
  vi.useFakeTimers()
  const tracks = [0, 1].map(() => ({ stop: vi.fn(), addEventListener: vi.fn() }))
  const stream = { getTracks: () => tracks }
  const getUserMedia = vi.fn(async () => stream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const context = { drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(4) }) }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: (_: {data: unknown}) => {}, onerror: () => {} }
  vi.stubGlobal('Worker', class { constructor() { return worker } })
  const video = { videoWidth: 1920, videoHeight: 1080, readyState: 2, play: vi.fn(async () => {}),
    pause: vi.fn(), srcObject: null } as unknown as HTMLVideoElement
  return { getUserMedia, tracks, worker, video, onRead: vi.fn(), onError: vi.fn() }
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('camera ownership', () => {
  it('releases late permission without disturbing a subsequent preview', async () => {
    const { getUserMedia, video, onRead, tracks } = setup()
    const camera = start(video, onRead)
    camera.stop()
    camera.stop()
    await vi.advanceTimersByTimeAsync(0)
    expect(getUserMedia).toHaveBeenCalledWith({ audio: false, video: expect.objectContaining({ facingMode: { ideal: 'environment' } }) })
    expect(video.play).not.toHaveBeenCalled()
    for (const track of tracks) expect(track.stop).toHaveBeenCalledTimes(1)
  })

  it('waits for a reply before sampling, ignores late reads and releases every track', async () => {
    const { video, worker, onRead, tracks } = setup()
    const onFrame = vi.fn()
    const camera = start(video, onRead, { interval: 100, onFrame })
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.postMessage).toHaveBeenCalledTimes(1)
    worker.onmessage({ data: { ready: true } })
    await vi.advanceTimersByTimeAsync(5000)
    expect(worker.postMessage).toHaveBeenCalledTimes(2)
    expect(worker.postMessage.mock.calls[1]![0]).toMatchObject({ width: 1280, height: 720 })
    const result = { data: { hits: [{ text: 'FIXTURE' }] } }
    worker.onmessage(result)
    await vi.advanceTimersByTimeAsync(99)
    expect(worker.postMessage).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(worker.postMessage).toHaveBeenCalledTimes(3)
    camera.stop()
    worker.onmessage(result)
    expect(onFrame).toHaveBeenCalledTimes(1)
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(video.srcObject).toBeNull()
    expect(worker.terminate).toHaveBeenCalledOnce()
    for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce()
  })

  it.each(['play', 'worker', 'callback'])('shuts down on %s failure', async failure => {
    const { video, worker, onRead, tracks, onError } = setup()
    if (failure === 'play') vi.mocked(video.play).mockRejectedValue(new Error())
    if (failure === 'callback') onRead.mockImplementation(() => { throw new Error() })
    start(video, onRead, { onError })
    await vi.advanceTimersByTimeAsync(0)
    if (failure === 'worker') worker.onerror()
    if (failure === 'callback') worker.onmessage({ data: { hits: [{ text: 'TEST' }] } })
    expect(onError).toHaveBeenCalledOnce()
    for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce()
  })

  it('finds a second code outside the first without modifying the frame', () => {
    const width = 640, height = 240
    const data = new Uint8ClampedArray(width * height * 4).fill(255)
    for (const [offset, text] of [[45, 'ONE'], [426, 'TWO']] as const) {
      const qr = encode(text)
      for (let i = 0; i < qr.modules.length; i++) if (qr.modules[i]) {
        const x = offset + (i % qr.size) * 6, y = 50 + Math.floor(i / qr.size) * 6
        for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) {
          const p = ((y + j) * width + x + k) * 4
          data.fill(0, p, p + 3)
        }
      }
    }
    const copy = data.slice()
    expect(readCodes(createDecoder(), { width, height, data }, 2).map(hit => hit.text).sort()).toEqual(['ONE', 'TWO'])
    expect(data.every((v, i) => copy[i] === v)).toBe(true)
  })
})
