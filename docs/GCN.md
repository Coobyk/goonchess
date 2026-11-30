# Goonchess Notation (GCN) v0

> **Status:** experimental draft. Version 0 exists only while the format is
> being designed and tested. Breaking changes are expected. Once the design is
> stable, the first frozen version will be version 1.

GCN is Goonchess' native game notation. It records the information needed to
reconstruct a Goonchess game exactly: the complete variant, the initial state,
the exact moves in order, timing information, human notes, and optional
machine-generated debugging data.

GCN is not intended to be a replacement for human handwritten chess notation,
and it is not designed around compatibility with external chess software. It is
machine-readable first, while remaining inspectable: the payload is ordinary
JSON after base64 decoding.

## Goals

- Reproduce a game exactly, including custom pieces, terrain, portals, drops,
  promotions, dice rolls, random pieces, piece orientations, and unusual win
  conditions.
- Embed the complete variant so a game remains self-contained.
- Keep authoritative move data separate from human notes and derived debugging
  information.
- Be compact in transit without making the decoded payload cryptic.
- Support annotations, analysis branches, and clock reconstruction.
- Leave room for future starting positions, forked timelines, ratings, and
  additional game mechanics.

## Non-goals

- PGN compatibility is not a design requirement.
- SAN is optional display metadata, not authoritative move data.
- GCN is not intended to be written by hand.
- Version 0 does not define a compressed binary form.
- Version 0 does not define multi-timeline ending semantics for game mechanics
  that branch real time itself.

## Encoding

A GCN document has two forms:

1. **Payload form:** a minified UTF-8 JSON object with no insignificant
   whitespace or newlines.
2. **Transport form:** the versioned prefix `gcn0.` followed by the payload
   encoded as base64url, using the URL-safe alphabet and omitting padding.

Example shape:

```text
gcn0.eyJmb3JtYXQiOiJnY24iLCJ2ZXJzaW9uIjow...
```

The prefix version must agree with the JSON `version` field. A reader that
understands only version 0 must reject a payload whose prefix or JSON version
requests another version.

No compression is used in version 0. Compression may be added later as a
transport concern, but plain base64url JSON preserves the useful property that
anyone can decode and inspect the payload with standard tools.

The examples in this document are pretty-printed for readability. Exported GCN
payloads must be minified before encoding.

Version 0 does not yet define byte-for-byte canonical object key ordering.
“Minified” therefore means only that insignificant whitespace is omitted. A
canonical ordering rule may be added before version 1 if GCN documents need a
stable byte identity.

## Data classes

GCN separates four kinds of information:

1. **Authoritative replay data** — required to reconstruct the board game:
   `variant`, `start`, and exact `moves`.
2. **Recorded game data** — real-world information that cannot be derived by
   replaying the moves, such as clock times, game metadata, resignations, and
   timeouts.
3. **Trace data** — machine-generated, derivable information used for display,
   validation, and debugging.
4. **Human notes** — commentary written by players or analysts.

Trace data and notes must never affect replay.

## Coordinates

A board coordinate is an object with zero-based integer coordinates:

```json
{ "x": 4, "y": 6 }
```

- `x` increases toward the right edge of the stored board.
- `y` increases downward through the stored board rows.
- Board rows are stored as `board[y][x]`.
- Ordinary coordinates must be inside the variant's board.

For display-oriented trace keys, algebraic square names use lowercase file
letters beginning at `a`, followed by the rank number. Rank numbers count from
the bottom of the stored board, so for a board of height `H`, the square
`(x, y)` is named by file `x` and rank `H - y`. On an ordinary 8×8 board,
`(4, 6)` is `e2` and `(4, 4)` is `e4`.

## Orientations

Piece orientations are integers modulo 8. Each unit is one eighth-turn in the
engine's orientation convention. Orientation `0` is the piece pattern as
defined in the variant.

Orientations are derived during exact replay; they are not authoritative move
input. They may be recorded in trace data for validation and debugging.

## Top-level object

```json
{
  "format": "gcn",
  "version": 0,
  "meta": {},
  "variant": {},
  "start": {},
  "forks": [],
  "moves": [],
  "ending": {},
  "notes": []
}
```

### `format`

Required string. Must be exactly `"gcn"`.

### `version`

Required integer. For this draft it must be `0`.

Version 0 is experimental and does not promise backwards compatibility. Once
the specification is frozen, version 1 becomes the first stable version.

### `meta`

Optional machine-readable metadata. It is not required for replay.

Typical fields:

```json
"meta": {
  "event": "Casual game",
  "players": [
    { "team": "white", "name": "Chris" },
    { "team": "black", "name": "Alex" }
  ],
  "startedAt": "2026-11-29T17:41:20.184Z",
  "endedAt": "2026-11-29T18:03:44.902Z",
  "source": "goonchess"
}
```

