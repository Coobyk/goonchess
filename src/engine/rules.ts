import type {
  Blast,
  GameState,
  Move,
  MovePattern,
  MoveRecord,
  PieceType,
  TeamConfig,
  Tile,
  Variant,
  Vec,
} from './types'
import { countPosition, positionKey, previousMove } from './repetition'
import { mulberry32, nextSeed } from './rand'
import { PASS_SQUARE, SAN_LETTERS } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)


export function inBounds(board: { width: number; height: number }, x: number, y: number) {
  return x >= 0 && y >= 0 && x < board.width && y < board.height
}

/**
 * The board of a variant never changes, so the things a search keeps asking
 * about it — what terrain a square has, whether it blocks, where a portal
 * leads — are worked out once per variant and kept.
 */
interface Geometry {
  width: number
  height: number
  /** tiles[index] — the terrain of a square, null when it has none. */
  tiles: (Tile | null)[]
  /** 1 when the square blocks movement. */
  blocking: Uint8Array
  /** Where a portal leads: the index of the square, -1 when there is none. */
  portal: Int32Array
  /** Which way each team advances. */
  forward: Record<string, 'up' | 'down'>
}

const geometryCache = new WeakMap<Variant, Geometry>()

function geometryFor(variant: Variant): Geometry {
  const cached = geometryCache.get(variant)
  if (cached) return cached
  const { width, height } = variant.board
  const tiles: (Tile | null)[] = new Array(width * height).fill(null)
  const blocking = new Uint8Array(width * height)
  const portal = new Int32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const tile = variant.board.tiles[y]?.[x] ?? null
      tiles[index] = tile
      if (!tile) {
        // A square without terrain blocks everything, and leads nowhere.
        blocking[index] = 1
        portal[index] = -1
        continue
      }
      blocking[index] = tile.terrain === 'void' || tile.terrain === 'wall' ? 1 : 0
      if (tile.terrain === 'portal' || tile.terrain === 'oneway') {
        // Portals never chain, so one hop is the whole story.
        const dest = tile.target ?? { x: width - 1 - x, y: height - 1 - y }
        portal[index] =
          dest.x >= 0 && dest.y >= 0 && dest.x < width && dest.y < height
            ? dest.y * width + dest.x
            : -1
        continue
      }
      portal[index] = index
    }
  }
  const geometry = { width, height, tiles, blocking, portal, forward: forwardOf(variant) }
  geometryCache.set(variant, geometry)
  return geometry
}

/** Which way each team advances. */
function forwardOf(variant: Variant): Record<string, 'up' | 'down'> {
  const forward: Record<string, 'up' | 'down'> = {}
  for (const team of variant.teams) forward[team.id] = team.forward
  return forward
}

/**
 * The army an acting side is allowed to move. Ordinarily that is its own;
 * in Puppet Chess the hands are crossed and each side moves the next army,
 * while every piece is still judged for the army it belongs to.
 */
export function controlledTeamId(variant: Variant, actor: string): string {
  if (!variant.rules?.includes('puppet') || variant.teams.length < 2) return actor
  const index = variant.teams.findIndex((team) => team.id === actor)
  if (index < 0) return actor
  return variant.teams[(index + 1) % variant.teams.length].id
}

export function tileAt(variant: Variant, x: number, y: number): Tile | null {
  const geo = geometryFor(variant)
  if (x < 0 || y < 0 || x >= geo.width || y >= geo.height) return null
  return geo.tiles[y * geo.width + x]
}

export function teamById(variant: Variant, id: string): TeamConfig | undefined {
  return variant.teams.find((t) => t.id === id)
}

/** file letter, rank number: y grows downward, so the bottom rank is 1. */
export function squareName(variant: Variant, x: number, y: number) {
  const file = String.fromCharCode(97 + x)
  const rank = variant.board.height - y
  return `${file}${rank}`
}

/** Resolves a portal / one-way tile in a single hop. Portals never chain. */
function isBlocking(tile: Tile | null) {
  return !tile || tile.terrain === 'void' || tile.terrain === 'wall'
}

/**
 * Turns a pattern the way a team sees it.
 *
 * A team that advances downwards sees the board mirrored, so a step that goes
 * "forward" in the pattern goes the other way on the board.
 */
function orient(piece: PieceType, forward: 'up' | 'down', v: Vec, orientation = 0): Vec {
  const mirrored = piece.flags.mirror && forward === 'down' ? { x: v.x, y: -v.y } : v
  const steps = ((Math.round(orientation) % 8) + 8) % 8
  if (!steps) return mirrored
  const angle = steps * Math.PI / 4
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const rx = mirrored.x * cos - mirrored.y * sin
  const ry = mirrored.x * sin + mirrored.y * cos
  // A horse has no honest diagonal on a square grid: rotated an odd eighth,
  // rounding would just permute its own leaps. Instead it walks two square
  // steps diagonally, towards whichever corner its leap turns into.
  const ax = Math.abs(mirrored.x)
  const ay = Math.abs(mirrored.y)
  if (steps % 2 === 1 && ((ax === 2 && ay === 1) || (ax === 1 && ay === 2))) {
    return { x: Math.sign(rx) * 2, y: Math.sign(ry) * 2 }
  }
  return { x: Math.round(rx), y: Math.round(ry) }
}

/* ----------------------------------------------------------- state setup */

export function createInitialState(variant: Variant): GameState {
  const board: (string | null)[][] = Array.from({ length: variant.board.height }, () =>
    Array.from({ length: variant.board.width }, () => null),
  )
  const pieces: GameState['pieces'] = {}
  const pieceTypes: Record<string, PieceType> = {}
  for (const pt of variant.pieceTypes) pieceTypes[pt.id] = pt

  for (const s of variant.setup) {
    const pt = pieceTypes[s.typeId]
    if (!pt) continue
    if (!variant.teams.some((t) => t.id === s.team)) continue
    if (!inBounds(variant.board, s.x, s.y)) continue
    if (board[s.y][s.x] !== null) continue
    // The id only depends on where the piece stands, so a game can be rebuilt
    // from its start — that is what the replay and the exports need.
    const id = `${s.typeId}|${s.team}|${s.x},${s.y}`
    pieces[id] = { id, typeId: s.typeId, team: s.team, hasMoved: false, lives: pt.lives ?? 1 }
    board[s.y][s.x] = id
  }

  const scores: Record<string, number> = {}
  for (const t of variant.teams) scores[t.id] = 0

  const state: GameState = {
    variant,
    board,
    pieces,
    pieceTypes,
    turn: variant.teams[0]?.id ?? 'white',
    moveHistory: [],
    captured: [],
    winner: null,
    scores,
    status: 'active',
    // The rolls of the random pieces start from the seed of the variant, so a
    // game can be rebuilt and played out the same way.
    randomSeed: variant.randomSeed ?? 1,
  }
  // Three-Check starts every side off with nothing in the bank.
  if (variant.winConditions.some((w) => w.kind === 'threeCheck')) {
    state.checks = {}
    for (const team of variant.teams) state.checks[team.id] = 0
  }
  // Crazyhouse starts every pocket empty.
  if (variant.rules?.includes('crazyhouse')) {
    state.hands = {}
    for (const team of variant.teams) state.hands[team.id] = {}
  }
  // The opening position counts towards a repetition.
  state.startKey = positionKey(state)
  return state
}

/** Plies that led here, including any history collapsed into a custom start. */
export function totalPly(state: GameState): number {
  return (state.plyOffset ?? 0) + state.moveHistory.length
}

/**
 * Collapses everything before a position into that position itself. The move
 * list becomes empty while en passant, repetition counts, deterministic ids,
 * pockets, scores and piece state are preserved — exactly what a custom GCN
 * start needs.
 */
export function positionAsStart(state: GameState): GameState {
  const counts: Record<string, number> = { ...(state.positionCounts ?? {}) }
  if (!state.positionCounts && state.startKey) counts[state.startKey] = (counts[state.startKey] ?? 0) + 1
  for (const record of state.moveHistory) {
    if (record.positionKey) counts[record.positionKey] = (counts[record.positionKey] ?? 0) + 1
  }
  const priorMove = state.moveHistory[state.moveHistory.length - 1]?.move ?? state.priorMove
  const draft: GameState = {
    ...cloneState(state),
    moveHistory: [],
    priorMove,
    positionCounts: counts,
    plyOffset: totalPly(state),
    roll: undefined,
  }
  const key = positionKey(draft)
  counts[key] = Math.max(1, counts[key] ?? 0)
  draft.positionCounts = counts
  draft.startKey = key
  return draft
}

/** The pattern a die picked out of a piece's patterns. */
function dicePattern(patterns: MovePattern[], roll: number): MovePattern[] {
  const list = patterns.filter(Boolean)
  if (!list.length) return []
  const index = ((Math.max(1, roll) - 1) % list.length + list.length) % list.length
  return [list[index]]
}

/* ------------------------------------------------------ scratch for moves */

/**
 * Move generation marks the squares it has already reached, so that two
 * patterns leading to the same square do not produce the same move twice. A
 * search does this thousands of times a second, so the marks live in a small
 * buffer that is borrowed and handed back instead of being allocated every
 * time.
 */
const scratchBuffers: Uint8Array[] = []
let scratchDepth = 0

function takeScratch(size: number): Uint8Array {
  const depth = scratchDepth++
  let buf = scratchBuffers[depth]
  if (!buf || buf.length < size) {
    buf = new Uint8Array(size)
    scratchBuffers[depth] = buf
  }
  buf.fill(0, 0, size)
  return buf
}

function giveScratch() {
  scratchDepth -= 1
}

export function movesFor(state: GameState, x: number, y: number): Move[] {
  const { width, height } = state.variant.board
  const seen = takeScratch(width * height)
  const moves = generateMoves(state, x, y, seen)
  giveScratch()
  return moves
}

