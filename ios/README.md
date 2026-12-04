# Goonchess for iOS

A native SwiftUI iOS port of Goonchess. The interface, persistence, board interaction, variant maker and bot orchestration are native Swift/SwiftUI; the exact chess-variant rules are the web app's TypeScript engine bundled with esbuild and executed offline in JavaScriptCore. That keeps unusual rules — portals, atomic explosions, Crazyhouse pockets, dice, random pieces, Puppet/Turning Chess, Boss Fight lives and the alternate win conditions — consistent with the web implementation instead of approximating them in a second engine.

## What is included

- All 21 built-in variant templates from the web app
- Tap-to-move play with legal-move hints, captures, promotion choices, move history, undo, terrain rendering and pass support
- Casual, normal and strong offline bots using the same search engine as the web app
- Crazyhouse pocket drops
- Local persistence of the current game and custom variants
- A native Variant Maker with board dimensions, terrain painting, army placement, piece presets/flags, rules and win conditions
- iPhone and iPad layouts, landscape support, light-board rendering and the Goonchess app icon

## Not yet ported

- Online rooms, cloud archives and server-backed share links
- Puzzles, analysis graph, video export, community features and the interactive rulebook/learn pages
- The full freeform layered piece-composer canvas; iOS currently offers movement presets and piece flags
- Sounds, clocks and drag animations

## Build the unsigned IPA

Requirements: macOS, Xcode, XcodeGen and the web app's npm dependencies.

```sh
npm install
cd ios
./build-ipa.sh
```

The output is:

```text
ios/build/Goonchess-unsigned.ipa
```

The IPA is unsigned and intended to be re-signed locally with AltStore, Sideloadly or a similar sideloading tool. No app groups, push notifications, paid entitlements or network services are required.

To regenerate only the bundled rules engine after editing the TypeScript engine:

```sh
cd ios
./build-engine.sh
```

The generated `Generated/goonchess-engine.js` is committed so Xcode can build the app without running npm again.
