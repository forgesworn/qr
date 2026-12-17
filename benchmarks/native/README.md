# Native QR camera comparison

## Apple M1, 17 December 2026

The [two recorded processes](m1.txt) compare Rust 1.96.0 release builds
of the original `163df98` and this change with `native-text`. Median
times below cover one pass over the same 184 preloaded, hash-checked
photographs. Each RGBA pixel repeats the grey value across RGB with
opaque alpha. Y uses the original packed greyscale. Each cell lists the
two runs in order, in milliseconds.

| Input and search | Original | Current |
|---|---:|---:|
| RGBA fast | 55.121 / 54.426 | 48.593 / 46.150 |
| RGBA full | 112.517 / 121.884 | 112.908 / 113.663 |
| Y fast | 45.749 / 44.619 | 44.232 / 43.394 |
| Y full | 102.104 / 108.453 | 99.599 / 110.158 |

The fast RGBA median fell by 11.8% and 15.2%. Full RGBA was 0.3%
slower and 6.7% faster. Full RGBA p95 rose from 234 to 263 ms and
232 to 251 ms. The host was busy and timings varied widely, particularly
on noise. These builds differ in text coverage and work performed. The
numbers describe the combined change. They cannot isolate the contribution
of the NEON loop, predict a phone's energy use or establish x86 speed.

| Search | Original returned / exact | Current returned / exact |
|---|---:|---:|
| Full | 180 / 168 | 181 / 181 |
| Fast | 173 / 161 | 174 / 174 |
| Adaptive, first frame | — | 174 / 174 |
| Adaptive, second identical frame | — | 181 / 181 |

All returned bytes agreed with the packaged reader, whose text was checked
against the labels. Full search recovered one additional hanzi symbol.
Shift_JIS support resolved the other twelve text differences. Three
photographs remain unread. The adaptive test resets between pictures and
repeats each picture three times. This is a regression corpus with fixed
pixels, not a live camera or a held-out set.

The stripped full-decoder example measured 534,304 bytes originally,
534,288 with the default build and 583,840 with `native-text`. The 16-byte
difference between the small builds is negligible. These are linked
macOS executables including runtime and harness. Section alignment affects
the difference. The 39,936 bytes of optional native tables stay out of
WASM. The shared decoder changes grew the packaged full module from
286,230 to 288,178 bytes. The separate video module stays at 3,635 bytes.

## Reproduce locally

Use Node 24, JDK 17 or later, rustc 1.96.0 and a checkout containing
the original revision. Run from the repository root.

```sh
npm ci
npm run fetch-photos
node scripts/native-text.mjs --check
sh benchmarks/native/run.sh
```

The runner reads the already checked out source and extracts the baseline
from Git into a disposable directory. It rotates and reverses implementation
order with five warm-up passes, then times 25 passes over all photos or
31 calls per fixed 1280 × 720 fixture. It reports median and p95 for the
pass, including unsuccessful searches. It excludes loading, image generation
and application overhead. The two independent processes also verify the
adaptive schedule, full and fast text, bytes and RGBA/Y equivalence.
`m1.txt` uses the repository WASM source hash plus separate native table
hashes. Those hashes identify the implementation even before commit.

The NEON path ran on the M1. The x86-64 fallback ran under Rosetta, which
did not advertise AVX2. The same pixel tests ran in Miri targeting
`x86_64-apple-darwin` with `-C target-feature=+avx2`. All 65,536 grey/alpha
combinations and unaligned colour tails matched independent u32 arithmetic.
Measure AVX2 on a physical x86-64 machine before making speed claims.

## iPhone energy benchmark

The [offline replay](ios/) is a development fixture. It uses neither the
camera nor the network. No device, credentials or signing are needed to
prepare it. Install the iOS Rust target, XcodeGen and Xcode first.

```sh
rustup target add --toolchain 1.96.0 aarch64-apple-ios
sh benchmarks/native/ios/prepare.sh
```

This runs one complete cycle for each mode on the Mac, builds the arm64
static library, generates `rust/target/qr-replay/QRReplay.xcodeproj` and
checks an unsigned Release build. Use the generated project for a future
authorised physical run. The build script never installs anything.

1. Record the device, OS, build revision, battery level, thermal state,
   power connection, screen brightness and low-power setting. Keep them
   consistent. Use a Release build without the debugger and an idle,
   cool device. Keep the app in the foreground.
2. Record a power trace with the available device profiler or a calibrated
   external power meter. Identify the `QR Replay` signpost interval and
   mode number. Modes 0 and 1 compare original and current full RGBA,
   2 and 3 compare original and current full Y, and 4 is adaptive Y.
3. For each mode run the same 60-frame warm-up followed by 600 frames
   at 30 fps. Each 60-frame cycle switches between two generated QR
   payloads in different positions, blank frames and seeded static.
   Alternate forward and reverse mode order. Repeat at least three times
   per mode, allowing the device to cool between runs.
4. Require 400 correct readings, 200 correct rejections and no wrong
   results. Discard interruptions and thermal changes. Report median
   and p95 decode latency, late frames, actual duration, energy per
   interval and joules per correct frame when calibrated energy is
   available. Keep relative profiler scores separate from joules.
5. A separate live trial is needed for camera power, focus, motion
   and time from presenting a new code to the first correct read. Do
   not extrapolate this repeated synthetic workload to battery life.
   Remove the test app and any temporary profiles when finished.

No physical energy measurements are included here.