function generateMoves(state: GameState, x: number, y: number, seen: Uint8Array): Move[] {
  const { variant } = state
  const geo = geometryFor(variant)
  const atomic = variant.rules?.includes('atomic')
  const hypergamy = variant.rules?.includes('hypergamy')
  const pieceId = state.board[y]?.[x]
  if (!pieceId) return []
  const inst = state.pieces[pieceId]
  if (!inst) return []
  const piece = state.pieceTypes[inst.typeId]
  if (!piece) return []
  if (piece.flags.movesOnce && inst.hasMoved) return []

  const moves: Move[] = []
  // Every move of this piece starts on the same square, so they all share it.
  const from = { x, y }

  // A piece that reaches the far rank may turn into one of several pieces.
  const promoOptions = (piece.promotion?.typeIds ?? []).filter((id) => !!state.pieceTypes[id])
  const forward = geo.forward[inst.team] ?? 'up'
  const farRank = forward === 'down' ? geo.height - 1 : 0

  const push = (
    tx: number,
    ty: number,
    mode: 'move' | 'capture',
    allowCapture: boolean,
  ) => {
    if (tx < 0 || ty < 0 || tx >= geo.width || ty >= geo.height) return
    const index = ty * geo.width + tx
    if (geo.blocking[index]) return
    const finalIndex = geo.portal[index]
    if (finalIndex < 0) return
    const fx = finalIndex % geo.width
    const fy = (finalIndex / geo.width) | 0
    if (geo.blocking[finalIndex]) return

    const occupant = state.board[fy][fx]
    if (seen[finalIndex]) return
    const promotion = promoOptions.length && fy === farRank ? promoOptions : undefined

    if (occupant === null) {
      if (mode === 'capture') return
      seen[finalIndex] = 1
      const finalTo = { x: fx, y: fy }
      moves.push({
        from,
        to: fx === tx && fy === ty ? finalTo : { x: tx, y: ty },
        pieceId,
        effects: piece.effects,
        finalTo,
        promotionOptions: promotion,
        roll: piece.flags.dice ? roll : undefined,
      })
      return
    }

    const occInst = state.pieces[occupant]
    if (!occInst) return
    if (occInst.team === inst.team) return
    if (!allowCapture && mode === 'move') return
    const occPiece = state.pieceTypes[occInst.typeId]
    if (occPiece?.flags.uncapturable) return
    // Hypergamy: a piece only ever takes its equals or its betters — a pawn
    // takes anything, a queen only another queen. The king stands outside
    // the order: worth nothing, he may take anyone; and a royal piece is
    // beneath nobody, so the king himself may always be captured too.
    if (hypergamy && occPiece) {
      if (!occPiece.flags.royal && occPiece.value < piece.value) return
    }
    // A king never lands inside its own atomic blast.
    if (atomic && piece.flags.royal &&
      ((occInst.lives ?? occPiece?.lives ?? 1) <= 1 || piece.effects.some((e) => e.kind === 'swap'))) return
    seen[finalIndex] = 1
    const finalTo = { x: fx, y: fy }
    moves.push({
      from,
      to: fx === tx && fy === ty ? finalTo : { x: tx, y: ty },
      pieceId,
      capturedId: occupant,
      effects: piece.effects,
      finalTo,
      promotionOptions: promotion,
      roll: piece.flags.dice ? roll : undefined,
    })
  }

  // The die a piece rolled while it was being chosen.
  const roll = piece.flags.dice ? (state.roll?.pieceId === pieceId ? state.roll.value : 1) : 0

  const run = (
    patterns: MovePattern[],
    mode: 'move' | 'capture',
    allowCapture: boolean,
  ) => {
    // A piece that rolls a die uses only the pattern the die picked.
    const list = piece.flags.dice ? dicePattern(patterns, roll) : patterns
    for (const pattern of list) {
      if (pattern.firstMoveOnly && inst.hasMoved) continue
      for (const raw of pattern.vectors) {
        const v = orient(piece, forward, raw, inst.orientation ?? 0)
        if (pattern.kind === 'leaper') {
          push(x + v.x, y + v.y, mode, allowCapture)
          continue
        }
        const max = pattern.maxRange > 0
          ? pattern.maxRange
          : Math.max(variant.board.width, variant.board.height)
        // A turned piece's opening charge is a dash, not a slide: muscle
        // memory carries it the full distance the way it is facing, straight
        // past whatever stands in between. Only the landing square has to be
        // empty — anything less and a pawn that the wheel caught sideways
        // could never charge at all. Pieces that still face forward slide
        // as they always have, and walls, holes and portals end the line
        // for everyone, dash or no dash.
        const dashing = !!pattern.firstMoveOnly && ((inst.orientation ?? 0) % 8) !== 0
        for (let step = 1; step <= max; step++) {
          const tx = x + v.x * step
          const ty = y + v.y * step
          if (tx < 0 || ty < 0 || tx >= geo.width || ty >= geo.height) break
          const index = ty * geo.width + tx
          if (geo.blocking[index]) break
          const tile = geo.tiles[index]
          const isPortal = tile?.terrain === 'portal' || tile?.terrain === 'oneway'
          const finalIndex = geo.portal[index]
          if (finalIndex < 0) {
            if (!piece.flags.jump) break
            continue
          }
          const occupant = state.board[(finalIndex / geo.width) | 0][finalIndex % geo.width]
          push(tx, ty, mode, allowCapture)
          // Portals swallow the rest of the line unless the piece leaps,
          // and so does whatever stands on it — unless this is the dash.
          if (isPortal && !piece.flags.jump) break
          if (occupant !== null && !piece.flags.jump && !dashing) break
        }
      }
    }
  }

  const hasCapturePattern = piece.capture.length > 0
  run(piece.move, 'move', !hasCapturePattern)
  if (hasCapturePattern) run(piece.capture, 'capture', true)
  if (piece.flags.enPassant) {
    const enPassant = enPassantMove(state, x, y, inst, piece, seen, forward)
    if (enPassant) moves.push(enPassant)
  }

  if (piece.flags.royal) {
    const castles = castlingMoves(state, x, y, inst, piece)
    if (castles.length) {
      // A king that can both walk to the castling square and castle there is
      // asking to castle: the rook comes with it, and that is the move meant.
      const landing = new Set(castles.map((c) => `${c.finalTo.x},${c.finalTo.y}`))
      const rest = moves.filter((m) => !landing.has(`${m.finalTo.x},${m.finalTo.y}`))
      moves.length = 0
      moves.push(...rest, ...castles)
    }
  }

  if (inst.staggered) return moves.filter((m) => !m.capturedId)
  if (piece.flags.mustCapture) return moves.filter((m) => !!m.capturedId)
  return moves
}

/**
 * Castling, in the Chess960 sense: an unmoved royal piece and an unmoved
 * friendly rook on the same rank, with the squares both of them have to cross
 * clear apart from the two of them. The king always lands on its own king's
 * file and the rook on the file beside it — g and f one side, c and d the
 * other — which is what chess expects and what Chess960 needs when the king
 * and the rook started somewhere else entirely.
 */
function castlingMoves(
  state: GameState,
  x: number,
  y: number,
  inst: GameState['pieces'][string],
  piece: PieceType,
): Move[] {
  if (inst.hasMoved) return []
  const geo = geometryFor(state.variant)
  const width = geo.width
  // The king's file and the rook's file both have to exist.
  if (width < 4) return []
  // Some games have no castling at all.
  if (state.variant.rules?.includes('noCastle')) return []
  if (geo.tiles[y * width + x]?.terrain !== 'normal') return []

  const moves: Move[] = []
  for (const dir of [-1, 1] as const) {
    const kingToX = dir === 1 ? width - 2 : 2
    const rookToX = dir === 1 ? width - 3 : 3

    // The nearest piece in that direction has to be one of our unmoved rooks.
    let rookId: string | null = null
    let rookFromX = x
    for (let scan = x + dir; scan >= 0 && scan < width; scan += dir) {
      const tile = geo.tiles[y * width + scan]
      if (tile?.terrain !== 'normal') break
      const occupant = state.board[y][scan]
      if (!occupant) continue
      const rook = state.pieces[occupant]
      const rookPiece = rook ? state.pieceTypes[rook.typeId] : null
      if (
        rook &&
        rook.team === inst.team &&
        !rook.hasMoved &&
        rookPiece?.icon === 'rook'
      ) {
        rookId = occupant
        rookFromX = scan
      }
      break
    }
    if (!rookId) continue

    // Every square the king crosses and every square the rook crosses must be
    // vacant, the king and the rook themselves excepted.
    if (!spanIsClear(state, y, x, kingToX, inst.id, rookId)) continue
    if (!spanIsClear(state, y, rookFromX, rookToX, inst.id, rookId)) continue

    const finalTo = { x: kingToX, y }
    moves.push({
      from: { x, y },
      to: finalTo,
      pieceId: inst.id,
      effects: piece.effects,
      finalTo,
      castle: {
        rookId,
        rookFrom: { x: rookFromX, y },
        rookTo: { x: rookToX, y },
        dir,
      },
    })
  }
  return moves
}

/**
 * Whether every square between two files — the origins of both pieces excepted
 * — is open for castling: normal ground, and empty apart from the king and the
 * rook.
 */
function spanIsClear(
  state: GameState,
  y: number,
  from: number,
  to: number,
  kingId: string,
  rookId: string,
): boolean {
  const geo = geometryFor(state.variant)
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  for (let scan = lo; scan <= hi; scan++) {
    if (scan === from) continue
    const occupant = state.board[y][scan]
    if (occupant) {
      if (occupant !== kingId && occupant !== rookId) return false
      continue
    }
    if (geo.tiles[y * geo.width + scan]?.terrain !== 'normal') return false
  }
  return true
}

/**
 * En passant, in the generic sense: a piece flagged `enPassant` may capture an
 * enemy piece that just crossed a square this piece attacks, as long as both
 * pieces are adjacent and the enemy crossed exactly two squares.
 */
function enPassantMove(
  state: GameState,
  x: number,
  y: number,
  inst: GameState['pieces'][string],
  piece: PieceType,
  seen: Uint8Array,
  forward: 'up' | 'down',
): Move | null {
  const previous = previousMove(state)
  if (!previous) return null
  const jumped = state.pieces[previous.pieceId]
  if (!jumped || jumped.team === inst.team) return null
  const jumpedPiece = state.pieceTypes[jumped.typeId]
  if (!jumpedPiece?.flags.enPassant || jumpedPiece.flags.uncapturable) return null
  // The same law of appetite holds over the skipped square.
  if (state.variant.rules?.includes('hypergamy')) {
    if (!jumpedPiece.flags.royal && jumpedPiece.value < piece.value) return null
  }

  const dx = previous.finalTo.x - previous.from.x
  const dy = previous.finalTo.y - previous.from.y
  // Only a straight two-square crossing leaves a square to capture onto.
  if (Math.abs(dx) + Math.abs(dy) !== 2 || (dx !== 0 && dy !== 0)) return null
  const skipped = { x: previous.from.x + dx / 2, y: previous.from.y + dy / 2 }
  // The jumper must be standing right beside us after landing.
  if (Math.abs(previous.finalTo.x - x) + Math.abs(previous.finalTo.y - y) !== 1) return null
  if (state.board[skipped.y]?.[skipped.x] !== null) return null
  if (seen[skipped.y * state.variant.board.width + skipped.x]) return null

  // The skipped square must be one of our capture steps.
  const patterns = piece.capture.length > 0 ? piece.capture : piece.move
  const attacksIt = patterns.some((pattern) =>
    pattern.vectors.some((raw) => {
      const v = orient(piece, forward, raw, inst.orientation ?? 0)
      return x + v.x === skipped.x && y + v.y === skipped.y
    }),
  )
  if (!attacksIt) return null

  return {
    from: { x, y },
    to: skipped,
    pieceId: inst.id,
    capturedId: previous.pieceId,
    capturedAt: { ...previous.finalTo },
    effects: piece.effects,
    finalTo: skipped,
  }
}

