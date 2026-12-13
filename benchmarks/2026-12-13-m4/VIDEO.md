# Small video reader on Apple M4 Max

These measurements cover `97b2b6c`. See the [follow-up](UPDATE.md)
for the revised reader and the changing-payload encoder comparison.

The `@forgesworn/qr/video` import uses one reader throughout this
comparison. The browser bundle and its required pixel module together
measured **16,984 bytes gzipped**. The next smallest rival was Paul
Miller’s qr at 17,018 bytes. That difference is only 34 bytes. A
different bundler or compression setting could reverse the size order.

The reader returned more exact labels than each of the three other
libraries on both sets. It had zero wrong reads. All readers rejected
the original 64 controls. See [paired controls](#paired-controls) for
the separate test of message-free grids and valid empty strings.

| Reader | Photos exact / wrong / missed | Synthetic exact / wrong / missed | False positives out of 64 | Gzip bytes |
|---|---:|---:|---:|---:|
| ForgeSworn video | 174 / 0 / 10 | 174 / 0 / 18 | 0 | 16,984 |
| ForgeSworn full TypeScript | 181 / 0 / 3 | 177 / 0 / 15 | 0 | 21,685 |
| ForgeSworn compact TypeScript | 180 / 0 / 4 | 177 / 0 / 15 | 0 | 16,640 |
| ZXing-WASM 3.1.9 | 171 / 1 / 12 | 167 / 0 / 25 | 0 | 429,583 |
| jsQR 1.4.0 | 155 / 11 / 18 | 135 / 0 / 57 | 0 | 47,236 |
| Paul Miller’s qr 0.7.2 | 144 / 8 / 32 | 142 / 0 / 50 | 0 | 17,018 |
| Same with unlimited effort and time | 145 / 8 / 31 | 147 / 0 / 45 | 0 | 17,018 |

The video reader trades some recovery for speed. Use the [full
search](README.md) for still photographs. The separate
[interference regression](video-interference.json) places 5,616 tiny
symbols in static. Full search read 2,796, the larger WASM fast search
read 2,596 and video read 2,541. Video missed 255 reads that full
search recovered. No ForgeSworn variant returned wrong text. Only
ForgeSworn variants ran on this regression.

## Timing findings

The small reader beat the three rivals on median and p95 in all three
Chrome workloads and all six Node workloads in the first run. The second
run had one exception. The first pass over the photographs took **1.285
ms at p95**, compared with **1.210 ms** for Paul Miller’s default reader
and **1.214 ms** with unlimited effort. The small reader led on both
measures for all sustained passes in aggregate in each process. No
reader changed its exact, missed or wrong classifications on replay.

The larger `loadWasm(bytes, { search: 'fast' })` reader beat the rivals
on both measures on every workload in both processes and Chrome. Its
photo p95 on the second run was 0.694 ms. It read 174 photographs and
172 synthetic images. That backend includes the encoder and costs
115,202 bytes gzipped. Both its latency and the smaller reader’s latency
include pixel conversion, copying and failed searches.

## Paired controls

The [generator](../../scripts/reader-controls.mjs) pairs the same
version, correction level and mask across three frames. Versions 1, 2
and 7, all four levels and all eight masks give 96 cases per group.
One grid has intact function patterns and a mask but no message or check
data. Unmasking it yields all-zero data words, rejected by decoder step
6 of [SPEC.md](../../SPEC.md). The next fills the data area with seeded
random bits. The third encodes a genuine empty string with the usual
segment, padding and error correction. All three are rendered at four
pixels per module. A returned empty string counts as a reading.

| Reader | Mask-only accepted | Random accepted | Valid empty recognised |
|---|---:|---:|---:|
| All six ForgeSworn readers, each | 0 | 0 | 96 |
| ZXing-WASM | 0 | 0 | 0 |
| jsQR | 96 | 0 | 96 |
| Paul Miller’s qr, both settings | 96 | 0 | 96 |

These deliberately constructed controls probe a particular ambiguity.
They do not estimate a real-world false-positive rate. The [raw
decisions](video-controls.json) include every failing case identifier.

## Node 24.21.0

All timing tables show median / p95 in milliseconds unless labelled
otherwise. Each reader gets identical RGBA data in a rotating order.
Fixed 1280 × 720 frames get 15 warm-ups and 60 timed reads each.
Photos, synthetic frames and controls get a timed first pass, then
three more full passes after all readers have seen all three sets.
The sustained figures pool the individual calls, including misses.
The two runs are separate Node processes. The machine had other work
running. Differences near the timing resolution need care.

### [First process](video.json)

| Reader | Clean | Blank | Static | Photos | Synthetic | Controls |
|---|---:|---:|---:|---:|---:|---:|
| ForgeSworn video | 0.757 / 0.921 | 0.265 / 0.322 | 3.080 / 4.639 | 0.190 / 0.872 | 0.246 / 0.611 | 0.160 / 0.254 |
| ZXing-WASM | 2.846 / 4.216 | 2.399 / 3.138 | 8.456 / 12.568 | 0.243 / 1.253 | 0.582 / 1.232 | 0.394 / 0.607 |
| jsQR | 15.828 / 28.879 | 18.803 / 32.081 | 1193.304 / 1821.810 | 2.052 / 11.860 | 6.479 / 125.580 | 31.699 / 61.444 |
| Paul Miller’s qr | 1.496 / 2.305 | 2.306 / 3.026 | 7.108 / 10.631 | 0.241 / 1.087 | 0.549 / 1.043 | 0.397 / 0.597 |
| Same, unlimited | 1.414 / 2.099 | 2.201 / 2.927 | 22.759 / 36.115 | 0.217 / 1.144 | 0.520 / 1.124 | 0.389 / 4.027 |

| Reader | Sustained photos | Sustained synthetic | Sustained controls |
|---|---:|---:|---:|
| ForgeSworn video | 0.182 / 0.836 | 0.254 / 0.643 | 0.160 / 0.261 |
| ZXing-WASM | 0.219 / 1.118 | 0.604 / 1.221 | 0.391 / 0.646 |
| jsQR | 2.255 / 12.671 | 7.419 / 130.758 | 32.960 / 69.510 |
| Paul Miller’s qr | 0.230 / 0.940 | 0.592 / 1.082 | 0.408 / 0.690 |
| Same, unlimited | 0.206 / 0.954 | 0.546 / 1.260 | 0.372 / 4.503 |

### [Second process](video-repeat.json)

| Reader | Clean | Blank | Static | Photos | Synthetic | Controls |
|---|---:|---:|---:|---:|---:|---:|
| ForgeSworn video | 0.580 / 0.686 | 0.252 / 0.267 | 2.978 / 3.104 | 0.231 / 1.285 | 0.276 / 0.699 | 0.163 / 0.260 |
| ZXing-WASM | 2.179 / 3.249 | 2.292 / 3.411 | 8.159 / 9.475 | 0.323 / 1.378 | 0.642 / 1.289 | 0.421 / 0.638 |
| jsQR | 12.994 / 24.359 | 16.870 / 28.370 | 1140.210 / 1207.312 | 2.216 / 12.702 | 7.321 / 132.176 | 33.464 / 74.252 |
| Paul Miller’s qr | 1.178 / 1.748 | 2.119 / 2.793 | 6.194 / 6.573 | 0.299 / 1.210 | 0.613 / 1.124 | 0.417 / 0.678 |
| Same, unlimited | 1.122 / 1.588 | 2.018 / 2.770 | 20.775 / 24.160 | 0.256 / 1.214 | 0.558 / 1.188 | 0.407 / 4.818 |

| Reader | Sustained photos | Sustained synthetic | Sustained controls |
|---|---:|---:|---:|
| ForgeSworn video | 0.226 / 0.930 | 0.281 / 0.699 | 0.159 / 0.257 |
| ZXing-WASM | 0.332 / 1.056 | 0.638 / 1.289 | 0.412 / 0.638 |
| jsQR | 2.721 / 13.526 | 7.746 / 133.285 | 33.547 / 64.250 |
| Paul Miller’s qr | 0.308 / 1.166 | 0.653 / 1.191 | 0.418 / 0.666 |
| Same, unlimited | 0.262 / 1.088 | 0.590 / 1.410 | 0.403 / 4.313 |

## [Headless Chrome](video-browser.json)

The browser used the same 720p frames on a local server, with 25 timed
calls after five warm-ups each. The canvas test reads the same
payload before and after dropping the video reader’s workspace.

| Reader | Clean | Blank | Static |
|---|---:|---:|---:|
| ForgeSworn video | 0.500 / 0.600 | 0.300 / 0.300 | 3.100 / 4.000 |
| ZXing-WASM | 2.200 / 2.400 | 2.300 / 2.400 | 8.400 / 8.900 |
| jsQR | 11.700 / 12.500 | 15.200 / 15.600 | 768.500 / 1156.700 |
| Paul Miller’s qr | 1.200 / 1.400 | 2.200 / 2.300 | 6.700 / 7.100 |

## Encoders

The video entry only decodes. The separate WASM encoder led on median
and p95 for all four inputs against both competitors in both runs.
The following **microseconds** are from
the second Node process and measure the separate encoding APIs. Each
encoder chose its own mask at level M. The first output for each payload
was decoded and checked. ZXing returns extra renderings. jsQR has no
encoder. The TypeScript encoder measured 5,102 bytes gzipped, Paul
Miller’s 6,571, the combined ForgeSworn WASM backend 115,202 and the
ZXing writer 327,350. The warm WASM figures exclude initial table setup.

| Encoder | URL | Mixed | 1,000 digits | 1,200 bytes |
|---|---:|---:|---:|---:|
| ForgeSworn WASM | 9.1 / 12.7 | 32.5 / 39.4 | 35.4 / 46.6 | 94.1 / 110.2 |
| ForgeSworn TypeScript | 68.4 / 114.2 | 289.5 / 328.5 | 844.4 / 1099.4 | 1749.0 / 1893.0 |
| ZXing-WASM | 284.4 / 313.2 | 1428.8 / 1466.7 | 3986.1 / 4114.9 | 16514.5 / 16951.7 |
| Paul Miller’s qr | 15.7 / 21.3 | 50.4 / 71.7 | 96.3 / 118.3 | 197.2 / 223.9 |

## Reproduction and scope

These regression sets helped tune the searches. They cover one desktop
machine and a headless browser. They do not establish a device-camera
ranking. The [main comparison](README.md) describes the fixture sources,
competitor options and baseline. Both Node files record the same ordered
input hashes and the ordered JavaScript build digest. Footprints use
esbuild 0.27.0, ES2022, minification, tree shaking and gzip level 9,
compressing required binaries separately. Video includes both exports.

Use Node 24.21.0, a JDK and Chrome. Set `previous` to a built 0.3.17
checkout at `75c2343`. Keep the competitor directory outside the project.

```sh
npm ci
npm run fetch-photos
rivals=$(mktemp -d)
npm install --prefix "$rivals" --ignore-scripts --no-audit --no-fund --save-exact \
  zxing-wasm@3.1.9 jsqr@1.4.0 qr@0.7.2 qrcode@1.5.4 esbuild@0.27.0
node scripts/compare-readers.mjs "$rivals" dist --controls > video-controls.json
node scripts/compare-readers.mjs "$rivals" dist > video.json
node scripts/check-browser.mjs "$rivals" > video-browser.json
node scripts/compare-readers.mjs "$rivals" dist > video-repeat.json
node scripts/compare-interference.mjs "$previous/dist" dist > video-interference.json
```
