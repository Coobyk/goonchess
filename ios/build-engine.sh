#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

mkdir -p ios/Generated
./node_modules/.bin/esbuild ios/engine-entry.mjs \
  --bundle \
  --format=iife \
  --platform=neutral \
  --alias:@=./src \
  --target=es2020 \
  --outfile=ios/Generated/goonchess-engine.js