export function isInCheck(state: GameState, teamId: string): boolean {
  // One walk over the board finds the royal pieces and the pieces that could
  // attack them. Searching the board again for every piece is wasteful.
  const royalIds = new Set<string>()
  const enemies: { id: string; at: Vec }[] = []
  for (let y = 0; y < state.board.length; y++) {
    const row = state.board[y]
    for (let x = 0; x < row.length; x++) {
      const id = row[x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst) continue
      if (inst.team === teamId) {
        if (state.pieceTypes[inst.typeId]?.flags.royal) royalIds.add(id)
        continue
      }
      enemies.push({ id, at: { x, y } })
    }
  }
  if (royalIds.size === 0) return false

  for (const enemy of enemies) {
    for (const m of movesFor(state, enemy.at.x, enemy.at.y)) {
      if (!m.capturedId) continue
      if (royalIds.has(m.capturedId)) return true
    }
  }
  return false
}

/**
 * Loyalty Chess: whether an enemy queen looks this side's royal in the eye —
 * the gaze that detonates the queen's own king and wins the game for the side
 * that was seen.
 */
function queenFindsKing(state: GameState, teamId: string): boolean {
  for (let y = 0; y < state.board.length; y++) {
    for (let x = 0; x < state.board[y].length; x++) {
      const id = state.board[y][x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst || inst.team === teamId) continue
      if (state.pieceTypes[inst.typeId]?.icon !== 'queen') continue
      for (const m of movesFor(state, x, y)) {
        const prey = m.capturedId ? state.pieces[m.capturedId] : undefined
        if (prey?.team === teamId && state.pieceTypes[prey.typeId]?.flags.royal) {
          return true
        }
      }
    }
  }
  return false
}

export function findPiece(state: GameState, pieceId: string): Vec | null {
  for (let y = 0; y < state.board.length; y++) {
    for (let x = 0; x < state.board[y].length; x++) {
      if (state.board[y][x] === pieceId) return { x, y }
    }
  }
  return null
}

/** Whether a team still has pieces standing at all. */
export function teamHasPieces(state: GameState, teamId: string): boolean {
  for (const id in state.pieces) {
    if (state.pieces[id].team === teamId) return true
  }
  return false
}

/** Whether a team still has a royal piece standing. */
export function teamHasRoyal(state: GameState, teamId: string): boolean {
  for (const id in state.pieces) {
    const inst = state.pieces[id]
    if (inst.team !== teamId) continue
    if (state.pieceTypes[inst.typeId]?.flags.royal) return true
  }
  return false
}

/**
 * Whether a move has just blown up every enemy king.
 *
 * In atomic chess that ends the game on the spot, so being left in check
 * behind it is no reason for the rules to refuse the move.
 */
function wonByBlast(before: GameState, after: GameState, mover: string): boolean {
  for (const team of before.variant.teams) {
    if (team.id === mover) continue
    if (teamHasRoyal(before, team.id) && !teamHasRoyal(after, team.id)) return true
  }
  return false
}

/**
 * Whether a side has to take.
 *
 * In Losing chess, a capture sitting on the board takes every other move off
 * the table: the choice is which capture to make, not whether to make one.
 * Both the single-piece path and the whole-team path ask this same question
 * the same way, so they can never disagree about what is on offer.
 */
function captureIsForced(state: GameState, teamId: string): boolean {
  if (!state.variant.rules?.includes('forcedCapture')) return false
  for (let y = 0; y < state.board.length; y++) {
    const row = state.board[y]
    for (let x = 0; x < row.length; x++) {
      const id = row[x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst || inst.team !== teamId) continue
      if (movesFor(state, x, y).some((m) => !!m.capturedId)) return true
    }
  }
  return false
}

/* --------------------------------------------------------------- predator */

/** The pieces a Predator hunts: pawns and the minor pieces. */
function isPredatorPrey(piece: PieceType | undefined): boolean {
  return piece?.icon === 'pawn' || piece?.icon === 'knight' || piece?.icon === 'bishop'
}

/** One of the Predator's compulsory captures, told apart from any other move. */
function predatorKey(move: Move): string {
  return `${move.pieceId}|${move.from.x},${move.from.y}|${move.finalTo.x},${move.finalTo.y}|${move.capturedId ?? ''}`
}

/**
 * The captures a Predator cannot resist.
 *
 * When a Predator sees an enemy pawn or minor piece, every other move of the
 * team is off the table: the only legal moves are the Predator taking one of
 * those targets, whichever it may be. Returns null when no compulsion is on —
 * either the variant has no Predators in play or none of them sees any prey.
 */
function predatorForcedCaptures(state: GameState, teamId: string): Move[] | null {
  if (!state.variant.rules?.includes('predator')) return null
  let forced: Move[] | null = null
  for (let y = 0; y < state.board.length; y++) {
    const row = state.board[y]
    for (let x = 0; x < row.length; x++) {
      const id = row[x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst || inst.team !== teamId) continue
      if (!state.pieceTypes[inst.typeId]?.flags.predator) continue
      for (const move of movesFor(state, x, y)) {
        if (!move.capturedId) continue
        const victim = state.pieces[move.capturedId]
        if (!victim) continue
        if (!isPredatorPrey(state.pieceTypes[victim.typeId])) continue
        forced ??= []
        forced.push(move)
      }
    }
  }
  return forced
}

/**
 * Copies the mutable parts of a game state.
 *
 * The variant and the piece type table are shared by reference: nothing in the
 * engine ever mutates them, and deep-cloning the board terrain for every node
 * of a search is pure waste. The board, the history and the score table are
 * copied because those do change. The piece instances are shared until
 * something changes one — then that single instance is copied first.
 */
/**
 * Rolls the random pieces.
 *
 * A piece whose kind is marked random changes after every move: it borrows
 * the way another piece moves, and it keeps the random mark so it goes on
 * changing. The new kinds live in the game's own table, so the variant
 * itself is never touched.
 *
 * The rolls come from a seed, so the same game always plays out the same way
 * and can be rebuilt later.
 */
export function rollRandomPieces(state: GameState, exceptPieceId?: string): GameState {
  const variant = state.variant
  const randomPieces = Object.keys(state.pieces).filter((id) => {
    const type = state.pieceTypes[state.pieces[id].typeId]
    return !!type?.flags.random && !type.flags.royal
  })
  if (!randomPieces.length) return state

  // A random piece becomes one of the kinds of the variant — never the royal
  // one, or the game would be over at once, and never another random piece,
  // or it would have no way of moving at all.
  const pool = variant.pieceTypes.filter((type) => !type.flags.royal)
  if (!pool.length) return state

  // The seed moves on with every roll, so a piece does not keep rolling into
  // the same kind over and over.
  let seed = (state.randomSeed ?? variant.randomSeed ?? 1) >>> 0
  const roll = () => {
    // A small, well-spread random number generator.
    seed = nextSeed(seed)
    return seed / 4294967296
  }

  const pieceTypes = { ...state.pieceTypes }
  const pieces = { ...state.pieces }
  for (const id of randomPieces) {
    // The piece that has just moved keeps its kind: a pawn that has just
    // promoted should be seen as a queen, not as something else at once.
    if (id === exceptPieceId) continue
    const inst = pieces[id]
    const pick = pool[Math.floor(roll() * pool.length)]
    if (!pick) continue
    // Every piece needs a kind of its own, so the kind is named after it.
    const typeId = `r|${id}`
    pieceTypes[typeId] = { ...pick, id: typeId, flags: { ...pick.flags, random: true } }
    pieces[id] = { ...inst, typeId }
  }
  return { ...state, pieceTypes, pieces, randomSeed: seed }
}

function turnPieces(state: GameState): void {
  if (!state.variant.rules?.includes('turning')) return
  const ids = Object.keys(state.pieces).sort()
  if (!ids.length) return
  let seed = (state.randomSeed ?? state.variant.randomSeed ?? 1) >>> 0
  const pieces: GameState['pieces'] = {}
  for (const id in state.pieces) pieces[id] = state.pieces[id]
  for (const id of ids) {
    seed = nextSeed(seed)
    const roll = mulberry32(seed)()
    const delta = roll < 1 / 3 ? -1 : roll < 2 / 3 ? 1 : 0
    if (!delta) continue
    const inst = pieces[id]
    pieces[id] = {
      ...inst,
      orientation: (((inst.orientation ?? 0) + delta) % 8 + 8) % 8,
    }
  }
  state.pieces = pieces
  state.randomSeed = seed
}

export function cloneState(state: GameState): GameState {
  // Copying the piece table by hand is measurably faster than the spread
  // operator, and the search copies it once for every move it tries.
  const pieces: GameState['pieces'] = {}
  for (const id in state.pieces) pieces[id] = state.pieces[id]
  return {
    ...state,
    board: state.board.map((row) => row.slice()),
    pieces,
    moveHistory: state.moveHistory.slice(),
    captured: state.captured.slice(),
    scores: { ...state.scores },
    checks: state.checks ? { ...state.checks } : state.checks,
    hands: state.hands
      ? Object.fromEntries(Object.entries(state.hands).map(([team, hand]) => [team, { ...hand }]))
      : state.hands,
  }
}

/** A legal move together with the state that playing it produces. */
export interface MoveOption {
  move: Move
  next: GameState
}

export function getLegalMoves(state: GameState, x: number, y: number): Move[] {
  if (x === PASS_SQUARE.x && y === PASS_SQUARE.y) {
    const pass = staggerPass(state)
    return pass ? [pass] : []
  }
  // A piece in limbo is chosen on the square it was struck on, even though
  // the striker stands on it now.
  const limbo = displacedPieces(state, controlledTeamId(state.variant, state.turn)).find(
    (p) => p.displaced!.x === x && p.displaced!.y === y,
  )
  if (limbo) return legalReemergence(state, limbo).map((option) => option.move)
  return legalOptions(state, x, y).map((option) => option.move)
}

/**
 * The legal moves of one piece, each with the state it leads to. A search
 * needs that child state anyway, so it is built once and handed over instead
 * of being thrown away and rebuilt.
 */
/**
 * Whether a move takes an enemy Predator.
 *
 * What comes back is nobody's doing, so a move that takes the Predator is
 * judged without the usual "do not stand in check": the Predator may come
 * back wherever it likes, and the capture stands.
 */
function takesPredator(state: GameState, move: Move): boolean {
  if (!move.capturedId) return false
  const victim = state.pieces[move.capturedId]
  return !!victim && !!state.pieceTypes[victim.typeId]?.flags.predator
}

