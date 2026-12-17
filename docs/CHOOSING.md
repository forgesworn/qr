# Choosing a QR library

**Need just QR?** The compact ForgeSworn reader is **96% smaller** than
ZXing-WASM 3.1.9 after gzip. It read nine more photos correctly on the
same 184-photo test. [See the comparison](#photograph-comparison).
ZXing also supports other formats, including Data Matrix and Aztec.

Use `@forgesworn/qr` to generate and scan QR codes in the same TypeScript
application. It works offline once installed. Your app
supplies pixels, handles permissions and decides what to do with a result.
Only the optional [camera entry](BROWSER.md#camera-options) requests an asset, its own WASM reader. No API key is needed.

[Try a scan](BROWSER.md#try-it) · [Install by platform](DISTRIBUTION.md) ·
[Download the 0.3.21 results](https://forgesworn.github.io/qr/qr-0.3.21-browser.json)

## Where it fits

### Can I replace jsQR or qrcode?

If you already have an RGBA frame, replace
`jsQR(data, width, height)?.data` with
`decode({ data, width, height })?.text`. The new result includes raw
bytes and finder centres. A failed read returns `undefined`.
If you also use `qrcode` to generate images, `toSvg(encode(text))` returns an
SVG string synchronously. [See the migration tables](../README.md#migrating-from-another-library)
for option and location differences.

### Which import belongs in my app?

| Task | Start with | What you get |
|---|---|---|
| Generate a printable ticket | [`encode` and `toSvg`](../README.md#an-svg-in-the-page) | Mixed numeric, alphanumeric and byte segments in one symbol, with a four-module margin in the SVG |
| Read a screenshot or a damaged label | [`decode`](../README.md#read-an-uploaded-picture-or-a-screenshot) | Full recovery for rotated, mirrored, inverted and curved codes |
| Keep a browser bundle small | [`decodeCompact`](../README.md#keep-the-browser-download-small) | A shorter search, pure JavaScript and the same result fields |
| Follow a moving code | [`createDecoder()`](BROWSER.md#read-a-camera-frame) | The last region is searched first, then the full frame if needed. The payload comes from fresh pixels |
| Process independent video frames | [`@forgesworn/qr/video`](../README.md#decode-independent-video-frames-with-a-small-download) | A short search with a 3,635-byte WASM pixel module. The caller supplies the bytes |
| Encode batches or tune recovery | [`@forgesworn/qr/wasm`](../README.md#rust-and-webassembly) | A reusable encoder and a choice of full, preview or fast search |

The default TypeScript entry works without WebAssembly. For a JVM camera
pipeline, [Kotlin](KOTLIN.md) reads padded luminance planes. Use
[native Rust](../rust/README.md) for image decoding or the
[allocation-free Rust encoder](EMBEDDED.md) for a microcontroller display.

## Measured accuracy

### Photograph comparison

ForgeSworn QR **0.3.21** read **180 of 184** photos correctly with
`decodeCompact` and **181 of 184** with full TypeScript or full WASM.
An exact read means the returned text matched the label. A miss means the reader returned nothing. A wrong read means it
returned different text. The same RGBA pixels went to each reader.

| Reader | Exact / 184 photos | Misses | Wrong texts | Exact / 192 synthetic | Gzip bytes |
|---|---:|---:|---:|---:|---:|
| ForgeSworn TypeScript | 181 | 3 | 0 | 177 | 21,418 |
| ForgeSworn compact | 180 | 4 | 0 | 177 | 16,520 |
| ForgeSworn video | 174 | 10 | 0 | 174 | 16,900 |
| ForgeSworn WASM full | 181 | 3 | 0 | 177 | 115,637 |
| ForgeSworn WASM fast | 174 | 10 | 0 | 172 | 115,637 |
| ZXing-WASM 3.1.9 | 171 | 12 | 1 | 167 | 429,583 |
| jsQR 1.4.0 | 155 | 18 | 11 | 135 | 47,236 |
| Paul Miller’s qr 0.7.2 | 144 | 32 | 8 | 142 | 17,018 |
| Miller with unlimited effort and time | 145 | 31 | 8 | 147 | 17,018 |

The compact download saved **413,063 bytes** compared with ZXing-WASM.
We bundled each reader separately with esbuild 0.27.0, minified for ES2022
and measured gzip level 9 on the JavaScript and any required WASM.
ZXing was set to QR only. Its binary also supports other barcode formats.
The compact figure covers just the `decodeCompact` import. The camera
worker and the full npm archive are separate.

All readers rejected all 64 standard negatives. In the [0.3.18 control tests](../benchmarks/2026-12-13-m4/UPDATE.md), the ForgeSworn readers
also rejected 192 message-free grids and recognised 96 genuine empty
messages. Check for a result object before testing its text. An empty
string can be a valid payload.

The compact reader missed one extra curved photo. Video missed seven more
photos than full search. ZXing-WASM read one photo the full reader missed.
These are development and regression sets. Performance on new photos,
phones and camera pipelines can differ.

### Synthetic qualification

The 192 distorted frames used an independent encoder. For the older
frozen stress and curved-image sets, see the
[0.3.14 measurements](https://github.com/forgesworn/qr/blob/v0.3.18/docs/CHOOSING.md#synthetic-qualification)
and [historical reports](../PERFORMANCE.md).

## Speed and trade-offs

### How fast is the video reader?

Each cell gives **median / p95 milliseconds** per 1280 × 720 frame in
headless Chrome 159 on Apple M4 Max. The 0.3.18 release run used five
warm-ups and 25 measured calls per frame. It includes unsuccessful searches.

| Reader | Clean code | Blank | Noise |
|---|---:|---:|---:|
| ForgeSworn video | 0.6 / 0.7 | 0.3 / 0.3 | 3.0 / 3.7 |
| ForgeSworn full TypeScript | 3.1 / 5.2 | 2.1 / 2.3 | 49.4 / 62.1 |
| ZXing-WASM 3.1.9 | 2.4 / 2.7 | 2.4 / 2.6 | 8.4 / 10.5 |
| jsQR 1.4.0 | 12.3 / 14.3 | 16.3 / 16.7 | 1,143.3 / 1,198.9 |
| Paul Miller’s qr 0.7.2 | 1.3 / 1.8 | 2.3 / 2.4 | 7.1 / 8.8 |

Video had lower median and p95 times than all three rivals on these
frames and across the Node workloads in the same release run. For
full recovery, budget more time on noisy images. The separate fast WASM
reader trailed Miller with unlimited effort by 0.003 ms at the first-pass
photo p95. Small differences can reverse with system load.

### Which encoder should I use?

In the 0.3.18 run, the TypeScript `encode` import measured 5,959 bytes gzipped
on its own. The warm WASM encoder beat ZXing-WASM and Miller on median and
p95 for all four fixed and four changing payload families. Miller had a
lower median than our TypeScript encoder on changing URLs and fixed mixed
messages. jsQR has no encoder in this comparison.

### Reproduce the comparison

- [0.3.21 browser bundles and photo results](https://forgesworn.github.io/qr/qr-0.3.21-browser.json) include gzip sizes, input hashes, missed cases and wrong results. [Repeat the measurements](../benchmarks/2026-12-17-browser/README.md#reproduce) with the published npm package.
- [0.3.18 M4 Max results as JSON](https://github.com/forgesworn/qr/releases/download/v0.3.18/qr-0.3.18-m4.json) include input hashes, missed case IDs, exact versions, timings and build identities.
- [Run the comparison](../benchmarks/2026-12-13-m4/UPDATE.md#reproduce) with the [labelled photos](../vectors/photos.json). Check out `v0.3.18` for the release build. The two development runs in the report preceded the release rebuild.
- Sizes use esbuild 0.27.0, minified ES2022, tree shaking and gzip level 9 on each required file, including WASM. The 118-byte margin between video and Miller depends on those settings.

## When another library is a better fit

- Choose a multi-format reader such as ZXing if your JavaScript application
  also needs Data Matrix, Aztec or PDF417. ForgeSworn’s JavaScript readers
  return one QR Code Model 2 symbol per call. The Rust crate separately
  supports [EAN and UPC](../rust/README.md).
- Choose a camera wrapper if you need a ready-made viewfinder or permission flow.
- Choose another integration if you need several codes in one call, Micro QR,
  rMQR or CommonJS support.

## Evaluate it in your application

Try [the browser demo](BROWSER.md#try-it) with photos that have failed in
your app. Include frames with no codes and measure time to the first correct
read on your devices. For a camera, keep one frame in flight, move decoding
to a worker and reset the tracked session when changing cameras.

A decoded URL can still be unsafe. Treat all payloads as untrusted input.
See [how Signet Login generates pairing codes](https://github.com/forgesworn/signet-login/pull/85)
for an example of the encoder in use.
