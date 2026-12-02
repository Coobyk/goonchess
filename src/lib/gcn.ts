import { create, fromBinary, fromJsonString, toBinary, toJsonString } from '@bufbuild/protobuf'
import { gunzipSync, gzipSync } from 'fflate'
import {
  applyMove,
  createInitialState,
  positionAsStart,
  rollRandomPieces,
  squareName,
  staggerPass,
  totalPly,
} from '@/engine/rules'
import type {
  GameState,
  Move,
  PieceInstance,
  PieceType as EnginePieceType,
  Terrain,
  Variant as EngineVariant,
  VariantRule,
  Vec as EngineVec,
  WinConditionKind,
} from '@/engine/types'
import { positionKey } from '@/engine/repetition'
import { PASS_SQUARE } from '@/engine/types'
import { fromBase64Url, toBase64Url } from './base64'
import { resolveMove } from './replay'
import { validateVariant } from './variantValidation'
import {
  BoardConfigSchema,
  CapturedPieceSchema,
  ClockConfigSchema,
  DropSchema,
  EffectSchema,
  EndingSchema,
  GcnDocumentSchema,
  GcnMoveSchema,
  MoveClockSchema,
  MovePatternSchema,
  MoveTraceSchema,
  MetadataSchema,
  NoteSchema,
  PieceArtLayerSchema,
  PieceFlagsSchema,
  PieceTypeSchema,
  PlayerSchema,
  PositionPieceSchema,
  PositionStartSchema,
  PriorMoveSchema,
  PromotionSchema,
  SetupPieceSchema,
  StartSchema,
  TeamConfigSchema,
  TeamHandSchema,
  TileSchema,
  TraceEventSchema,
  VariantSchema,
  VecSchema,
  WinConditionSchema,
  type GcnDocument,
  type GcnMove,
  type MoveTrace,
  type PieceType as PbPieceType,
  type PositionStart,
  type Variant as PbVariant,
} from './gcn_pb'

export const GCN_VERSION = 0
export const GCN_PREFIX = 'gcn0.'

export interface GcnMoveClockInput {
  elapsedMs?: number
  remainingMs?: number
  playedAt?: string
}

export interface GcnNoteInput {
  author?: string
  text: string
}

export interface GcnExportOptions {
  meta?: {
    event?: string
    players?: { team: string; name: string }[]
    startedAt?: string
    endedAt?: string
    source?: string
  }
  clock?: {
    initialMs: number
    incrementMs: number
    delayMs?: number
  }
  moveClocks?: (GcnMoveClockInput | undefined)[]
  /** The position the exported line started from, when it was not the variant setup. */
  startState?: GameState
  notes?: GcnNoteInput[]
  moveNotes?: (GcnNoteInput[] | undefined)[]
  endingReason?: string
  ratingChanges?: Record<string, number>
  clockMs?: Record<string, number>
}

export interface GcnImportOptions {
  fork?: number
  strictTrace?: boolean
}

export type GcnDecodeResult =
  | { ok: true; document: GcnDocument; format: 'binary' | 'transport' | 'json' }
  | { ok: false; error: string }

export type GcnImportResult =
  | { ok: true; game: GameState; states: GameState[]; document: GcnDocument; warnings: string[] }
  | { ok: false; error: string }

const vecToPb = (v: EngineVec) => create(VecSchema, { x: v.x, y: v.y })
const vecFromPb = (v: { x: number; y: number }): EngineVec => ({ x: v.x, y: v.y })
const uint64 = (value: number) => BigInt(Math.max(0, Math.trunc(value)))

function variantToPb(variant: EngineVariant): PbVariant {
  const tiles = variant.board.tiles.flatMap((row) =>
    row.map((tile) =>
      create(TileSchema, {
        terrain: tile.terrain,
        target: tile.target ? vecToPb(tile.target) : undefined,
      }),
    ),
  )
  return create(VariantSchema, {
    schema: variant.schema,
    id: variant.id,
    name: variant.name,
    description: variant.description,
    board: create(BoardConfigSchema, {
      width: variant.board.width,
      height: variant.board.height,
      tiles,
    }),
    teams: variant.teams.map((team) => create(TeamConfigSchema, { ...team })),
    pieceTypes: variant.pieceTypes.map((piece) => pieceToPb(piece)),
    setup: variant.setup.map((piece) => create(SetupPieceSchema, { ...piece })),
    winConditions: variant.winConditions.map((condition) =>
      create(WinConditionSchema, {
        id: condition.id,
        kind: condition.kind,
        threshold: condition.threshold,
      }),
    ),
    rules: [...(variant.rules ?? [])],
    randomSeed: variant.randomSeed,
  })
}