/**
 * The one move that outranks the hunt: a royal piece taking the Predator.
 * The whole variant turns on that capture, so no compulsion stands in its
 * way — a side whose own Predator sees prey may still send its king in.
 */
function slaysPredator(state: GameState, move: Move): boolean {
  const mover = state.pieces[move.pieceId]
  if (!mover || !state.pieceTypes[mover.typeId]?.flags.royal) return false
  return takesPredator(state, move)
}

function moveIsLegal(
  state: GameState,
  beforeTurn: GameState,
  move: Move,
  teamId: string,
): boolean {
  const free = takesPredator(state, move)
  const atomic = state.variant.rules?.includes('atomic')
  const loyalty = state.variant.rules?.includes('loyalty')
  if (
    isInCheck(beforeTurn, teamId) &&
    !free &&
    !(loyalty && queenFindsKing(beforeTurn, teamId)) &&
    !(atomic && wonByBlast(state, beforeTurn, teamId))
  ) return false
  if (state.variant.rules?.includes('noCheck') && !free && isInCheck(beforeTurn, beforeTurn.turn)) return false
  return true
}

function applyMoveForLegality(
  state: GameState,
  move: Move,
  teamId: string,
  search: boolean,
): GameState | null {
  let beforeTurn: GameState | undefined
  const next = applyMove(state, move, {
    compute: false,
    search,
    inspectBeforeTurn: (inspection) => {
      beforeTurn = inspection
    },
  })
  const judging = state.variant.rules?.includes('turning') ? beforeTurn : next
  return judging && moveIsLegal(state, judging, move, teamId) ? next : null
}

function legalOptions(state: GameState, x: number, y: number): MoveOption[] {
  const pieceId = state.board[y]?.[x]
  if (!pieceId) return []
  const inst = state.pieces[pieceId]
  if (!inst) return []
  const options: MoveOption[] = []
  const forced = captureIsForced(state, inst.team)
  // A Predator that sees prey leaves nothing else on the table, not even the
  // moves that answer a check: the hunt cannot be resisted.
  const predatorOnly = predatorForcedCaptures(state, inst.team)
  const predatorKeys = predatorOnly ? new Set(predatorOnly.map(predatorKey)) : null
  for (const move of movesFor(state, x, y)) {
    if (predatorKeys) {
      if (!predatorKeys.has(predatorKey(move)) && !slaysPredator(state, move)) continue
      options.push({ move, next: applyMove(state, move, { compute: false }) })
      continue
    }
    if (forced && !move.capturedId) continue
    if (!castlingIsLegal(state, move, inst)) continue
    const next = applyMoveForLegality(state, move, inst.team, false)
    if (!next) continue
    options.push({ move, next })
  }
  return options
}

/** Castling has its own rules on top of the usual "do not stay in check". */
function castlingIsLegal(state: GameState, move: Move, inst: GameState['pieces'][string]) {
  if (!move.castle) return true
  // Not out of check.
  if (isInCheck(state, inst.team)) return false
  const step = Math.sign(move.finalTo.x - move.from.x)
  // A king that stays where it is has nothing to cross.
  if (step === 0) return true
  // Nor through check: every square on the way, the landing square among them.
  for (let x = move.from.x + step; ; x += step) {
    if (!isRoyalSafeOnSquare(state, move.pieceId, inst.team, x, move.from.y)) return false
    if (x === move.finalTo.x) break
  }
  return true
}

/* ------------------------------------------------- fast legality for a team */

/** The squares the other armies can take right now. */
function fillAttackedSquares(
  state: GameState,
  enemyTeams: Set<string>,
  out: Uint8Array,
): void {
  const width = state.variant.board.width
  for (let y = 0; y < state.board.length; y++) {
    const row = state.board[y]
    for (let x = 0; x < row.length; x++) {
      const id = row[x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst || !enemyTeams.has(inst.team)) continue
      for (const move of movesFor(state, x, y)) {
        if (!move.capturedId) continue
        out[move.finalTo.y * width + move.finalTo.x] = 1
      }
    }
  }
}

/** Can this piece slide along the given line? */
function slidesAlong(
  state: GameState,
  piece: PieceType,
  teamId: string,
  dx: number,
  dy: number,
  orientation = 0,
): boolean {
  // A piece with its own capture patterns attacks along a different set of
  // lines, so do not guess — treat it as able to slide.
  if (piece.capture.length > 0) return true
  for (const pattern of piece.move) {
    if (pattern.kind !== 'slider') continue
    if (pattern.firstMoveOnly) {
      const inst = Object.values(state.pieces).find((p) => p.typeId === piece.id)
      if (inst?.hasMoved) continue
    }
    const forward = geometryFor(state.variant).forward[teamId] ?? 'up'
    for (const raw of pattern.vectors) {
      const v = orient(piece, forward, raw, orientation)
      if ((v.x === dx && v.y === dy) || (v.x === -dx && v.y === -dy)) return true
    }
  }
  return false
}

/**
 * The squares of our own pieces that block a line from the royal piece to an
 * enemy slider. Moving one of them away would expose the royal piece, so
 * those moves have to be checked the slow way.
 */
function exposedSquares(
  state: GameState,
  royalAt: Vec,
  teamId: string,
  enemyTeams: Set<string>,
  exposed: Uint8Array,
): void {
  const width = state.variant.board.width
  const directions = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
    { x: 1, y: 1 },
    { x: 1, y: -1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
  ]
  for (const dir of directions) {
    let x = royalAt.x + dir.x
    let y = royalAt.y + dir.y
    let first: Vec | null = null
    let firstId: string | null = null
    let blocked = false
    while (inBounds(state.variant.board, x, y)) {
      const tile = tileAt(state.variant, x, y)
      // A wall, a hole or a portal ends the line for good.
      if (isBlocking(tile) || tile?.terrain === 'portal' || tile?.terrain === 'oneway') {
        blocked = true
        break
      }
      const occupant = state.board[y][x]
      if (occupant) {
        first = { x, y }
        firstId = occupant
        break
      }
      x += dir.x
      y += dir.y
    }
    if (blocked || !first || !firstId) continue
    const firstInst = state.pieces[firstId]
    if (!firstInst || firstInst.team !== teamId) continue

    // Look behind our blocker for the enemy slider that would come through.
    let bx = first.x + dir.x
    let by = first.y + dir.y
    let second: Vec | null = null
    let secondId: string | null = null
    let blockedBehind = false
    while (inBounds(state.variant.board, bx, by)) {
      const tile = tileAt(state.variant, bx, by)
      if (isBlocking(tile) || tile?.terrain === 'portal' || tile?.terrain === 'oneway') {
        blockedBehind = true
        break
      }
      const occupant = state.board[by][bx]
      if (occupant) {
        second = { x: bx, y: by }
        secondId = occupant
        break
      }
      bx += dir.x
      by += dir.y
    }
    if (blockedBehind || !second || !secondId) continue
    const enemyInst = state.pieces[secondId]
    if (!enemyInst || !enemyTeams.has(enemyInst.team)) continue
    const enemyPiece = state.pieceTypes[enemyInst.typeId]
    if (!enemyPiece) continue
    if (enemyPiece.flags.movesOnce && enemyInst.hasMoved) continue
    if (!slidesAlong(state, enemyPiece, enemyInst.team, dir.x, dir.y, enemyInst.orientation ?? 0)) continue
    exposed[first.y * width + first.x] = 1
  }
}

/** Moves that change the board in ways the fast check cannot follow. */
function needsSlowCheck(move: Move) {
  if (move.castle) return true
  if (move.capturedAt) return true
  if (move.effects.length > 0) return true
  return false
}

/**
 * The moves that begin in a pocket rather than on the board.
 *
 * A drop is judged by the same questions as any other move: it needs an empty
 * square that will hold it, and it has to leave the king standing. It cannot
 * take anything off the board, so when the king was safe before the drop it
 * is still safe after it — that is asked once, not for every square.
 */
function collectDrops(
  state: GameState,
  teamId: string,
  wantStates: boolean,
  search: boolean,
  predatorOnly?: Move[] | null,
): { moves: Move[]; states: (GameState | null)[] } {
  const moves: Move[] = []
  const states: (GameState | null)[] = []
  if (!state.variant.rules?.includes('crazyhouse')) return { moves, states }
  // Losing chess keeps its compulsory capture: a drop is not a capture.
  if (captureIsForced(state, teamId)) return { moves, states }
  // Nor does a drop answer the Predator's call: the hunt cannot be resisted.
  const forced = predatorOnly === undefined ? predatorForcedCaptures(state, teamId) : predatorOnly
  if (forced && forced.length) return { moves, states }
  const hand = state.hands?.[teamId]
  if (!hand) return { moves, states }
  const width = state.variant.board.width
  const height = state.variant.board.height
  const noCheck = state.variant.rules?.includes('noCheck')
  const checked = isInCheck(state, teamId)
  const build = (move: Move) =>
    wantStates ? applyMove(state, move, { compute: false, search }) : null

  for (const typeId in hand) {
    if ((hand[typeId] ?? 0) <= 0) continue
    const type = state.pieceTypes[typeId]
    if (!type) continue
    const pawn = type.icon === 'pawn'
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (state.board[y][x] !== null) continue
        // A pawn may never be dropped on a back rank.
        if (pawn && (y === 0 || y === height - 1)) continue
        const tile = tileAt(state.variant, x, y)
        if (tile?.terrain === 'void' || tile?.terrain === 'wall') continue
        const move: Move = {
          from: { x, y },
          to: { x, y },
          pieceId: `drop|${totalPly(state)}|${typeId}|${teamId}|${x},${y}`,
          drop: { typeId },
          effects: [],
          finalTo: { x, y },
        }
        if (!checked && !noCheck) {
          moves.push(move)
          states.push(build(move))
          continue
        }
        const next = applyMoveForLegality(state, move, teamId, search)
        if (!next) continue
        moves.push(move)
        states.push(wantStates ? next : null)
      }
    }
  }
  return { moves, states }
}

/** The legal drops a team has in hand, each with the state it leads to. */
export function dropOptions(state: GameState, teamId: string): MoveOption[] {
  const { moves, states } = collectDrops(state, teamId, true, false)
  return moves.map((move, i) => ({ move, next: states[i] as GameState }))
}

/**
 * Every legal move of a whole team, with the state it leads to.
 *
 * Asking "is the royal piece still safe?" is the expensive part of a legal
 * move, and a search asks it thousands of times. The squares the other armies
 * attack are worked out once per team, and a move can only change that when
 * the mover was standing in the way — which is found by looking along the
 * eight lines from the royal piece. Anything unusual falls back to the slow
 * but certain check.
 */