Timestamps use UTC ISO 8601 form:

```text
YYYY-MM-DDTHH:mm:ss.sssZ
```

Millisecond precision is preferred. Second precision is acceptable when
milliseconds are unavailable, but the timezone must remain UTC (`Z`).

`meta` may later contain ratings, rating changes, account identifiers, online
room identifiers, or application versions. None of these should be required
for board replay.

### `variant`

Required object. This is the complete machine-readable variant definition, not
a prose description and not merely a variant id.

In version 0, `variant` is the same structured object described by the
TypeScript `Variant` type in `src/engine/types.ts`. It includes, among other
things:

- `schema` — the variant schema version, independent of the GCN version;
- `id`, `name`, and `description`;
- `board` — width, height, and terrain tiles;
- `teams` — team ids, names, colours, and forward directions;
- `pieceTypes` — piece ids, movement and capture patterns, flags, effects,
  promotions, artwork, values, and related settings;
- `setup` — initial piece placements;
- `winConditions`;
- `rules` — variant-wide rules such as `turning`, `crazyhouse`, or `atomic`;
- `randomSeed` — the initial deterministic random seed, when used.

The full variant must be embedded, even for a built-in variant. This makes the
file self-contained and protects custom rules from being lost.

Piece type ids and setup identities must be preserved exactly. Some mechanics,
including Turning and random-piece generation, consume deterministic randomness
in an order dependent on piece ids. Regenerating ids can therefore change the
random sequence even when the visible rules appear identical.

### `start`

Required object describing the initial dynamic conditions of the game.

For version 0, the only fully defined kind is:

```json
"start": {
  "kind": "variant-setup"
}
```

This means the initial board is constructed from `variant.setup`, with initial
dynamic state and deterministic randomness derived from the variant.

If the game uses a clock, the initial clock configuration belongs in `start`:

```json
"start": {
  "kind": "variant-setup",
  "clock": {
    "initialMs": 300000,
    "incrementMs": 2000,
    "delayMs": 0
  }
}
```

Clock fields are nonnegative integer millisecond values. `delayMs` may be
omitted when zero.

A future `start.kind` may be `"position"`, containing an explicit piece table,
orientations, side to move, pockets, random seed, castling/en-passant rights,
and other dynamic state. That form is reserved for puzzles, analysis positions,
and custom initial states, but is not part of version 0 conformance.

### `forks`

Optional array describing branching lines:

```json
"forks": [
  { "id": 0 },
  { "id": 1, "parent": 0, "afterIndex": 40 },
  { "id": 2, "parent": 1, "afterIndex": 55 }
]
```

Fields:

- `id` — nonnegative integer fork identifier. Fork `0` is the mainline.
- `parent` — fork from which this fork diverges. Required for nonzero forks.
- `afterIndex` — the last shared move index before the divergence. The first
  move unique to the child fork has index `afterIndex + 1`. A fork from the
  initial position uses `afterIndex: -1`.

The fork table is required when nonzero forks are present. Fork `0` may be
omitted from the table because it is implicit.

Version 0 uses forks primarily for analysis branches. It does not yet define
complete semantics for game mechanics where multiple real timelines continue
independently.

### `moves`

Required array. Each entry describes one exact ply. In an ordinary unbranched
game, moves appear with ascending zero-based `index` values.

A normal move has this shape:

```json
{
  "index": 0,
  "fork": 0,
  "from": { "x": 4, "y": 6 },
  "to": { "x": 4, "y": 4 },
  "finalTo": { "x": 4, "y": 4 },
  "drop": { "typeId": "pawn" },
  "promotionTypeId": "queen",
  "roll": 5,
  "clock": {},
  "trace": {},
  "notes": []
}
```

Most fields are optional depending on the move and game. The authoritative
movement fields are `from`, `to`, `finalTo`, `drop`, `promotionTypeId`, and
`roll`.

#### `index`

Required nonnegative integer. It is the zero-based ply index within the move's
fork. The first half-move of a game has index `0`; the second has index `1`.
This is not the traditional chess move number.

Every ply consumes an index, including a pass. Within one fork, indexes must
increase by exactly one. No two moves may share the same `(fork, index)` pair.

#### `fork`

Optional nonnegative integer. It identifies the timeline or analysis branch.
The default is `0`, so mainline moves may omit it.

When a fork diverges after index `40`, the mainline and branch continuations
both have their next move at index `41`:

