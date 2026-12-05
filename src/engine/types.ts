export interface Vec {
  x: number
  y: number
}

export const vecKey = (v: Vec) => `${v.x},${v.y}`

/** The smallest and largest board the Maker allows — the client clamps to
 * these and the server rejects outside them. */
export const BOARD_MIN = 3
export const BOARD_MAX = 16

/** The point target a fresh "points" win condition starts on. */
export const DEFAULT_POINT_TARGET = 20

/** A die has six sides — a dice piece rolls one of these. */
export const DICE_SIDES = 6

/** The "square" a pocket piece is held on: outside any real board, so a drop
 * knows it comes from the hand and not from a square. */
export const POCKET_SQUARE: Vec = { x: -1, y: -1 }
export const PASS_SQUARE: Vec = { x: -2, y: -2 }
export const isPocketSquare = (v: Vec): boolean => v.x === POCKET_SQUARE.x && v.y === POCKET_SQUARE.y

/** The letter a piece icon writes in SAN and FEN notation. */
export const SAN_LETTERS: Partial<Record<PieceIcon, string>> = {
  king: 'K',
  queen: 'Q',
  rook: 'R',
  bishop: 'B',
  knight: 'N',
  pawn: 'P',
}

/** The icon a capital FEN letter names. */
export const ICON_BY_LETTER: Record<string, PieceIcon> = {
  K: 'king',
  Q: 'queen',
  R: 'rook',
  B: 'bishop',
  N: 'knight',
  P: 'pawn',
}

/* ------------------------------------------------------------------ board */

export type Terrain = 'normal' | 'void' | 'wall' | 'portal' | 'oneway'

export interface Tile {
  terrain: Terrain
  /** Destination for portal / oneway tiles. */
  target?: Vec
}

export interface BoardConfig {
  width: number
  height: number
  /** tiles[y][x] */
  tiles: Tile[][]
}

/* ------------------------------------------------------------------ teams */

export interface TeamConfig {
  id: string
  name: string
  /** Tint applied to pieces of this team. */
  color: string
  /** Direction this team advances. Used to mirror movement patterns. */
  forward: 'up' | 'down'
}

/* -------------------------------------------------------------- pieces */

export type PieceIcon =
  | 'king'
  | 'queen'
  | 'rook'
  | 'bishop'
  | 'knight'
  | 'pawn'
  | 'custom'

export const PIECE_ICON_LABELS: Record<PieceIcon, string> = {
  king: 'King',
  queen: 'Queen',
  rook: 'Rook',
  bishop: 'Bishop',
  knight: 'Knight',
  pawn: 'Pawn',
  custom: 'Letter / Symbol',
}

export const PIECE_ICONS: { id: PieceIcon; label: string }[] = (
  Object.entries(PIECE_ICON_LABELS) as [PieceIcon, string][]
).map(([id, label]) => ({ id, label }))

/**
 * The fields a move can be asked to match against: a click on a square, a
 * move the bot chose, or a message over the wire. Only the fields the intent
 * carries count toward the match.
 */
export interface MoveIntent {
  to?: Vec
  finalTo?: Vec
  pieceId?: string
  drop?: { typeId: string }
}

export function intentMatches(move: Move, intent: MoveIntent): boolean {
  if (intent.to && (move.to.x !== intent.to.x || move.to.y !== intent.to.y)) return false
  if (intent.finalTo && (move.finalTo.x !== intent.finalTo.x || move.finalTo.y !== intent.finalTo.y))
    return false
  if (intent.pieceId !== undefined && move.pieceId !== intent.pieceId) return false
  if (intent.drop && move.drop?.typeId !== intent.drop.typeId) return false
  return true
}

/** The shapes a piece can be drawn from. */
export type ArtShape = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn'

/**
 * One shape in the drawing of a piece.
 *
 * The shapes are the chess pieces as they are normally drawn. A piece that is
 * made of several of them is drawn by stacking them: the last shape is the
 * one on top.
 */
export interface PieceArtLayer {
  shape: ArtShape
  /** Where the shape sits, in the 45 by 45 space the pieces are drawn in. */
  x: number
  y: number
  /** How large the shape is. 1 is its normal size. */
  scale: number
  /** Show only the crown of the shape — everything above its pedestal. */
  crown?: boolean
}

/** The drawing of a piece, shape by shape. */
export type PieceArt = PieceArtLayer[]

