# forgesworn-qr

A QR code encoder and image decoder with no runtime dependencies. Encode text
or bytes, decode greyscale or RGBA pixels, and render SVG or terminal text.
Rust 1.96 or newer is required. Licensed under MIT.

```toml
[dependencies]
forgesworn-qr = "0.3.21"
```

```rust
use forgesworn_qr::{encode, render, symbol};

let code = encode::encode("Made with QR", &encode::Options::default())?;
let svg = render::to_svg(&code, &render::SvgOptions::default());
assert!(svg.starts_with("<svg"));

let decoded = symbol::decode_modules(&code.modules, code.size)
    .expect("the generated grid is readable");
assert_eq!(decoded.payload.text, "Made with QR");
# Ok::<(), forgesworn_qr::encode::Error>(())
```

For pictures, use `decode::decode`. Pass a byte slice, width, height, channels
(`1` for greyscale or `4` for RGBA), row stride **in pixels**, an
`Inversion` choice, and `None` for optional work counters. Transparent RGBA
pixels are blended onto white. The returned `Reading` includes payload,
orientation, polarity and finder locations. There is no camera integration,
PNG/JPEG loader or canvas renderer in the crate.

For a camera that sometimes produces broadband interference,
`decode::decode_preview` can skip apparent static. Very small symbols in
static can be missed. `decode::decode_fast` includes that filter and
limits each search to 72 maps and two second looks. It can also miss
curved or damaged symbols. Keep `decode::decode` for still pictures and
any frame that needs the full search.

### Live QR frames

Keep one `decode::Scanner` per stream. Supply a camera Y plane directly
when available. Packed Y is borrowed without a copy. Padded Y and RGBA
reuse conversion storage. Supported processors use NEON or AVX2 for RGBA.
The decoder still allocates working memory for the search itself.

```rust
use forgesworn_qr::decode::{Inversion, Scanner};

let mut reader = Scanner::default();
let y_plane = vec![230; 320 * 240];
let result = reader.decode(&y_plane, 320, 240, 1, 320, Inversion::Both);
assert!(result.is_none());
assert!(!reader.used_full_search());
reader.reset();
```

After a miss, a steady frame gets full recovery. Continued misses space
out further full searches to once every eight frames. A full success on
a difficult symbol keeps full search active while the image stays steady.
Each call examines new pixels. A change in dimensions or inversion starts a
new sequence. Invalid input clears the scanner. Reset when switching cameras.
This API has no camera permissions or capture code.

### Retail frames

Use `retail::decode` to read EAN-13, EAN-8, UPC-A and UPC-E from 8-bit
greyscale pixels. Its row stride is in bytes. `Reading::gtin14` returns the
canonical 14-digit catalogue key, expanding UPC-E before padding.

For successive frames, reuse a `retail::Scanner::default()` and call
`scanner.decode(pixels, width, height, stride)`. It checks two earlier
scan lines against the new pixels and searches the entire frame again on
failure. Both lines must agree on a checksum-valid reading in this frame.
Call `scanner.reset()` to forget the lines and release its scratch space.

Automatic mask selection caches only version-specific patterns and
Reed–Solomon generator multiples. These tables are initialised on demand.
Using all 40 versions costs 1,537,920 bytes of packed patterns, plus 8 KiB
per check degree and allocation overhead. The first use of a version pays
for building its tables. Forced masks bypass the pattern cache.

## API and input contracts

The supported application entry points are `encode::encode`,
`decode::decode`, `decode::decode_preview`, `decode::decode_fast`, `decode::Scanner`,
`symbol::decode_modules`, `retail::decode`, `retail::Scanner`, `render::to_svg` and
`render::to_terminal`, together with their option and result types.
Version 0.3 is a pre-1.0 release: breaking API changes require a new minor
version. The publicly accessible pipeline stages (`front`, `binarise`,
`locate`, `place`, `refine`, tables and low-level symbol routines) are
implementation APIs. They require valid dimensions, buffers and intermediate
state; they can panic on malformed inputs and are not the recommended entry
points for untrusted images.

- Encoding validates options and QR capacity and returns `Result`.
- Picture decoding validates channels, dimensions, stride and buffer length,
  including overflow. Invalid input and an unreadable image both return `None`.
- Grid decoding accepts legal QR side lengths from 21 to 177 in steps of four
  and rejects invalid dimensions or short buffers with `None`. Nonzero module
  bytes mean dark. Both ordinary and transposed grids are tried.
- Renderers require an unmodified `QrCode` returned by the encoder. Their
  string options are escaped for XML. A margin whose resulting side cannot
  fit in `usize` causes an explicit panic. Bound caller-supplied margins:
  terminal output grows quadratically, and ordinary allocation limits still
  apply. Public struct fields do not validate manually constructed values.

The decoder reads one symbol per call. It reports structured-append metadata
but does not assemble multiple symbols. As with any parser working on large
images, applications should impose input-size and resource limits appropriate
to their environment.

## Character sets and WebAssembly

The default build carries no character tables. It refuses hanzi symbols
and uses the [specified fallbacks](https://github.com/forgesworn/qr/blob/main/SPEC.md)
for kanji and unavailable ECIs. Payload bytes and text are distinct fields.

To enable the optional `native-text` feature, run
`cargo add forgesworn-qr@0.3.21 --features native-text`. This adds support
for Japanese Shift_JIS byte runs and kanji, Chinese QR hanzi, single-byte
ECIs and UTF-16. Its tables occupy 39,936 bytes before linking. The hanzi
table validates QR mode cells only. General GB 18030 byte runs, Big5 and
EUC-KR still use the documented fallback. This feature adds no dependency
and has no effect on WebAssembly.

The `host-text` feature is for the packaged JavaScript WebAssembly adapter. On
WebAssembly it requires that adapter's text-decoding import; it is not a
general native character-set feature. The npm package `@forgesworn/qr` supplies
the browser/worker adapter and separately qualified WASM asset.

## Conformance and evidence

The TypeScript, Kotlin and Rust implementations share a
[specified decoder](https://github.com/forgesworn/qr/blob/main/SPEC.md) and
generated conformance vectors. The published crate includes self-contained
library unit tests and this doctest. The repository's larger cross-language
tests, photo corpus and benchmark harnesses live in the repository and are
not included in the crate archive.

[Measured results and limitations](https://github.com/forgesworn/qr/blob/main/PERFORMANCE.md)
identify exact builds, corpora and hardware. WebAssembly measurements are not
native Rust latency measurements; synthetic images are not physical-camera
qualification. QR does not claim to outperform ZXing on every workload.

[Project documentation](https://forgesworn.github.io/qr/) ·
[Source and issues](https://github.com/forgesworn/qr) ·
[Security reporting](https://github.com/forgesworn/qr/blob/main/SECURITY.md)
