# QR and retail comparison on Apple M4 Max

This run compares the source in this revision with the 0.3.17 tree
(`75c2343`) and three independent readers. The default WASM and TypeScript
readers returned 181 exact labels on 184 photographs, including one extra
image recovered by shifting the threshold grid. All 180 earlier reads survived. Preview tied
them on the photographs. All three missed `s1-qrcode-4-30`,
`s1-qrcode-4-33` and `s2-qrcode-2-_940`.

The initial Node and Chrome runs below are from `62c377e`. A
[second Node run](compact.json) adds the separate `decodeCompact`
entry. Both runs used the same pixels, rival versions and WASM binaries.

## Compact TypeScript entry

With only `decodeCompact` imported, esbuild produced 38,935 bytes of
JavaScript, or **16,640 bytes gzipped**. This is 378 bytes below Paul
Miller’s reader with the same settings. The full TypeScript decoder in
this second build is 21,685 bytes gzipped. Compact read 180/184 photos
and 177/192 synthetic pictures, with zero wrong texts or false positives.
It also missed the curved photo `s2-qrcode-2-high-res-1`. Its photo
median / p95 was 0.52 / 5.14 ms. This is a download-size option. Timings
from the WASM backend do not apply to this bundle.

## Exact text

Each library receives the same RGBA pixels. The first result must match the
label as UTF-8 text. A missing result counts as a miss. A different string
counts as wrong, including character set differences. No text is trimmed
or normalised. All 64 negative controls must return no reading.

| Reader | Photos exact / wrong / missed | Synthetic exact / wrong / missed | False positives |
|---|---:|---:|---:|
| Previous WASM | 180 / 0 / 4 | 177 / 0 / 15 | 0 |
| Current WASM, preview or TypeScript, each | 181 / 0 / 3 | 177 / 0 / 15 | 0 |
| ZXing-WASM 3.1.9 | 171 / 1 / 12 | 167 / 0 / 25 | 0 |
| jsQR 1.4.0 | 155 / 11 / 18 | 135 / 0 / 57 | 0 |
| Paul Miller’s qr 0.7.2 | 144 / 8 / 32 | 142 / 0 / 50 | 0 |
| Same with unlimited effort and time | 145 / 8 / 31 | 147 / 0 / 45 | 0 |

These photographs are regression fixtures. The additional image helped
develop the shifted-grid recovery. The synthetic set uses qrcode 1.5.4
and the existing 192 validation transforms. There are 16 controls each
with static, a gradient, chequers and a noisy patch. These counts describe
these inputs only. No phone or physical camera was used.

## Decoder timing

Median / p95 in milliseconds per call on Node 24.21.0. Each 1280 by 720
case uses 15 warm-ups then 60 timed calls per reader, rotating the order
each round. The three rightmost columns include one call per input,
including misses. They describe the distribution across different images.
The clock includes the public call, input transfer and result conversion.
Image generation, loading and module initialisation are outside it.

| Reader | Clean | Blank | Static | Photos | Synthetic | Controls |
|---|---:|---:|---:|---:|---:|---:|
| Previous WASM | 1.66 / 1.71 | 1.23 / 1.25 | 21.44 / 39.66 | 0.19 / 1.55 | 0.53 / 10.66 | 7.61 / 14.02 |
| Current WASM | 0.55 / 0.58 | 0.31 / 0.33 | 20.63 / 31.91 | 0.16 / 1.53 | 0.47 / 10.27 | 7.30 / 14.21 |
| WASM preview | 0.52 / 0.55 | 0.31 / 0.33 | 3.52 / 3.59 | 0.14 / 1.35 | 0.41 / 10.19 | 0.44 / 13.08 |
| TypeScript | 3.66 / 6.88 | 2.43 / 3.33 | 49.65 / 75.69 | 0.38 / 4.87 | 0.98 / 23.85 | 17.89 / 37.98 |
| ZXing-WASM | 2.10 / 2.34 | 2.19 / 2.33 | 8.31 / 8.75 | 0.27 / 1.32 | 0.60 / 1.27 | 0.38 / 0.61 |
| jsQR | 11.78 / 23.63 | 16.19 / 27.73 | 775.90 / 1264.34 | 2.17 / 11.47 | 6.40 / 107.38 | 28.75 / 52.68 |
| Paul Miller’s qr | 1.12 / 1.70 | 2.02 / 2.21 | 6.40 / 8.45 | 0.26 / 1.26 | 0.59 / 1.16 | 0.38 / 0.61 |
| Same, unlimited | 1.06 / 1.20 | 1.98 / 2.69 | 20.74 / 28.10 | 0.24 / 1.33 | 0.55 / 1.18 | 0.35 / 4.01 |

WASM leads on the clean and blank frames. The default full search spends
longer on random noise and has a higher p95 on difficult pictures than
ZXing-WASM and Paul Miller’s qr. Interference filtering is a separate
opt-in policy for live preview. A small symbol buried in static can look
like noise. The full search remains the default.

### Browser check