function pieceToPb(piece: EnginePieceType): PbPieceType {
  return create(PieceTypeSchema, {
    id: piece.id,
    name: piece.name,
    icon: piece.icon,
    symbol: piece.symbol,
    value: piece.value,
    move: piece.move.map((pattern) =>
      create(MovePatternSchema, {
        id: pattern.id,
        kind: pattern.kind,
        vectors: pattern.vectors.map(vecToPb),
        maxRange: pattern.maxRange,
        firstMoveOnly: pattern.firstMoveOnly ?? false,
      }),
    ),
    capture: piece.capture.map((pattern) =>
      create(MovePatternSchema, {
        id: pattern.id,
        kind: pattern.kind,
        vectors: pattern.vectors.map(vecToPb),
        maxRange: pattern.maxRange,
        firstMoveOnly: pattern.firstMoveOnly ?? false,
      }),
    ),
    flags: create(PieceFlagsSchema, { ...piece.flags }),
    effects: piece.effects.map((effect) =>
      create(EffectSchema, {
        kind: effect.kind,
        radius: effect.kind === 'explosion' ? effect.radius : undefined,
        pieceTypeId: effect.kind === 'spawn' ? effect.pieceTypeId : undefined,
        offset: effect.kind === 'spawn' ? vecToPb(effect.offset) : undefined,
      }),
    ),
    promotion: piece.promotion
      ? create(PromotionSchema, { typeIds: [...piece.promotion.typeIds] })
      : undefined,
    art: (piece.art ?? []).map((layer) =>
      create(PieceArtLayerSchema, {
        shape: layer.shape,
        x: layer.x,
        y: layer.y,
        scale: layer.scale,
        crown: layer.crown ?? false,
      }),
    ),
    images: [...(piece.images ?? [])],
    lives: piece.lives,
    presentation: piece.presentation,
  })
}

function pieceFromPb(piece: PbPieceType): EnginePieceType {
  return {
    id: piece.id,
    name: piece.name,
    icon: piece.icon as EnginePieceType['icon'],
    symbol: piece.symbol,
    value: piece.value,
    move: piece.move.map((pattern) => ({
      id: pattern.id,
      kind: pattern.kind as 'leaper' | 'slider',
      vectors: pattern.vectors.map(vecFromPb),
      maxRange: pattern.maxRange,
      ...(pattern.firstMoveOnly ? { firstMoveOnly: true } : {}),
    })),
    capture: piece.capture.map((pattern) => ({
      id: pattern.id,
      kind: pattern.kind as 'leaper' | 'slider',
      vectors: pattern.vectors.map(vecFromPb),
      maxRange: pattern.maxRange,
      ...(pattern.firstMoveOnly ? { firstMoveOnly: true } : {}),
    })),
    flags: piece.flags
      ? {
          jump: piece.flags.jump,
          mustCapture: piece.flags.mustCapture,
          uncapturable: piece.flags.uncapturable,
          royal: piece.flags.royal,
          movesOnce: piece.flags.movesOnce,
          mirror: piece.flags.mirror,
          enPassant: piece.flags.enPassant,
          dice: piece.flags.dice,
          random: piece.flags.random,
          predator: piece.flags.predator,
        }
      : undefined,
    effects: piece.effects.flatMap((effect): EnginePieceType['effects'] => {
      if (effect.kind === 'swap') return [{ kind: 'swap' as const }]
      if (effect.kind === 'explosion') return [{ kind: 'explosion' as const, radius: effect.radius ?? 0 }]
      if (effect.kind === 'spawn') {
        return [{
          kind: 'spawn' as const,
          pieceTypeId: effect.pieceTypeId ?? '',
          offset: effect.offset ? vecFromPb(effect.offset) : { x: 0, y: 0 },
        }]
      }
      return [{ kind: effect.kind } as unknown as EnginePieceType['effects'][number]]
    }),
    promotion: piece.promotion ? { typeIds: [...piece.promotion.typeIds] } : null,
    ...(piece.art.length
      ? {
          art: piece.art.map((layer) => ({
            shape: layer.shape as 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn',
            x: layer.x,
            y: layer.y,
            scale: layer.scale,
            ...(layer.crown ? { crown: true } : {}),
          })),
        }
      : {}),
    ...(piece.images.length ? { images: [...piece.images] } : {}),
    ...(piece.lives !== undefined ? { lives: piece.lives } : {}),
    ...(piece.presentation !== undefined ? { presentation: piece.presentation as 'boss' } : {}),
  } as EnginePieceType
}

function variantFromPb(input: PbVariant): EngineVariant | { error: string } {
  if (!input.board) return { error: 'variant is missing its board' }
  const { width, height } = input.board
  if (input.board.tiles.length !== width * height) {
    return { error: `variant board has ${input.board.tiles.length} tiles for a ${width}x${height} board` }
  }
  const rows = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const tile = input.board!.tiles[y * width + x]
      return {
        terrain: tile.terrain as Terrain,
        ...(tile.target ? { target: vecFromPb(tile.target) } : {}),
      }
    }),
  )
  const candidate = {
    schema: input.schema,
    id: input.id,
    name: input.name,
    description: input.description,
    board: { width, height, tiles: rows },
    teams: input.teams.map((team) => ({
      id: team.id,
      name: team.name,
      color: team.color,
      forward: team.forward,
    })),
    pieceTypes: input.pieceTypes.map(pieceFromPb),
    setup: input.setup.map((piece) => ({
      typeId: piece.typeId,
      team: piece.team,
      x: piece.x,
      y: piece.y,
    })),
    winConditions: input.winConditions.map((condition) => ({
      id: condition.id,
      kind: condition.kind as WinConditionKind,
      ...(condition.threshold !== undefined ? { threshold: condition.threshold } : {}),
    })),
    ...(input.rules.length ? { rules: [...input.rules] as VariantRule[] } : {}),
    ...(input.randomSeed !== undefined ? { randomSeed: input.randomSeed } : {}),
  } as unknown as EngineVariant

  const validation = validateVariant(candidate, { onlinePlay: false })
  if (!validation.ok) return { error: validation.errors[0] ?? 'invalid variant' }
  return validation.value
}

