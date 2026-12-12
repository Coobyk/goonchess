# Default game sounds

Goonchess uses a single set of seven recorded cues: move, capture, check,
promote, explosion, win, and draw. They use chessboard taps, wooden claves,
and bass drum. No bell, tuned percussion, synth, or Lichess recordings are used.

## Credits and reuse

- Wooden move and capture (and the double-tap check): [Chess Pieces Move (Close)](https://freesound.org/people/JJTaynos/sounds/733927/) by JJTaynos, CC0 1.0. Also used as layers in explosion and draw. The move and capture use the cuts at 30.121–30.254 and 24.401–24.559 seconds.
- Bass drum and claves: [VS Chamber Orchestra 2: Community Edition](https://versilian-studios.com/vsco-community/), by Versilian Studios, CC0 1.0. Recordings by Sam Gossner and Simon Dalzell; sample cutting by Elan Hickler / Soundemote. Exact library revision, files and hashes are in [`scripts/sound-sources.json`](../../scripts/sound-sources.json).

The sounds were trimmed, filtered, faded, level-matched, and in some cues
layered. The source recordings retain [CC0 1.0](../licenses/vsco-cc0.txt).

To rebuild, download the [Freesound preview](https://cdn.freesound.org/previews/733/733927_15803939-lq.mp3)
as `chess-original.mp3` into a local directory. Download the pinned VSCO samples
listed in `scripts/sound-sources.json` from the [source repository](https://github.com/sgossner/VSCO-2-CE)
into that same directory, naming each sample after its key plus `.wav`. Run
`python3 scripts/generate-sounds.py /path/to/recordings` with NumPy and FFmpeg
(libmp3lame) installed. The script verifies all recording hashes before editing.
