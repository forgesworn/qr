# Generate and read QR codes in a browser with TypeScript

`@forgesworn/qr` generates standard QR codes and reads them from canvas,
uploaded images or camera frames. It runs locally with no runtime dependencies.
Use `decode` for one QR Code Model 2 symbol per call or start a camera worker.

## Try it

This demo uses the full `decode` search. Try the small, faint QR code from the
[conformance pack](../vectors/conformance/contrast-thresholds-dark.png),
or an image you choose. Images you choose stay in the browser. The demo
scales down images whose longest side exceeds 1,600 pixels.

For a smaller download, the [homepage examples](index.md) use
[`decodeCompact`](../README.md#keep-the-browser-download-small). That reader
measured 16.5 kB gzipped and read 180 of 184 [test photos](CHOOSING.md#photograph-comparison)
correctly.

<!-- demo controls -->

## Generate a code and read it back

Add the package to an existing browser project with a bundler.

```sh
npm install @forgesworn/qr
```

Add a canvas to the page.

```html
<canvas id="qr" aria-label="Example QR code"></canvas>
```

Run this in your TypeScript entry point.

```ts
import { decode, drawCanvas, encode } from '@forgesworn/qr'

const canvas = document.querySelector<HTMLCanvasElement>('#qr')!
const text = 'https://example.com/qr-demo'
drawCanvas(canvas, encode(text))

const context = canvas.getContext('2d')!
const frame = context.getImageData(0, 0, canvas.width, canvas.height)
const result = decode(frame)
console.assert(result?.text === text)
```

Use `toSvg(encode(text))` when you need a standalone SVG string. The library
adds a four-module quiet zone to the renderers by default.

## Camera options

Use [`start(video, onRead, options)`](../README.md#scan-with-the-camera)
from the npm entry `@forgesworn/qr/camera`. It requests video only and
prefers the rear camera. The app supplies the viewfinder. Stop scanning
when hidden or dismissed. A disabled camera or blocked worker ends the
session and calls `onError` if supplied.

- `video` overrides video constraints. `onStream(stream)` runs after playback starts.
- `maxSide` defaults to 1280 pixels. `interval` defaults to 80 ms after a reply.
  `region(video)` can return a crop `{ sx, sy, sw, sh }` in video pixels,
  `false` to skip a sample or `undefined` for the whole view.
- `onRead(text, frame)` receives the first text plus the sampled width,
  height, backend and hits. `maxCodes` defaults to one. Values up to four
  try masked reads for separate codes. Overlapping or obscured codes may
  be missed. Each hit has text and estimated centre and size in sampled pixels.
- `onFrame(frame, elapsedMs)` reports each result including misses. This measures
  transfer and worker time. For a still image pass a decoder from `createDecoder()`
  and unpadded RGBA to `readCodes(decoder, image, limit)` for the same hit format.
- Serve `qr.wasm` beside the camera module or let your bundler emit that
  asset. For a single-file build, pass its bytes as `wasm: Uint8Array`.
  Set `wasm: false` for TypeScript only. All three paths use a blob worker.
  Permit `blob:` in `worker-src` and, for WASM, `'wasm-unsafe-eval'` in
  `script-src`. The fetched asset needs permission in `connect-src`.
  JavaScript evaluation permission is unnecessary.

## Read a camera frame

Use a reusable decoder for successive frames. Pass a video element that is
already playing and a scratch canvas. Call `scanFrame` a few times a second,
and call `scanner.reset()` when you switch cameras.

```ts
import { createDecoder } from '@forgesworn/qr'

const scanner = createDecoder()

function scanFrame(video: HTMLVideoElement, scratch: HTMLCanvasElement) {
  const { videoWidth: width, videoHeight: height } = video
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !width || !height) return
  if (scratch.width !== width) scratch.width = width
  if (scratch.height !== height) scratch.height = height

  const context = scratch.getContext('2d', { willReadFrequently: true })!
  context.drawImage(video, 0, 0, width, height)
  return scanner.decode(context.getImageData(0, 0, width, height))
}
```

The result includes text, bytes and location, or is `undefined` when no code
reads. For a complete camera example with permission handling and cleanup,
see the [camera recipe](../README.md#scan-with-the-camera).

For independent frames, the
[video reader](../README.md#decode-independent-video-frames-with-a-small-download)
pairs a short search with a small WebAssembly module. With this option,
the application provides the module bytes and owns the frame queue.
Use the tracked scanner above when you want to follow the same code.

## Scan independent frames with a small download

For a stream where each frame might contain a different code, load the
video module once. This browser example uses a bundler that serves
`videoUrl` as a static asset. Host that asset with your app for offline use.
The reader processes the supplied pixels locally.

```ts
import { loadVideoReader, videoUrl } from '@forgesworn/qr/video'

const response = await fetch(videoUrl)
if (!response.ok) throw new Error('Could not load the QR pixel module')
const reader = await loadVideoReader(await response.arrayBuffer())

export function readFrame(frame: ImageData) {
  return reader.decode(frame)?.text
}
```

Call `reader.reset()` between streams to release the previous pixel workspace.
The video reader can miss small or damaged symbols. Use the main `decode`
function for a still photo when recovery matters more than speed.

## Migrate from jsQR

`jsQR(rgba, width, height)?.data` becomes
`decode({ data: rgba, width, height })?.text`. Use `result.bytes` for the raw
payload. See the [migration guide](../README.md#migrating-from-another-library)
for option and position differences. Use the
[comparison and fit guide](CHOOSING.md) if you also need other barcode formats.