function noteToPb(note: GcnNoteInput) {
  return create(NoteSchema, { author: note.author, text: note.text })
}

function orientationsAfter(state: GameState): Record<string, number> {
  const orientations: Record<string, number> = {}
  for (let y = 0; y < state.board.length; y++) {
    for (let x = 0; x < state.board[y].length; x++) {
      const id = state.board[y][x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst) continue
      orientations[squareName(state.variant, x, y)] = (((inst.orientation ?? 0) % 8) + 8) % 8
    }
  }
  return orientations
}

function shouldTraceOrientations(state: GameState): boolean {
  if (state.variant.rules?.includes('turning')) return true
  return Object.values(state.pieces).some((piece) => ((piece.orientation ?? 0) % 8) !== 0)
}

function traceEventsFor(before: GameState, after: GameState, move: Move, promotionTypeId?: string) {
  const events = []
  if (move.to.x !== move.finalTo.x || move.to.y !== move.finalTo.y) {
    events.push(create(TraceEventSchema, {
      kind: 'portal',
      to: vecToPb(move.to),
      finalTo: vecToPb(move.finalTo),
    }))
  }
  const swapped = move.effects.some((effect) => effect.kind === 'swap') && !!move.capturedId
  if (move.capturedId && !swapped) {
    events.push(create(TraceEventSchema, {
      kind: move.capturedAt ? 'en-passant' : 'capture',
      capturedAt: vecToPb(move.capturedAt ?? move.finalTo),
    }))
  }
  if (move.castle) events.push(create(TraceEventSchema, { kind: 'castle' }))
  if (swapped) events.push(create(TraceEventSchema, { kind: 'swap' }))
  for (const effect of move.effects) {
    if (effect.kind !== 'spawn') continue
    const sx = move.from.x + effect.offset.x
    const sy = move.from.y + effect.offset.y
    const occupant = after.board[sy]?.[sx]
    if (occupant?.startsWith(`spawn|${totalPly(before)}|`)) {
      events.push(create(TraceEventSchema, { kind: 'spawn', spawnedTypeId: effect.pieceTypeId }))
    }
  }
  if (promotionTypeId) {
    events.push(create(TraceEventSchema, { kind: 'promotion', promotionTypeId }))
  }
  const record = after.moveHistory[after.moveHistory.length - 1]
  for (const blast of record?.blasts ?? []) {
    events.push(create(TraceEventSchema, {
      kind: 'explosion',
      radius: blast.radius,
      victims: blast.victims.map(vecToPb),
    }))
  }
  return events
}

function moveClockToPb(input: GcnMoveClockInput | undefined) {
  if (!input) return undefined
  if (input.elapsedMs === undefined && input.remainingMs === undefined && input.playedAt === undefined) return undefined
  return create(MoveClockSchema, {
    elapsedMs: input.elapsedMs !== undefined ? uint64(input.elapsedMs) : undefined,
    remainingMs: input.remainingMs !== undefined ? uint64(input.remainingMs) : undefined,
    playedAt: input.playedAt,
  })
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value) ?? 'undefined'
}

/** The dynamic fields that decide whether a position really is the variant setup. */
function dynamicStateForCompare(state: GameState) {
  return {
    board: state.board,
    pieces: state.pieces,
    pieceTypes: state.pieceTypes,
    turn: state.turn,
    captured: state.captured,
    winner: state.winner,
    scores: state.scores,
    checks: state.checks,
    hands: state.hands,
    startKey: state.startKey,
    positionCounts: state.positionCounts,
    priorMove: state.priorMove,
    plyOffset: state.plyOffset,
    status: state.status,
    randomSeed: state.randomSeed,
  }
}

function isVariantSetupState(state: GameState): boolean {
  return stableStringify(dynamicStateForCompare(state)) ===
    stableStringify(dynamicStateForCompare(createInitialState(state.variant)))
}

/** The dynamic position replay must reproduce exactly, excluding intentional start metadata. */
function replayedStateForCompare(state: GameState) {
  return {
    board: state.board,
    pieces: state.pieces,
    pieceTypes: state.pieceTypes,
    turn: state.turn,
    captured: state.captured,
    scores: state.scores,
    checks: state.checks,
    hands: state.hands,
    randomSeed: state.randomSeed,
  }
}

function sameReplayedPosition(a: GameState, b: GameState): boolean {
  return stableStringify(replayedStateForCompare(a)) === stableStringify(replayedStateForCompare(b))
}

function samePieceType(a: EnginePieceType | undefined, b: EnginePieceType | undefined): boolean {
  return !!a && !!b && stableStringify(a) === stableStringify(b)
}

