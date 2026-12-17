# Browser download and QR photo comparison

On 17 December 2026 we tested the [published 0.3.21 package](https://www.npmjs.com/package/@forgesworn/qr/v/0.3.21)
on an Apple M1 with Node 24.21.0. The [JSON report](qr-0.3.21-browser.json)
contains the package integrity, reader versions, options, byte counts, image
digests and every missed or incorrect case. The download sizes are for
browser bundles. The timings come from a single Node run under variable
load. See the separate [0.3.18 report](../2026-12-13-m4/UPDATE.md) for
Chrome timings.

| Reader | Gzip bytes | Correct / 184 | Missed | Wrong |
|---|---:|---:|---:|---:|
| ForgeSworn compact | 16,520 | 180 | 4 | 0 |
| ForgeSworn full TypeScript | 21,418 | 181 | 3 | 0 |
| ZXing-WASM 3.1.9 | 429,583 | 171 | 12 | 1 |

The compact reader saved 413,063 bytes, or 96.15% of the ZXing download.
ZXing-WASM ships support for other formats even when configured to find
QR codes only. For each reader the harness exports a single API, bundles
and minifies it for ES2022 with esbuild 0.27.0, then adds the gzip level 9
sizes of the JavaScript and any required WASM file compressed separately.
The compact import needs no WASM. A camera UI, the optional camera worker
and the rest of the npm archive are outside this measurement.

The harness supplies the same RGBA pixels to every reader and checks text
against the labels. All readers rejected all 64 negative frames. The full
reader recovered the curved code `s2-qrcode-2-high-res-1` that compact missed.
These are regression fixtures. A live camera may produce different results.

## Reproduce

Run from the root of a checkout of tag `v0.3.21` with Node 24.21.0.
The rivals and the released package live in a disposable directory outside
the checkout. Keep the output file for comparison.

```sh
npm ci
npm run fetch-photos
rivals=$(mktemp -d)
npm install --prefix "$rivals" --ignore-scripts --no-audit --no-fund --save-exact \
  zxing-wasm@3.1.9 jsqr@1.4.0 qr@0.7.2 qrcode@1.5.4 esbuild@0.27.0 @forgesworn/qr@0.3.21
node scripts/compare-readers.mjs "$rivals" "$rivals/node_modules/@forgesworn/qr/dist" > readers.json
```

Compare `footprint` and `accuracy` with the corresponding fields under
`readers` in the report. Times and the temporary npm lockfile digest may
vary. The photo, synthetic and negative input digests match the 0.3.18 run.