```json
{ "index": 41, "fork": 0, "from": { "x": 4, "y": 6 }, "to": { "x": 4, "y": 4 }, "finalTo": { "x": 4, "y": 4 } }
{ "index": 41, "fork": 1, "from": { "x": 6, "y": 6 }, "to": { "x": 6, "y": 4 }, "finalTo": { "x": 6, "y": 4 } }
```

Canonical output orders moves by ascending `fork` and then ascending `index`.
Readers should group and sort by these fields rather than relying on incidental
array order.

#### `from`

The coordinate the moving piece occupied before the move.

For a pocket drop, the current engine represents `from` as the landing square
because the piece did not come from a board square. This is pragmatic but may
be revised before version 1.

#### `to`

The coordinate targeted by the player before terrain redirection.

For a portal move, this is the portal square entered, not necessarily the
square where the piece finishes.

#### `finalTo`

The coordinate where the moving piece finishes after portals or similar
redirection.

For an ordinary move, `to` and `finalTo` are equal. If they differ, replay or
trace data should make the redirection explainable.

#### `drop`

Optional object identifying the piece type dropped from a pocket:

```json
"drop": { "typeId": "pawn" }
```

The `typeId` must name a piece type available in the dropping team's hand.

#### `promotionTypeId`

Optional exact piece type chosen for promotion. It must be one of the legal
promotion options for the move.

This field is required whenever more than one promotion outcome is possible.
If there is exactly one legal promotion choice, it may be omitted and inferred.

#### `roll`

Optional integer die result, normally `1` through `6`.

Dice rolls are currently generated outside the deterministic game randomness
when a dice piece is selected. Consequently, the actual roll is authoritative
move input and must be recorded. `roll` does not contain or imply a seed.

If a future engine version generates dice from deterministic game randomness,
this rule can be revisited.

#### Pass moves

A pass is represented explicitly:

```json
{
  "index": 17,
  "fork": 0,
  "pass": true
}
```

A pass consumes the side's turn without moving a piece. It exists for rules
such as boss stagger recovery. Coordinate fields are omitted for a pass.

The internal engine currently uses sentinel coordinates for pass moves. GCN
uses `pass: true` so the document does not depend on those implementation
sentinels.

#### `clock`

Optional recorded timing information:

```json
"clock": {
  "elapsedMs": 4210,
  "remainingMs": 297790,
  "playedAt": "2026-11-29T17:42:31.482Z"
}
```

Fields:

- `elapsedMs` — time spent by the mover on this move, measured from when the
  mover gained the turn until the move was accepted;
- `remainingMs` — the mover's clock after the move was accepted and after
  increment or delay handling was applied;
- `playedAt` — optional UTC timestamp when the move was accepted.

Clock data is recorded game data, not derivable trace data. It does not affect
piece movement, but it is required to reconstruct timed games and timeout
endings exactly.

### `trace`

Optional machine-generated validation and debugging data attached to a move:

```json
"trace": {
  "san": "exd4",
  "events": [
    {
      "kind": "portal",
      "to": { "x": 3, "y": 4 },
      "finalTo": { "x": 7, "y": 0 }
    }
  ],
  "randomSeedBefore": 123456789,
  "randomSeedAfter": 987654321,
  "orientationsAfter": {
    "d4": 1,
    "c8": 0,
    "d8": 7
  },
  "positionKey": "..."
}
```

Trace data is derived. It may be omitted entirely without making the document
invalid.

#### `san`

Optional Standard Algebraic Notation text for the move. It is useful as a
familiar display form, but it is lossy in Goonchess and must never be used as
authoritative replay input.

#### `events`

Optional array of significant effects or mechanics activated by the move.
Events may describe portals, explosions, spawns, swaps, promotions, captures,
en passant, or other mechanics.

An event object always has a `kind`. Other fields depend on the kind.

Portal example:

```json
{
  "kind": "portal",
  "to": { "x": 3, "y": 4 },
  "finalTo": { "x": 7, "y": 0 }
}
```

Explosion example:

```json
{
  "kind": "explosion",
  "radius": 1,
  "victims": [
    { "x": 6, "y": 0 },
    { "x": 7, "y": 1 }
  ]
}
```

The list of event kinds is intentionally open in version 0.

#### `randomSeedBefore` and `randomSeedAfter`

Optional unsigned integer values of the deterministic random seed before and
after the move.

These are useful because Turning, random-piece transformations, predator
respawns, and similar mechanics advance deterministic randomness. They let a
validator compare the exact generator path without making the seed part of
player input.

#### `orientationsAfter`

Optional object recording piece orientations after the move and after any
post-move rotation step.

Keys are algebraic square names in the post-move position. Values are integer
orientations modulo 8.

When present, this should be a complete map of occupied board squares rather
than a partial list. A complete map is unambiguous and easier to validate.