function positionToPb(state: GameState) {
  const squares = new Map<string, { x: number; y: number }>()
  for (let y = 0; y < state.board.length; y++) {
    for (let x = 0; x < state.board[y].length; x++) {
      const id = state.board[y][x]
      if (id) squares.set(id, { x, y })
    }
  }
  const pieces = Object.keys(state.pieces).flatMap((id) => {
    const inst = state.pieces[id]
    const square = squares.get(id)
    return inst && square ? [create(PositionPieceSchema, {
      id: inst.id,
      typeId: inst.typeId,
      team: inst.team,
      square: vecToPb(square),
      hasMoved: inst.hasMoved,
      orientation: inst.orientation,
      lives: inst.lives,
      staggered: inst.staggered ?? false,
      staggerRecovered: inst.staggerRecovered ?? false,
      promotedFrom: inst.promotedFrom,
    })] : []
  })
  const extraPieceTypes = Object.values(state.pieceTypes)
    .filter((piece) => !samePieceType(piece, state.variant.pieceTypes.find((candidate) => candidate.id === piece.id)))
    .map(pieceToPb)
  return create(PositionStartSchema, {
    turn: state.turn,
    pieces,
    captured: state.captured.map((piece) => create(CapturedPieceSchema, { ...piece })),
    hands: Object.entries(state.hands ?? {}).map(([team, hand]) => create(TeamHandSchema, {
      team,
      pieces: Object.fromEntries(Object.entries(hand).filter(([, count]) => count > 0)),
    })),
    scores: { ...state.scores },
    checks: state.checks ? { ...state.checks } : {},
    randomSeed: state.randomSeed,
    startKey: state.startKey,
    positionCounts: state.positionCounts ? { ...state.positionCounts } : {},
    priorMove: state.priorMove
      ? create(PriorMoveSchema, {
          pieceId: state.priorMove.pieceId,
          pass: state.priorMove.pass ?? false,
          from: vecToPb(state.priorMove.from),
          to: vecToPb(state.priorMove.to),
          finalTo: vecToPb(state.priorMove.finalTo),
        })
      : undefined,
    plyOffset: state.plyOffset ?? 0,
    extraPieceTypes,
    winner: state.winner ?? '',
    status: state.status === 'active' ? '' : state.status,
  })
}

const GAME_STATUSES = new Set<GameState['status']>([
  'active', 'checkmate', 'stalemate', 'royal-captured', 'eliminated', 'points', 'timeout',
  'threefold', 'resign', 'center', 'three-check', 'antichess', 'race', 'predator-kill',
  'predator-depletion', 'jealousy',
])
const RESERVED_PIECE_IDS = new Set(['__proto__', 'prototype', 'constructor'])

function positionError(error: string) {
  return { error }
}

function positionFromPb(variant: EngineVariant, input: PositionStart): GameState | { error: string } {
  if (!variant.teams.some((team) => team.id === input.turn)) return positionError('position turn is not a team')

  // Dynamic types can extend or replace the setup's types. Validate the merged
  // type list through the same structural validator as the variant itself.
  const mergedTypes = new Map(variant.pieceTypes.map((piece) => [piece.id, piece]))
  for (const extra of input.extraPieceTypes) {
    if (!extra.id || RESERVED_PIECE_IDS.has(extra.id)) return positionError('position has an invalid extra piece type id')
    mergedTypes.set(extra.id, pieceFromPb(extra))
  }
  const typeValidation = validateVariant(
    { ...variant, pieceTypes: [...mergedTypes.values()] },
    { onlinePlay: false, runtimePieceTypes: true },
  )
  if (!typeValidation.ok) return positionError(`position has invalid piece types: ${typeValidation.errors[0] ?? 'invalid type'}`)
  const pieceTypes: Record<string, EnginePieceType> = Object.create(null)
  for (const piece of typeValidation.value.pieceTypes) pieceTypes[piece.id] = piece

  const board: (string | null)[][] = Array.from({ length: variant.board.height }, () =>
    Array.from({ length: variant.board.width }, () => null),
  )
  const pieces: Record<string, PieceInstance> = Object.create(null)
  for (const placed of input.pieces) {
    if (!placed.id || RESERVED_PIECE_IDS.has(placed.id) || pieces[placed.id]) {
      return positionError('position has a duplicate or invalid piece id')
    }
    if (!placed.square) return positionError(`piece ${placed.id} is missing its square`)
    const { x, y } = placed.square
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= variant.board.width || y >= variant.board.height) {
      return positionError(`piece ${placed.id} is outside the board`)
    }
    if (board[y][x]) return positionError(`two pieces occupy ${x},${y}`)
    const type = pieceTypes[placed.typeId]
    if (!type) return positionError(`piece ${placed.id} has unknown type ${placed.typeId}`)
    if (placed.promotedFrom !== undefined && !pieceTypes[placed.promotedFrom]) {
      return positionError(`piece ${placed.id} has unknown promotion origin ${placed.promotedFrom}`)
    }
    if (placed.lives === 0) return positionError(`piece ${placed.id} has zero lives`)
    if (!variant.teams.some((team) => team.id === placed.team)) {
      return positionError(`piece ${placed.id} has unknown team ${placed.team}`)
    }
    pieces[placed.id] = {
      id: placed.id,
      typeId: placed.typeId,
      team: placed.team,
      hasMoved: placed.hasMoved,
      ...(placed.orientation !== undefined ? { orientation: placed.orientation } : {}),
      lives: placed.lives ?? type.lives ?? 1,
      ...(placed.staggered ? { staggered: true } : {}),
      ...(placed.staggerRecovered ? { staggerRecovered: true } : {}),
      ...(placed.promotedFrom !== undefined ? { promotedFrom: placed.promotedFrom } : {}),
    }
    board[y][x] = placed.id
  }

  const scores: Record<string, number> = Object.create(null)
  for (const team of variant.teams) scores[team.id] = 0
  for (const [team, score] of Object.entries(input.scores)) {
    if (!Object.hasOwn(scores, team)) return positionError(`scores name unknown team ${team}`)
    scores[team] = score
  }

  let checks: Record<string, number> | undefined
  if (variant.winConditions.some((condition) => condition.kind === 'threeCheck') || Object.keys(input.checks).length) {
    checks = {}
    for (const team of variant.teams) checks[team.id] = 0
    for (const [team, count] of Object.entries(input.checks)) {
      if (!Object.hasOwn(checks, team)) return positionError(`checks name unknown team ${team}`)
      checks[team] = count
    }
  }

  let hands: GameState['hands']
  if (variant.rules?.includes('crazyhouse') || input.hands.length) {
    hands = {}
    for (const team of variant.teams) hands[team.id] = Object.create(null)
    for (const hand of input.hands) {
      if (!Object.hasOwn(hands, hand.team)) return positionError(`a hand names unknown team ${hand.team}`)
      for (const [typeId, count] of Object.entries(hand.pieces)) {
        if (!pieceTypes[typeId]) return positionError(`a hand names unknown piece type ${typeId}`)
        hands[hand.team]![typeId] = count
      }
    }
  }

  for (const piece of input.captured) {
    if (!pieceTypes[piece.typeId]) return positionError(`a captured piece has unknown type ${piece.typeId}`)
    if (!variant.teams.some((team) => team.id === piece.team)) return positionError(`a captured piece has unknown team ${piece.team}`)
    if (piece.by !== undefined && !variant.teams.some((team) => team.id === piece.by)) {
      return positionError(`a captured piece has unknown capturer ${piece.by}`)
    }
  }

  const winner = input.winner === '' ? null : input.winner
  if (winner !== null && winner !== 'draw' && !variant.teams.some((team) => team.id === winner)) {
    return positionError(`winner ${winner} is not a team`)
  }
  const status = (input.status || 'active') as GameState['status']
  if (!GAME_STATUSES.has(status)) return positionError(`unknown game status ${input.status}`)
  if ((winner === null) !== (status === 'active')) return positionError('winner and status are inconsistent')

  const state: GameState = {
    variant,
    board,
    pieces,
    pieceTypes,
    turn: input.turn,
    moveHistory: [],
    captured: input.captured.map((piece) => ({ team: piece.team, typeId: piece.typeId, by: piece.by })),
    winner,
    scores,
    status,
    ...(checks ? { checks } : {}),
    ...(hands ? { hands } : {}),
    randomSeed: input.randomSeed ?? variant.randomSeed ?? 1,
    ...(input.plyOffset ? { plyOffset: input.plyOffset } : {}),
  }

  if (input.priorMove) {
    const prior = input.priorMove
    state.priorMove = {
      pass: prior.pass || undefined,
      pieceId: prior.pieceId,
      from: prior.from ? vecFromPb(prior.from) : { ...PASS_SQUARE },
      to: prior.to ? vecFromPb(prior.to) : { ...PASS_SQUARE },
      finalTo: prior.finalTo ? vecFromPb(prior.finalTo) : { ...PASS_SQUARE },
      effects: [],
    }
  }

  const key = positionKey(state)
  if (input.startKey !== undefined && input.startKey !== key) return positionError('start_key does not match the position')
  state.startKey = key
  const counts: Record<string, number> = Object.create(null)
  for (const [position, count] of Object.entries(input.positionCounts)) {
    if (count > 0) counts[position] = count
  }
  counts[key] = Math.max(1, counts[key] ?? 0)
  state.positionCounts = counts
  return state
}

