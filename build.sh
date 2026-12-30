#!/usr/bin/env bash
# Builds the site into dist/.
set -euo pipefail
cd "$(dirname "$0")"

# The wasm-bindgen tool and the crate must have the same version.
need=$(sed -n 's/^wasm-bindgen = "=\(.*\)"$/\1/p' crates/wasm/Cargo.toml)
have=$(wasm-bindgen --version 2>/dev/null | awk '{print $2}' || true)
if [ "$have" != "$need" ]; then
  echo "wasm-bindgen $need is needed. Found: ${have:-none}." >&2
  echo "Install it with: cargo install wasm-bindgen-cli --version $need --locked" >&2
  exit 1
fi

cargo build --locked --release --target wasm32-unknown-unknown -p traverse-wasm

rm -rf dist
mkdir dist
cp -r web/. dist/
cp -r examples dist/examples
cp THIRD-PARTY-NOTICES.md dist/third-party-notices.txt
# The version of the site. Without git there is no commit.
version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml)
commit=$([ ! -e .git ] || git rev-parse --short=7 HEAD)
printf 'export const VERSION = "%s";\nexport const COMMIT = "%s";\n' "$version" "$commit" > dist/js/build.js
wasm-bindgen --target web --no-typescript --out-dir dist/pkg \
  target/wasm32-unknown-unknown/release/traverse_wasm.wasm

# Give the service worker the list of files to keep.
files=$(cd dist && find . -type f ! -name sw.js | LC_ALL=C sort | sed 's/.*/"&",/' | tr -d '\n')
sed -i.bak "s|/\* build.sh.*here \*/|\"./\",$files|" dist/sw.js
rm dist/sw.js.bak

echo "The site is in dist/. To see it: python3 -m http.server --directory dist 8080"
