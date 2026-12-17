# Generate QR codes. Read the hard ones.

**ForgeSworn QR** makes SVGs, canvas images and terminal codes. It reads
photos, screenshots and camera frames on the device. The TypeScript package
has no runtime dependencies. Only the [camera entry](BROWSER.md#camera-options) fetches an asset, its own WASM reader.

```sh
npm install @forgesworn/qr
```

[Try your own image](BROWSER.md#try-it) [Quick start](#quick-start)

<!-- scanner -->

## How many QR codes did we read correctly?

**181 of 184 photos** with the full TypeScript reader. That’s 10 more correct
reads than ZXing-WASM and 26 more than jsQR on the same photographs.
Three photos gave no result. None returned the wrong text.

| Reader | Exact | Missed | Wrong text |
|---|---:|---:|---:|
| ForgeSworn QR 0.3.18 | 181 | 3 | 0 |
| ZXing-WASM 3.1.9 | 171 | 12 | 1 |
| jsQR 1.4.0 | 155 | 18 | 11 |
| Paul Miller’s qr 0.7.2 | 144 | 32 | 8 |

These labelled photos are regression tests. Results on your camera may differ.
All four libraries rejected all 64 standard negatives.
[Compare the readers and inspect the data](CHOOSING.md#photograph-comparison)

## Quick start

Generate a ticket as an SVG and check its contents in Node.js 22.13+ or a
browser project. This example runs without a camera, a DOM or WebAssembly.

```js
import { encode, toSvg, decodeModules } from '@forgesworn/qr'

const ticket = encode('TICKET-0427')
const svg = toSvg(ticket)
const read = decodeModules(ticket.modules, ticket.size)
console.log(read?.text) // TICKET-0427
```

For a photo, pass the canvas pixels to [`decode`](BROWSER.md).
A read gives you text, bytes and position. You decide what to do with them.

## Which QR reader should I use?

- **Photos and screenshots** · Start with [`decode`](../README.md#read-an-uploaded-picture-or-a-screenshot) for full recovery on difficult images.
- **A small JavaScript download** · [`decodeCompact`](../README.md#keep-the-browser-download-small) read 180 of 184 photos at 16,520 bytes gzipped.
- **A live camera** · [`createDecoder()`](BROWSER.md#read-a-camera-frame) looks near the last code first and reads each frame afresh.
- **Independent video frames** · [`@forgesworn/qr/video`](../README.md#decode-independent-video-frames-with-a-small-download) trades some recovery for lower latency. The measured download was 16,900 bytes gzipped, including its pixel module.
- **Batch generation** · [`@forgesworn/qr/wasm`](../README.md#rust-and-webassembly) had the fastest warm encoder in our [M4 comparison](CHOOSING.md#speed-and-trade-offs).

The JavaScript readers return one QR Code Model 2 result per call. Your app provides the viewfinder. [Compare alternatives](CHOOSING.md#when-another-library-is-a-better-fit)
if you need several codes at once or other formats.

## From browser to embedded board

Use [TypeScript on npm](https://www.npmjs.com/package/@forgesworn/qr) or
[Deno on JSR](https://jsr.io/@forgesworn/qr), read padded camera frames
in [Kotlin/JVM](KOTLIN.md), or generate and read codes in [native Rust](../rust/README.md).
The ports share [test vectors](../vectors/README.md).

For a display with no heap allocator, [the embedded Rust encoder](EMBEDDED.md)
makes QR versions 1–8 with 543 bytes of caller-owned buffers.

[API guide](../README.md) · [Installation by platform](DISTRIBUTION.md) ·
[Specification](../SPEC.md) · [Release notes](../CHANGELOG.md) ·
[AI documentation index](../llms.txt)