function sameRecord(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b)
}

/** Whether `start` is the position `game` grew out of. */
export function gameDescendsFrom(start: GameState, game: GameState): boolean {
  if (start.variant !== game.variant && stableStringify(start.variant) !== stableStringify(game.variant)) return false
  if (start.moveHistory.length > game.moveHistory.length) return false
  if (start.startKey && game.startKey && start.startKey !== game.startKey) return false
  for (let index = 0; index < start.moveHistory.length; index++) {
    if (!sameRecord(start.moveHistory[index], game.moveHistory[index])) return false
  }

  // Identical recorded prefixes are not enough: a reconnecting client may hold
  // only the final state, while a custom start may carry the same variant. Play
  // the suffix and compare the dynamic position before trusting the candidate.
  let replayed = start
  try {
    for (const record of game.moveHistory.slice(start.moveHistory.length)) {
      replayed = rollRandomPieces(applyMove(replayed, record.move, { compute: false }), record.move.pieceId)
    }
  } catch {
    return false
  }
  return sameReplayedPosition(replayed, game)
}

/** Builds the exact, self-contained document for a game by replaying every ply. */
export function buildGcnDocument(game: GameState, options: GcnExportOptions = {}): GcnDocument {
  const rawStart = options.startState ?? createInitialState(game.variant)
  const customStart = !isVariantSetupState(rawStart)
  if (customStart && !gameDescendsFrom(rawStart, game)) {
    throw new Error('GCN start state is not an ancestor of the exported game')
  }
  const basePly = customStart ? rawStart.moveHistory.length : 0
  const startState = customStart ? positionAsStart(rawStart) : createInitialState(game.variant)
  const records = game.moveHistory.slice(basePly)
  const states = [startState]
  const moves: GcnMove[] = []

  for (let index = 0; index < records.length; index++) {
    const record = records[index]
    const before = states[states.length - 1]
    const seedBefore = (before.randomSeed ?? before.variant.randomSeed ?? 1) >>> 0
    const applied = applyMove(before, record.move, { san: true })
    const after = rollRandomPieces(applied, record.move.pieceId)
    states.push(after)
    const replayed = after.moveHistory[after.moveHistory.length - 1]
    const seedAfter = (after.randomSeed ?? after.variant.randomSeed ?? 1) >>> 0
    const orientations = shouldTraceOrientations(after) ? orientationsAfter(after) : {}
    const trace = create(MoveTraceSchema, {
      san: replayed?.san,
      events: traceEventsFor(before, after, record.move, replayed?.move.promotionTypeId),
      randomSeedBefore: seedBefore,
      randomSeedAfter: seedAfter,
      orientationsAfter: orientations,
      positionKey: replayed?.positionKey,
    })
    moves.push(create(GcnMoveSchema, {
      index,
      fork: 0,
      pass: record.move.pass ?? false,
      from: record.move.pass ? undefined : vecToPb(record.move.from),
      to: record.move.pass ? undefined : vecToPb(record.move.to),
      finalTo: record.move.pass ? undefined : vecToPb(record.move.finalTo),
      drop: record.move.drop ? create(DropSchema, { typeId: record.move.drop.typeId }) : undefined,
      promotionTypeId: record.move.promotionTypeId,
      roll: record.move.roll,
      clock: moveClockToPb(options.moveClocks?.[basePly + index]),
      trace,
      notes: (options.moveNotes?.[basePly + index] ?? []).map(noteToPb),
    }))
  }

  if (!sameReplayedPosition(states[states.length - 1], game)) {
    throw new Error('GCN start state does not replay to the exported game')
  }

  const metaInput = options.meta
  const meta = metaInput && (
    metaInput.event || metaInput.players?.length || metaInput.startedAt || metaInput.endedAt || metaInput.source
  )
    ? create(MetadataSchema, {
        event: metaInput.event ?? '',
        players: (metaInput.players ?? []).map((player) => create(PlayerSchema, { ...player })),
        startedAt: metaInput.startedAt ?? '',
        endedAt: metaInput.endedAt ?? '',
        source: metaInput.source ?? '',
      })
    : undefined

  const ending = game.winner
    ? create(EndingSchema, {
        winner: game.winner,
        status: game.status,
        reason: options.endingReason,
        ratingChanges: options.ratingChanges ?? {},
        clockMs: Object.fromEntries(
          Object.entries(options.clockMs ?? {}).map(([team, ms]) => [team, uint64(ms)]),
        ),
      })
    : undefined

  return create(GcnDocumentSchema, {
    version: GCN_VERSION,
    meta,
    variant: variantToPb(game.variant),
    start: create(StartSchema, {
      kind: customStart ? 'position' : 'variant-setup',
      position: customStart ? positionToPb(startState) : undefined,
      clock: options.clock
        ? create(ClockConfigSchema, {
            initialMs: uint64(options.clock.initialMs),
            incrementMs: uint64(options.clock.incrementMs),
            delayMs: uint64(options.clock.delayMs ?? 0),
          })
        : undefined,
    }),
    forks: [],
    moves,
    ending,
    notes: (options.notes ?? []).map(noteToPb),
  })
}

