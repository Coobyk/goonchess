import { defaultPieceFlags } from './types'
import type {
  BoardConfig,
  MovePattern,
  PieceFlags,
  PieceType,
  SetupPiece,
  Terrain,
  Tile,
  Variant,
  Vec,
} from './types'
import { uid } from './rules'

export const ORTH: Vec[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
]
export const DIAG: Vec[] = [
  { x: 1, y: 1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
]
export const ALL8: Vec[] = [...ORTH, ...DIAG]
export const KNIGHT: Vec[] = [
  { x: 1, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: -1 },
  { x: 1, y: -2 },
  { x: -1, y: -2 },
  { x: -2, y: -1 },
  { x: -2, y: 1 },
  { x: -1, y: 2 },
]

function emptyBoard(width: number, height: number): BoardConfig {
  const tiles: Tile[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => ({ terrain: 'normal' as Terrain })),
  )
  return { width, height, tiles }
}

export function leaper(vectors: Vec[], id = uid(), firstMoveOnly = false): MovePattern {
  return { id, kind: 'leaper', vectors, maxRange: 0, firstMoveOnly }
}

export function slider(vectors: Vec[], maxRange = 0, id = uid()): MovePattern {
  return { id, kind: 'slider', vectors, maxRange }
}

function makePiece(
  partial: Omit<Partial<PieceType>, 'flags'> & { name: string; flags?: Partial<PieceFlags> },
): PieceType {
  return {
    id: partial.id ?? uid(),
    name: partial.name,
    icon: partial.icon ?? 'custom',
    symbol: partial.symbol ?? partial.name.slice(0, 1),
    value: partial.value ?? 1,
    move: partial.move ?? [leaper(ALL8)],
    capture: partial.capture ?? [],
    flags: defaultPieceFlags(partial.flags),
    effects: partial.effects ?? [],
    promotion: partial.promotion ?? null,
  }
}

function put(
  setup: SetupPiece[],
  typeId: string,
  team: string,
  x: number,
  y: number,
) {
  setup.push({ typeId, team, x, y })
}

/* ------------------------------------------------------------ classic 8x8 */

