# A 16.5 kB QR reader

**96% smaller than ZXing-WASM** after gzip. Our compact reader decoded
**180 of 184 test photos** correctly, nine more than ZXing-WASM.
It missed four and never returned the wrong text.

Scan locally in JavaScript with zero runtime dependencies. Generate SVGs,
draw on canvas or print QR codes in the terminal.

```sh
npm install @forgesworn/qr
```

[Try your own image](BROWSER.md#try-it) [Compare readers](#how-many-qr-codes-did-we-read-correctly)

<!-- scanner -->

## How many QR codes did we read correctly?

We gave each reader the same 184 labelled QR photos. ForgeSworn QR 0.3.21
with `decodeCompact` took **16,520 bytes** gzipped. ZXing-WASM 3.1.9 took
**429,583 bytes**, about **26×** as much. ZXing also reads other barcode
formats.

| Reader | Gzip bytes | Exact | Missed | Wrong |
|---|---:|---:|---:|---:|
| ForgeSworn compact | 16,520 | 180 | 4 | 0 |
| ForgeSworn full | 21,418 | 181 | 3 | 0 |
| ZXing-WASM 3.1.9 | 429,583 | 171 | 12 | 1 |
| jsQR 1.4.0 | 47,236 | 155 | 18 | 11 |
| Paul Miller’s qr 0.7.2 | 17,018 | 144 | 32 | 8 |

The full TypeScript reader recovered one more curved code for a total of
**181 of 184**. All five readers rejected all 64 negative frames.
These are regression tests. Results on your camera may differ.

[See the method and results](CHOOSING.md#photograph-comparison) ·
[Use the compact reader](../README.md#keep-the-browser-download-small)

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

Already have pixels from a canvas? Import just the compact reader so
your bundler can leave out the larger search.

```js
import { decodeCompact } from '@forgesworn/qr'

const result = decodeCompact(imageData)
if (result) console.log(result.text)
```

## Which QR reader should I use?

- **Photos and screenshots** · Start with [`decode`](../README.md#read-an-uploaded-picture-or-a-screenshot) for full recovery on difficult images.
- **A small JavaScript download** · [`decodeCompact`](../README.md#keep-the-browser-download-small) read 180 of 184 photos at 16,520 bytes gzipped.
- **A live camera** · The optional [camera worker](BROWSER.md#camera-options) manages capture and loads its own WASM reader by default. For frames you already capture, [`createDecoder()`](BROWSER.md#read-a-camera-frame) looks near the last code first and reads each frame afresh.
- **Independent video frames** · [`@forgesworn/qr/video`](../README.md#decode-independent-video-frames-with-a-small-download) trades some recovery for lower latency. The measured download was 16,900 bytes gzipped, including its pixel module.
- **Batch generation** · [`@forgesworn/qr/wasm`](../README.md#rust-and-webassembly) had the fastest warm encoder in our [M4 comparison](CHOOSING.md#speed-and-trade-offs).

The 16.5 kB download covers just `decodeCompact`. The camera worker and WASM readers are separate choices. [Compare alternatives](CHOOSING.md#when-another-library-is-a-better-fit) for other barcode formats.

## From browser to embedded board

Use [TypeScript on npm](https://www.npmjs.com/package/@forgesworn/qr) or
[Deno on JSR](https://jsr.io/@forgesworn/qr), read padded camera frames
in [Kotlin/JVM](KOTLIN.md), or generate and read codes in [native Rust](../rust/README.md).
For native cameras, Rust’s [adaptive scanner](../rust/README.md#live-qr-frames)
borrows packed luminance directly and uses NEON or AVX2 for RGBA on supported
processors. [See the native measurements](../PERFORMANCE.md#native-rust-camera-decoding).
The ports share [test vectors](../vectors/README.md).

For a display with no heap allocator, [the embedded Rust encoder](EMBEDDED.md)
makes QR versions 1–8 with 543 bytes of caller-owned buffers.

[API guide](../README.md) · [Installation by platform](DISTRIBUTION.md) ·
[Specification](../SPEC.md) · [Release notes](../CHANGELOG.md) ·
[AI documentation index](../llms.txt)