/**
 * Binary form: gzip-compressed protobuf. The gzip magic bytes make the payload
 * self-identifying — a valid protobuf stream can never begin with 0x1f, because
 * as a single-byte tag it would mean field 3 with wire type 7, which does not
 * exist — so readers can tell compressed and legacy uncompressed bytes apart
 * without a wrapper.
 */
const GZIP_MAGIC_0 = 0x1f
const GZIP_MAGIC_1 = 0x8b

export function isGzipCompressed(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === GZIP_MAGIC_0 && bytes[1] === GZIP_MAGIC_1
}

function decompressGcnBytes(bytes: Uint8Array): Uint8Array | { error: string } {
  if (!isGzipCompressed(bytes)) return bytes
  try {
    return gunzipSync(bytes)
  } catch {
    return { error: 'malformed gzip GCN payload' }
  }
}

export function encodeGcnBinary(doc: GcnDocument): Uint8Array {
  return gzipSync(toBinary(GcnDocumentSchema, doc), { level: 9 })
}

export function encodeGcn(doc: GcnDocument): string {
  return `${GCN_PREFIX}${toBase64Url(encodeGcnBinary(doc))}`
}

export function encodeGcnJson(doc: GcnDocument, pretty = false): string {
  return toJsonString(GcnDocumentSchema, doc, { prettySpaces: pretty ? 2 : 0 })
}

export function toGcn(game: GameState, options?: GcnExportOptions): string {
  return encodeGcn(buildGcnDocument(game, options))
}

export function toGcnBinary(game: GameState, options?: GcnExportOptions): Uint8Array {
  return encodeGcnBinary(buildGcnDocument(game, options))
}

export function toGcnJson(game: GameState, options?: GcnExportOptions): string {
  return encodeGcnJson(buildGcnDocument(game, options), true)
}

function decodeError(error: string): GcnDecodeResult {
  return { ok: false, error }
}