export type PatternKind = 'leaper' | 'slider'

export interface MovePattern {
  id: string
  kind: PatternKind
  /** Leaper offsets or slider directions. Orientation is "friendly forward". */
  vectors: Vec[]
  /** Slider only: how many squares it may travel. */
  maxRange: number
  /** Applies only while the piece has never moved (e.g. a pawn's double step). */
  firstMoveOnly?: boolean
}

export interface PieceFlags {
  /** Leap over blockers while moving on sliders. */
  jump: boolean
  /** May only move when capturing. */
  mustCapture: boolean
  /** Cannot be captured by any piece. */
  uncapturable: boolean
  /** Loss of this piece decides the game (king / royal). */
  royal: boolean
  /** May move only once per game, then becomes frozen. */
  movesOnce: boolean
  /** Mirror the movement patterns vertically for the opposing team. */
  mirror: boolean
  /** May capture a piece that just stepped two squares past an attacked square. */
  enPassant: boolean
  /** Rolls a die to pick how it moves. */
  dice: boolean
  /** Turns into a random other piece after every move. */
  random: boolean
  /**
   * A Predator: it cannot resist catching a pawn or a minor piece, comes back
   * when anything but a royal piece takes it, and only a royal piece can slay
   * it for good.
   */
  predator: boolean
}

/** What a fresh piece gets — everything off but mirror, which makes a custom
 * move symmetric by default. */
export function defaultPieceFlags(partial?: Partial<PieceFlags>): PieceFlags {
  return {
    jump: false,
    mustCapture: false,
    uncapturable: false,
    royal: false,
    movesOnce: false,
    mirror: true,
    enPassant: false,
    dice: false,
    random: false,
    predator: false,
    ...partial,
  }
}

/** Compile-time "impossible": an exhaustive switch calls it on the rest. */
export function assertNever(value: never): never {
  throw new Error(`unexpected value: ${String(value)}`)
}

export type Effect =
  | { kind: 'swap' }
  | { kind: 'explosion'; radius: number }
  | { kind: 'spawn'; pieceTypeId: string; offset: Vec }

export interface Promotion {
  /** The piece types this piece may become on the far rank. */
  typeIds: string[]
}

export interface PieceType {
  lives?: number
  presentation?: 'boss'
  id: string
  name: string
  icon: PieceIcon
  /** Letter / glyph used when icon is "custom". */
  symbol: string
  value: number
  move: MovePattern[]
  /** Empty means "capture the same way it moves". */
  capture: MovePattern[]
  flags: PieceFlags
  effects: Effect[]
  promotion: Promotion | null
  /** A drawing of the piece, made of the shapes below. Wins over the icon. */
  art?: PieceArt
  /**
   * A picture per team (by team index) to draw the piece with. Wins over
   * everything else, and falls back to the usual drawing when missing.
   */
  images?: string[]
}

/* ---------------------------------------------------------------- setup */

export interface SetupPiece {
  typeId: string
  team: string
  x: number
  y: number
}

/* -------------------------------------------------------------- variant */

export type WinConditionKind =
  | 'checkmate'
  | 'kingCapture'
  | 'elimination'
  | 'points'
  | 'center'
  | 'threeCheck'
  | 'antichess'
  | 'race'
  /** Predator Chess: a king that takes the Predator wins, and running out of pawns and minors loses. */
  | 'predator'

export interface WinCondition {
  id: string
  kind: WinConditionKind
  /** points only */
  threshold?: number
}

/**
 * Extra rules a variant can be built on, on top of how its pieces move.
 * They change the way a move is played or judged, not who wins.
 */
export type VariantRule =
  /** Every capture sets off an explosion around the square it landed on. */
  | 'atomic'
  /** Captured pieces join a hand and may be dropped back on the board. */
  | 'crazyhouse'
  /** When a capture is on the board, taking it is the only move allowed. */
  | 'forcedCapture'
  /** Checking the opponent is itself against the rules. */
  | 'noCheck'
  /** The king and the rook never swap places. */
  | 'noCastle'
  /** Predators must take the pawns and minor pieces they see, and come back when taken. */
  | 'predator'
  /** A queen that looks the enemy king in the eye dooms her own king, which explodes. */
  | 'loyalty'
  /** A piece may only capture pieces worth as much as itself or more. */
  | 'hypergamy'
  /** Every piece spins round and round, all game long. Changes only how the pieces look. */
  | 'spinning'
  | 'turning'
  /** Each side moves the next army's pieces instead of its own. */
  | 'puppet'