export function legalOptionsForTeam(
  state: GameState,
  teamId: string,
  settings: { search?: boolean } = {},
): MoveOption[] {
  const { moves, states } = collectTeamMoves(state, teamId, true, settings.search ?? false)
  const options: MoveOption[] = []
  for (let i = 0; i < moves.length; i++) {
    options.push({ move: moves[i], next: states[i] as GameState })
  }
  return options
}

/**
 * The legal moves of a whole team, without the states they lead to.
 *
 * A search throws away most of the moves it generates: it prunes them before
 * it ever looks at them. Building the state behind a move costs a copy of the
 * board and of the piece table, so a search asks for the moves alone and only
 * builds the state of the move it really wants to look at.
 */
export function legalMovesForTeam(
  state: GameState,
  teamId: string,
  settings: { search?: boolean } = {},
): Move[] {
  return collectTeamMoves(state, teamId, false, settings.search ?? false).moves
}

/**
 * The pieces of a team that are off the board in limbo, waiting to re-emerge.
 */
export function displacedPieces(state: GameState, teamId: string) {
  return Object.values(state.pieces).filter((p) => p.team === teamId && p.displaced)
}

/**
 * The re-emergence moves of a piece in limbo. It comes back the way it moves,
 * worked out as if it still stood on the square it was struck on — but it
 * always lands on a free square: a piece that re-emerges never takes.
 */
function reemergenceMoves(state: GameState, inst: GameState['pieces'][string]): Move[] {
  const at = inst.displaced
  if (!at) return []
  const probe = cloneState(state)
  probe.board[at.y][at.x] = inst.id
  return movesFor(probe, at.x, at.y).filter(
    (m) => !m.capturedId && !m.castle && state.board[m.finalTo.y]?.[m.finalTo.x] === null,
  )
}

/** The re-emergence moves that leave the position legal. */
function legalReemergence(state: GameState, inst: GameState['pieces'][string], search = false): MoveOption[] {
  const options: MoveOption[] = []
  for (const move of reemergenceMoves(state, inst)) {
    const next = applyMoveForLegality(state, move, inst.team, search)
    if (!next) continue
    options.push({ move, next })
  }
  return options
}

/**
 * The legal moves of a whole team. When the states are wanted, they are built
 * as the moves are found; when they are not, the moves come on their own.
 */
function collectTeamMoves(
  state: GameState,
  teamId: string,
  wantStates: boolean,
  search: boolean,
  includePass = true,
): { moves: Move[]; states: (GameState | null)[] } {
  const moves: Move[] = []
  const states: (GameState | null)[] = []
  // A piece in limbo has to re-emerge before anything else may move.
  let inLimbo: GameState['pieces'][string][] | null = null
  for (const id in state.pieces) {
    const p = state.pieces[id]
    if (p.displaced && p.team === teamId) (inLimbo ??= []).push(p)
  }
  if (inLimbo) {
    for (const inst of inLimbo) {
      for (const option of legalReemergence(state, inst, search)) {
        moves.push(option.move)
        states.push(wantStates ? option.next : null)
      }
    }
    if (!moves.length && includePass) {
      const pass = staggerPass(state, teamId)
      if (pass) {
        moves.push(pass)
        states.push(wantStates ? applyMove(state, pass, { compute: false, search }) : null)
      }
    }
    return { moves, states }
  }
  const royals: { id: string; at: Vec }[] = []
  const enemyTeams = new Set(
    state.variant.teams.filter((t) => t.id !== teamId).map((t) => t.id),
  )
  for (let y = 0; y < state.board.length; y++) {
    const row = state.board[y]
    for (let x = 0; x < row.length; x++) {
      const id = row[x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst || inst.team !== teamId) continue
      if (state.pieceTypes[inst.typeId]?.flags.royal) royals.push({ id, at: { x, y } })
    }
  }
  const size = state.variant.board.width * state.variant.board.height
  const hasLives = state.variant.pieceTypes.some((p) => (p.lives ?? 1) > 1)
  // Losing chess: with a capture on the board, only captures are allowed.
  const forced = captureIsForced(state, teamId)
  // Predator Chess: with prey in a Predator's sight, only its captures remain.
  const predatorOnly = predatorForcedCaptures(state, teamId)
  const predatorKeys = predatorOnly ? new Set(predatorOnly.map(predatorKey)) : null
  // Racing Kings: every move has to be checked both ways around — giving
  // check is forbidden, so there is no fast path to skip the question with.
  const noCheck = state.variant.rules?.includes('noCheck')
  // Atomic: a blast can remove a blocker as well as a king, so the fast path
  // cannot follow what a capture does to the board.
  const atomic = state.variant.rules?.includes('atomic')
  const turning = state.variant.rules?.includes('turning')
  const royalIds = new Set(royals.map((r) => r.id))
  let inCheck = false
  let exposed: Uint8Array | null = null
  if (!turning) {
    const attacked = takeScratch(size)
    if (enemyTeams.size) fillAttackedSquares(state, enemyTeams, attacked)
    inCheck = royals.some((r) => attacked[r.at.y * state.variant.board.width + r.at.x] > 0)
    giveScratch()
    // With several royal pieces it is not worth guessing — check every move.
    exposed = inCheck || noCheck || atomic || royals.length !== 1 ? null : takeScratch(size)
    if (exposed) exposedSquares(state, royals[0].at, teamId, enemyTeams, exposed)
  }

  for (let y = 0; y < state.board.length; y++) {
    const row = state.board[y]
    for (let x = 0; x < row.length; x++) {
      const pieceId = row[x]
      if (!pieceId) continue
      const inst = state.pieces[pieceId]
      if (!inst || inst.team !== teamId) continue
      for (const move of movesFor(state, x, y)) {
        if (predatorKeys) {
          // The hunt cannot be resisted: a compulsory capture stands even when
          // it walks out of check, and nothing else may be played instead —
          // the king's slaying of the Predator alone outranks it.
          if (!predatorKeys.has(predatorKey(move)) && !slaysPredator(state, move)) continue
          moves.push(move)
          states.push(wantStates ? applyMove(state, move, { compute: false, search }) : null)
          continue
        }
        if (forced && !move.capturedId) continue
        if (!castlingIsLegal(state, move, inst)) continue
        const fast =
          !hasLives &&
          !inCheck &&
          exposed !== null &&
          !exposed[move.from.y * state.variant.board.width + move.from.x] &&
          !royalIds.has(move.pieceId) &&
          !needsSlowCheck(move)
        if (fast) {
          moves.push(move)
          // The state is only built when somebody asks for it.
          states.push(
            wantStates ? applyMove(state, move, { compute: false, search }) : null,
          )
          continue
        }
        // This move has to be looked at properly, so the state is built now.
        const next = applyMoveForLegality(state, move, teamId, search)
        if (!next) continue
        moves.push(move)
        states.push(next)
      }
    }
  }
  if (exposed) giveScratch()
  // What a pocket can put back on the board joins the moves on it.
  const drops = collectDrops(state, teamId, wantStates, search, predatorOnly)
  for (let i = 0; i < drops.moves.length; i++) {
    moves.push(drops.moves[i])
    states.push(drops.states[i])
  }
  if (!moves.length && includePass) {
    const pass = staggerPass(state, teamId)
    if (pass) {
      moves.push(pass)
      states.push(wantStates ? applyMove(state, pass, { compute: false, search }) : null)
    }
  }
  return { moves, states }
}

export function staggerPass(state: GameState, teamId = state.turn): Move | undefined {
  if (state.winner || teamId !== state.turn) return
  const staggered = Object.values(state.pieces).filter((p) => p.team === teamId && p.staggered)
  if (!staggered.length || collectTeamMoves(state, teamId, false, false, false).moves.length) return
  // A piece in limbo has no move but re-emerging, so when even those are gone
  // the pass stands on its own; anything else is checked awake first.
  if (!displacedPieces(state, teamId).length) {
    const awake = cloneState(state)
    for (const inst of staggered) {
      awake.pieces[inst.id] = { ...inst, staggered: false, staggerRecovered: false }
    }
    if (!collectTeamMoves(awake, teamId, false, false, false).moves.length) return
  }
  return { pass: true, pieceId: 'stagger-pass', from: PASS_SQUARE, to: PASS_SQUARE, finalTo: PASS_SQUARE, effects: [] }
}

/** Put the royal piece on a square and see whether it is attacked there. */
function isRoyalSafeOnSquare(
  state: GameState,
  royalId: string,
  teamId: string,
  x: number,
  y: number,
): boolean {
  const probe = cloneState(state)
  const from = findPiece(probe, royalId)
  if (!from) return false
  probe.board[from.y][from.x] = null
  probe.board[y][x] = royalId
  return !isInCheck(probe, teamId)
}

export function hasAnyLegalMove(state: GameState, teamId: string): boolean {
  const inLimbo = displacedPieces(state, teamId)
  if (inLimbo.length) {
    for (const inst of inLimbo) {
      if (legalReemergence(state, inst).length) return true
    }
    return !!staggerPass(state, teamId)
  }
  if (collectDrops(state, teamId, false, false).moves.length > 0) return true
  for (let y = 0; y < state.board.length; y++) {
    for (let x = 0; x < state.board[y].length; x++) {
      const id = state.board[y][x]
      if (!id) continue
      const inst = state.pieces[id]
      if (!inst || inst.team !== teamId) continue
      if (getLegalMoves(state, x, y).length > 0) return true
    }
  }
  return !!staggerPass(state, teamId)
}

/* ------------------------------------------------------------- apply move */

/**
 * Where a taken Predator comes back: its own square when that is free, or a
 * random empty one. The draw comes from the game's seed, so a replay plays
 * out the same way.
 */
function respawnSquare(state: GameState, predatorId: string): Vec | null {
  const free = (x: number, y: number) =>
    inBounds(state.variant.board, x, y) &&
    !isBlocking(tileAt(state.variant, x, y)) &&
    state.board[y][x] === null
  // The setup named every piece after the square it started on.
  const origin = predatorId.split('|').pop()?.split(',') ?? []
  if (origin.length === 2) {
    const x = Number(origin[0])
    const y = Number(origin[1])
    if (Number.isInteger(x) && Number.isInteger(y) && free(x, y)) return { x, y }
  }
  const empties: Vec[] = []
  for (let y = 0; y < state.variant.board.height; y++) {
    for (let x = 0; x < state.variant.board.width; x++) {
      if (free(x, y)) empties.push({ x, y })
    }
  }
  if (!empties.length) return null
  // The seed moves on with every draw, as the rolls of the random pieces do.
  let seed = (state.randomSeed ?? state.variant.randomSeed ?? 1) >>> 0
  seed = nextSeed(seed)
  state.randomSeed = seed
  return empties[seed % empties.length]
}