Turning rotates every surviving piece, not merely the moved piece. A singular
`orientationAfter` field for the moved piece would therefore be misleading and
should not be used.

#### `positionKey`

Optional engine position identity after the move.

A position key is a structured canonical string used primarily for repetition
detection. Depending on the active rules, it can encode piece placement, side
to move, castling rights, en-passant state, orientations, lives, stagger state,
pocket contents, and check counts.

It is not a cryptographic hash and is not intended to hide information. It is a
debugging and validation aid.

## Ending

Optional top-level object describing the result of the principal game line,
which is fork `0`:

```json
"ending": {
  "winner": "draw",
  "status": "stalemate",
  "reason": "no-legal-moves"
}
```

Fields:

- `winner` — the winning team id, or `"draw"`;
- `status` — engine status such as `checkmate`, `stalemate`, `resign`,
  `timeout`, `threefold`, `royal-captured`, or another variant-specific status;
- `reason` — optional lowercase machine-readable explanation when the status
  alone is ambiguous.

Board-derived endings such as checkmate and stalemate should agree with replay.
Declared endings such as resignation and timeout cannot be derived from piece
movement and therefore require this recorded data.

Future fields may include final clocks and rating changes:

```json
"ending": {
  "winner": "white",
  "status": "checkmate",
  "reason": "checkmate",
  "ratingChanges": {
    "white": 12,
    "black": -11
  },
  "clock": {
    "whiteMs": 184000,
    "blackMs": 92000
  }
}
```

Version 0 does not define endings for multiple independent forked timelines.
A future version may move ending information into the fork table or support an
`endings` array.

## Notes

Human-authored commentary is stored in `notes`. Notes never affect replay.

Top-level notes apply to the whole game:

```json
"notes": [
  {
    "author": "Chris",
    "text": "Game where Chris sacrificed his queen for a pawn"
  }
]
```

Move-level notes are embedded in the relevant move:

```json
"notes": [
  {
    "author": "Alex",
    "text": "Missed mate in two"
  }
]
```

A note object has:

- `text` — required nonempty string;
- `author` — optional display name or identifier.

Multiple notes may be attached to the same game or move. Keeping move notes
inside the move avoids ambiguity between chess move numbers, plies, and forked
continuations.

## Randomness

GCN distinguishes two kinds of randomness.

### Deterministic game randomness

Turning, random-piece transformations, predator respawns, and similar mechanics
use the game's deterministic `randomSeed` sequence. The initial seed is part of
`variant` or, in a future explicit-position start, part of `start`.

These mechanics are reproducible from:

1. the exact variant, including original piece ids;
2. the initial seed;
3. the exact ordered moves.

Therefore, resulting orientations or transformed piece types are not
authoritative move input. They may appear in `trace` for validation.

### Player-facing dice

Dice rolls are currently produced when a dice piece is selected, outside the
deterministic game seed. The player sees the roll and chooses among the moves
it enables. The resulting `roll` value is therefore recorded as part of the
move.

`roll` is only the die value. It does not include a seed.

## Validation

A strict reader must reject:

- an unknown or mismatched prefix/version;
- invalid base64url or invalid UTF-8 JSON;
- a missing or malformed `variant`, `start`, or `moves` array;
- duplicate `(fork, index)` pairs;
- indexes that do not form a continuous sequence within a fork;
- fork records with missing parents or inconsistent `afterIndex` values;
- moves that cannot be resolved as legal moves in the position where they were
  played;
- malformed dice rolls, promotions, drops, coordinates, timestamps, or clock
  values.

Missing trace data is valid.

Mismatched trace data indicates corruption, a bug, or replay under an
incompatible engine version. Strict import should reject it. Lenient inspection
may ignore or warn about the mismatch while preserving the authoritative moves.

Malformed authoritative moves or variants must always be rejected.

Readers must ignore unknown fields they do not implement and must not allow
unknown fields to affect replay. Strict validators may warn about them.

## Relationship to PGN

PGN may remain available as a lossy export format. It is useful for ordinary
chess-like display and external tools, but it cannot faithfully represent all
Goonchess state.

GCN is the authoritative Goonchess-native format. SAN inside GCN is only a
human-readable trace annotation.

## Open design questions before v1

- Whether to define canonical JSON key ordering for byte-stable document
  identity.
- Exact representation of explicit starting positions (`start.kind`:
  `"position"`).
- Complete semantics for nested forks, fork-specific endings, and game
  mechanics involving real branching timelines.
- Whether drops should use a symbolic off-board origin instead of reusing the
  landing square as `from`.
- Which trace events deserve stable schemas.
- Whether compression should be introduced as an optional transport layer.