export function classicChess(): Variant {
  const king = makePiece({ name: 'King', icon: 'king', value: 0, move: [leaper(ALL8)], flags: { royal: true } })
  const queen = makePiece({ name: 'Queen', icon: 'queen', value: 9, move: [slider(ALL8)] })
  const rook = makePiece({ name: 'Rook', icon: 'rook', value: 5, move: [slider(ORTH)] })
  const bishop = makePiece({ name: 'Bishop', icon: 'bishop', value: 3, move: [slider(DIAG)] })
  const knight = makePiece({ name: 'Knight', icon: 'knight', value: 3, move: [leaper(KNIGHT)], flags: { jump: true } })
  const pawn = makePiece({
    name: 'Pawn',
    icon: 'pawn',
    value: 1,
    move: [leaper([{ x: 0, y: -1 }])],
    capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
    flags: { enPassant: true },
  })
  const doubleStep = slider([{ x: 0, y: -1 }], 2)
  doubleStep.firstMoveOnly = true
  pawn.move = [...pawn.move, doubleStep]
  // As in chess: the player picks what the pawn becomes on the far rank.
  pawn.promotion = { typeIds: [queen.id, rook.id, bishop.id, knight.id] }

  const pieceTypes = [king, queen, rook, bishop, knight, pawn]
  const setup: SetupPiece[] = []
  const back = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook']
  const byName = (name: string) => pieceTypes.find((p) => p.name === name)!.id

  for (const team of ['black', 'white']) {
    const rank = team === 'black' ? 0 : 7
    const pawnRank = team === 'black' ? 1 : 6
    back.forEach((n, x) => put(setup, byName(n[0].toUpperCase() + n.slice(1)), team, x, rank))
    for (let x = 0; x < 8; x++) put(setup, pawn.id, team, x, pawnRank)
  }

  return {
    schema: 1,
    id: 'classic',
    name: 'Classic Chess',
    description: 'The standard 8×8 game, rebuilt with the same rule system the Maker uses.',
    board: emptyBoard(8, 8),
    teams: [
      { id: 'white', name: 'White', color: '#f4f1ea', forward: 'up' },
      { id: 'black', name: 'Black', color: '#3f3f46', forward: 'down' },
    ],
    pieceTypes,
    setup,
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

/* -------------------------------------------------------------- mini 6x6 */

export function miniChess(): Variant {
  const king = makePiece({ name: 'King', icon: 'king', value: 0, move: [leaper(ALL8)], flags: { royal: true } })
  const queen = makePiece({ name: 'Queen', icon: 'queen', value: 9, move: [slider(ALL8)] })
  const rook = makePiece({ name: 'Rook', icon: 'rook', value: 5, move: [slider(ORTH)] })
  const knight = makePiece({ name: 'Knight', icon: 'knight', value: 3, move: [leaper(KNIGHT)], flags: { jump: true } })
  const pawn = makePiece({
    name: 'Pawn',
    icon: 'pawn',
    value: 1,
    move: [leaper([{ x: 0, y: -1 }])],
    capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
    flags: { enPassant: true },
  })
  const miniDouble = slider([{ x: 0, y: -1 }], 2)
  miniDouble.firstMoveOnly = true
  pawn.move = [...pawn.move, miniDouble]
  // The small army has no bishop, so a pawn may become a queen, rook or knight.
  pawn.promotion = { typeIds: [queen.id, rook.id, knight.id] }

  const pieceTypes = [king, queen, rook, knight, pawn]
  const setup: SetupPiece[] = []
  const byName = (name: string) => pieceTypes.find((p) => p.name === name)!.id

  for (const team of ['black', 'white']) {
    const rank = team === 'black' ? 0 : 5
    const pawnRank = team === 'black' ? 1 : 4
    const row = ['Rook', 'Knight', 'Queen', 'King', 'Knight', 'Rook']
    row.forEach((n, x) => put(setup, byName(n), team, x, rank))
    for (let x = 0; x < 6; x++) put(setup, pawn.id, team, x, pawnRank)
  }

  return {
    schema: 1,
    id: 'mini',
    name: 'Mini Chess',
    description: 'A fast 6×6 duel. Pawns get a double step and promote to a piece of your choice.',
    board: emptyBoard(6, 6),
    teams: [
      { id: 'white', name: 'White', color: '#f4f1ea', forward: 'up' },
      { id: 'black', name: 'Black', color: '#3f3f46', forward: 'down' },
    ],
    pieceTypes,
    setup,
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

/* ---------------------------------------------------------- only horses */

/**
 * Every man is a horse, and every horse jumps. The usual chess army, with the
 * royal horse as the only piece you have to keep alive.
 */
export function onlyHorses(): Variant {
  const horse = makePiece({
    name: 'Horse',
    icon: 'knight',
    value: 1,
    move: [leaper(KNIGHT)],
    flags: { jump: true },
  })
  const royalHorse = makePiece({
    name: 'Royal Horse',
    icon: 'king',
    value: 0,
    move: [leaper(KNIGHT)],
    flags: { jump: true, royal: true },
  })

  const pieceTypes = [royalHorse, horse]
  const setup: SetupPiece[] = []
  // The usual back rank, but every square on it holds a horse.
  const back = [horse, horse, horse, horse, royalHorse, horse, horse, horse]
  for (const team of ['black', 'white']) {
    const rank = team === 'black' ? 0 : 7
    const pawnRank = team === 'black' ? 1 : 6
    back.forEach((piece, x) => put(setup, piece.id, team, x, rank))
    for (let x = 0; x < 8; x++) put(setup, horse.id, team, x, pawnRank)
  }

  return {
    schema: 1,
    id: 'horses',
    name: 'Only Horses',
    description:
      'Every piece is a horse and every horse jumps. The royal horse is the one to watch.',
    board: emptyBoard(8, 8),
    teams: [
      { id: 'white', name: 'White', color: '#f4f1ea', forward: 'up' },
      { id: 'black', name: 'Black', color: '#3f3f46', forward: 'down' },
    ],
    pieceTypes,
    setup,
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
      { id: uid(), kind: 'elimination' },
    ],
  }
}

/* ------------------------------------------------------------ bomb queen */

/**
 * Classic chess with a bomb for a queen: it steps one square in any
 * direction, and every capture sets off a blast that takes the enemy pieces
 * around it with it.
 */
export function bombQueen(): Variant {
  const king = makePiece({ name: 'King', icon: 'king', value: 0, move: [leaper(ALL8)], flags: { royal: true } })
  const rook = makePiece({ name: 'Rook', icon: 'rook', value: 5, move: [slider(ORTH)] })
  const bishop = makePiece({ name: 'Bishop', icon: 'bishop', value: 3, move: [slider(DIAG)] })
  const knight = makePiece({ name: 'Knight', icon: 'knight', value: 3, move: [leaper(KNIGHT)], flags: { jump: true } })
  const pawn = makePiece({
    name: 'Pawn',
    icon: 'pawn',
    value: 1,
    move: [leaper([{ x: 0, y: -1 }])],
    capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
    flags: { enPassant: true },
  })
  const queen = makePiece({
    name: 'Bomb Queen',
    icon: 'queen',
    value: 9,
    move: [leaper(ALL8)],
    effects: [{ kind: 'explosion', radius: 1 }],
    promotion: { typeIds: [pawn.id] },
  })
  // The bomb queen is one of the choices, so a pawn can still become a bomb.
  pawn.promotion = { typeIds: [queen.id, rook.id, bishop.id, knight.id] }
  const doubleStep = slider([{ x: 0, y: -1 }], 2)
  doubleStep.firstMoveOnly = true
  pawn.move = [...pawn.move, doubleStep]

  const pieceTypes = [king, queen, rook, bishop, knight, pawn]
  const setup: SetupPiece[] = []
  const back = [rook, knight, bishop, queen, king, bishop, knight, rook]

  for (const team of ['black', 'white']) {
    const rank = team === 'black' ? 0 : 7
    const pawnRank = team === 'black' ? 1 : 6
    back.forEach((piece, x) => put(setup, piece.id, team, x, rank))
    for (let x = 0; x < 8; x++) put(setup, pawn.id, team, x, pawnRank)
  }

  return {
    schema: 1,
    id: 'bomb-queen',
    name: 'Bomb Queen',
    description:
      'Classic chess with a bomb for a queen: it steps one square in any direction and detonates on every capture.',
    board: emptyBoard(8, 8),
    teams: [
      { id: 'white', name: 'White', color: '#f4f1ea', forward: 'up' },
      { id: 'black', name: 'Black', color: '#3f3f46', forward: 'down' },
    ],
    pieceTypes,
    setup,
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

/* ------------------------------------------------------------ chaos lab */

export function chaosLab(): Variant {
  const king = makePiece({ name: 'Warden', icon: 'king', value: 0, move: [leaper(ALL8)], flags: { royal: true } })
  const crawler = makePiece({
    name: 'Crawler',
    icon: 'rook',
    value: 4,
    move: [slider(ORTH, 2)],
    flags: { jump: true },
  })
  const diver = makePiece({
    name: 'Diver',
    icon: 'bishop',
    value: 3,
    move: [slider(DIAG)],
  })
  const leaper31 = makePiece({
    name: 'Long Leaper',
    icon: 'knight',
    value: 4,
    move: [
      leaper([
        { x: 3, y: 1 },
        { x: 3, y: -1 },
        { x: -3, y: 1 },
        { x: -3, y: -1 },
        { x: 1, y: 3 },
        { x: 1, y: -3 },
        { x: -1, y: 3 },
        { x: -1, y: -3 },
      ]),
    ],
    flags: { jump: true },
  })
  const diagonal2 = makePiece({
    name: 'Spider',
    icon: 'custom',
    symbol: '✦',
    value: 2,
    move: [leaper([{ x: 2, y: 2 }, { x: 2, y: -2 }, { x: -2, y: 2 }, { x: -2, y: -2 }])],
    flags: { jump: true },
  })
  const bomber = makePiece({
    name: 'Bomber',
    icon: 'custom',
    symbol: '☄',
    value: 5,
    move: [leaper(ALL8)],
    flags: { mirror: true },
    effects: [{ kind: 'explosion', radius: 1 }],
  })
  const gem = makePiece({
    name: 'Gem',
    icon: 'pawn',
    value: 3,
    move: [leaper([{ x: 0, y: -1 }])],
    capture: [leaper([{ x: -1, y: 0 }, { x: 1, y: 0 }])],
    flags: { uncapturable: true },
  })

  const pieceTypes = [king, crawler, diver, leaper31, diagonal2, bomber, gem]

  const board = emptyBoard(8, 8)
  // A pair of portals and two walls.
  board.tiles[3][3] = { terrain: 'portal', target: { x: 5, y: 5 } }
  board.tiles[5][5] = { terrain: 'portal', target: { x: 3, y: 3 } }
  board.tiles[2][6] = { terrain: 'wall' }
  board.tiles[5][1] = { terrain: 'wall' }

  const setup: SetupPiece[] = []
  for (const team of ['black', 'white']) {
    const rank = team === 'black' ? 0 : 7
    const pawnRank = team === 'black' ? 1 : 6
    if (team === 'black') {
      put(setup, king.id, team, 3, rank)
      put(setup, crawler.id, team, 0, rank)
      put(setup, crawler.id, team, 7, rank)
      put(setup, diver.id, team, 2, rank)
      put(setup, diver.id, team, 5, rank)
      put(setup, leaper31.id, team, 1, rank)
      put(setup, leaper31.id, team, 6, rank)
      put(setup, diagonal2.id, team, 4, rank)
      put(setup, bomber.id, team, 0, 2)
    } else {
      put(setup, king.id, team, 4, rank)
      put(setup, crawler.id, team, 0, rank)
      put(setup, crawler.id, team, 7, rank)
      put(setup, diver.id, team, 2, rank)
      put(setup, diver.id, team, 5, rank)
      put(setup, leaper31.id, team, 1, rank)
      put(setup, leaper31.id, team, 6, rank)
      put(setup, diagonal2.id, team, 3, rank)
      put(setup, bomber.id, team, 7, 5)
    }
    for (let x = 0; x < 8; x += 2) put(setup, gem.id, team, x, pawnRank)
  }

  return {
    schema: 1,
    id: 'chaos',
    name: 'Chaos Lab',
    description:
      'Portals, walls, uncapturable gems and a bomber whose blasts destroy enemies but spare its own side.',
    board,
    teams: [
      { id: 'white', name: 'Ivory', color: '#f4f1ea', forward: 'up' },
      { id: 'black', name: 'Onyx', color: '#a78bfa', forward: 'down' },
    ],
    pieceTypes,
    setup,
    winConditions: [
      { id: uid(), kind: 'kingCapture' },
      { id: uid(), kind: 'elimination' },
    ],
  }
}

/* ---------------------------------------------------------- predator chess */

/**
 * The queens are Predators: they move as a queen does, but they cannot resist
 * catching a pawn or a minor piece they can see — when one is in sight, that
 * capture is the only move the whole side may make. Taken by anything but a
 * king, the Predator comes straight back; a king that takes it wins the game
 * at once, and a side whose pawns and minors the Predator has all eaten loses.
 */
export function predatorChess(): Variant {
  const king = makePiece({ name: 'King', icon: 'king', value: 0, move: [leaper(ALL8)], flags: { royal: true } })
  const predator = makePiece({
    name: 'Predator',
    icon: 'custom',
    symbol: '☠',
    value: 9,
    move: [slider(ALL8)],
    flags: { predator: true },
  })
  // The Predator wears a face of its own: one picture for each side.
  predator.images = ['/pieces/predator/PredWhite.png', '/pieces/predator/PredBlack.png']
  const rook = makePiece({ name: 'Rook', icon: 'rook', value: 5, move: [slider(ORTH)] })
  const bishop = makePiece({ name: 'Bishop', icon: 'bishop', value: 3, move: [slider(DIAG)] })
  const knight = makePiece({ name: 'Knight', icon: 'knight', value: 3, move: [leaper(KNIGHT)], flags: { jump: true } })
  const pawn = makePiece({
    name: 'Pawn',
    icon: 'pawn',
    value: 1,
    move: [leaper([{ x: 0, y: -1 }])],
    capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
    flags: { enPassant: true },
  })
  const doubleStep = slider([{ x: 0, y: -1 }], 2)
  doubleStep.firstMoveOnly = true
  pawn.move = [...pawn.move, doubleStep]
  // There is one Predator to a side: a pawn may become any of the other ranks.
  pawn.promotion = { typeIds: [rook.id, bishop.id, knight.id] }

  const pieceTypes = [king, predator, rook, bishop, knight, pawn]
  const setup: SetupPiece[] = []
  const back = [rook, knight, bishop, predator, king, bishop, knight, rook]

  for (const team of ['black', 'white']) {
    const rank = team === 'black' ? 0 : 7
    const pawnRank = team === 'black' ? 1 : 6
    back.forEach((piece, x) => put(setup, piece.id, team, x, rank))
    for (let x = 0; x < 8; x++) put(setup, pawn.id, team, x, pawnRank)
  }

  return {
    schema: 1,
    id: 'predator',
    name: 'Predator Chess',
    description:
      'The queens are Predators: they must take the pawns and minors they see, come back when taken, and only a King can slay one for good.',
    board: emptyBoard(8, 8),
    teams: [
      { id: 'white', name: 'White', color: '#f4f1ea', forward: 'up' },
      { id: 'black', name: 'Black', color: '#3f3f46', forward: 'down' },
    ],
    pieceTypes,
    setup,
    rules: ['predator'],
    winConditions: [
      { id: uid(), kind: 'predator' },
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

/* ----------------------------------------------------------- loyalty chess */

/**
 * Classic chess with a jealous king. A queen that looks the enemy king in the
 * eye — however the line opened — enrages her own king, and he explodes where
 * he stands: the side whose queen gave the check loses the game on the spot,
 * army intact. So a queen may never check — but her gaze is a trap too. A
 * king may step into it on purpose, and a pinned piece may unveil him to it:
 * the king who owns her pays for what she saw.
 */
export function loyaltyChess(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'loyalty',
    name: 'Loyalty Chess',
    description:
      'The king is jealous: if his queen checks the enemy king, he explodes in a rage and loses the game — so stepping into her gaze can win it.',
    rules: ['loyalty'],
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

/* ---------------------------------------------------------- hypergamy */

/**
 * Classic chess under a law of appetite: a piece may only take a piece worth
 * as much as itself or more. A pawn can take anything, knights and bishops
 * hunt each other, a rook reaches rooks and queens — and the queen, at the
 * top of the order, can only ever be taken down by another queen. The king
 * stands outside the order: worth nothing, he may take anyone, and being
 * beneath nobody, anyone may take him.
 */
export function hypergamyChess(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'hypergamy',
    name: 'Hypergamy',
    description:
      'A piece may only capture pieces of equal or higher value: a pawn takes all, a queen only queens — but the king takes anyone.',
    rules: ['hypergamy'],
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

/* ----------------------------------------------------------- spinning */

/** Classic chess, rule for rule, with every piece spinning on its square. */
export function spinningChess(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'spinning',
    name: 'Spinning Chess',
    description: 'Regular chess, except every piece never stops spinning.',
    rules: ['spinning'],
  }
}

/**
 * Classic chess with the hands crossed: White moves the black army and Black
 * moves the white one. A piece still works for the army printed on its base —
 * it captures the other army, may not expose its own king, and wins or loses
 * for its own side.
 */
export function puppetChess(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'puppet',
    name: 'Puppet Chess',
    description:
      'Move the opposing army instead of your own. Pieces still work for their own color, and that color still wins or loses.',
    rules: ['puppet'],
  }
}

export function turnChess(seed = Math.floor(Math.random() * 2 ** 31)): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'turn',
    name: 'Turn Chess',
    description: 'After every move, each piece randomly turns 45° left, 45° right, or not at all, and its moves turn with it. A pawn’s opening charge follows its facing and dashes straight past whatever stands in between.',
    rules: ['turning'],
    randomSeed: seed,
  }
}

export function reseedTurnChess(variant: Variant): Variant {
  return { ...variant, randomSeed: Math.floor(Math.random() * 2 ** 31) }
}

/* ----------------------------------------------------------------- blank */

export function blankVariant(width = 8, height = 8): Variant {
  const king = makePiece({ name: 'King', icon: 'king', value: 0, move: [leaper(ALL8)], flags: { royal: true } })
  const pawn = makePiece({
    name: 'Pawn',
    icon: 'pawn',
    value: 1,
    move: [leaper([{ x: 0, y: -1 }])],
    capture: [leaper([{ x: -1, y: -1 }, { x: 1, y: -1 }])],
    flags: { enPassant: true },
  })
  return {
    schema: 1,
    id: 'blank',
    name: 'Untitled Variant',
    description: 'A blank canvas. Paint the board, then place your army.',
    board: emptyBoard(width, height),
    teams: [
      { id: 'white', name: 'White', color: '#f4f1ea', forward: 'up' },
      { id: 'black', name: 'Black', color: '#3f3f46', forward: 'down' },
    ],
    pieceTypes: [king, pawn],
    setup: [],
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

/* ----------------------------------------------------------- random chess */

/**
 * A game where the pieces change their kind after every move.
 *
 * Every piece but the king is marked random, so after each move it is given
 * a new kind, drawn at random from the kinds of the variant. The pieces wear
 * the colours of a rainbow, so it is clear at a glance that they are not
 * what they seem.
 */
export function randomChess(seed = Math.floor(Math.random() * 2 ** 31)): Variant {
  const base = classicChess()
  const pieceTypes = base.pieceTypes.map((piece) =>
    piece.flags.royal ? piece : { ...piece, flags: { ...piece.flags, random: true } },
  )
  const byName = new Map(pieceTypes.map((p) => [p.name, p.id]))
  const setup = base.setup.map((s) => ({
    ...s,
    typeId: byName.get(pieceTypes.find((p) => p.id === s.typeId)?.name ?? '') ?? s.typeId,
  }))
  return {
    ...base,
    id: 'random',
    name: 'Random Chess',
    description:
      'Every piece but the king is rolled anew after every move, so nobody knows what they will be.',
    pieceTypes,
    setup,
    randomSeed: seed,
  }
}

/* -------------------------------------------------------------- chess960 */

/** Shuffle the candidate files without biasing the knight pair. */
function shuffle<T>(list: T[]): T[] {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * One of the 960 back ranks: the bishops on squares of opposite colour and the
 * king somewhere between the rooks. Once the two bishops and the queen are
 * down, two of the five squares left are the knights' — and the last three
 * are filled rook, king, rook, which is exactly what leaves the king in
 * between them.
 */
function randomBackRank(): string[] {
  const rank: (string | null)[] = Array(8).fill(null)
  const free = () => [0, 1, 2, 3, 4, 5, 6, 7].filter((x) => rank[x] === null)
  const pick = (list: number[]) => list[Math.floor(Math.random() * list.length)]
  rank[pick([0, 2, 4, 6])] = 'B'
  rank[pick([1, 3, 5, 7])] = 'B'
  const afterBishops = free()
  rank[pick(afterBishops)] = 'Q'
  const knights = shuffle(free()).slice(0, 2)
  for (const x of knights) rank[x] = 'N'
  const last = free().sort((a, b) => a - b)
  rank[last[0]] = 'R'
  rank[last[1]] = 'K'
  rank[last[2]] = 'R'
  return rank as string[]
}

/**
 * Deals a fresh back rank over the one a variant already has, using that
 * variant's own pieces — so a Chess960 game can be played again without
 * losing anything else about it. Black is set up on the same files as White,
 * which is how Chess960 puts the two armies opposite each other.
 */
export function reshuffleChess960(variant: Variant, avoidRepeat = true): Variant {
  const names: Record<string, string> = {
    K: 'King',
    Q: 'Queen',
    R: 'Rook',
    B: 'Bishop',
    N: 'Knight',
  }
  const { width, height, tiles } = variant.board
  if (width !== 8 || height !== 8 || variant.teams.length !== 2) return variant
  if (tiles[0].some((tile) => tile.terrain !== 'normal') || tiles[7].some((tile) => tile.terrain !== 'normal')) return variant

  const ids = new Map(variant.pieceTypes.map((p) => [p.name.toLowerCase(), p.id]))
  if (Object.values(names).some((name) => !ids.has(name.toLowerCase()))) return variant
  const home = (team: string) => (team === variant.teams[0].id ? height - 1 : 0)
  const rankFor = (team: string) => variant.setup
    .filter((piece) => piece.y === home(team))
    .sort((a, b) => a.x - b.x)
  const ranks = variant.teams.map((team) => rankFor(team.id))
  const original = ranks[0].map((piece) => piece.typeId)
  const typeIds = (rank: string[]) => rank.map((letter) => ids.get(names[letter].toLowerCase())!)
  // Leave custom back ranks from the Maker alone.
  if (ranks.some((rank, index) => rank.length !== 8 || rank.some((piece, x) =>
    piece.x !== x || piece.team !== variant.teams[index].id || piece.typeId !== original[x]
  ))) return variant
  const backRankPieces = typeIds(['B', 'B', 'K', 'N', 'N', 'Q', 'R', 'R']).sort()
  if ([...original].sort().some((id, index) => id !== backRankPieces[index])) return variant

  // Draw a different legal rank rather than immediately repeating the one
  // the players have just seen. Each of the remaining ranks is equally likely.
  let wanted: string[]
  do {
    wanted = typeIds(randomBackRank())
  } while (avoidRepeat && wanted.every((id, x) => id === original[x]))

  const setup = variant.setup.filter((s) => s.y !== home(s.team))
  for (const team of variant.teams) {
    const y = home(team.id)
    wanted.forEach((typeId, x) => {
      setup.push({ typeId, team: team.id, x, y })
    })
  }
  return { ...variant, setup }
}

export function chess960(): Variant {
  const base = classicChess()
  const dealt = reshuffleChess960(base, false)
  return {
    ...base,
    id: 'chess960',
    name: 'Chess960',
    description: 'The starting position of the home rank pieces is randomized.',
    setup: dealt.setup,
  }
}

/* ------------------------------------------------------- king of the hill */

/**
 * Classic chess with a hill in the middle: checkmate still wins, and so does
 * walking your own king onto one of the four centre squares.
 */
export function kingOfTheHill(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'king-of-the-hill',
    name: 'King of the Hill',
    description: 'Bring your King to the center to win the game.',
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
      { id: uid(), kind: 'center' },
    ],
  }
}

/* ------------------------------------------------------------ three check */

/**
 * Classic chess with a counter over the board: every check you give is banked,
 * and the third one wins the game as surely as a checkmate would.
 */
export function threeCheck(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'three-check',
    name: 'Three-Check',
    description: 'Check your opponent 3 times to win the game.',
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
      { id: uid(), kind: 'threeCheck' },
    ],
  }
}

/* ------------------------------------------------------------ antichess */

/**
 * Losing chess: take when a take is on the board, give every piece away, and
 * walk the king about as freely as anything else — there is no check to
 * escape and no castle to keep. Being left with nothing, or with no move to
 * make, is how you win.
 */
export function antichess(): Variant {
  const base = classicChess()
  const pieceTypes = base.pieceTypes.map((piece) => {
    if (piece.icon === 'king') {
      // The king is a piece like any other: it can be taken, and taking it
      // ends nothing.
      return { ...piece, flags: { ...piece.flags, royal: false } }
    }
    if (piece.icon === 'pawn') {
      // Anything at all, the king among them — it is just a piece here.
      const targets = base.pieceTypes.filter((p) => p.icon !== 'pawn').map((p) => p.id)
      return { ...piece, promotion: { typeIds: targets } }
    }
    return piece
  })
  return {
    ...base,
    id: 'antichess',
    name: 'Antichess',
    description: 'Lose all your pieces (or get stalemated) to win the game.',
    pieceTypes,
    rules: ['forcedCapture'],
    winConditions: [{ id: uid(), kind: 'antichess' }],
  }
}

/* ----------------------------------------------------------------- horde */

/**
 * One side is a tide of pawns and nothing else — thirty-six of them, ranks
 * one to four with four more squares reaching out at the front. The usual
 * army plays against it: the horde wins by checkmate, the army by wiping the
 * tide off the board, promoted pieces and all.
 */
export function horde(): Variant {
  const base = classicChess()
  const pawn = base.pieceTypes.find((p) => p.icon === 'pawn')!
  const setup = base.setup.filter((s) => s.team !== 'white')
  for (let y = 4; y <= 7; y++) {
    for (let x = 0; x < 8; x++) setup.push({ typeId: pawn.id, team: 'white', x, y })
  }
  for (const x of [1, 2, 5, 6]) setup.push({ typeId: pawn.id, team: 'white', x, y: 3 })
  return {
    ...base,
    id: 'horde',
    name: 'Horde',
    description: 'One side has a large number of pawns, the other has a normal army.',
    setup,
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'elimination' },
    ],
  }
}

/* --------------------------------------------------------- racing kings */

/**
 * A sprint, not a fight. Both sides start with the usual army minus the
 * pawns and both of them run the same way — up the board — because the goal
 * is the eighth rank, not the enemy's back rank.
 *
 * Checks are against the rules here: giving one is as illegal as standing in
 * one, which is what makes the race fair. The first king onto the eighth
 * rank wins, except that when White lands first Black gets the one reply the
 * rules allow, and landing on the eighth rank with it is a draw.
 */
export function racingKings(): Variant {
  const base = classicChess()
  const ids = new Map(base.pieceTypes.map((p) => [p.name, p.id]))
  const byLetter: Record<string, string> = {
    k: 'King', q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight',
    K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight',
  }
  // The starting FEN, rank by rank: 8/8/8/8/8/8/krbnNBRK/qrbnNBRQ.
  const rows: [string, number][] = [
    ['krbnNBRK', 6],
    ['qrbnNBRQ', 7],
  ]
  const setup: SetupPiece[] = []
  for (const [row, y] of rows) {
    row.split('').forEach((ch, x) => {
      const typeId = ids.get(byLetter[ch])
      if (!typeId) return
      const team = ch === ch.toLowerCase() ? 'black' : 'white'
      setup.push({ typeId, team, x, y })
    })
  }
  return {
    ...base,
    id: 'racing-kings',
    name: 'Racing Kings',
    description: 'Get your king to the other side of the board to win.',
    // Both armies advance the same way: the eighth rank is the goal for each.
    teams: base.teams.map((t) => ({ ...t, forward: 'up' as const })),
    setup,
    rules: ['noCheck', 'noCastle'],
    winConditions: [{ id: uid(), kind: 'race' }],
  }
}

/* ---------------------------------------------------------------- atomic */

/**
 * Ordinary chess until something blows up. A capture goes off where it
 * landed: the square is cleared, everything around it goes up too — friendly
 * and enemy alike, pawns excepted — and the game is won by exploding the
 * enemy king. So no king ever takes anything, and the threat of a blast
 * beside your own king matters more than any check.
 */
export function atomic(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'atomic',
    name: 'Atomic',
    description: "Nuke your opponent's king to win.",
    rules: ['atomic'],
    winConditions: [
      { id: uid(), kind: 'kingCapture' },
      { id: uid(), kind: 'checkmate' },
    ],
  }
}

/* ----------------------------------------------------------- crazyhouse */

/**
 * Standard chess with pockets. Everything you take changes sides into yours,
 * and on your turn you may put one of them back on an empty square instead of
 * moving a piece at all — a dropped pawn comes back as a pawn, and never on a
 * back rank. The rules of chess are otherwise untouched: a drop may answer a
 * check, a dropped rook never castles, and a pawn dropped on its own second
 * rank still has its two-square step in front of it.
 */
export function crazyhouse(): Variant {
  const base = classicChess()
  return {
    ...base,
    id: 'crazyhouse',
    name: 'Crazyhouse',
    description: 'Captured pieces can be dropped back on the board instead of moving a piece.',
    rules: ['crazyhouse'],
    winConditions: [
      { id: uid(), kind: 'checkmate' },
      { id: uid(), kind: 'kingCapture' },
    ],
  }
}

export function bossFight(): Variant {
  const base = classicChess()
  const boss = makePiece({
    name: 'Boss', icon: 'custom', symbol: 'B', value: 25,
    move: [leaper(ALL8), leaper(KNIGHT)], flags: { jump: false },
  })
  boss.lives = 5
  boss.presentation = 'boss'
  boss.images = ['/pieces/boss/boss.svg', '/pieces/boss/boss.svg']
  return {
    ...base,
    id: 'boss-fight',
    name: 'Boss Fight',
    description: "A five-life Centaur: king steps plus knight jumps, no sliding. Hits stagger it through its recovery move and your next move. Kings parry safely from their own square.",
    pieceTypes: [...base.pieceTypes, boss],
    setup: [...base.setup.filter((p) => p.team === 'white'), { typeId: boss.id, team: 'black', x: 4, y: 0 }],
    winConditions: [...base.winConditions, { id: uid(), kind: 'elimination' }],
  }
}

export const TEMPLATES: {
  id: string
  name: string
  description: string
  build: () => Variant
  /** Lays a fresh board for the same variant — used to deal a new game. */
  freshSetup?: (variant: Variant) => Variant
}[] = [
  { id: 'classic', name: 'Classic Chess', description: 'Standard 8×8', build: classicChess },
  { id: 'boss-fight', name: 'Boss Fight', description: 'Five-life Centaur. Strike, stagger, parry.', build: bossFight },
  { id: 'mini', name: 'Mini Chess', description: 'Fast 6×6', build: miniChess },
  { id: 'horses', name: 'Only Horses', description: 'Every piece jumps', build: onlyHorses },
  { id: 'random', name: 'Random Chess', description: 'The pieces change', build: randomChess },
  { id: 'bomb-queen', name: 'Bomb Queen', description: 'A queen that detonates', build: bombQueen },
  { id: 'chaos', name: 'Chaos Lab', description: 'Portals and bombers', build: chaosLab },
  {
    id: 'chess960',
    name: 'Chess960',
    description: 'A shuffled back rank',
    build: chess960,
    freshSetup: reshuffleChess960,
  },
  {
    id: 'king-of-the-hill',
    name: 'King of the Hill',
    description: 'The king takes the centre',
    build: kingOfTheHill,
  },
  {
    id: 'three-check',
    name: 'Three-Check',
    description: 'Three checks win',
    build: threeCheck,
  },
  {
    id: 'antichess',
    name: 'Antichess',
    description: 'Lose everything to win',
    build: antichess,
  },
  {
    id: 'horde',
    name: 'Horde',
    description: '36 pawns against an army',
    build: horde,
  },
  {
    id: 'racing-kings',
    name: 'Racing Kings',
    description: 'First king to the far rank',
    build: racingKings,
  },
  {
    id: 'atomic',
    name: 'Atomic',
    description: 'Captures explode',
    build: atomic,
  },
  {
    id: 'crazyhouse',
    name: 'Crazyhouse',
    description: 'Captured pieces come back',
    build: crazyhouse,
  },
  {
    id: 'predator',
    name: 'Predator Chess',
    description: 'A queen that cannot resist the hunt',
    build: predatorChess,
  },
  {
    id: 'loyalty',
    name: 'Loyalty Chess',
    description: 'A queen that checks dooms her own king',
    build: loyaltyChess,
  },
  {
    id: 'hypergamy',
    name: 'Hypergamy',
    description: 'Take only your equals or betters',
    build: hypergamyChess,
  },
  {
    id: 'spinning',
    name: 'Spinning Chess',
    description: 'Regular chess, every piece spinning',
    build: spinningChess,
  },
  {
    id: 'puppet',
    name: 'Puppet Chess',
    description: 'Move the opposing army',
    build: puppetChess,
  },
  {
    id: 'turn',
    name: 'Turn Chess',
    description: 'Every piece randomly turns 45° or stays put after each move',
    build: turnChess,
    freshSetup: reseedTurnChess,
  },
]

export function defaultVariant(): Variant {
  return classicChess()
}