export interface ApplyOptions {
  compute?: boolean
  /** Where the player released a dragged piece, in board units. */
  origin?: Vec
  /** Work out the algebraic notation too. It costs time, so searches skip it. */
  san?: boolean
  /**
   * A search tries millions of moves that never reach the board. The wording
   * of such a move and the list of captured pieces are of no use there, so
   * they are left out.
   */
  search?: boolean
  inspectBeforeTurn?: (state: GameState) => void
}

export function applyMove(
  state: GameState,
  move: Move,
  options: ApplyOptions = {},
): GameState {
  const next: GameState = cloneState(state)
  // The die has been used; the next piece rolls its own.
  next.roll = undefined

  if (move.pass) {
    for (const id of Object.keys(next.pieces)) {
      const inst = next.pieces[id]
      if (inst.team === state.turn && inst.staggered) next.pieces[id] = { ...inst, staggerRecovered: true }
    }
    expireStagger(state, next, state.turn)
    turnPieces(next)
    return finishMove(next, {
      move, team: state.turn, notation: 'pass', san: options.san ? 'pass' : undefined,
    }, options)
  }

  // A drop arrives from the pocket, so the piece does not exist until now —
  // and what it cost comes out of the pocket as it lands.
  if (move.drop && !next.pieces[move.pieceId]) {
    const held = next.hands?.[state.turn]
    if (held) held[move.drop.typeId] = Math.max(0, (held[move.drop.typeId] ?? 0) - 1)
    next.pieces[move.pieceId] = {
      id: move.pieceId,
      typeId: move.drop.typeId,
      lives: next.pieceTypes[move.drop.typeId]?.lives ?? 1,
      team: state.turn,
      hasMoved: false,
    }
  }

  const inst = next.pieces[move.pieceId]
  if (!inst) return next
  const piece = next.pieceTypes[inst.typeId]
  if (!piece) return next

  // Piece instances are shared between states until one of them changes.
  const touch = (id: string) => {
    const current = next.pieces[id]
    if (current) next.pieces[id] = { ...current }
  }

  if (inst.staggered) {
    touch(move.pieceId)
    next.pieces[move.pieceId].staggerRecovered = true
  }

  const hasSwap = move.effects.some((e) => e.kind === 'swap')
  const capturedInst = move.capturedId ? next.pieces[move.capturedId] : undefined
  const capturedPiece = capturedInst ? next.pieceTypes[capturedInst.typeId] : undefined
  // Whose royal piece has just been destroyed, if any. A blast can take a
  // king that never stood on the square anyone aimed at.
  const royalTeams = new Set<string>()

  const wounded = new Set<string>()
  const wound = (id: string): boolean => {
    const victim = next.pieces[id]
    if (!victim) return false
    const lives = victim.lives ?? next.pieceTypes[victim.typeId]?.lives ?? 1
    if (lives <= 1) return false
    touch(id)
    next.pieces[id].lives = lives - 1
    next.pieces[id].staggered = true
    delete next.pieces[id].staggerRecovered
    wounded.add(id)
    return true
  }
  const hit = !!(move.capturedId && capturedInst && !hasSwap && wound(move.capturedId))
  const pocketBlastVictim = (id: string) => {
    const victim = next.pieces[id]
    if (!next.hands || !victim || victim.team === inst.team) return
    const pocket = next.hands[inst.team] ?? (next.hands[inst.team] = {})
    const held = victim.promotedFrom ?? victim.typeId
    pocket[held] = (pocket[held] ?? 0) + 1
  }

  const fx = move.finalTo.x
  const fy = move.finalTo.y

  if (move.capturedId && capturedInst) {
    if (hit) {
      // A piece that survives a hit is driven off its square into limbo: the
      // striker takes the square, and the victim has to re-emerge on a free
      // square as its next move. Nothing is captured, so nothing is scored
      // or pocketed.
      const struckAt = move.capturedAt ?? move.finalTo
      if (next.board[struckAt.y]?.[struckAt.x] === move.capturedId) {
        next.board[struckAt.y][struckAt.x] = null
      }
      touch(move.capturedId)
      next.pieces[move.capturedId].displaced = { ...struckAt }
    } else if (hasSwap) {
      // Swap positions instead of capturing.
      next.board[fy][fx] = null
      touch(move.capturedId)
      next.pieces[move.capturedId].hasMoved = true
    } else {
      delete next.pieces[move.capturedId]
      // En passant takes a piece that is not standing on the landing square.
      const capturedAt = move.capturedAt ?? move.finalTo
      if (next.board[capturedAt.y]?.[capturedAt.x] === move.capturedId) {
        next.board[capturedAt.y][capturedAt.x] = null
      }
      if (!options.search) {
        next.captured.push({ team: capturedInst.team, typeId: capturedInst.typeId, by: inst.team })
      }
      if (capturedPiece) {
        next.scores[inst.team] = (next.scores[inst.team] ?? 0) + capturedPiece.value
        if (capturedPiece.flags.royal) royalTeams.add(capturedInst.team)
      }
      // Crazyhouse: the captured piece changes sides into the pocket of
      // whoever took it. A piece that promoted goes back as what it was.
      if (next.hands) {
        const pocket = next.hands[inst.team] ?? (next.hands[inst.team] = {})
        const held = capturedInst.promotedFrom ?? capturedInst.typeId
        pocket[held] = (pocket[held] ?? 0) + 1
      }
    }
  }

  {
    // Remove from origin, place on destination.
    if (next.board[move.from.y]?.[move.from.x] === move.pieceId) {
      next.board[move.from.y][move.from.x] = null
    }
    // The castling rook leaves its square first: the king may be landing on it,
    // or the two may be crossing on their way to their own files.
    if (move.castle && next.board[move.castle.rookFrom.y]?.[move.castle.rookFrom.x] === move.castle.rookId) {
      next.board[move.castle.rookFrom.y][move.castle.rookFrom.x] = null
    }
    if (next.board[fy][fx] && next.board[fy][fx] !== move.pieceId) {
      const leftover = next.board[fy][fx] as string
      const leftoverInst = next.pieces[leftover]
      if (leftoverInst) {
        const leftoverPiece = next.pieceTypes[leftoverInst.typeId]
        if (!options.search) {
          next.captured.push({ team: leftoverInst.team, typeId: leftoverInst.typeId, by: inst.team })
        }
        if (leftoverPiece) {
          next.scores[inst.team] = (next.scores[inst.team] ?? 0) + leftoverPiece.value
        }
        delete next.pieces[leftover]
      }
    }
    next.board[fy][fx] = move.pieceId
    touch(move.pieceId)
    delete next.pieces[move.pieceId].displaced
    if (move.drop) {
      // A pawn dropped on its own second rank still has the two-square step in
      // front of it; anything dropped anywhere else has already used its first
      // move — a dropped rook, among them, never castles.
      const forward = teamById(next.variant, inst.team)?.forward ?? 'up'
      const secondRank = forward === 'down' ? 1 : next.variant.board.height - 2
      next.pieces[move.pieceId].hasMoved = !(piece.icon === 'pawn' && fy === secondRank)
    } else {
      next.pieces[move.pieceId].hasMoved = true
    }

    // Castling moves the rook in the same turn, once the king has landed.
    if (move.castle) {
      const { rookId, rookTo } = move.castle
      next.board[rookTo.y][rookTo.x] = rookId
      if (next.pieces[rookId]) {
        touch(rookId)
        next.pieces[rookId].hasMoved = true
      }
    }

    if (hasSwap && move.capturedId) {
      next.board[move.from.y][move.from.x] = move.capturedId
    }
  }

  // Every blast this move caused, for the animation to draw.
  const blasts: Blast[] = []

  // Atomic: a capture sets off a blast where it landed. The square itself is
  // cleared — the capturer is at the centre of it and goes up with it — and
  // everything around it goes up too, friendly and enemy alike, except the
  // pawns, which the blast does not harm.
  const atomic = next.variant.rules?.includes('atomic')
  if (atomic && move.capturedId && !hasSwap) {
    const victims: Vec[] = []
    if (!hit && !wound(move.pieceId)) {
      if (piece.flags.royal) royalTeams.add(inst.team)
      if (next.board[fy][fx] === move.pieceId) next.board[fy][fx] = null
      delete next.pieces[move.pieceId]
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue
        const ex = fx + dx
        const ey = fy + dy
        if (!inBounds(next.variant.board, ex, ey)) continue
        const occ = next.board[ey][ex]
        if (!occ) continue
        const oInst = next.pieces[occ]
        if (!oInst) continue
        const oPiece = next.pieceTypes[oInst.typeId]
        // Pawns shrug off the blast; everything else is destroyed.
        if (oPiece?.icon === 'pawn') continue
        if (wound(occ)) continue
        if (oPiece?.flags.royal) royalTeams.add(oInst.team)
        if (oInst.team !== inst.team) {
          if (!options.search) {
            next.captured.push({ team: oInst.team, typeId: oInst.typeId, by: inst.team })
          }
          if (oPiece) {
            next.scores[inst.team] = (next.scores[inst.team] ?? 0) + oPiece.value
          }
        }
        pocketBlastVictim(occ)
        delete next.pieces[occ]
        next.board[ey][ex] = null
        victims.push({ x: ex, y: ey })
      }
    }
    blasts.push({ x: fx, y: fy, radius: 1, victims })
  }

  // Effects
  for (const eff of move.effects) {
    if (eff.kind === 'explosion') {
      const { radius } = eff
      const victims: Vec[] = []
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx === 0 && dy === 0) continue
          const ex = fx + dx
          const ey = fy + dy
          if (!inBounds(next.variant.board, ex, ey)) continue
          const occ = next.board[ey][ex]
          if (!occ || occ === move.pieceId) continue
          const oInst = next.pieces[occ]
          if (!oInst) continue
          // Friendly fire is off: a blast never harms the moving team.
          if (oInst.team === inst.team) continue
          if (wound(occ)) continue
          const oPiece = next.pieceTypes[oInst.typeId]
          if (!options.search) {
            next.captured.push({ team: oInst.team, typeId: oInst.typeId, by: inst.team })
          }
          if (oPiece) {
            next.scores[inst.team] = (next.scores[inst.team] ?? 0) + oPiece.value
            if (oPiece.flags.royal) royalTeams.add(oInst.team)
          }
          pocketBlastVictim(occ)
          delete next.pieces[occ]
          next.board[ey][ex] = null
          victims.push({ x: ex, y: ey })
        }
      }
      blasts.push({ x: fx, y: fy, radius, victims })
    } else if (eff.kind === 'spawn') {
      const spawnPiece = next.pieceTypes[eff.pieceTypeId]
      if (spawnPiece) {
        const sx = move.from.x + eff.offset.x
        const sy = move.from.y + eff.offset.y
        if (inBounds(next.variant.board, sx, sy) && next.board[sy][sx] === null) {
          // Spawned pieces are named after the move that made them, so the
          // game can be rebuilt later.
          const sid = `spawn|${totalPly(state)}|${eff.pieceTypeId}|${eff.offset.x},${eff.offset.y}`
          next.pieces[sid] = {
            id: sid,
            typeId: eff.pieceTypeId,
            lives: spawnPiece.lives ?? 1,
            team: inst.team,
            hasMoved: false,
          }
          next.board[sy][sx] = sid
        }
      }
    }
  }

  // Promotion
  let promotionTypeId: string | undefined
  if (piece.promotion && next.pieces[move.pieceId]) {
    const team = teamById(next.variant, inst.team)
    const farRank = team?.forward === 'down' ? next.variant.board.height - 1 : 0
    if (fy === farRank) {
      const options = piece.promotion.typeIds.filter((id) => !!next.pieceTypes[id])
      // The player may have chosen; otherwise the first option is used.
      const chosen =
        move.promotionTypeId && options.includes(move.promotionTypeId)
          ? move.promotionTypeId
          : options[0]
      const target = chosen ? next.pieceTypes[chosen] : undefined
      if (target) {
        touch(move.pieceId)
        next.pieces[move.pieceId].lives = target.lives ?? 1
        // A piece that promotes goes back to a pocket as what it was before.
        next.pieces[move.pieceId].promotedFrom ??= piece.id
        if (piece.flags.random && !target.flags.random) {
          // A random piece keeps its random mark when it promotes: it borrows
          // the way of the piece it turned into, and goes on changing.
          const typeId = `r|${move.pieceId}`
          next.pieceTypes[typeId] = {
            ...target,
            id: typeId,
            flags: { ...target.flags, random: true },
          }
          next.pieces[move.pieceId].typeId = typeId
          promotionTypeId = typeId
        } else {
          promotionTypeId = target.id
          next.pieces[move.pieceId].typeId = target.id
        }
      }
    }
  }

  expireStagger(state, next, inst.team, wounded)

  // Loyalty Chess: the king is jealous of his queen. A queen that looks the
  // enemy king in the eye — whether she moved into the line or another piece
  // stepped out of it — sends him into a rage, and he explodes where he
  // stands. The army is spared: only the king goes up.
  const jealousKings: string[] = []
  if (next.variant.rules?.includes('loyalty')) {
    const jealous = new Set<string>()
    for (let y = 0; y < next.board.length; y++) {
      const row = next.board[y]
      for (let x = 0; x < row.length; x++) {
        const id = row[x]
        if (!id) continue
        const queenInst = next.pieces[id]
        if (!queenInst) continue
        if (next.pieceTypes[queenInst.typeId]?.icon !== 'queen') continue
        for (const eye of movesFor(next, x, y)) {
          if (!eye.capturedId) continue
          const prey = next.pieces[eye.capturedId]
          if (!prey) continue
          if (!next.pieceTypes[prey.typeId]?.flags.royal) continue
          jealous.add(queenInst.team)
          break
        }
      }
    }
    // Every jealous king goes up at once: if both queens found a king to
    // look at on the same move, nobody is left to win the game.
    for (const team of jealous) {
      for (const id of Object.keys(next.pieces)) {
        const doomed = next.pieces[id]
        if (doomed.team !== team) continue
        if (!next.pieceTypes[doomed.typeId]?.flags.royal) continue
        const at = findPiece(next, id)
        if (!at) continue
        delete next.pieces[id]
        next.board[at.y][at.x] = null
        royalTeams.add(team)
        jealousKings.push(team)
        blasts.push({ x: at.x, y: at.y, radius: 1, victims: [{ x: at.x, y: at.y }] })
      }
    }
  }

  // Predator bookkeeping: what the hunt did with this move.
  let kingTookPredator = false
  let predatorAtePrey: string | undefined
  if (
    next.variant.rules?.includes('predator') &&
    move.capturedId &&
    capturedInst &&
    capturedPiece &&
    !hit &&
    !hasSwap
  ) {
    if (capturedPiece.flags.predator) {
      if (piece.flags.royal) {
        // A king that takes the Predator slays it for good — and wins the game.
        kingTookPredator = true
      } else {
        // Anything else only wounded it: it comes straight back.
        const spot = respawnSquare(next, move.capturedId)
        if (spot) {
          next.pieces[move.capturedId] = capturedInst
          next.board[spot.y][spot.x] = move.capturedId
          // The piece is back, so the capture booked no score and no pocket.
          next.scores[inst.team] = (next.scores[inst.team] ?? 0) - capturedPiece.value
          if (next.hands) {
            const pocket = next.hands[inst.team]
            const held = capturedInst.promotedFrom ?? capturedInst.typeId
            if (pocket && held) pocket[held] = Math.max(0, (pocket[held] ?? 0) - 1)
          }
        }
      }
    }
    if (piece.flags.predator && isPredatorPrey(capturedPiece)) {
      predatorAtePrey = capturedInst.team
    }
  }

  const record: MoveRecord = {
    move: { ...move, promotionTypeId },
    team: state.turn,
    notation: options.search
      ? ''
      : notationFor(
          state,
          move,
          piece,
          capturedPiece,
          promotionTypeId ? next.pieceTypes[promotionTypeId]?.name : undefined,
        ),
    san: undefined,
    capturedName: options.search ? undefined : capturedPiece?.name,
    blasts: blasts.length ? blasts : undefined,
    origin: options.origin,
  }

  if (next.variant.rules?.includes('turning') && options.inspectBeforeTurn) {
    const order = next.variant.teams.map((team) => team.id)
    const idx = order.indexOf(next.turn)
    options.inspectBeforeTurn({
      ...next,
      turn: order[(idx + 1) % order.length],
      moveHistory: [...next.moveHistory, record],
    })
  }

  turnPieces(next)
  if (options.san) record.san = sanFor(state, move, next)
  return finishMove(next, record, options, {
    pieceTeam: inst.team,
    capturedRoyal: !hit && !hasSwap && !!capturedPiece?.flags.royal,
    royalTeams: [...royalTeams],
    kingTookPredator,
    predatorAtePrey,
    jealousKings,
  })
}

