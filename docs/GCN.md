# Goonchess Notation (GCN) v0

> **Status:** experimental. Version 0 exists while the format is being designed
> and tested. Breaking changes are expected. Once the design is stable, the
> first frozen version will be version 1.

GCN is Goonchess' native game notation. It records everything needed to
reconstruct a game exactly: the complete variant, initial dynamic conditions,
authoritative moves in order, optional forks, timing information, declared
endings, human notes, and machine-generated replay traces.

The canonical schema is [`proto/gcn.proto`](../proto/gcn.proto), message
`goonchess.gcn.v0.GcnDocument`. This document describes the meaning of that
schema; the `.proto` file is authoritative for field names, numbers, and types.

## Forms

A GCN document has three interoperable forms:

1. **Binary file form (`.gcn`)**: the Protocol Buffers wire encoding of
   `GcnDocument`, compressed with gzip. There is no other wrapper.
2. **Transport form**: `gcn0.` followed by base64url of the same gzipped
   protobuf bytes. Base64url uses the URL-safe alphabet and omits padding.

Both forms are self-identifying: gzip payloads begin with the magic bytes
`1f 8b`, and a valid protobuf stream can never begin with `1f` (as a
single-byte tag it would mean field 3 with wire type 7, which does not exist).
Readers must decompress gzip payloads before parsing and must also accept
legacy uncompressed bytes, so files and links written before compression was
introduced still load. Writers must always compress.
3. **Editable text form (`.gcn.json`)**: standard ProtoJSON derived from the
   same schema. ProtoJSON may omit fields whose value is the proto3 zero value;
   in particular, an omitted top-level `version` decodes as `0`.

Examples:

```text
game.gcn
game.gcn.json
gcn0.CgASGgoFY2xhc3...
```

A reader must reject an unknown transport prefix (for example `gcn1.`), a
payload whose decoded `version` is not `0`, malformed base64url, malformed
gzip, malformed protobuf, and malformed ProtoJSON. Unknown protobuf fields or ProtoJSON fields
must never affect replay; strict readers may reject unknown ProtoJSON fields.

## Data classes

GCN separates four kinds of information:

1. **Authoritative replay data** — required to reconstruct the board game:
   `variant`, `start`, exact `moves`, and fork structure.
2. **Recorded game data** — real-world information that cannot be derived by
   replaying the moves, such as metadata, clock times, resignations, timeouts,
   and rating changes.
3. **Trace data** — machine-generated, derivable information used for display,
   validation, and debugging.
4. **Human notes** — commentary written by players or analysts.

Trace data and notes must never affect replay.

## Coordinates, rows, and orientations

`Vec` coordinates are signed, zero-based integers:

- `x` increases toward the right edge of the stored board.
- `y` increases downward through stored board rows.
- Board rows are `board[y][x]`.
- Ordinary move coordinates must be inside the board.
- `sint32` is used for coordinates and other signed integer quantities.

For display-oriented trace keys, algebraic square names use lowercase file
letters beginning at `a`, followed by rank numbers counting from the bottom of
the stored board. On a board of height `H`, coordinate `(x, y)` has rank
`H - y`; on an ordinary 8×8 board `(4, 6)` is `e2` and `(4, 4)` is `e4`.

Piece orientations are integers modulo 8 in the engine's orientation
convention. Orientation `0` is the piece pattern exactly as defined in the
variant. Orientations are derived during exact replay; they are not
authoritative move input. They may appear in `MoveTrace.orientations_after` for
validation and debugging.

## Top-level document

`GcnDocument` contains:

- `version` — must be `0` for GCN v0.
- `meta` — optional real-world metadata.
- `variant` — the complete machine-readable variant.
- `start` — initial dynamic state selector and optional clock configuration.
- `forks` — optional non-mainline branches.
- `moves` — exact replayable moves in all recorded lines.
- `ending` — optional recorded result.
- `notes` — game-level human notes.