export interface Variant {
  schema: 1
  id: string
  name: string
  description: string
  board: BoardConfig
  teams: TeamConfig[]
  pieceTypes: PieceType[]
  setup: SetupPiece[]
  winConditions: WinCondition[]
  /** The rules this variant plays under, beyond the pieces themselves. */
  rules?: VariantRule[]
  /**
   * The seed the random pieces are rolled from. The same seed always plays
   * the same game, so a game can be rebuilt and shared.
   */
  randomSeed?: number
}

/* ---------------------------------------------------------- game state */

export interface CastleInfo {
  /** The rook that moves with the king. */
  rookId: string
  rookFrom: Vec
  rookTo: Vec
  /** Which way the king travels: 1 is toward the h-file, -1 toward the a-file. */
  dir?: 1 | -1
}

export interface Move {
  pass?: boolean
  from: Vec
  to: Vec
  pieceId: string
  capturedId?: string
  /** Where the captured piece stood, when it is not the destination (en passant). */
  capturedAt?: Vec
  effects: Effect[]
  /** Final square after portals. */
  finalTo: Vec
  promotionTypeId?: string
  /** The die this move was made with, for a piece that rolls to move. */
  roll?: number
  /** The pieces this move may promote into. The player picks one. */
  promotionOptions?: string[]
  /** Set when this move is a king-side or queen-side castle. */
  castle?: CastleInfo
  /** Set when the piece comes out of a pocket instead of off the board. */
  drop?: { typeId: string }
}

/** Visual record of an explosion that happened during a move. */
export interface Blast {
  /** Centre of the blast (the moving piece's final square). */
  x: number
  y: number
  radius: number
  /** Squares whose occupant was destroyed by the blast. */
  victims: Vec[]
}

export interface MoveRecord {
  move: Move
  team: string
  notation: string
  /** The move in algebraic notation, for PGN. */
  san?: string
  /** What identifies the position after this move, for repetition. */
  positionKey?: string
  /** How often this position has now come up. */
  repeats?: number
  capturedName?: string
  blasts?: Blast[]
  /** Release point of a dragged move, in board units, for the drop animation. */
  origin?: Vec
}

export interface PieceInstance {
  orientation?: number
  lives?: number
  staggered?: boolean
  staggerRecovered?: boolean
  /**
   * The square this piece was struck on, while it is off the board in limbo.
   * A piece that survives a hit is driven off its square — the striker takes
   * it — and has to re-emerge on a free square as its next move.
   */
  displaced?: Vec
  id: string
  typeId: string
  team: string
  hasMoved: boolean
  /** What this piece was before it promoted — a captured one returns to a pocket as it. */
  promotedFrom?: string
}

export interface GameState {
  variant: Variant
  /** board[y][x] = piece id */
  board: (string | null)[][]
  pieces: Record<string, PieceInstance>
  pieceTypes: Record<string, PieceType>
  turn: string
  moveHistory: MoveRecord[]
  captured: { team: string; typeId: string; by: string }[]
  winner: string | 'draw' | null
  scores: Record<string, number>
  /** How many checks each team has given, in a game of Three-Check. */
  checks?: Record<string, number>
  /** What each team holds in its pocket, in a game of Crazyhouse. */
  hands?: Record<string, Record<string, number>>
  /** The die a piece rolled to pick its move, while it is being chosen. */
  roll?: { pieceId: string; value: number }
  /** What identifies the position the game started from, for repetition. */
  startKey?: string
  /**
   * Positions seen before a custom starting position, including that position.
   * Ordinary games leave this unset and count their opening position instead.
   */
  positionCounts?: Record<string, number>
  /** The move that led into a custom starting position, for en passant. */
  priorMove?: Move
  /** Plies that happened before a custom starting position. */
  plyOffset?: number
  status:
    | 'active'
    | 'checkmate'
    | 'stalemate'
    | 'royal-captured'
    | 'eliminated'
    | 'points'
    | 'timeout'
    | 'threefold'
    | 'resign'
    | 'center'
    | 'three-check'
    | 'antichess'
    | 'race'
    | 'predator-kill'
    | 'predator-depletion'
    | 'jealousy'
  /** Where the rolls of the random pieces stand, so a game can be rebuilt. */
  randomSeed?: number
}
