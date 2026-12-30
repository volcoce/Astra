#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]]; then
    echo "Requires macOS on Apple Silicon." >&2
    exit 1
fi
export MACOSX_DEPLOYMENT_TARGET=13.0
out="$PWD/build"
app="$out/ASTRA.app"
bin="$app/Contents/MacOS/ASTRA"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
(
    cd ../../rust
    cargo build --locked --release -p astra-core --lib --target-dir "$out/target"
    flags=(--edition=2021 --extern "astra_core=$out/target/release/libastra_core.rlib" -L "dependency=$out/target/release/deps")
    rustc "${flags[@]}" --test ../native/macos/sky.rs -o "$out/check-sky"
    "$out/check-sky"
    rustc "${flags[@]}" -O --crate-type staticlib ../native/macos/sky.rs -o "$out/libsky.a"
)
cp Info.plist "$app/Contents/"
sed -n '/^\/\*$/,/^\*\/$/p' ../../rust/astra-core/src/ephemeris_probe.rs > "$app/Contents/Resources/NOTICE.txt"
test -s "$app/Contents/Resources/NOTICE.txt"
xcrun swiftc -swift-version 5 -parse-as-library -O -target arm64-apple-macosx13.0 \
    -import-objc-header Sky.h Astra.swift "$out/libsky.a" -o "$bin"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
lipo -verify_arch arm64 "$bin"
"$bin" --check-engine
ditto -c -k --keepParent "$app" "$out/ASTRA-Apple-Silicon.zip"
echo "$app"
