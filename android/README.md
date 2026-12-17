# Goonchess for Android

A native Kotlin and Jetpack Compose Android port of Goonchess using Material 3 Expressive styling. The interface, persistence, board interaction, variant maker and bot orchestration are native Android code; the exact chess-variant rules are the web app's TypeScript engine bundled as JavaScript and executed offline in an embedded Android WebView. That keeps portals, atomic explosions, Crazyhouse pockets, dice, random pieces, Puppet/Turning Chess, Boss Fight lives and alternate win conditions consistent with the web implementation instead of approximating them in a second engine.

## Included

- All 21 built-in variant templates from the web app
- Tap-to-move play with legal-move hints, captures, promotion choices, move history, undo, terrain rendering and pass support
- Casual, normal and strong offline bots using the same search engine as the web app
- Crazyhouse pocket drops
- Local persistence of the current game and custom variants
- A native Variant Maker with board dimensions, terrain painting, army placement, piece presets, rules and win conditions
- Dynamic-color Material 3 Expressive styling, rounded shape language, edge-to-edge layout and phone/tablet support

## Not yet ported

- Online rooms, cloud archives and server-backed share links
- Puzzles, analysis graph, video export, community features and the interactive rulebook/learn pages
- The full freeform layered piece-composer canvas; Android currently offers movement presets and piece flags
- Sounds and clocks

## Build

Requirements: JDK 17 and an Android SDK with platform 36.

```sh
cd android
./gradlew :app:assembleDebug
```

The debug APK is written to:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

For a release APK:

```sh
cd android
./gradlew :app:assembleRelease
```

The release build is unsigned because no signing properties are configured. Sign it locally with `apksigner` before installation, or use the debug APK for development/sideloading.

The generated `app/src/main/assets/goonchess-engine.js` is committed so Gradle can build the app without running npm. After changing the TypeScript engine, regenerate it with `ios/build-engine.sh` and copy `ios/Generated/goonchess-engine.js` over that asset.
