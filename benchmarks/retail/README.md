# Retail barcode benchmark

The readers receive the same preloaded 8-bit luminance frames. Scores compare the checksum-valid output as GTIN-14, including equivalent UPC-E and UPC-A representations. Each process warms up on four passes, then reports the median of 31 calls per image. The scorer compares medians on the images all readers decoded correctly and reports the across-image p95. Timings cover the desktop decoder call. A camera trial measures capture, mobile bindings and time to a correct product separately.

## Fixtures

- The generated set has 80 barcode images and 20 controls. Ten physical barcode encodings cover EAN-13, EAN-8, UPC-A and both UPC-E number systems. Each appears straight, rotated 90°, tilted 20°, under uneven light, blurred, curved, off-centre and with glare.
- The pack set has 31 full-frame archive photos from Open Food Facts. The archive text independently contained the expected product barcode for every selected image. The set came from a label recovery queue and helped tune the reader. It may include photos with unusable bars. The photos stay at source and `pack-sources.jsonl` records the links, GTINs and hashes. [Open Food Facts data and attribution](https://world.openfoodfacts.org/data)

## Run

From the repository root, use OpenJDK 21, ZXing Java Core 3.5.3 and the stable Rust compiler. The photo preparation also uses Pillow 12.1.1. Set `ZXING_JAR` to the path to `core-3.5.3.jar` before running these commands.

```sh
work=$(mktemp -d)
javac -cp "$ZXING_JAR" -d "$work" benchmarks/retail/Compare.java
java -cp "$work:$ZXING_JAR" Compare generate "$work/generated"
python3 benchmarks/retail/prepare_photos.py "$work/photos"
rustc --edition 2021 -O -C target-cpu=native -A dead_code benchmarks/retail/read.rs -o "$work/read-retail"
for set in generated photos; do
    "$work/read-retail" "$work/$set" > "$work/forgesworn.tsv"
    java -cp "$work:$ZXING_JAR" Compare read "$work/$set" > "$work/zxing.tsv"
    java -cp "$work:$ZXING_JAR" Compare read "$work/$set" try-harder > "$work/zxing-try-harder.tsv"
    python3 benchmarks/retail/score.py "$work/$set" "$work/forgesworn.tsv" "$work/zxing.tsv" "$work/zxing-try-harder.tsv"
done
```

## Apple M4 Max results, 6 December 2026

| Metric | ForgeSworn | ZXing default | ZXing `TRY_HARDER` |
|---|---:|---:|---:|
| Generated exact reads (80) | 80 | 54 | 54 |
| Controls rejected (20) | 20 | 20 | 20 |
| Pack photo exact reads (31) | 20 | 7 | 15 |
| Generated shared exact p95 (54), µs | 9.47 | 18.52 | 201.84 |
| Pack photo shared exact p95 (6), µs | 141.26 | 93.35 | 1,009.54 |
| Generated control p95 (20), µs | 428.62 | 65.11 | 3,109.13 |

All three readers returned zero wrong GTINs across both sets. The archives exercise off-centre and low-quality images, and AVFoundation still needs a separate physical iPhone test. The measured versions were Rust 1.99.0 and OpenJDK 21.0.11.