### Metadata

`meta` may record an event name, players, start/end timestamps, and a source
application. Players are associated with team ids rather than seat numbers.

Timestamps use UTC ISO 8601, preferably with millisecond precision:

```text
YYYY-MM-DDTHH:mm:ss.sssZ
```

The timezone must remain UTC (`Z`). Metadata is not required for board replay.

### Variant

`variant` is a complete self-contained machine-readable variant, not merely a
name or template id. It preserves:

- schema version, id, name, and description;
- board width, height, terrain tiles, and tile targets;
- teams, colors, names, and forward directions;
- piece type ids, symbols, icons, values, movement and capture patterns;
- movement flags, effects, promotions, artwork, images, lives, and presentation;
- setup placements;
- win conditions;
- variant-wide rules;
- `random_seed` when present.

Board tiles are row-major, indexed as `y * width + x`.

Piece type ids and move-pattern ids must be preserved exactly. Some mechanics —
notably random-piece generation and deterministic random sequences — consume
randomness in an order dependent on those ids. Regenerating ids can change a
game even when the visible rules look identical.

Importers validate the embedded variant structurally, but must not normalize it
in a way that changes ids or `random_seed`.

### Start

Version 0 defines two start kinds:

```text
variant-setup
position
```

`variant-setup` means the initial board is constructed from `variant.setup`,
with initial hands, orientations, deterministic seeds, and other dynamic state
derived by the engine from the embedded variant. It remains the canonical form
for an ordinary game; writers must not convert such a game to `position`
merely because it has zero moves.

`position` means replay begins from the explicit dynamic position in
`start.position`. It is used for custom setups, puzzle positions, and games
exported from a position other than the variant's initial setup. The position
records board pieces in engine piece-table insertion order — significant for
deterministic random-piece rolls — with their piece id, type id, team, square,
`has_moved`, orientation, lives, stagger state, and promotion origin where
applicable; side to move; captured pieces; Crazyhouse hands; scores; Three-Check
counts; deterministic random seed; engine start key; prior-position repetition
counts; the prior move needed for en-passant context; the ply offset used for
deterministic generated piece ids; optional extra or changed piece types; and,
for an already finished custom position, winner/status.

A position start is authoritative. Readers validate bounds, duplicate squares
and piece ids, team/type references, winner/status consistency, and whether
`start_key` matches the reconstructed position. The position is then treated
as ply zero: moves encoded in the document are only the continuation after
that position, and `ply_offset` preserves deterministic naming without
implying that the pre-position move history is present. `position_counts`
preserves repetition history, including at least one occurrence of the start
position itself. `prior_move` preserves the immediate en-passant opportunity
when the position was produced by a two-square move.

`start.clock` may record the initial time control:

- `initial_ms` — milliseconds initially available to each player;
- `increment_ms` — milliseconds added after a move;
- `delay_ms` — milliseconds of delay before time is charged.

Clock values use unsigned 64-bit integer milliseconds.

## Moves

`GcnMove` is authoritative input for one ply:

- `index` — zero-based index within its fork;
- `fork` — fork id, with `0` always the mainline;
- `pass` — true for a rules-driven or explicitly recorded pass;
- `from`, `to`, `final_to` — exact board coordinates;
- `drop` — pocket drop piece type;
- `promotion_type_id` — explicit promotion choice;
- `roll` — authoritative dice result when a dice piece requires one;
- `clock` — recorded timing data;
- `trace` — derived replay validation data;
- `notes` — move-level human notes.

A pass move has no meaningful board coordinates. Writers should omit `from`,
`to`, and `final_to` for `pass: true`; readers must not require or interpret
sentinel coordinates.

For ordinary moves, `to` is the square initially selected by the move and
`final_to` is the square where the moving piece actually lands. Portal travel
can make these differ. Both are recorded so replay does not need to guess which
portal endpoint was intended.

