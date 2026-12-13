# QR scan and encoder results on Apple M4 Max

The tables cover `8788769` on Node 24.21.0 and headless Chrome 159.
Raw results include [Node run one](latest/update.json),
[run two](latest/update-repeat.json), [Chrome](latest/update-browser.json)
and [paired controls](latest/update-controls.json). The Node runs have
the same compiled JavaScript digest, WASM hashes and input hashes.
The measured imports are separate choices. Download figures include
the binary needed by each import.

The **video reader** returned more exact results than any rival on both
sets and took less time at the median and p95 on each measured Node and
Chrome workload. Its 16,900-byte gzipped download was 118 bytes smaller
than the next smallest rival. **WASM fast** also led the rivals on each
timing measure. The full search recovered seven more photos and three
more synthetic inputs than video.

First-pass photo p95 for video was 0.788 ms and 1.454 ms. The fastest
rival at that percentile was Miller at 1.156 ms in run one and ZXing at
1.548 ms in run two. Earlier builds sometimes trailed on this measure.
System load rose during the second run. Scheduling and different
inputs can change the margins.

## Reading the same pictures

| Reader | Exact photos / 184 | Wrong photos | Exact synthetic / 192 | Wrong synthetic | False positives / 64 | Gzip bytes |
|---|---:|---:|---:|---:|---:|---:|
| ForgeSworn full TypeScript | 181 | 0 | 177 | 0 | 0 | 21,418 |
| ForgeSworn compact TypeScript | 180 | 0 | 177 | 0 | 0 | 16,520 |
| ForgeSworn video | 174 | 0 | 174 | 0 | 0 | 16,900 |
| ForgeSworn WASM full or preview | 181 | 0 | 177 | 0 | 0 | 115,202 |
| ForgeSworn WASM fast | 174 | 0 | 172 | 0 | 0 | 115,202 |
| ZXing-WASM 3.1.9 | 171 | 1 | 167 | 0 | 0 | 429,583 |
| jsQR 1.4.0 | 155 | 11 | 135 | 0 | 0 | 47,236 |
| Paul Miller’s qr 0.7.2 | 144 | 8 | 142 | 0 | 0 | 17,018 |
| Miller with unlimited effort and time | 145 | 8 | 147 | 0 | 0 | 17,018 |

