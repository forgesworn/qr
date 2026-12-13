# QR and retail comparison on Apple M4 Max

The [latest measurements](UPDATE.md) include the optimised TypeScript
encoder, batches of changing payloads and the revised video search.

## Video reader at `97b2b6c`

The [video reader comparison](VIDEO.md) covers the standalone
`@forgesworn/qr/video` entry. It read **174/184 photographs** and
**174/192 synthetic frames** with zero wrong texts. Its 16,984 bytes
gzipped include its pixel module. The new tests also distinguish
96 valid empty messages from 192 patterns without a message.

## Full, compact and fast results at `87dd675`

This earlier run compares the source at `87dd675` with the 0.3.17 tree
(`75c2343`) and three independent readers. The default WASM and TypeScript
readers returned 181 exact labels on 184 photographs, including one extra
image recovered by shifting the threshold grid. All 180 earlier reads survived. Preview tied
them on the photographs. All three missed `s1-qrcode-4-30`,
`s1-qrcode-4-33` and `s2-qrcode-2-_940`.

For live video, `loadWasm(bytes, { search: 'fast' })` read **174/184**
photographs and **172/192** synthetic pictures. In two Node runs it
had lower median and p95 times than each rival on all six workloads.
The same held on all three Chrome workloads. It gave up seven photo
reads and five synthetic reads in total compared with full search.
All readers rejected the original 64 negative controls. The smallest bundle and the
fastest reader are separate choices.

The tables use the [repeat Node run](fast-repeat.json) and the
[Chrome run](fast-browser.json) with the same packaged WASM. The
[first Node run](fast.json) began under higher machine load and had
more variable fixed-frame times. All exact, missed and wrong cases
agreed across the two runs. Both include the time spent on misses.

## Compact TypeScript entry

With only `decodeCompact` imported, esbuild produced 38,935 bytes of
JavaScript, or **16,640 bytes gzipped**. This is 378 bytes below Paul
Miller’s reader with the same settings. The full TypeScript decoder in
this build is 21,685 bytes gzipped. Compact read 180/184 photos
and 177/192 synthetic pictures, with zero wrong texts or false positives.
It also missed the curved photo `s2-qrcode-2-high-res-1`. Its photo
median / p95 was 0.31 / 3.01 ms. This is a download-size option. Timings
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
| WASM fast | 174 / 0 / 10 | 172 / 0 / 20 | 0 |
| TypeScript compact | 180 / 0 / 4 | 177 / 0 / 15 | 0 |
| ZXing-WASM 3.1.9 | 171 / 1 / 12 | 167 / 0 / 25 | 0 |
| jsQR 1.4.0 | 155 / 11 / 18 | 135 / 0 / 57 | 0 |
| Paul Miller’s qr 0.7.2 | 144 / 8 / 32 | 142 / 0 / 50 | 0 |
| Same with unlimited effort and time | 145 / 8 / 31 | 147 / 0 / 45 | 0 |

These photographs are regression fixtures. The additional image helped
develop the shifted-grid recovery. The synthetic set uses qrcode 1.5.4
and the existing 192 validation transforms. These inputs helped tune
the fast search, so these results are regression measurements. There are 16 controls each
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
| WASM | 0.51 / 0.54 | 0.31 / 0.33 | 20.28 / 20.82 | 0.15 / 1.46 | 0.46 / 10.18 | 7.24 / 14.16 |
| WASM preview | 0.49 / 0.52 | 0.31 / 0.32 | 3.42 / 3.55 | 0.14 / 1.32 | 0.41 / 10.01 | 0.44 / 13.04 |
| WASM fast | 0.36 / 0.38 | 0.32 / 0.34 | 3.41 / 3.54 | 0.16 / 0.66 | 0.24 / 0.72 | 0.15 / 0.29 |
| TypeScript | 3.42 / 4.82 | 2.42 / 2.48 | 48.00 / 53.65 | 0.34 / 4.55 | 0.96 / 22.82 | 17.71 / 38.05 |
| TypeScript compact | 3.39 / 3.94 | 2.41 / 2.46 | 26.76 / 29.75 | 0.31 / 3.01 | 0.90 / 18.95 | 13.46 / 29.10 |
| ZXing-WASM | 2.00 / 2.17 | 2.15 / 2.27 | 8.18 / 8.40 | 0.25 / 1.26 | 0.59 / 1.27 | 0.39 / 0.62 |
| jsQR | 11.41 / 18.39 | 16.42 / 22.72 | 1152.50 / 1204.41 | 2.11 / 12.23 | 7.39 / 130.30 | 33.40 / 69.94 |
| Paul Miller’s qr | 1.05 / 1.48 | 1.95 / 2.54 | 6.44 / 7.25 | 0.24 / 1.11 | 0.57 / 1.09 | 0.37 / 0.60 |
| Same, unlimited | 1.00 / 1.49 | 1.90 / 2.00 | 20.55 / 22.26 | 0.23 / 1.19 | 0.54 / 1.09 | 0.36 / 4.05 |

