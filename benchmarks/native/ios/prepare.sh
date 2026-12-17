#!/bin/sh
# Build a local, unsigned iPhone fixture. No device or signing profile needed.
set -eu
here=benchmarks/native/ios
out=rust/target/qr-replay
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$out"
git archive 163df9862a3d7be06d16d61dca75521378242341 rust/src rust/README.md | tar -xf - -C "$work"
compile() {
    rustc +1.96.0 --edition=2021 -O -C codegen-units=1 "$@"
}
libraries() {
    compile --crate-type rlib --crate-name baseline "$work/rust/src/lib.rs" -o "$work/libbaseline.rlib" "$@"
    compile --crate-type rlib --crate-name current --cfg 'feature="native-text"' rust/src/lib.rs -o "$work/libcurrent.rlib" "$@"
}
bridge() {
    compile --extern baseline="$work/libbaseline.rlib" --extern current="$work/libcurrent.rlib" "$here/replay.rs" "$@"
}
libraries
bridge --test -o "$work/check"
"$work/check"
export IPHONEOS_DEPLOYMENT_TARGET=16.0
libraries --target aarch64-apple-ios -C panic=abort
bridge --crate-type staticlib --target aarch64-apple-ios -C panic=abort -C lto=yes -o "$out/libreplay.a"
cp "$here/Replay.swift" "$here/Replay.h" "$here/project.yml" "$out/"
cd "$out"
xcodegen generate
xcodebuild -quiet -project QRReplay.xcodeproj -scheme QRReplay -configuration Release \
    -destination 'generic/platform=iOS' -derivedDataPath "$work/derived" \
    CODE_SIGNING_ALLOWED=NO build
echo 'Verified unsigned build. Local project in rust/target/qr-replay/QRReplay.xcodeproj'
