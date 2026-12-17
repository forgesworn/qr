# @forgesworn/qr

**Generate QR codes and read them back, entirely on the device.** ForgeSworn QR
is a TypeScript QR code generator and scanner for browsers, workers and Node.
Turn text or bytes into an SVG, canvas image or terminal code. Read a screenshot,
a tilted label or a camera frame without sending pixels to a server.

[Try a difficult scan](https://forgesworn.github.io/qr/) ·
[Read your own image](https://forgesworn.github.io/qr/browser.html#try-it) ·
[Compare QR libraries](https://forgesworn.github.io/qr/choosing.html) ·
[API](#api)

```sh
npm install @forgesworn/qr
```

```js
import { encode, toSvg, decodeModules } from '@forgesworn/qr'

const ticket = encode('TICKET-0427')
const svg = toSvg(ticket)
const read = decodeModules(ticket.modules, ticket.size)
console.log(read?.text) // TICKET-0427
```

For an image, use `decode(imageData)?.text` with pixels from a canvas.
[See a complete browser example](https://forgesworn.github.io/qr/browser.html#generate-a-code-and-read-it-back).

**Needs** ES modules in a modern browser or Node.js 22.13+. No runtime
dependencies, network requests, account or API key. WebAssembly is optional.

## Why use it?

- **Recover more difficult photos.** ForgeSworn QR 0.3.18 read **181 of 184**
  labelled regression photos exactly with **zero wrong texts**.
  ZXing-WASM 3.1.9 read 171, jsQR 1.4.0 read 155 and Paul Miller’s qr 0.7.2
  read 144. All four rejected all 64 standard negatives. [Check the cases and limits](https://forgesworn.github.io/qr/choosing.html#photograph-comparison).
- **Keep the download small.** If you only need to generate SVGs, import
  `encode` and `toSvg`. For reading, [`decodeCompact`](#keep-the-browser-download-small)
  took 16,520 bytes gzipped and read 180 of the 184 photos.
- **Keep the camera responsive.** Use [`createDecoder()`](#repeated-camera-frames)
  to follow one code. The separate [video reader](#decode-independent-video-frames-with-a-small-download)
  measured 16,900 bytes gzipped including WASM and led all three rivals
  on median and p95 scan time in our [M4 release run](https://github.com/forgesworn/qr/releases/tag/v0.3.18).
  It read 174 photos. Use full `decode` for difficult stills.
- **Fit more text into a small symbol.** The encoder mixes numeric,
  alphanumeric and byte segments to minimise the bit count. It supports QR
  Code Model 2 versions 1–40 and error correction L, M, Q and H.

Your app supplies pixels and handles permissions. Each call reads one QR code.
Compare on your own camera and treat the decoded contents as untrusted input.

[Browser demo](https://forgesworn.github.io/qr/browser.html#try-it) ·
[npm](https://www.npmjs.com/package/@forgesworn/qr) ·
[JSR](https://jsr.io/@forgesworn/qr) ·
[Kotlin/JVM](https://forgesworn.github.io/qr/kotlin.html) ·
[Native Rust](https://crates.io/crates/forgesworn-qr) ·
[Embedded Rust without a heap](https://forgesworn.github.io/qr/embedded.html) ·
[Releases](https://github.com/forgesworn/qr/releases)

## Contents

- [Install](#install)
- [Recipes: making codes](#recipes-making-codes)
- [Recipes: reading codes](#recipes-reading-codes)
- [API](#api)
- [Common mistakes](#common-mistakes)
- [Migrating from another library](#migrating-from-another-library)
- [Network requests](#network-requests)
- [How the decoder works](#how-the-decoder-works)
- [How it is tested](#how-it-is-tested)
- [Kotlin](#kotlin)
- [Rust and WebAssembly](#rust-and-webassembly)
- [Development](#development)

## Install

```bash
npm install @forgesworn/qr
```

ESM only (`import`, not `require`). Node.js 22.13 or later, or any browser
with ES2022 modules. Types are included. The API is still pre-1.0, so pin
the version; changes are listed in [CHANGELOG.md](CHANGELOG.md).

JSR uses the same TypeScript API, including the optional WASM entry point:

```ts
import { encode, toSvg } from 'jsr:@forgesworn/qr@0.3.19'
import { loadWasm, wasmUrl } from 'jsr:@forgesworn/qr@0.3.19/wasm'
```

For Deno projects, `deno add jsr:@forgesworn/qr@0.3.19` adds the package to your
configuration. Continue to use npm for the ordinary Node/bundler installation.
See [distribution](docs/DISTRIBUTION.md) for registry publication status and
verification.

## Recipes: making codes

The recipes show the imports and operations needed for each integration.
Browser examples assume the named elements exist in your page.
`encode` is synchronous and returns a plain object; the renderers turn
that object into something to show.

### An SVG in the page

```ts
import { encode, toSvg } from '@forgesworn/qr'

const qr = encode('https://example.com/')
const svg = toSvg(qr, { title: 'Link to example.com' })

document.querySelector('#qr')!.innerHTML = svg
```

The SVG has a `viewBox` and no fixed size, so it fills its container: size
it with CSS. `title` becomes the accessible name. As an image source:

```ts
import { encode, toSvg } from '@forgesworn/qr'

const img = document.querySelector('img')!
img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(toSvg(encode('https://example.com/')))
```

### A canvas, and a PNG to download

```ts
import { drawCanvas, encode } from '@forgesworn/qr'

const canvas = document.querySelector('canvas')!
drawCanvas(canvas, encode('https://example.com/'), { width: 512 })

canvas.toBlob((png) => {
  if (!png) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(png)
  link.download = 'code.png'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 0)
})
```

`drawCanvas` resizes the canvas to exactly `width` pixels square and puts
module edges on whole pixels. `width` must be a whole number of at least
one pixel a module, margin included, or it throws a `RangeError`. It takes
an `OffscreenCanvas` too.

### A terminal, or a file, from Node

```ts
import { writeFileSync } from 'node:fs'
import { encode, toSvg, toTerminal } from '@forgesworn/qr'

const qr = encode('https://example.com/')
console.log(toTerminal(qr))                  // dark terminal; { ink: 'dark' } for a light one
writeFileSync('code.svg', toSvg(qr))
```

### Colours, margin and error correction

```ts
import { encode, toSvg } from '@forgesworn/qr'

const qr = encode('https://example.com/', { ecc: 'H' })   // 'L' | 'M' (default) | 'Q' | 'H'
const svg = toSvg(qr, { dark: '#1a1a2e', light: null, margin: 2 })   // light: null leaves the background clear
```

A higher level survives more damage and makes a larger symbol. Keep the
`margin` at 4 modules unless the code sits on a plain background already;
readers need the quiet zone.

### Your own drawing

`modules` is a row-by-row `Uint8Array` of `size * size` entries, 1 for
dark, with no quiet zone. `isDark(qr, x, y)` reads it, and is `false`
outside the symbol.

```ts
import { encode, isDark } from '@forgesworn/qr'

const qr = encode('https://example.com/')
let dots = ''
for (let y = 0; y < qr.size; y++) {
  for (let x = 0; x < qr.size; x++) {
    if (isDark(qr, x, y)) dots += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.45"/>`
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${qr.size + 8} ${qr.size + 8}">${dots}</svg>`
```

### The smallest code for a payment link

With no `mode`, text is split into the segments that take the fewest bits.
An uppercase body after a lowercase scheme packs as alphanumeric, so it
fits a smaller symbol than it would as bytes.

```ts
import { encode } from '@forgesworn/qr'

const invoice = 'lightning:LNBC' + '0123456789ACDEFGHJKLMNPQRSTUVWXYZ'.repeat(8)   // 278 characters, made up
const qr = encode(invoice)
qr.segments   // [{ mode: 'byte', count: 9 }, { mode: 'alphanumeric', count: 269 }]
qr.version    // 10, 57 modules a side; as bytes it would be version 12, 65 a side
```

### Bytes, not text

```ts
import { encode } from '@forgesworn/qr'

const qr = encode(new Uint8Array([0xde, 0xad, 0xbe, 0xef]))   // always one byte segment
```

### When the data does not fit

```ts
import { encode, QrCapacityError, type ErrorCorrection, type QrCode } from '@forgesworn/qr'

/** The most robust code that still fits, or undefined if none does. */
function fit(text: string): QrCode | undefined {
  for (const ecc of ['H', 'Q', 'M', 'L'] as ErrorCorrection[]) {
    try {
      return encode(text, { ecc })
    } catch (error) {
      if (!(error instanceof QrCapacityError)) throw error
    }
  }
  return undefined
}
```

`QrCapacityError` extends `RangeError`. Bad options (a version outside
1-40, an unknown level) throw a plain `RangeError`, and data that is
neither a string nor a `Uint8Array` throws a `TypeError`.

## Recipes: reading codes

`decode` takes pixels, not an element: `{ data, width, height }` with RGBA
(what a canvas gives) or one grey byte a pixel. It returns the result, or
`undefined` when it finds no code it is sure of. It manages no camera; the
loop below is all there is to it.

### Scan with the camera

```ts
import { decode } from '@forgesworn/qr'

/** Starts scanning; calls `onRead` once with the first code read. Returns a function that stops the camera. */
async function scan(video: HTMLVideoElement, onRead: (text: string) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
  video.srcObject = stream
  video.playsInline = true
  try {
    await video.play()
  } catch (error) {
    for (const track of stream.getTracks()) track.stop()
    video.srcObject = null
    throw error
  }

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  let running = true
  let last = 0

  const stop = () => {
    running = false
    for (const track of stream.getTracks()) track.stop()
    if (video.srcObject === stream) video.srcObject = null
  }
  const tick = (now: number) => {
    if (!running) return
    if (now - last >= 100 && video.videoWidth > 0) {   // ten looks a second is plenty
      last = now
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)
      const found = decode(ctx.getImageData(0, 0, canvas.width, canvas.height))
      if (found) {
        stop()
        onRead(found.text)
        return
      }
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  return stop
}

const stop = await scan(document.querySelector('video')!, (text) => console.log(text))
```

Cameras need a secure page (HTTPS or localhost) and the user's permission.
Start with a bounded frame size such as 1280×720 and measure on your devices.
Small or distant codes may need more resolution; larger frames cost more time
and memory. Use a worker for decoding when page responsiveness matters.

### Keep the browser download small

Use `decodeCompact` when bundling an application that needs a small
JavaScript reader. It takes the same images and options as `decode`.
Import only the reader you need so your bundler can remove the unused
recovery paths.

```ts
import { decodeCompact } from '@forgesworn/qr'

const read = (image: ImageData) => decodeCompact(image)?.text
```

The compact reader can miss difficult pictures. Use `decode` for the
full search, including curved-symbol recovery. See the
[download and accuracy comparison](benchmarks/2026-12-13-m4/UPDATE.md).

### Decode independent video frames with a small download

The `@forgesworn/qr/video` entry combines a short TypeScript search
with a 3,635-byte WebAssembly module for pixel processing. Load it once
per worker and pass it frames synchronously. The same image, stride and
polarity options as `decode` apply.

```ts
import { loadVideoReader, videoUrl } from '@forgesworn/qr/video'

const response = await fetch(videoUrl)
if (!response.ok) throw new Error(`Pixel module returned HTTP ${response.status}`)
const reader = await loadVideoReader(await response.arrayBuffer())
const readFrame = (frame: ImageData) => reader.decode(frame)?.text

// Call reader.reset() to drop the pixel workspace between streams.
```

Use the matching trusted bytes from `@forgesworn/qr/video.wasm` if your
bundler handles assets separately. In Node, pass the result of
`readFile(new URL(videoUrl))` from `node:fs/promises`. Each frame gets
a fresh search. The reader can skip tiny symbols in static and miss
curved or damaged codes. Use the default reader for still photos and
`createDecoder()` for tracking a moving code. See the
[M4 results](benchmarks/2026-12-13-m4/UPDATE.md).

### Read an uploaded picture or a screenshot

```ts
import { decode } from '@forgesworn/qr'

async function readFile(file: Blob): Promise<string | undefined> {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return decode(ctx.getImageData(0, 0, bitmap.width, bitmap.height))?.text
  } finally {
    bitmap.close()
  }
}

document.querySelector('input[type=file]')!.addEventListener('change', async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) console.log((await readFile(file)) ?? 'no code found')
})
```

### Keep the page smooth: decode in a worker

```ts
// main.ts
const worker = new Worker(new URL('./scan-worker.ts', import.meta.url), { type: 'module' })
worker.onmessage = (event: MessageEvent<string | undefined>) => {
  if (event.data !== undefined) console.log(event.data)
}

function look(frame: ImageData): void {
  worker.postMessage(frame, [frame.data.buffer])   // moves the pixels, no copy
}
```

```ts
// scan-worker.ts
import { decode } from '@forgesworn/qr'

addEventListener('message', (event: MessageEvent<ImageData>) => {
  postMessage(decode(event.data)?.text)
})
```

Most bundlers understand `new Worker(new URL(...), { type: 'module' })`
as written. Send the next frame only when the last has answered, so frames
do not queue.

### Read pixels in Node

Node has no image decoder of its own. Use any that gives raw RGBA or grey
bytes, and hand them over with their size:

```ts
import { decode } from '@forgesworn/qr'

function read(rgba: Uint8Array, width: number, height: number): string | undefined {
  return decode({ data: rgba, width, height })?.text
}
```

### Greyscale camera planes

A camera's luminance (Y) plane is already what the decoder wants, and
skips the colour conversion. `rowStride` is the number of pixels from one
row to the next, for planes with padding.

```ts
import { decode } from '@forgesworn/qr'

function readPlane(y: Uint8Array, width: number, height: number, rowStride: number): string | undefined {
  return decode({ data: y, width, height }, { channels: 1, rowStride })?.text
}
```

The data must hold at least `rowStride * (height - 1) + width` bytes, and
`rowStride` may not be less than `width`. A Node `Buffer` is a `Uint8Array`
and works as it is. `decode` copies what it needs: it neither changes your
buffer nor keeps it.

### Repeated camera frames

Use an independent decoder for each camera stream:

```ts
import { createDecoder, type ImageLike } from '@forgesworn/qr'

const reader = createDecoder()
function readFrame(frame: ImageLike) {
  return reader.decode(frame) // the same image and options as decode()
}
reader.reset()               // call when stopping or switching cameras
```

It reuses luminance storage and tries the previous symbol's region first.
When that region misses, it searches the full frame in the same call. Each
call reads fresh pixels; it never returns a cached payload. With several codes
visible, it favours the previous region. Cropping can change the reported
location slightly. `reset()` forgets the region and releases working storage.
Keep using a worker and avoid queueing frames, as in the recipe above.

### Everything a read gives you

```ts
import { decode, type DecodeResult, type ImageLike } from '@forgesworn/qr'

function describe(frame: ImageLike): string {
  const found: DecodeResult | undefined = decode(frame)
  if (!found) return 'nothing read'

  const { topLeft, topRight, bottomLeft } = found.location   // finder pattern centres, in pixels
  const width = Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y)
  const height = Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y)
  return [
    `text: ${found.text}`,
    `bytes: ${found.bytes.length}`,                           // the payload as stored, for data that is not text
    `version ${found.version}, level ${found.ecc}, ${found.corrected} codewords corrected`,
    found.inverted ? 'light on dark' : 'dark on light',
    found.mirrored ? 'mirrored' : 'not mirrored',
    `about ${Math.round(width)} by ${Math.round(height)} pixels between finders`,
  ].join('\n')
}
```

The three points of `location` are the centres of the finder patterns,
each 3.5 modules in from a corner of the symbol, so the symbol's outline
lies a little outside them. `alignment` is the alignment pattern's centre
when one was used.

`found.structuredAppend` (`{ index, total, parity }`) is present when the
code is one part of a message split across several, and `found.fnc1` when
it is a GS1 or industry code.

### Only dark-on-light codes

```ts
import { decode, type ImageLike } from '@forgesworn/qr'

const readNormal = (frame: ImageLike) => decode(frame, { inversion: 'normal' })   // 'inverted' | 'both' (default)
```

Naming the polarity avoids searching the other polarity. The saving depends
on the image and which search budgets are reached.

### Check a code you just made

```ts
import { decodeModules, encode } from '@forgesworn/qr'

const qr = encode('https://example.com/')
console.assert(decodeModules(qr.modules, qr.size)?.text === 'https://example.com/')
```

## API

Everything the package exports:

```ts
function encode(data: string | Uint8Array, options?: EncodeOptions): QrCode
function isDark(qr: QrCode, x: number, y: number): boolean
function toSvg(qr: QrCode, options?: SvgOptions): string
function drawCanvas(canvas: CanvasLike, qr: QrCode, options?: CanvasOptions): void
function toTerminal(qr: QrCode, options?: TerminalOptions): string
function decode(image: ImageLike, options?: DecodeOptions): DecodeResult | undefined
function decodeCompact(image: ImageLike, options?: DecodeOptions): DecodeResult | undefined
function createDecoder(): Decoder
function decodeModules(modules: ArrayLike<number | boolean>, size: number): (Payload & { mirrored: boolean }) | undefined
class QrCapacityError extends RangeError {}

type ErrorCorrection = 'L' | 'M' | 'Q' | 'H'
type Mode = 'numeric' | 'alphanumeric' | 'byte'

interface EncodeOptions {
  ecc?: ErrorCorrection   // default 'M'
  version?: number        // 1-40; default: the smallest that fits
  minVersion?: number     // default 1
  mask?: number           // 0-7; default: the lowest penalty
  mode?: Mode             // the whole text as one segment; default: the fewest-bits mix
  eci?: boolean           // mark byte data as UTF-8; default false
}

interface QrCode {
  version: number
  ecc: ErrorCorrection
  mask: number
  mode: Mode                                // the widest mode among the segments
  segments: readonly { mode: Mode; count: number }[]
  size: number                              // modules a side, 17 + 4 * version, no quiet zone
  modules: Uint8Array                       // size * size, row by row, 1 for dark
}

interface SvgOptions { margin?: number; dark?: string; light?: string | null; title?: string }
/** An HTMLCanvasElement, an OffscreenCanvas, or anything shaped like one. */
interface CanvasLike { width: number; height: number; getContext(type: '2d'): { fillStyle: unknown; fillRect(x: number, y: number, width: number, height: number): void } | null }
interface CanvasOptions { width?: number; margin?: number; dark?: string; light?: string | null }
interface TerminalOptions { margin?: number; ink?: 'light' | 'dark' }

interface ImageLike { data: Uint8Array | Uint8ClampedArray; width: number; height: number }
interface Decoder {
  decode(image: ImageLike, options?: DecodeOptions): DecodeResult | undefined
  reset(): void
}
interface DecodeOptions {
  rowStride?: number                        // pixels from row to row; default width
  channels?: 1 | 4                          // default: worked out from the data length
  inversion?: 'normal' | 'inverted' | 'both'   // default 'both'
}

interface Payload {
  text: string
  bytes: Uint8Array
  version: number
  ecc: ErrorCorrection
  mask: number
  eci: readonly number[]                    // ECI assignments in the order met
  corrected: number                         // codewords error correction put right
  structuredAppend?: { index: number; total: number; parity: number }
  fnc1?: { position: 'first' | 'second'; applicationIndicator?: string }
}
interface DecodeResult extends Payload {
  mirrored: boolean
  inverted: boolean
  location: { topLeft: Point; topRight: Point; bottomLeft: Point; alignment: Point | undefined }
}
interface Point { x: number; y: number }
```

Defaults worth knowing: `margin` is 4 modules everywhere; `dark` is
`'#000'` and `light` is `'#fff'`; a canvas is 8 pixels a module unless
`width` says otherwise.

**Text.** A string is encoded as UTF-8. When reading, `text` follows the
symbol's ECI if it has one; under an ECI the platform cannot read, what
cannot be read is U+FFFD and never a guess. Without one, byte data is UTF-8 when it is
valid UTF-8, Shift_JIS when it has the shape of Shift_JIS text, and Latin-1
otherwise; kanji and hanzi segments read as text. `bytes` is there for
payloads that are not text. [SPEC.md](SPEC.md) has the detail.

**What `decode` throws.** Nothing for a picture with no code: that is
`undefined`. It throws `TypeError` or `RangeError` only for arguments that
cannot be a picture: data that is not a `Uint8Array` or
`Uint8ClampedArray`, a size that does not match the data, or three bytes a
pixel (pass RGBA or grey).

**Wrong text.** The decoder refuses a block that needed more corrections
than the standard allows, and holds its later, harder searches of a frame
to a stricter check than the first. The tests require damaged symbols to
read as nothing or as exactly what was written.

**Speed.** The recorded M4 Max/native Node 24.21.0 run measures clean 720p
RGBA decoding at 4.661 ms for TypeScript and 1.590 ms for optional WASM.
Random noise takes 55.485 ms and 20.569 ms respectively. These are workload-
and hardware-specific medians, not a latency guarantee or phone measurement.
[PERFORMANCE.md](PERFORMANCE.md) records the inputs, warm-up, competing readers,
medians, tails and limitations. Use a worker and keep only one frame in flight.

## Common mistakes

- **`require('@forgesworn/qr')`:** the package is ESM only. Use `import`.
- **Passing an `<img>` or `<video>` to `decode`:** draw it to a canvas and
  pass `getImageData(...)`, as the recipes do.
- **Expecting `null`:** `decode` and `decodeModules` return `undefined`
  when nothing reads.
- **`isDark(qr, row, column)`:** the order is `x` then `y`, column then row.
- **Awaiting `encode`:** it is synchronous and returns the code directly.
- **Expecting an element from `toSvg`:** it returns a string.
- **No quiet zone in your own drawing:** `modules` has none; add 4 modules
  of margin, as the renderers do.
- **Three bytes a pixel:** RGB without alpha is refused. Convert to RGBA
  or grey first.
- **Scanning every animation frame:** it works, and wastes battery.
  Throttle as the camera recipe does.

## Migrating from another library

The shapes are close to what most QR libraries use, so a switch is mostly
renaming. Three differences apply whatever you come from: this package is
ESM only, encoding and decoding are synchronous, and a failed read is
`undefined`. Optional WASM initialisation with `loadWasm` is asynchronous.

### From `qrcode` (generating)

| `qrcode` | `@forgesworn/qr` |
|---|---|
| `await QRCode.toString(text, { type: 'svg' })` | `toSvg(encode(text))` |
| `await QRCode.toCanvas(canvas, text, { width })` | `drawCanvas(canvas, encode(text), { width })` |
| `await QRCode.toDataURL(text)` | draw to a canvas, then `canvas.toDataURL()`; or an SVG data URL (see the SVG recipe) |
| `await QRCode.toString(text, { type: 'terminal' })` | `toTerminal(encode(text))` |
| `QRCode.create(text)` | `encode(text)` |
| `errorCorrectionLevel: 'M'` | `ecc: 'M'`, on `encode` |
| `version`, `maskPattern` | `version`, `mask`, on `encode` |
| `margin`, `color: { dark, light }` | `margin`, `dark`, `light`, on the renderer |
| `scale` | `width` on `drawCanvas`; an SVG scales with CSS |
| `qr.modules.get(row, col)` | `isDark(qr, col, row)` |
| `qr.modules.size` | `qr.size` |

```ts
// before
import QRCode from 'qrcode'
const svg = await QRCode.toString('https://example.com/', { type: 'svg', errorCorrectionLevel: 'Q', margin: 2 })

// after
import { encode, toSvg } from '@forgesworn/qr'
const svg = toSvg(encode('https://example.com/', { ecc: 'Q' }), { margin: 2 })
```

Options split in two: what goes into the symbol (`ecc`, `version`, `mask`)
belongs to `encode`, and how it looks (`margin`, colours, size) to the
renderer. There is no PNG or file writer; a canvas or the SVG string covers
both.

### From `qrcode-generator` (generating)

| `qrcode-generator` | `@forgesworn/qr` |
|---|---|
| `const qr = qrcode(0, 'M'); qr.addData(text); qr.make()` | `const qr = encode(text, { ecc: 'M' })` |
| `qrcode(typeNumber, level)` with a fixed type number | `encode(text, { version: typeNumber, ecc: level })` |
| `qr.getModuleCount()` | `qr.size` |
| `qr.isDark(row, col)` | `isDark(qr, col, row)` |
| `qr.createSvgTag()` | `toSvg(qr)` |
| `qr.createDataURL()` | an SVG data URL (see the SVG recipe) |
| `qr.addData(text, 'Alphanumeric')` | `encode(text, { mode: 'alphanumeric' })`, or no `mode` and let it choose |

### From `jsQR` (reading)

| `jsQR` | `@forgesworn/qr` |
|---|---|
| `jsQR(imageData.data, imageData.width, imageData.height)` | `decode(imageData)` |
| `{ inversionAttempts: 'dontInvert' }` | `{ inversion: 'normal' }` |
| `{ inversionAttempts: 'onlyInvert' }` | `{ inversion: 'inverted' }` |
| `{ inversionAttempts: 'attemptBoth' }` | `{ inversion: 'both' }`, the default |
| `null` when nothing reads | `undefined` |
| `code.data` | `found.text` |
| `code.binaryData` (number array) | `found.bytes` (`Uint8Array`) |
| `code.version` | `found.version` |
| `code.location.topLeftFinderPattern` and the other two | `found.location.topLeft`, `.topRight`, `.bottomLeft` |
| `code.location.topLeftCorner` and the other corners | not given: the location is the finder centres |

```ts
// before
import jsQR from 'jsqr'
const code = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })
if (code) handle(code.data)

// after
import { decode } from '@forgesworn/qr'
const found = decode(frame, { inversion: 'normal' })
if (found) handle(found.text)
```

### From a scanner that runs the camera for you

Libraries such as `qr-scanner`, `html5-qrcode` and `@zxing/browser` open
the camera, draw a viewfinder and call you back. This package only reads
pixels, so the camera loop becomes yours: the
[camera recipe](#scan-with-the-camera) is the whole of it, about thirty
lines, and the [worker recipe](#keep-the-page-smooth-decode-in-a-worker)
moves the work off the page. In exchange you choose the frame size, the
scan rate and the interface. Formats other than QR codes are not read.

## Network requests

The library makes none. It has no runtime dependencies and no install
scripts, and it contains no `fetch`, XHR, WebSocket or worker. The optional
WebAssembly backend takes module bytes your code supplies to `loadWasm`;
`wasmUrl` points at the copy inside this package, so you choose where it is
served from. Encoding and decoding happen in the page, worker or process that
calls them.

Not every QR library works this way. On 21 November 2026 we read the
published files of the latest npm release of 23 open-source QR libraries,
looking for network calls, hard-coded hosts and install scripts. None of them
sends the data it encodes or the text it scans. Four packages, all built on
the `zxing-wasm` engine, contact a third party by default:

| Package | What happens by default |
|---|---|
| `zxing-wasm` 3.1.7 | The browser downloads the `.wasm` decoder from `fastly.jsdelivr.net` when the engine first loads. |
| `barcode-detector` 3.2.4 | Uses `zxing-wasm` with the same default. |
| `@yudiel/react-qr-scanner` 2.6.0 | Always uses the `zxing-wasm` engine, even in browsers with a built-in `BarcodeDetector`, so every browser fetches the decoder from jsDelivr. |
| `vue-qrcode-reader` 5.7.3 | Bundles an older copy of the engine code and fetches `zxing-wasm@1.1.3` from jsDelivr, in every browser. |

That request gives the CDN the visitor's IP address, browser and the time,
and usually, through the Referer header, the site they are on. `zxing-wasm`
does not check the downloaded file against a hash before running it. Its
README documents the default; to avoid it, serve the file yourself and point
`setZXingModuleOverrides({ locateFile })` at it (both wrappers re-export it).

Smaller points:

- `qr-code-styling` 1.9.2 loads the logo from whatever URL you give it, and
  with `saveAsBlob` (on by default) fetches it a second time by XHR. A logo
  on someone else's server sends that server a request on each render.
- `awesome-qr` 2.1.5-rc.0 depends on `canvas@2`, whose install script
  downloads a prebuilt binary from GitHub.
- `html5-qrcode` 2.3.8 shows a "Powered by ScanApp" link in its built-in
  interface; nothing is sent unless someone clicks it.

We found no network calls in the published files of `qrcode` 1.5.4,
`qrcode-generator` 2.0.4, `qrcode.react` 4.2.0, `react-qr-code` 2.2.0,
`qrcode-svg` 1.1.0, `qr-image` 3.2.0, `uqr` 0.1.3, `lean-qr` 2.7.4,
`@paulmillr/qr` 0.3.0, `jsqr` 1.4.0, `qr-scanner` 1.4.2 (its worker is
bundled), `@zxing/library` 0.23.0, `@zxing/browser` 0.2.1, `easyqrcodejs`
4.6.2, `kjua` 0.10.0 or `qrious` 4.0.2. This was a reading of each package's
own code, not a capture of live traffic, and it did not cover the code of
their dependencies. Later releases may differ.

## How the decoder works

For each frame, in order, stopping at the first read:

1. **Greyscale.** RGBA becomes one grey byte a pixel; a grey plane is used
   as it is.
2. **Black and white.** A threshold is taken for every 8 x 8 block from the
   blocks around it, so shadows and uneven light do not swallow the code.
3. **Finder patterns.** Rows are scanned for the 1:1:3:1:1 runs of a finder
   pattern, each sighting checked down its column, back along its row and
   along a diagonal.
4. **Placement.** Three finders that could be the corners of one symbol
   give its size and a perspective map; the alignment pattern refines it.
5. **Reading.** Modules are sampled through the map, the format and
   version are read, and Reed-Solomon corrects the codewords. A block
   needing more corrections than the standard allows is refused.
6. **A second look.** If nothing read, up to four placements whose two
   format copies agree are sampled again more carefully, following curved
   or bent symbols.
7. **Reduced size.** If still nothing, the picture is searched again shrunk
   by 8, 4 and 2, for close-ups and codes shown on screens, with a
   stricter check on what counts as a read.
8. **Evidence-directed recovery.** Eligible inverted images get a separate
   luminance pass. Independently agreeing version copies can correct a failed
   size estimate; agreeing headers can admit previously unselected finder
   triples. A final curved-map retry uses an exact version word and consistent
   readable format information, then revisits missed alignment nodes. Its
   result still needs both final format copies to agree. Candidates from the
   inverted-luminance pass retain their own thresholds and run after the
   original-image candidates. All these retries share the existing map and
   second-look budgets.
9. **Retained grids.** After those paths fail, bounded strict reads can recover
   already sampled grids. If the selected refined grid supplies a different
   agreed header but cannot be read, the decoder can try that same hypothesis
   on the direct alignment mesh captured by the same refinement call. This
   adds no image sampling or alignment search and cannot displace an earlier
   successful result.
10. **Last searches.** A picture of at most 512 x 512 pixels whose finders were
    seen repeatedly at a pitch of 2.5 pixels or less is searched once more,
    enlarged four times each way. Then, if leaving flat blocks out of the
    threshold averages beside contrast would move a pixel across its threshold,
    the picture is binarised that way and searched once more, accepting a read
    only when both copies of its format information agree. Plain background
    next to a small or faint code had pulled the code's thresholds below its
    dark modules. Finally, if a reduced search repeatedly saw all three
    finders of a ranked triple, one search at a threefold reduction can
    recover codes obscured by grain. Each search has its own allowance of
    maps and one second look.

Steps 3 to 5 run for dark-on-light and then light-on-dark unless
`inversion` names one. The work a frame can take is capped, and there are
no thresholds or effort levels to tune: the frame size, the scan rate and
`inversion` are the controls. [SPEC.md](SPEC.md) gives every step exactly.

## How it is tested

- **The encoder** is compared module for module with an independent
  encoder on 148 symbols covering every version and mask and mixed
  segments, and an independent decoder reads back random payloads and
  every renderer's output. Both are test-time oracles; neither ships.
- **The decoder** reads codes drawn through synthetic camera effects
  (rotation, perspective, small modules, blur, noise, uneven light,
  inversion, mirroring) and must read at least as many of those frames as
  an independent decoder does.
- **Real photographs:** a set of 184 from open-source test collections,
  fetched by hash and not committed, has a floor on how many are read (181
  at present) and a rule that none may decode to the wrong text. A dedicated
  CI job downloads the set and requires the TypeScript and Kotlin tests to
  run; local runs skip it unless the photographs have been fetched.
- **Damage:** several hundred damaged, bent, close-up and empty frames,
  generated from seeds, must read as nothing or as exactly what was
  written.
- **Ports:** [vectors/](vectors/README.md) holds what a port checks itself
  against, a stage at a time; the Kotlin port passes it unchanged.
  CI also compares the WebAssembly decoder's results and options, its
  encoder and the native renderings, and checks that repeated reads release
  their memory.

## Kotlin

A pure-JVM port of the encoder and decoder lives in `kotlin/` (module `core`,
package `dev.forgesworn.qr`, JVM 17, no dependencies beyond the Kotlin standard
library). It is checked against the same vectors and frames as the TypeScript
library, and gives the same results. The sources are in
`kotlin/core/src/main/kotlin` and are written to be vendored as they stand.

For the Maven Central distribution, configure Gradle with:

```kotlin
repositories { mavenCentral() }
dependencies { implementation("io.github.forgesworn:qr:0.3.19") }
```

See [distribution](docs/DISTRIBUTION.md) for publication status. The Maven group
is `io.github.forgesworn`; the Kotlin import package remains `dev.forgesworn.qr`.

```kotlin
import dev.forgesworn.qr.*

val qr = encode("https://example.com", EncodeOptions(ecc = ErrorCorrection.Q))
qr.isDark(0, 0) // modules are row by row, no quiet zone

// luminance: one byte a pixel, 0 black to 255 white, as a camera's Y plane gives
val found = decode(luminance, width, height, rowStride = stride)
found?.text
```

`decode` returns `null` when it finds no readable code. There is also a
`decode(IntArray, ...)` overload for packed ARGB pixels and
`decodeModules(modules, size)` for a module grid. Run the tests with
`cd kotlin && ./gradlew test`.

## Rust and WebAssembly

A Rust port lives in `rust/`: the encoder, the SVG and terminal renderers
and the whole decoder, with no dependencies. It is held to the same
vectors. Beyond them, its decoder was compared with the TypeScript on 603
pictures kept outside this repository, each at four quarter turns: the
same payload, the same location to the last bit and the same counted work
on all 2,412 in that earlier qualification. Install the native crate with
`cargo add forgesworn-qr@0.3.19`; see the [Rust guide](rust/README.md) and
[API documentation](https://docs.rs/forgesworn-qr) for its input contracts.

The npm package includes an optional WebAssembly backend, imported separately
from the TypeScript entry. The bundled module is about 288 kB (281 KiB) before compression.
Fetch and instantiate it once, then reuse it for frames. A live camera
with occasional broadband interference can opt into
`loadWasm(bytes, { search: 'preview' })` to skip apparent static.
For a shorter search on every frame, use `loadWasm(bytes, { search: 'fast' })`.
This includes the preview filter and limits each search to 72 maps and
two recovery attempts. Both options can miss tiny codes in static. Fast
can also miss curved or damaged symbols. Keep the default full search for
still pictures. The [M4 comparison](benchmarks/2026-12-13-m4/README.md)
reports each mode separately.

```ts
import { loadWasm, wasmUrl } from '@forgesworn/qr/wasm'

const response = await fetch(wasmUrl)
if (!response.ok) throw new Error(`QR module: HTTP ${response.status}`)
const qr = await loadWasm(await response.arrayBuffer())
try {
  const symbol = qr.encode('https://example.com/')
  const found = qr.decodeModules(symbol.modules, symbol.size)
  console.log(found?.text)
  // qr.decode(imageData) accepts the same pixels and options as decode().
} finally {
  qr.dispose() // stop using this instance
}
```

In Node, replace the fetch with `readFile(new URL(wasmUrl))` from
`node:fs/promises`. `loadWasm` performs no network or filesystem access. With a
bundler, ensure it copies `new URL('./qr.wasm', import.meta.url)` as an asset,
or supply bytes from your own deployed copy of `@forgesworn/qr/qr.wasm`.
Self-host the module for control over asset delivery. The library chooses no
CDN and adds no runtime dependencies. Your page policy must permit WebAssembly
compilation when using this backend; use the TypeScript entry when it cannot.

The backend exposes `encode`, `decode`, `decodeModules`, `createDecoder`, `reset`, `dispose`
and `memoryBytes`. It copies outputs before freeing native result handles,
so earlier results survive later calls and disposal. Each instance reuses an
input allocation; `reset()` frees that allocation and leaves the instance
usable. WebAssembly memory retains its high-water size until the instance is
collected. `dispose()` releases the instance and rejects further operations;
it is safe to call repeatedly. Use one instance per worker and a worker for
camera frames. `qr.createDecoder()` creates a tracked camera session with the
same region search and same-call fallback as the TypeScript helper. Each
session tracks independently and shares the instance's native input storage.
Reset a session to forget its region; reset the parent to free input storage
and forget all session regions. Disposing the parent invalidates its sessions.

The packaged WASM backend uses the host's character sets, following the same
text rules as TypeScript for kanji, hanzi, ECI and implicit Shift_JIS. It does
this while parsing each segment, preserving mixed encodings and rejecting
invalid hanzi cells. It bundles no character tables. A host lacking a character
set follows the documented platform fallback.

Default native Rust and standalone WASM carry no character tables and
refuse hanzi. The [Rust guide](rust/README.md) covers this checkout’s
adaptive `decode::Scanner` and optional `native-text` Cargo feature for
kanji, hanzi, Shift_JIS and additional ECIs. These native additions are
unreleased. The packaged WASM module enables Rust’s `host-text` feature
and uses ABI 2. Standalone WASM uses ABI 1. Supply the packaged module
to `loadWasm`.

```bash
cd rust
cargo test                                               # the conformance pack and the encoder vectors
cargo build --release --target wasm32-unknown-unknown    # the WebAssembly module
```

`rust/bench/` also holds the scripts that compare the module with the
TypeScript and time it.

[forgesworn-qr-embedded](https://github.com/forgesworn/qr/tree/main/rust/embedded)
is a separate, allocation-free `no_std` encoder for versions 1–8, with 543 bytes
of caller buffers and optional optimal text planning. It shares this
specification, standard tables and encoder conformance vectors. It has its own
version lifecycle. Install [0.1.1 from crates.io](https://crates.io/crates/forgesworn-qr-embedded/0.1.1)
with `cargo add forgesworn-qr-embedded@0.1.1`. The embedded guide covers the
API, measured savings and board-testing scope.

## Development

```bash
npm install
npm run check              # typecheck and tests
npm run build              # compile to dist/ and verify/copy the bundled WASM
npm run generate-vectors   # regenerate the encode vectors (needs a JDK and network once)
npm run fetch-photos       # download the photograph test set (about 13 MB, needs a JDK)
```

The checked-in WASM asset is built from this repository's Rust sources with
Rust 1.96.0. Install that toolchain and its `wasm32-unknown-unknown` target,
then use `npm run build:wasm` after changing Rust. `npm run check:wasm`
rebuilds and compares the exact bytes and provenance; CI does this on Linux.
Normal npm builds need no Rust toolchain. `npm run check:package` installs a
real packed tarball into a temporary consumer and checks both entries.
`npm run bench` runs the local benchmark; [PERFORMANCE.md](PERFORMANCE.md)
records the method, measurements and their limits.

[SPEC.md](SPEC.md) defines the behaviour; a change to behaviour changes it
in the same commit.

## Support

For issues and feature requests, see [GitHub Issues](https://github.com/forgesworn/qr/issues).

If you find this library useful, consider sending a tip:

- **Lightning:** `profusemeat89@walletofsatoshi.com`
- **Nostr zaps:** `npub1mgvlrnf5hm9yf0n5mf9nqmvarhvxkc6remu5ec3vf8r0txqkuk7su0e7q2`

## Licence

MIT

QR Code is a registered trademark of DENSO WAVE INCORPORATED.