Every reader made the same decisions as in the [earlier run](VIDEO.md)
on all photographs, synthetic images and controls. All readers tied at
zero false positives on the 64 negatives. On the [additional paired
controls](VIDEO.md#paired-controls), each ForgeSworn reader rejected all
192 message-free grids and read all 96 real empty payloads. ZXing
rejected all 288. The other two readers returned an empty string for
96 mask-only grids as well as the real empty messages.

The [tiny-symbol test](latest/update-interference.json) repeats the
same 5,616 interference cases as before. Full and preview recovered
2,796, fast recovered 2,596 and video recovered 2,541. No wrong text
was returned. This test compares ForgeSworn searches only. The full
search is the better choice for difficult stills and costs more on
slow frames. These are desktop development and regression sets.
Camera pipelines, other devices and new pictures can change the ranking.

## Scan times

Median / p95 in milliseconds, including failed searches and input
conversion. Readers receive the same RGBA bytes in rotating order.
Node uses 15 warm-ups and 60 measured calls on each 1280 × 720 frame.
The first pass over each labelled set and three pooled replays are
shown separately. No classification changed on replay. The machine
had other work running. Small gaps between runs need care.

### Node run one

| Input | WASM fast | Video | Miller | Miller unlimited | ZXing | jsQR |
|---|---:|---:|---:|---:|---:|---:|
| Clean | 0.358 / 0.373 | 0.460 / 0.600 | 1.087 / 1.604 | 1.030 / 1.181 | 1.970 / 2.130 | 11.551 / 19.204 |
| Blank | 0.309 / 0.322 | 0.232 / 0.242 | 1.948 / 2.504 | 1.922 / 2.515 | 2.135 / 2.267 | 16.178 / 26.871 |
| Noise | 3.352 / 3.474 | 2.801 / 2.910 | 6.250 / 7.197 | 20.328 / 22.502 | 8.031 / 8.330 | 1,134.757 / 1,181.963 |
| Photos | 0.163 / 0.651 | 0.168 / 0.788 | 0.249 / 1.156 | 0.222 / 1.220 | 0.247 / 1.230 | 2.102 / 11.982 |
| Synthetic | 0.230 / 0.699 | 0.205 / 0.631 | 0.552 / 1.129 | 0.519 / 1.226 | 0.576 / 1.225 | 7.181 / 125.655 |
| Controls | 0.146 / 0.279 | 0.120 / 0.235 | 0.387 / 0.594 | 0.354 / 4.905 | 0.385 / 0.587 | 31.794 / 77.484 |
| Photos sustained | 0.160 / 0.644 | 0.164 / 0.750 | 0.243 / 1.031 | 0.216 / 0.999 | 0.233 / 0.964 | 2.493 / 13.237 |
| Synthetic sustained | 0.241 / 0.721 | 0.227 / 0.628 | 0.617 / 1.229 | 0.563 / 1.477 | 0.601 / 1.247 | 7.727 / 129.508 |
| Controls sustained | 0.144 / 0.280 | 0.122 / 0.235 | 0.373 / 0.651 | 0.365 / 4.586 | 0.375 / 0.593 | 32.015 / 66.602 |

### Node run two

| Input | WASM fast | Video | Miller | Miller unlimited | ZXing | jsQR |
|---|---:|---:|---:|---:|---:|---:|
| Clean | 0.389 / 0.451 | 0.549 / 0.701 | 1.189 / 1.823 | 1.107 / 1.820 | 2.280 / 3.359 | 13.244 / 24.835 |
| Blank | 0.338 / 0.465 | 0.250 / 0.328 | 2.193 / 2.825 | 2.103 / 2.754 | 2.324 / 3.409 | 18.184 / 30.252 |
| Noise | 3.599 / 6.258 | 3.195 / 4.543 | 6.808 / 8.914 | 23.003 / 28.772 | 8.855 / 10.605 | 1,319.833 / 1,495.627 |
| Photos | 0.209 / 0.917 | 0.258 / 1.454 | 0.410 / 1.597 | 0.359 / 1.873 | 0.442 / 1.548 | 3.168 / 15.363 |
| Synthetic | 0.273 / 0.825 | 0.255 / 0.707 | 0.678 / 1.337 | 0.608 / 1.562 | 0.703 / 1.496 | 7.560 / 141.562 |
| Controls | 0.156 / 0.319 | 0.140 / 0.274 | 0.430 / 0.704 | 0.406 / 4.480 | 0.433 / 0.687 | 35.337 / 110.746 |
| Photos sustained | 0.178 / 0.737 | 0.190 / 0.831 | 0.288 / 1.091 | 0.238 / 1.037 | 0.322 / 1.252 | 2.617 / 13.723 |
| Synthetic sustained | 0.263 / 0.767 | 0.240 / 0.648 | 0.633 / 1.169 | 0.576 / 1.337 | 0.662 / 1.313 | 7.748 / 136.521 |
| Controls sustained | 0.158 / 0.435 | 0.135 / 0.341 | 0.461 / 1.206 | 0.565 / 6.021 | 0.461 / 1.275 | 38.517 / 128.124 |

### Headless Chrome

The browser used 5 warm-ups and 25 measured calls per fixed frame.
Browser timers have coarser precision. The raw files also include
the full decoder and the browser’s native reader when available.

| Input | WASM fast | Video | Miller | ZXing | jsQR |
|---|---:|---:|---:|---:|---:|
| Clean | 0.4 / 0.4 | 0.4 / 0.6 | 1.1 / 1.4 | 2.0 / 2.2 | 10.6 / 12.0 |
| Blank | 0.3 / 0.4 | 0.2 / 0.3 | 2.0 / 2.1 | 2.2 / 2.4 | 14.1 / 14.4 |
| Noise | 3.4 / 3.6 | 2.9 / 3.2 | 6.7 / 7.5 | 8.5 / 8.9 | 1,128.3 / 1,187.8 |

## Encoding

The TypeScript encoder now writes bytes directly and plans segments
with a backwards pass over UTF-8. It scores 16 mask positions at a
time and reuses only input-independent tables. Its gzipped import grew
from 5,102 to **5,959 bytes**. Miller’s encoder measured
6,571 bytes and ZXing’s writer 327,350. The WASM backend
costs 115,202 bytes and includes both encoding and decoding. jsQR
has no encoder in this comparison.

All encoder times are median / p95 in **microseconds**. Each encoder
produced a matrix at level M. Times include API conversion and the
await for each call. The checks run outside the timer. Module loading
and cold initialisation are excluded.

### Different payload on every call

[Run one](latest/varied.json) and [run two](latest/varied-repeat.json)
each use 40 warm-ups and 200 timed calls per family. The input changes
on every round. The harness reads back all 4,800 outputs in each run
with the TypeScript grid decoder, checking the exact payload and level.
It also compares every new TypeScript result with `97b2b6c`, including
segments, mask and all modules. All matched. The TypeScript speed-up
over that build was **4.2–15.3× at the median** and
**2.9–10.0× at p95** across the eight paired results.

#### Run one

| Input | Prior TS | Current TS | WASM | Miller | ZXing |
|---|---:|---:|---:|---:|---:|
| URL | 140.1 / 315.0 | 32.1 / 109.8 | 18.2 / 57.1 | 30.7 / 106.6 | 530.4 / 1,087.0 |
| Mixed | 629.3 / 1,180.6 | 91.5 / 202.0 | 74.8 / 199.8 | 101.4 / 225.2 | 2,525.8 / 4,021.8 |
| Digits | 1,332.4 / 2,392.7 | 96.0 / 327.6 | 75.0 / 245.0 | 156.4 / 362.1 | 6,722.1 / 9,188.0 |
| Large | 2,995.5 / 4,455.7 | 195.3 / 445.5 | 132.7 / 381.2 | 326.4 / 632.9 | 28,187.8 / 33,404.7 |

#### Run two

| Input | Prior TS | Current TS | WASM | Miller | ZXing |
|---|---:|---:|---:|---:|---:|
| URL | 161.1 / 425.3 | 38.0 / 98.3 | 22.8 / 58.5 | 32.2 / 100.2 | 610.7 / 1,243.1 |
| Mixed | 573.0 / 1,012.2 | 75.7 / 143.4 | 63.9 / 130.0 | 88.2 / 192.7 | 2,183.2 / 3,625.1 |
| Digits | 1,094.9 / 1,264.5 | 74.1 / 186.1 | 58.3 / 171.8 | 133.7 / 243.3 | 5,103.9 / 5,935.2 |
| Large | 2,092.8 / 2,457.1 | 142.3 / 282.1 | 102.9 / 246.7 | 234.0 / 385.4 | 18,826.9 / 21,509.0 |

URLs end with ten seeded digits. Mixed inputs have a ten-byte ASCII
prefix followed by 264 random alphanumeric characters. ForgeSworn and
ZXing used 57 × 57 modules for those inputs. Miller used 65 × 65.
The other families contain 1,000 digits and 1,200 lowercase letters.
The URL and both long families have equal matrix dimensions across
encoders. The generator seed and the ordered input digests are recorded.

### Repeated payloads

The original four inputs from the reader comparison have 15 warm-ups
and 60 measured encodes each. Here the harness checks the first output
for every library and input. Both repeated-input runs are included.

#### Run one

| Input | Current TS | WASM | Miller | ZXing |
|---|---:|---:|---:|---:|
| URL | 19.0 / 28.9 | 8.8 / 14.8 | 16.9 / 30.1 | 282.4 / 358.7 |
| Mixed | 59.4 / 90.1 | 31.3 / 38.7 | 42.3 / 69.2 | 1,326.3 / 1,523.4 |
| Digits | 45.9 / 91.4 | 29.7 / 33.3 | 66.1 / 95.5 | 3,851.3 / 4,025.1 |
| Large | 110.9 / 134.3 | 77.1 / 88.8 | 179.2 / 200.2 | 15,954.4 / 16,271.0 |

#### Run two

| Input | Current TS | WASM | Miller | ZXing |
|---|---:|---:|---:|---:|
| URL | 26.7 / 63.2 | 14.0 / 32.8 | 22.2 / 45.9 | 360.7 / 582.2 |
| Mixed | 84.8 / 138.0 | 51.7 / 81.2 | 80.6 / 122.8 | 1,838.3 / 2,437.5 |
| Digits | 77.8 / 201.0 | 56.1 / 88.0 | 130.7 / 191.0 | 4,983.3 / 7,210.0 |
| Large | 163.3 / 281.1 | 118.9 / 268.1 | 249.4 / 471.8 | 21,412.9 / 25,750.9 |

WASM led both other encoders on median and p95 for every family
in all four runs. The smaller TypeScript encoder beat ZXing on both
measures throughout. Miller’s encoder had a lower median for URLs
and for the fixed mixed payload. On changing mixed, numeric and
lowercase payloads the TypeScript encoder led Miller on both measures.
The fastest and smallest ForgeSworn encoder results require different
imports.

## Reproduce

Use Node 24.21.0, Chrome, a JDK and the [photo manifest](../../vectors/photos.json).
Set `prior` to a built checkout at `97b2b6c` and `release` to the built
0.3.17 checkout at `75c2343`. Install the external comparison tools in a
disposable directory. The production package has no runtime dependencies.
Browser footprints use esbuild 0.27.0 with tree shaking, ES2022 and
minification, followed by gzip level 9 on each required file separately.
A different toolchain can reverse a close size comparison.

```sh
npm ci
npm run fetch-photos
rivals=$(mktemp -d)
npm install --prefix "$rivals" --ignore-scripts --no-audit --no-fund --save-exact \
  zxing-wasm@3.1.9 jsqr@1.4.0 qr@0.7.2 qrcode@1.5.4 esbuild@0.27.0
node scripts/compare-readers.mjs "$rivals" dist --controls > update-controls.json
node scripts/compare-readers.mjs "$rivals" dist > update.json
node scripts/check-browser.mjs "$rivals" > update-browser.json
node scripts/compare-readers.mjs "$rivals" dist > update-repeat.json
node scripts/compare-encoders.mjs "$rivals" "$prior/dist" dist > varied.json
node scripts/compare-encoders.mjs "$rivals" "$prior/dist" dist > varied-repeat.json
node scripts/compare-interference.mjs "$release/dist" dist > update-interference.json
```

### Earlier build

The [intermediate results](packed/update.json) cover `738cbc8` before the
pixel and alignment optimisations. The video reader led in Chrome
and on sustained passes. The [repeat run](packed/update-repeat.json)
recorded a slower first-pass
photo p95 than Miller’s reader, 1.304 ms against 1.149 ms. The
[original video tests](VIDEO.md) also show variation on this measure.