[Headless Chrome 159](browser.json) ran from a temporary profile against
a loopback server. Each cell shows median / p95 milliseconds over 25
calls after five warm-ups. Chrome also read the canvas from a worker,
checked six character-set cases and reused a camera session. The run
used a source snapshot without Git metadata. The recorded WASM SHA-256
matches the packaged binary.

| Reader | Clean | Blank | Static |
|---|---:|---:|---:|
| WASM | 0.7 / 0.7 | 0.4 / 0.4 | 20.6 / 21.0 |
| WASM preview | 0.7 / 0.8 | 0.4 / 0.5 | 3.4 / 3.5 |
| TypeScript | 3.2 / 3.6 | 2.1 / 2.3 | 48.8 / 51.9 |
| ZXing-WASM | 2.5 / 2.9 | 2.5 / 2.7 | 8.4 / 8.9 |
| jsQR | 13.2 / 14.3 | 16.9 / 18.3 | 791.5 / 1248.5 |
| Paul Miller’s qr | 1.4 / 1.7 | 2.4 / 2.5 | 6.6 / 7.2 |

### Interference regression

[5,616 small symbols in noise](interference.json) exercise both
polarities, variable margins and fractional module sizes. The first two
sets helped develop the filter. The third uses a different seed, text and
geometry. The previous release read 2,789 and the full and preview
decoders each read 2,796. No earlier reading was lost and no wrong text
was returned. This covers only the generator's noise distribution.

## Encoder timing

Median / p95 in microseconds after warm-up. All outputs from the first
round decoded to the original text at error correction M. All encoders
produced side lengths of 29, 57, 81 and 133 modules, except Paul Miller’s
mixed-content result, which used 65. The measurements include automatic
mask choice. The ZXing-WASM writer returns other renderings along with
the grid. Paul Miller’s raw output includes a one-module border removed
outside timing for verification. jsQR has no encoder.

| Encoder | URL | Mixed | 1,000 digits | 1,200 bytes |
|---|---:|---:|---:|---:|
| Previous WASM | 40.6 / 87.5 | 262.7 / 306.4 | 575.8 / 625.5 | 1228.8 / 1264.0 |
| Current WASM | 10.3 / 21.3 | 34.3 / 47.7 | 32.7 / 40.3 | 85.0 / 99.5 |
| TypeScript | 72.6 / 128.3 | 320.0 / 430.9 | 829.0 / 1005.8 | 1734.5 / 1849.2 |
| ZXing-WASM | 304.2 / 449.4 | 1479.9 / 1676.1 | 4056.3 / 4177.0 | 16523.0 / 17052.7 |
| Paul Miller’s qr | 18.0 / 28.3 | 51.9 / 79.2 | 92.8 / 109.1 | 189.0 / 209.0 |

The first call for a version builds its packed mask patterns. Using
every version retains about 1.54 MB of these tables, plus 8 KiB per
Reed–Solomon check degree. No payload is cached. The warm encoder
timings exclude that initial cost.

## Transfer size

Bytes after esbuild 0.27.0 bundles the named API for ES2022 with
minification, then gzip level 9. A required binary is compressed separately
and included. The WASM loader includes both APIs, so the same download
serves both. The TypeScript encoder and decoder figures are separate
tree-shaken imports. No download is inferred from npm archive size.

| Library | Reader | Encoder |
|---|---:|---:|
| ForgeSworn TypeScript | 21,674 | 5,102 |
| ForgeSworn WASM | 112,801 | 112,801 |
| ZXing-WASM | 429,583 | 327,350 |
| jsQR | 47,236 | — |
| Paul Miller’s qr | 17,018 | 6,571 |

The TypeScript encoder is the smallest here. The subsequent compact
reader is smaller than every reader in this table. The fastest ForgeSworn
timing and the smallest ForgeSworn bundle belong to different builds.

## Reproduce

Use Node 24.21.0 and JDK 21. Run from the repository root with a
separate, compiled 0.3.17 tree at `$previous`. The third-party packages
stay outside this project. Choose a disposable directory for them.

```sh
npm ci
npm run fetch-photos
rivals=$(mktemp -d)
npm install --prefix "$rivals" --ignore-scripts --no-audit --no-fund --save-exact \
  zxing-wasm@3.1.9 jsqr@1.4.0 qr@0.7.2 qrcode@1.5.4 esbuild@0.27.0
node scripts/compare-readers.mjs "$rivals" dist > compact.json
node scripts/compare-readers.mjs "$rivals" "$previous/dist" > baseline.json
node scripts/compare-interference.mjs "$previous/dist" dist > interference.json
node scripts/check-browser.mjs "$rivals" > browser.json
```

For the initial measurements, repeat the same commands at `62c377e`,
writing `candidate.json` instead of `compact.json`.

[Baseline](baseline.json) and [candidate](candidate.json) retain build and
input digests, options, timings and case IDs. Only the WASM comparison
with the previous revision uses the baseline run. Competitor numbers come
from the candidate run. ZXing-WASM reads one QR symbol with rotation,
inversion, downscaling and harder search enabled. jsQR attempts both
polarities. The default and unlimited qr rows use the same public entry.
[Retail results](../retail/README.md) cover the separate Rust EAN/UPC API.