export function decodeGcn(input: string | Uint8Array): GcnDecodeResult {
  try {
    if (input instanceof Uint8Array) {
      const bytes = decompressGcnBytes(input)
      if (!(bytes instanceof Uint8Array)) return decodeError(bytes.error)
      const document = fromBinary(GcnDocumentSchema, bytes)
      if (document.version !== GCN_VERSION) return decodeError(`unsupported GCN version ${document.version}`)
      return { ok: true, document, format: 'binary' }
    }

    const text = input.trim()
    if (!text) return decodeError('empty GCN input')
    if (text.startsWith(GCN_PREFIX)) {
      const payload = text.slice(GCN_PREFIX.length)
      if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload) || payload.length % 4 === 1) {
        return decodeError('invalid base64url GCN payload')
      }
      try {
        const bytes = decompressGcnBytes(fromBase64Url(payload))
        if (!(bytes instanceof Uint8Array)) return decodeError(bytes.error)
        const document = fromBinary(GcnDocumentSchema, bytes)
        if (document.version !== GCN_VERSION) return decodeError(`unsupported GCN version ${document.version}`)
        return { ok: true, document, format: 'transport' }
      } catch {
        return decodeError('malformed protobuf GCN payload')
      }
    }
    if (/^gcn\d+\./.test(text)) return decodeError('unsupported GCN prefix')
    if (text.startsWith('{')) {
      try {
        const document = fromJsonString(GcnDocumentSchema, text, { ignoreUnknownFields: true })
        if (document.version !== GCN_VERSION) return decodeError(`unsupported GCN version ${document.version}`)
        return { ok: true, document, format: 'json' }
      } catch {
        return decodeError('malformed ProtoJSON GCN document')
      }
    }
    return decodeError('expected a gcn0. payload, ProtoJSON object, or protobuf binary')
  } catch {
    return decodeError('malformed GCN input')
  }
}

interface ForkLine {
  moves: GcnMove[]
  error?: string
}

function sortMoves(document: GcnDocument): { byFork: Map<number, GcnMove[]>; error?: string } {
  const byFork = new Map<number, GcnMove[]>()
  const seen = new Set<string>()
  for (const move of document.moves) {
    if (!Number.isInteger(move.index) || move.index < 0 || !Number.isInteger(move.fork) || move.fork < 0) {
      return { byFork, error: 'move indexes and forks must be nonnegative integers' }
    }
    const key = `${move.fork}:${move.index}`
    if (seen.has(key)) return { byFork, error: `duplicate move at fork ${move.fork}, index ${move.index}` }
    seen.add(key)
    const list = byFork.get(move.fork) ?? []
    list.push(move)
    byFork.set(move.fork, list)
  }
  for (const list of byFork.values()) list.sort((a, b) => a.index - b.index)
  return { byFork }
}

function forkTable(document: GcnDocument): { table: Map<number, { parent: number; afterIndex: number }>; error?: string } {
  const table = new Map<number, { parent: number; afterIndex: number }>()
  for (const fork of document.forks) {
    if (!Number.isInteger(fork.id) || fork.id < 0 || !Number.isInteger(fork.afterIndex) || fork.afterIndex < -1) {
      return { table, error: 'fork ids must be nonnegative integers and afterIndex must be at least -1' }
    }
    if (table.has(fork.id)) return { table, error: `duplicate fork ${fork.id}` }
    if (fork.id !== 0) {
      if (fork.parent === undefined) return { table, error: `fork ${fork.id} is missing its parent` }
      if (!Number.isInteger(fork.parent) || fork.parent < 0) return { table, error: `fork ${fork.id} has an invalid parent` }
      if (fork.parent === fork.id) return { table, error: `fork ${fork.id} is its own parent` }
      table.set(fork.id, { parent: fork.parent, afterIndex: fork.afterIndex })
    }
  }
  for (const [id, fork] of table) {
    if (fork.parent !== 0 && !table.has(fork.parent)) {
      return { table, error: `fork ${id} has missing parent fork ${fork.parent}` }
    }
    const chain = new Set<number>([id])
    let parent = fork.parent
    while (parent !== 0) {
      if (chain.has(parent)) return { table, error: `fork ${id} has a parent cycle` }
      chain.add(parent)
      const next = table.get(parent)
      if (!next) break
      parent = next.parent
    }
  }
  return { table }
}

function forkLines(
  document: GcnDocument,
): { lines: Map<number, GcnMove[]>; error?: string } {
  const { byFork, error: moveError } = sortMoves(document)
  if (moveError) return { lines: new Map(), error: moveError }
  const { table, error: forkError } = forkTable(document)
  if (forkError) return { lines: new Map(), error: forkError }
  for (const fork of byFork.keys()) {
    if (fork !== 0 && !table.has(fork)) return { lines: new Map(), error: `moves reference unknown fork ${fork}` }
  }

  const lines = new Map<number, GcnMove[]>()
  const build = (fork: number): ForkLine => {
    const cached = lines.get(fork)
    if (cached) return { moves: cached }
    const suffix = byFork.get(fork) ?? []
    if (fork === 0) {
      lines.set(0, suffix)
      return { moves: suffix }
    }
    const info = table.get(fork)
    if (!info) return { moves: [], error: `unknown fork ${fork}` }
    const parent = build(info.parent)
    if (parent.error) return parent
    const prefix = parent.moves.filter((move) => move.index <= info.afterIndex)
    if (prefix.length !== info.afterIndex + 1) {
      return { moves: [], error: `fork ${fork} diverges after index ${info.afterIndex}, which its parent does not contain` }
    }
    const moves = [...prefix, ...suffix]
    lines.set(fork, moves)
    return { moves }
  }

  const ids = new Set<number>([0, ...table.keys(), ...byFork.keys()])
  for (const id of ids) {
    const line = build(id)
    if (line.error) return { lines: new Map(), error: line.error }
    for (let position = 0; position < line.moves.length; position++) {
      if (line.moves[position].index !== position) {
        return {
          lines: new Map(),
          error: `fork ${id} has move index ${line.moves[position].index} where ${position} was expected`,
        }
      }
    }
  }
  return { lines }
}