const checkingStaggerExpiry = new WeakSet<GameState>()

function expireStagger(state: GameState, next: GameState, mover: string, wounded?: Set<string>) {
  const recovered = new Map<string, GameState['pieces'][string]>()
  for (const id of Object.keys(state.pieces)) {
    const previous = state.pieces[id]
    if (!previous.staggered || !previous.staggerRecovered || previous.displaced || previous.team === mover || wounded?.has(id)) continue
    if (!next.pieces[id]) continue
    recovered.set(id, next.pieces[id])
    next.pieces[id] = { ...next.pieces[id] }
    delete next.pieces[id].staggered
    delete next.pieces[id].staggerRecovered
  }
  if (!recovered.size || checkingStaggerExpiry.has(state) || !isInCheck(next, mover)) return
  checkingStaggerExpiry.add(state)
  try {
    if (!collectTeamMoves(state, mover, false, false, false).moves.length) {
      for (const [id, piece] of recovered) next.pieces[id] = piece
    }
  } finally {
    checkingStaggerExpiry.delete(state)
  }
}

function finishMove(
  next: GameState,
  record: MoveRecord,
  options: ApplyOptions,
  meta: Parameters<typeof detectOutcome>[2] = {},
): GameState {
  // Turn switch
  const order = next.variant.teams.map((t) => t.id)
  const idx = order.indexOf(next.turn)
  next.turn = order[(idx + 1) % order.length]
  next.moveHistory = [...next.moveHistory, record]

  // Three-Check: the check this move gives is put in the bank. It is counted
  // in a search too, so the bot knows how close the third one is.
  const checkedTeam = controlledTeamId(next.variant, next.turn)
  if (next.variant.winConditions.some((w) => w.kind === 'threeCheck') && isInCheck(next, checkedTeam)) {
    const counts = { ...(next.checks ?? {}) }
    const checkingTeam = meta.pieceTeam ?? record.team
    counts[checkingTeam] = (counts[checkingTeam] ?? 0) + 1
    next.checks = counts
  }

  // A real move notes which position it left behind, so a repetition can be
  // spotted later. It has to come after the turn has changed hands and after
  // the move is in the history — the position depends on both.
  if (options.san) {
    const key = positionKey(next)
    // The current record has no key yet, so the count is every earlier
    // occurrence plus this one.
    const repeats = countPosition(next, key) + 1
    record.positionKey = key
    record.repeats = repeats
  }

  if (options.compute ?? true) detectOutcome(next, record.team, meta)
  return next
}

/** Whether the castle ran toward the h-file — 0-0 rather than 0-0-0. */
function castleSide(move: Move): boolean {
  if (!move.castle) return true
  if (move.castle.dir !== undefined) return move.castle.dir === 1
  // Moves stored before the direction was recorded went by where the king ended.
  return move.finalTo.x > move.from.x
}

function notationFor(
  state: GameState,
  move: Move,
  piece: PieceType,
  capturedPiece?: PieceType,
  promotionName?: string,
) {
  if (move.castle) return castleSide(move) ? 'O-O' : 'O-O-O'
  const from = squareName(state.variant, move.from.x, move.from.y)
  const to = squareName(state.variant, move.finalTo.x, move.finalTo.y)
  // A drop is written as it lands: N@f3, or just @e4 for a pawn.
  if (move.drop) return `${piece.name} @${to}`
  const cap = move.capturedId ? 'x' : '-'
  const suffix = capturedPiece ? ` (${capturedPiece.name})` : ''
  const enPassant = move.capturedAt ? ' e.p.' : ''
  const promotion = promotionName ? `=${promotionName}` : ''
  const roll = move.roll ? ` (${move.roll})` : ''
  return `${piece.name} ${from}${cap}${to}${promotion}${roll}${enPassant}${suffix}`
}

/**
 * The move in algebraic notation — "Nf3", "exd5", "O-O", "e8=Q+".
 *
 * The position after the move is needed for the check mark, so this is only
 * worked out for real games, not for every node of a search.
 */
