#!/bin/sh
# Run at the repository root after npm run build and npm run fetch-photos.
set -eu
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
base=163df9862a3d7be06d16d61dca75521378242341
git archive "$base" rust/src rust/README.md | tar -xf - -C "$work"
node benchmarks/native/frames.mjs > "$work/frames"
rustc +1.96.0 -vV
compile() {
    rustc +1.96.0 --edition 2021 -O -C panic=abort -C codegen-units=1 -C embed-bitcode=yes "$@"
}
compile --crate-name baseline --crate-type rlib "$work/rust/src/lib.rs" -o "$work/libbaseline.rlib"
compile --crate-name current --crate-type rlib --cfg 'feature="native-text"' rust/src/lib.rs -o "$work/libcurrent.rlib"
compile --crate-name lean --crate-type rlib rust/src/lib.rs -o "$work/liblean.rlib"
compile -C lto=yes --extern baseline="$work/libbaseline.rlib" --extern current="$work/libcurrent.rlib" benchmarks/native/compare.rs -o "$work/compare"
for lib in baseline lean current; do
    compile -C lto=yes -C strip=symbols --extern forgesworn_qr="$work/lib$lib.rlib" rust/examples/native_decode.rs -o "$work/$lib"
    wc -c "$work/$lib"
    size "$work/$lib"
done
"$work/compare" "$work/frames"
"$work/compare" "$work/frames"