Full WASM leads the rivals on clean and blank frames. Its extensive
recovery takes longer on random noise and has higher p95 times on
difficult pictures than ZXing-WASM and Paul Miller’s qr. Preview applies
the interference filter and retains full recovery. Fast includes this
filter, chooses a threshold from the frame’s contrast and bounds each
search at 72 maps and two second looks. The full search remains the
default. Neither optional policy changes module-grid decoding.

### Browser check

[Headless Chrome 159](fast-browser.json) ran from a temporary profile against
a loopback server. Each cell shows median / p95 milliseconds over 25
calls after five warm-ups. Chrome also read the canvas from a worker,
checked six character-set cases and reused a camera session. The run
used a source snapshot without Git metadata. The recorded WASM SHA-256
matches the packaged binary.

| Reader | Clean | Blank | Static |
|---|---:|---:|---:|
| WASM | 0.6 / 0.6 | 0.3 / 0.4 | 20.5 / 20.6 |
| WASM preview | 0.5 / 0.6 | 0.3 / 0.4 | 3.4 / 3.5 |
| WASM fast | 0.4 / 0.4 | 0.3 / 0.4 | 3.4 / 3.5 |
| TypeScript | 2.8 / 3.0 | 1.9 / 1.9 | 48.7 / 49.7 |
| ZXing-WASM | 2.1 / 2.4 | 2.2 / 2.3 | 8.3 / 8.5 |
| jsQR | 10.6 / 11.6 | 14.3 / 14.5 | 767.2 / 1146.4 |
| Paul Miller’s qr | 1.2 / 1.4 | 2.1 / 2.3 | 6.6 / 7.1 |

### Interference regression

[5,616 small symbols in noise](fast-interference.json) exercise both
polarities, variable margins and fractional module sizes. The first two
sets helped develop the filter. The third uses a different seed, text and
geometry. The previous release read 2,789 and the full and preview
decoders each read 2,796, retaining all earlier reads. Fast read 2,596,
missing 200 that the full reader recovered. No mode returned wrong text.
Only ForgeSworn variants ran on these extra regression inputs.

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
| WASM | 8.9 / 13.9 | 33.4 / 44.2 | 32.4 / 39.4 | 85.3 / 100.7 |
| TypeScript | 64.5 / 105.5 | 323.2 / 447.5 | 800.1 / 1069.3 | 1725.5 / 1816.8 |
| ZXing-WASM | 280.9 / 297.0 | 1441.4 / 1586.4 | 3983.8 / 4142.0 | 16251.0 / 16773.3 |
| Paul Miller’s qr | 15.0 / 19.7 | 52.2 / 74.0 | 91.8 / 110.0 | 185.7 / 209.8 |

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
| ForgeSworn TypeScript | 21,685 | 5,102 |
| ForgeSworn TypeScript compact | 16,640 | — |
| ForgeSworn WASM, any search | 115,202 | 115,202 |
| ZXing-WASM | 429,583 | 327,350 |
| jsQR | 47,236 | — |
| Paul Miller’s qr | 17,018 | 6,571 |

The TypeScript encoder is the smallest here. The compact reader is
the smallest reader in this table. The fastest ForgeSworn
timing and the smallest ForgeSworn bundle belong to different builds.

## Reproduce

Use Node 24.21.0 and JDK 21. Run at `87dd675` from the repository root with a
separate, compiled 0.3.17 tree at `$previous`. The third-party packages
stay outside this project. Choose a disposable directory for them.

```sh
npm ci
npm run fetch-photos
rivals=$(mktemp -d)
npm install --prefix "$rivals" --ignore-scripts --no-audit --no-fund --save-exact \
  zxing-wasm@3.1.9 jsqr@1.4.0 qr@0.7.2 qrcode@1.5.4 esbuild@0.27.0
node scripts/compare-readers.mjs "$rivals" dist > fast.json
node scripts/check-browser.mjs "$rivals" > fast-browser.json
node scripts/compare-readers.mjs "$rivals" dist > fast-repeat.json
node scripts/compare-readers.mjs "$rivals" "$previous/dist" > baseline.json
node scripts/compare-interference.mjs "$previous/dist" dist > fast-interference.json
```

For the earlier [Node](candidate.json), [browser](browser.json) and
[interference](interference.json) results use the scripts at `62c377e`.
The [first compact build](compact.json) used `ecfabef`. Both earlier
builds predate fast search and the three-way loader option.

[Baseline](baseline.json) and both current Node reports retain build
and input digests, options, timings and case IDs. The previous WASM
numbers come from the baseline run. Competitor numbers are from the
same repeat run as the current readers.

ZXing-WASM reads one QR symbol with rotation,
inversion, downscaling and harder search enabled. jsQR attempts both
polarities. The default and unlimited qr rows use the same public entry.
[Retail results](../retail/README.md) cover the separate Rust EAN/UPC API.