export function sanFor(state: GameState, move: Move, next: GameState): string {
  if (move.pass) return 'pass'
  const inst = state.pieces[move.pieceId]
  if (move.castle) {
    return (castleSide(move) ? 'O-O' : 'O-O-O') + checkSuffix(next, state.turn, inst?.team ?? state.turn)
  }
  if (move.drop) {
    const dropped = state.pieceTypes[move.drop.typeId]
    const letter = dropped && dropped.icon !== 'pawn' ? SAN_LETTERS[dropped.icon] ?? '' : ''
    const target = squareName(state.variant, move.finalTo.x, move.finalTo.y)
    return `${letter}@${target}${checkSuffix(next, state.turn, inst?.team ?? state.turn)}`
  }
  const piece = inst ? state.pieceTypes[inst.typeId] : undefined
  // A pawn has no letter; it is written by the file it comes from.
  const letter = piece && piece.icon !== 'pawn' ? SAN_LETTERS[piece.icon] ?? '' : ''
  const target = squareName(state.variant, move.finalTo.x, move.finalTo.y)

  if (move.capturedId && !letter) {
    const from = squareName(state.variant, move.from.x, move.from.y)
    return `${from[0]}x${target}${promotionSuffix(state, move)}${checkSuffix(next, state.turn, inst?.team ?? state.turn)}`
  }

  let hint = ''
  if (letter) {
    const rivals = sameTypeRivals(state, move, piece?.icon)
    if (rivals.length) {
      const sameFile = rivals.some((r) => r.x === move.from.x)
      const sameRank = rivals.some((r) => r.y === move.from.y)
      if (!sameFile) hint = String.fromCharCode(97 + move.from.x)
      else if (!sameRank) hint = String(state.variant.board.height - move.from.y)
      else hint = squareName(state.variant, move.from.x, move.from.y)
    }
  }
  const capture = move.capturedId ? 'x' : ''
  return `${letter}${hint}${capture}${target}${promotionSuffix(state, move)}${checkSuffix(next, state.turn, inst?.team ?? state.turn)}`
}

/** Other pieces of the same kind that could also reach the same square. */
function sameTypeRivals(state: GameState, move: Move, icon?: string) {
  const rivals: { x: number; y: number }[] = []
  if (!icon) return rivals
  const inst = state.pieces[move.pieceId]
  if (!inst) return rivals
  for (let y = 0; y < state.board.length; y++) {
    for (let x = 0; x < state.board[y].length; x++) {
      if (x === move.from.x && y === move.from.y) continue
      const id = state.board[y][x]
      if (!id) continue
      const other = state.pieces[id]
      if (other.team !== inst.team) continue
      if (state.pieceTypes[other.typeId]?.icon !== icon) continue
      const reaches = movesFor(state, x, y).some(
        (m) => m.finalTo.x === move.finalTo.x && m.finalTo.y === move.finalTo.y,
      )
      if (reaches) rivals.push({ x, y })
    }
  }
  return rivals
}

function promotionSuffix(state: GameState, move: Move): string {
  if (!move.promotionTypeId) return ''
  const piece = state.pieceTypes[move.promotionTypeId]
  const letter = piece ? SAN_LETTERS[piece.icon] : undefined
  return letter ? `=${letter}` : ''
}

/**
 * "+" when the opponent is in check, "#" when it is checkmate.
 *
 * The notation is written before the turn has changed hands, so the side that
 * has to answer is every team but the mover.
 */
function checkSuffix(next: GameState, mover: string, pieceTeam = mover): string {
  const checked = next.variant.teams.find(
    (team) => team.id !== pieceTeam && isInCheck(next, team.id),
  )
  if (!checked) return ''
  // A pocket can answer a check too, so a mate is only a mate with nothing
  // left to drop either.
  return hasAnyLegalMove(next, checked.id) ? '+' : '#'
}

/* -------------------------------------------------------------- outcome */

/** The squares in the middle of the board — the hill a king climbs. */
export function centreSquares(board: { width: number; height: number }): Vec[] {
  const xs = [...new Set([Math.floor((board.width - 1) / 2), Math.ceil((board.width - 1) / 2)])]
  const ys = [...new Set([Math.floor((board.height - 1) / 2), Math.ceil((board.height - 1) / 2)])]
  return ys.flatMap((y) => xs.map((x) => ({ x, y })))
}

/** Whether a team's royal piece is standing on one of those squares. */
export function royalOnCentre(state: GameState, teamId: string): boolean {
  for (const square of centreSquares(state.variant.board)) {
    const id = state.board[square.y]?.[square.x]
    if (!id) continue
    const inst = state.pieces[id]
    if (inst?.team === teamId && state.pieceTypes[inst.typeId]?.flags.royal) return true
  }
  return false
}

/**
 * Whether a team's royal piece is standing on the rank that ends the race.
 *
 * Racing Kings runs both sides the same way, so the rank is the one a team
 * advancing upwards calls home ground: the eighth, at the top.
 */
export function royalOnFarRank(state: GameState, teamId: string): boolean {
  const team = teamById(state.variant, teamId)
  const y = team?.forward === 'down' ? state.variant.board.height - 1 : 0
  const row = state.board[y]
  if (!row) return false
  for (const id of row) {
    if (!id) continue
    const inst = state.pieces[id]
    if (inst?.team === teamId && state.pieceTypes[inst.typeId]?.flags.royal) return true
  }
  return false
}

function detectOutcome(
  state: GameState,
  mover: string,
  meta: {
    capturedRoyal?: boolean
    royalTeams?: string[]
    kingTookPredator?: boolean
    predatorAtePrey?: string
    jealousKings?: string[]
    /** The army the moved piece belongs to — the acting side in ordinary chess. */
    pieceTeam?: string
  } = {},
) {
  const { variant } = state
  const army = meta.pieceTeam ?? mover

  // Loyalty Chess: the king a queen doomed has blown up, and the game ends
  // with him — whoever is left standing wins, if anyone is.
  if (meta.jealousKings?.length) {
    if (meta.jealousKings.length > 1) {
      state.winner = 'draw'
    } else if (meta.jealousKings[0] === mover) {
      // The mover's own queen looked at the enemy king: the mover has lost.
      state.winner = variant.teams.find((t) => t.id !== mover)?.id ?? 'draw'
    } else {
      // The other side's queen made the eye contact on this move.
      state.winner = mover
    }
    state.status = 'jealousy'
    return
  }

  // Predator Chess: the hunt decides the game before anything else does.
  if (variant.winConditions.some((w) => w.kind === 'predator')) {
    if (meta.kingTookPredator) {
      state.winner = mover
      state.status = 'predator-kill'
      return
    }
    if (meta.predatorAtePrey) {
      const starved = !Object.values(state.pieces).some(
        (p) => p.team === meta.predatorAtePrey && isPredatorPrey(state.pieceTypes[p.typeId]),
      )
      if (starved) {
        // The Predator has eaten the last pawn and minor piece: the hunt is over.
        state.winner = mover
        state.status = 'predator-depletion'
        return
      }
    }
  }

  if (variant.winConditions.some((w) => w.kind === 'kingCapture')) {
    const dead = new Set(meta.royalTeams ?? [])
    if (dead.size > 1) {
      // The blast took a king from each side at once: nobody won it.
      state.winner = 'draw'
      state.status = 'royal-captured'
      return
    }
    if (dead.size === 1) {
      const gone = [...dead][0]
      if (gone === army) {
        // The army whose royal disappeared has lost, whoever touched the piece.
        state.winner = variant.teams.find((t) => t.id !== army)?.id ?? 'draw'
        state.status = 'royal-captured'
        return
      }
      state.winner = army
      state.status = 'royal-captured'
      return
    }
    if (meta.capturedRoyal) {
      state.winner = army
      state.status = 'royal-captured'
      return
    }
  }

  // King of the Hill: a king that has walked onto the hill wins there and
  // then — the move had to be legal, so it never stepped into check to do it.
  if (variant.winConditions.some((w) => w.kind === 'center') && royalOnCentre(state, army)) {
    state.winner = army
    state.status = 'center'
    return
  }

  // Three-Check: the third check is as good as a checkmate.
  if (
    variant.winConditions.some((w) => w.kind === 'threeCheck') &&
    (state.checks?.[army] ?? 0) >= 3
  ) {
    state.winner = army
    state.status = 'three-check'
    return
  }

  for (const wc of variant.winConditions) {
    if (wc.kind === 'points') {
      const teams = [army, ...variant.teams.map((t) => t.id).filter((id) => id !== army)]
      const winner = teams.find((id) => (wc.threshold ?? Infinity) <= (state.scores[id] ?? 0))
      if (winner) {
        state.winner = winner
        state.status = 'points'
        return
      }
    }
  }

  for (const wc of variant.winConditions) {
    if (wc.kind !== 'elimination') continue
    if (!teamHasPieces(state, army)) {
      state.winner = variant.teams.find((t) => t.id !== army && teamHasPieces(state, t.id))?.id ?? 'draw'
      state.status = 'eliminated'
      return
    }
    for (const team of variant.teams) {
      if (team.id === army) continue
      const alive = teamHasPieces(state, team.id)
      if (!alive) {
        state.winner = army
        state.status = 'eliminated'
        return
      }
    }
  }

  // Racing Kings: the first king onto the far rank settles the game — except
  // that when the side moving first lands there, the other side is owed the
  // one reply the rules allow, and reaching the far rank with it is a draw.
  if (variant.winConditions.some((w) => w.kind === 'race')) {
    const [first, second] = variant.teams
    if (first && second) {
      const firstOn = royalOnFarRank(state, first.id)
      const secondOn = royalOnFarRank(state, second.id)
      if (mover === second.id) {
        // The side moving second has just played its move.
        if (firstOn) {
          // White was already standing there: this was the reply, and it
          // either matched it or it did not.
          state.winner = secondOn ? 'draw' : first.id
          state.status = 'race'
          return
        }
        if (secondOn) {
          state.winner = second.id
          state.status = 'race'
          return
        }
      } else if (secondOn) {
        // Black would have won the moment it landed; do not let it pass.
        state.winner = second.id
        state.status = 'race'
        return
      }
      // The side moving first has just played — perhaps onto the far rank,
      // in which case the game goes on for exactly one more move.
    }
  }

  const opponent = state.turn
  const defender = controlledTeamId(variant, opponent)
  if (!hasAnyLegalMove(state, defender)) {
    // Losing chess: whoever cannot move — or has nothing left to move — has
    // won, so the stalemate the rules of chess call a draw is the goal here.
    if (variant.winConditions.some((w) => w.kind === 'antichess')) {
      state.winner = opponent
      state.status = 'antichess'
      return
    }
    const checked = isInCheck(state, defender)
    if (checked) {
      if (variant.winConditions.some((w) => w.kind === 'checkmate')) {
        state.winner = army
        state.status = 'checkmate'
        return
      }
    } else {
      // In the race, running out of moves while another king stands on the
      // far rank is not a stalemate but a failure to answer.
      if (variant.winConditions.some((w) => w.kind === 'race')) {
        const there = variant.teams.find(
          (t) => t.id !== opponent && royalOnFarRank(state, t.id),
        )
        if (there) {
          state.winner = there.id
          state.status = 'race'
          return
        }
      }
      state.winner = 'draw'
      state.status = 'stalemate'
      return
    }
  }

  // The same position three times is a draw.
  const last = state.moveHistory[state.moveHistory.length - 1]
  if (last?.repeats && last.repeats >= 3) {
    state.winner = 'draw'
    state.status = 'threefold'
    return
  }
}