function sameVecMap(expected: Record<string, number>, actual: Record<string, number>): boolean {
  const expectedKeys = Object.keys(expected).sort()
  const actualKeys = Object.keys(actual).sort()
  return expectedKeys.length === actualKeys.length &&
    expectedKeys.every((key, index) => key === actualKeys[index] && expected[key] === (((actual[key] ?? 0) % 8) + 8) % 8)
}

function traceDivergences(
  trace: MoveTrace,
  before: GameState,
  after: GameState,
): string[] {
  const divergences: string[] = []
  const seedBefore = (before.randomSeed ?? before.variant.randomSeed ?? 1) >>> 0
  const seedAfter = (after.randomSeed ?? after.variant.randomSeed ?? 1) >>> 0
  if (trace.randomSeedBefore !== undefined && trace.randomSeedBefore !== seedBefore) {
    divergences.push(`randomSeedBefore expected ${seedBefore}, got ${trace.randomSeedBefore}`)
  }
  if (trace.randomSeedAfter !== undefined && trace.randomSeedAfter !== seedAfter) {
    divergences.push(`randomSeedAfter expected ${seedAfter}, got ${trace.randomSeedAfter}`)
  }
  if (Object.keys(trace.orientationsAfter).length > 0 && !sameVecMap(orientationsAfter(after), trace.orientationsAfter)) {
    divergences.push('orientationsAfter does not match replay')
  }
  const record = after.moveHistory[after.moveHistory.length - 1]
  if (trace.positionKey !== undefined && trace.positionKey !== (record?.positionKey ?? positionKey(after))) {
    divergences.push('positionKey does not match replay')
  }
  return divergences
}

function moveRequest(move: GcnMove) {
  if (!move.from || !move.to || !move.finalTo) return null
  return {
    from: vecFromPb(move.from),
    to: vecFromPb(move.to),
    finalTo: vecFromPb(move.finalTo),
    drop: move.drop ? { typeId: move.drop.typeId } : undefined,
    promotionTypeId: move.promotionTypeId,
    roll: move.roll,
  }
}

function importFailure(error: string): GcnImportResult {
  return { ok: false, error }
}

export function fromGcn(input: string | Uint8Array, options: GcnImportOptions = {}): GcnImportResult {
  const decoded = decodeGcn(input)
  if (!decoded.ok) return importFailure(decoded.error)
  const document = decoded.document
  if (!document.variant) return importFailure('GCN document is missing its variant')
  if (!document.start) return importFailure('GCN document is missing its start')
  if (document.start.kind !== 'variant-setup' && document.start.kind !== 'position') {
    return importFailure(`unsupported start kind "${document.start.kind}"`)
  }
  const variant = variantFromPb(document.variant)
  if ('error' in variant) return importFailure(`invalid variant: ${variant.error}`)

  const { lines, error: lineError } = forkLines(document)
  if (lineError) return importFailure(lineError)
  const fork = options.fork ?? 0
  const line = lines.get(fork)
  if (!line) return importFailure(`unknown fork ${fork}`)

  const strictTrace = options.strictTrace ?? true
  const warnings: string[] = []
  let state: GameState
  if (document.start.kind === 'position') {
    if (!document.start.position) return importFailure('position start is missing its position')
    const restored = positionFromPb(variant, document.start.position)
    if ('error' in restored) return importFailure(`invalid position start: ${restored.error}`)
    state = restored
  } else {
    state = createInitialState(variant)
  }
  const states = [state]

  for (const encoded of line) {
    const before = state
    let move: Move
    if (encoded.pass) {
      const pass = staggerPass(state)
      if (!pass) return importFailure(`illegal pass at ply ${encoded.index}`)
      move = pass
    } else {
      const request = moveRequest(encoded)
      if (!request) return importFailure(`move at ply ${encoded.index} is missing board coordinates`)
      const resolved = resolveMove(state, request)
      if ('error' in resolved) {
        return importFailure(
          resolved.error === 'bad_promotion'
            ? `bad promotion at ply ${encoded.index}`
            : `illegal move at ply ${encoded.index}`,
        )
      }
      move = resolved.move
    }

    const applied = applyMove(state, move, { san: true })
    const after = rollRandomPieces(applied, move.pieceId)
    if (encoded.trace) {
      const divergences = traceDivergences(encoded.trace, before, after)
      for (const divergence of divergences) {
        const message = `trace divergence at ply ${encoded.index}: ${divergence}`
        if (strictTrace) return importFailure(message)
        warnings.push(message)
      }
    }
    state = after
    states.push(state)
  }

  const ending = document.ending
  if (state.winner) {
    if (ending && (ending.winner !== state.winner || ending.status !== state.status)) {
      return importFailure(
        `ending disagrees with replay: board has ${state.winner} by ${state.status}, document has ${ending.winner || '(none)'} by ${ending.status || '(none)'}`,
      )
    }
  } else if (ending) {
    const declared = ending.status === 'resign' || ending.status === 'timeout'
    const winner = variant.teams.some((team) => team.id === ending.winner) ? ending.winner : null
    if (!declared || !winner) {
      return importFailure('ending is inconsistent with the unfinished replayed game')
    }
    state = { ...state, winner, status: ending.status as GameState['status'] }
    states[states.length - 1] = state
  }

  return { ok: true, game: state, states, document, warnings }
}