A drop is authoritative through `drop.type_id`; ordinary coordinate fields
describe the destination. A dice move records the exact roll used. A promotion
records the chosen type rather than relying on interface defaults.

### Move clock data

`MoveClock` records what happened in the real game:

- `elapsed_ms` — time charged to the mover for that ply;
- `remaining_ms` — mover's clock remaining after the ply;
- `played_at` — UTC ISO timestamp when the move was played.

These fields are recorded game data, not replay input.

### Forks and indexes

Fork `0` is implicit and always exists. Nonzero forks are declared in the
`forks` table with:

- `id` — unique nonzero id;
- `parent` — existing parent fork id;
- `after_index` — parent ply index after which the branch diverges, where `-1`
  means the branch starts from the initial position.

Forks must be acyclic. `(fork, index)` pairs must be unique. Along the fork
path selected for replay, indexes must form a continuous sequence starting at
the branch point's next index for inherited moves and at `0` for moves owned by
the selected fork. This makes every recorded ply addressable without depending
on array order.

Forks are intended for analysis branches and alternate continuations. The
default imported game is fork `0`; a reader may offer another fork.

## Endings

`ending` records the result of the real game:

- `winner` — winning team id, or the application's draw representation;
- `status` — engine status such as `checkmate`, `stalemate`, `resign`, or `timeout`;
- `reason` — optional explanatory detail;
- `rating_changes` — per-team signed rating deltas;
- `clock_ms` — final clock times by team.

If replay itself reaches a board-derived ending, a supplied `ending` must agree
with the replayed winner and status. If replay is still active, only declared
endings — currently `resign` and `timeout` — may be applied to the final state,
and they must supply a valid winner. Other claimed endings for an unfinished
board position are inconsistent and must be rejected.

## Trace data

`MoveTrace` is derivable data written to make exports inspectable and imports
verifiable. It may contain `san`, structured `events`, random seeds before and
after the move, `orientations_after`, and the engine `position_key` after the
ply. Trace events cover portal redirection, captures and en-passant captures,
explosions and victims, promotions, castling, swapping, and spawning.

Trace is never authoritative. A move whose trace is absent or incomplete still
replays from the authoritative fields. A strict reader validates every supplied
trace field against exact replay and rejects at the first divergence, reporting
the exact ply index. A lenient reader may warn and continue. Either way, trace
must not change the resulting game.

## Randomness and determinism

GCN distinguishes dice rolls from deterministic random-piece evolution. Dice
choices are authoritative input and record the exact `roll`. Random-piece
transformations are deterministic engine evolution replayed from the embedded
variant seed and exact move sequence; seeds may be traced for validation. Exact
replay rerolls random pieces after every move while excluding the piece that
just moved.

## Reader requirements

A strict version-0 reader must:

1. decode only supported binary, transport, or ProtoJSON input;
2. require `version == 0`;
3. validate the embedded variant without rewriting ids or seeds;
4. require a supported `start.kind` and, for `position`, validate and reconstruct
   `start.position` exactly as described above;
5. validate the fork table and move indexes;
6. replay authoritative moves with the Goonchess rules engine;
7. reject illegal moves, missing dice rolls, invalid promotions, invalid drops,
   and inconsistent coordinates;
8. validate supplied trace fields strictly unless explicitly lenient;
9. validate or apply `ending` as described above;
10. never let notes or trace alter replay.

## Writer guidance

Writers should embed the complete variant exactly as played; write exact
coordinates, promotions, drops, and dice rolls; omit coordinates for passes;
write clocks and UTC timestamps when known; generate trace from a fresh exact
replay rather than trusting UI state; use binary `.gcn` for compact storage and
`.gcn.json` for editable inspection.

## Versioning

Version 0 is experimental and may change without migration support. Once the
schema and replay semantics are frozen, version 1 will be the first stable GCN
version. Future versions may add richer analysis graphs, ratings and
accounts, or new game mechanics, but must keep version negotiation explicit.
