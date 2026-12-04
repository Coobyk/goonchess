#!/bin/sh
set -eu
cd "$(dirname "$0")"

if [ ! -f Generated/goonchess-engine.js ]; then
    ./build-engine.sh
fi

xcodegen generate
rm -rf build/Goonchess.xcarchive build/Payload build/Goonchess-unsigned.ipa

xcodebuild \
    -project Goonchess.xcodeproj \
    -scheme Goonchess \
    -configuration Release \
    -destination 'generic/platform=iOS' \
    -archivePath build/Goonchess.xcarchive \
    archive \
    CODE_SIGNING_ALLOWED=NO

mkdir -p build/Payload
cp -R build/Goonchess.xcarchive/Products/Applications/Goonchess.app build/Payload/
cd build/Payload
zip -qry ../Goonchess-unsigned.ipa Goonchess.app
cd ..
echo "Built $(pwd)/Goonchess-unsigned.ipa"
