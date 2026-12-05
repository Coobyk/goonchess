import { describe, expect, it } from 'vitest'
import { applyMove, createInitialState, dropOptions, getLegalMoves, positionAsStart, rollRandomPieces, staggerPass } from '@/engine/rules'
import { positionKey } from '@/engine/repetition'
import { atomic, bossFight, chaosLab, classicChess, crazyhouse, randomChess, turnChess } from '@/engine/templates'
import { PASS_SQUARE, type GameState, type Variant } from '@/engine/types'
import {
  buildGcnDocument,
  decodeGcn,
  encodeGcn,
  encodeGcnBinary,
  encodeGcnJson,
  fromGcn,
  gameDescendsFrom,
  GCN_PREFIX,
  isGzipCompressed,
  toGcn,
  type GcnImportOptions,
  type GcnImportResult,
} from './gcn'
import { create, toBinary } from '@bufbuild/protobuf'
import { toBase64Url } from './base64'
import { EffectSchema, EndingSchema, ForkSchema, GcnDocumentSchema, TeamHandSchema } from './gcn_pb'

function play(
  game: GameState,
  from: [number, number],
  to: [number, number],
  choices: { promotionTypeId?: string; roll?: number } = {},
): GameState {
  const pieceId = game.board[from[1]]?.[from[0]]
  const position = choices.roll && pieceId ? { ...game, roll: { pieceId, value: choices.roll } } : game
  const move = getLegalMoves(position, from[0], from[1]).find(
    (candidate) => candidate.finalTo.x === to[0] && candidate.finalTo.y === to[1],
  )
  expect(move, `${from} -> ${to}`).toBeDefined()
  const applied = applyMove(position, { ...move!, promotionTypeId: choices.promotionTypeId }, { san: true })
  return rollRandomPieces(applied, move!.pieceId)
}

function playDrop(game: GameState, typeName: string, to: [number, number]): GameState {
  const type = game.variant.pieceTypes.find((piece) => piece.name === typeName)
  expect(type).toBeDefined()
  const move = dropOptions(game, game.turn)
    .map((option) => option.move)
    .find((candidate) =>
      candidate.drop?.typeId === type!.id && candidate.finalTo.x === to[0] && candidate.finalTo.y === to[1],
    )
  expect(move, `${typeName} @ ${to}`).toBeDefined()
  return rollRandomPieces(applyMove(game, move!, { san: true }), move!.pieceId)
}

function playFirstLegal(game: GameState): GameState {
  for (let y = 0; y < game.board.length; y++) {
    for (let x = 0; x < game.board[y].length; x++) {
      const id = game.board[y][x]
      if (!id || game.pieces[id]?.team !== game.turn) continue
      const move = getLegalMoves(game, x, y)[0]
      if (move) {
        const applied = applyMove(game, move, { san: true })
        return rollRandomPieces(applied, move.pieceId)
      }
    }
  }
  throw new Error(`no legal move for ${game.turn}`)
}

function mustImport(input: string | Uint8Array, options?: GcnImportOptions) {
  const result = fromGcn(input, options)
  if (!result.ok) throw new Error(result.error)
  return result
}

function expectFailure(result: GcnImportResult): string {
  expect(result.ok).toBe(false)
  return result.ok ? '' : result.error
}

function expectSameGame(expected: GameState, actual: GameState) {
  expect(positionKey(actual)).toBe(positionKey(expected))
  expect(actual.randomSeed).toBe(expected.randomSeed)
  expect(actual.moveHistory.map((record) => record.san)).toEqual(expected.moveHistory.map((record) => record.san))
  expect(actual.winner).toBe(expected.winner)
  expect(actual.status).toBe(expected.status)
}

function foolsMate(): GameState {
  let game = createInitialState(classicChess())
  game = play(game, [5, 6], [5, 5])
  game = play(game, [4, 1], [4, 3])
  game = play(game, [6, 6], [6, 4])
  game = play(game, [3, 0], [7, 4])
  return game
}

function pieceId(variant: Variant, name: string): string {
  const piece = variant.pieceTypes.find((candidate) => candidate.name === name)
  expect(piece, name).toBeDefined()
  return piece!.id
}

describe('GCN codec and replay', () => {
  it('round-trips classic chess through transport text, binary, and ProtoJSON', () => {
    const game = foolsMate()
    const document = buildGcnDocument(game)
    const transport = encodeGcn(document)
    const binary = encodeGcnBinary(document)
    const json = encodeGcnJson(document, true)

    expect(transport.startsWith(GCN_PREFIX)).toBe(true)
    expect(binary.length).toBeGreaterThan(0)
    expect(json).toContain('"variant"')
    expect(decodeGcn(transport)).toMatchObject({ ok: true, format: 'transport' })
    expect(decodeGcn(binary)).toMatchObject({ ok: true, format: 'binary' })
    expect(decodeGcn(json)).toMatchObject({ ok: true, format: 'json' })

    for (const input of [transport, binary, json]) {
      const imported = mustImport(input)
      expectSameGame(game, imported.game)
      expect(imported.game.winner).toBe('black')
      expect(imported.game.status).toBe('checkmate')
      expect(imported.states).toHaveLength(game.moveHistory.length + 1)
    }
  })

  it('compresses the binary and transport forms with gzip', () => {
    const document = buildGcnDocument(foolsMate())
    const binary = encodeGcnBinary(document)
    const raw = toBinary(GcnDocumentSchema, document)

    expect(isGzipCompressed(binary)).toBe(true)
    expect(binary.length).toBeLessThan(raw.length)

    const transport = encodeGcn(document)
    const legacyTransport = `${GCN_PREFIX}${toBase64Url(raw)}`
    expect(transport.length).toBeLessThan(legacyTransport.length)
  })

  it('still decodes legacy uncompressed binary and transport forms', () => {
    const game = foolsMate()
    const document = buildGcnDocument(game)
    const raw = toBinary(GcnDocumentSchema, document)

    expect(isGzipCompressed(raw)).toBe(false)
    expect(decodeGcn(raw)).toMatchObject({ ok: true, format: 'binary' })
    expect(decodeGcn(`${GCN_PREFIX}${toBase64Url(raw)}`)).toMatchObject({ ok: true, format: 'transport' })

    for (const input of [raw, `${GCN_PREFIX}${toBase64Url(raw)}`]) {
      expectSameGame(game, mustImport(input).game)
    }
  })

  it('rejects corrupt gzip payloads with a clear error', () => {
    const corrupt = new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3])
    expect(decodeGcn(corrupt)).toEqual({ ok: false, error: 'malformed gzip GCN payload' })
    expect(decodeGcn(`${GCN_PREFIX}${toBase64Url(corrupt)}`)).toEqual({ ok: false, error: 'malformed gzip GCN payload' })
  })

  it('round-trips Turn Chess with exact orientations, seeds, and position keys', () => {
    let game = createInitialState(turnChess(123456789))
    game = play(game, [6, 7], [5, 5])
    game = playFirstLegal(game)

    const document = buildGcnDocument(game)
    expect(document.moves).toHaveLength(2)
    for (const move of document.moves) {
      expect(move.trace?.randomSeedBefore).toBeDefined()
      expect(move.trace?.randomSeedAfter).toBeDefined()
      expect(Object.keys(move.trace?.orientationsAfter ?? {})).toHaveLength(32)
      expect(move.trace?.positionKey).toBeTruthy()
    }

    const imported = mustImport(encodeGcn(document))
    expectSameGame(game, imported.game)
    for (const [id, piece] of Object.entries(game.pieces)) {
      expect(imported.game.pieces[id]?.orientation ?? 0).toBe(piece.orientation ?? 0)
    }
  })

  it('round-trips Random Chess transformations through the deterministic seed', () => {
    let game = createInitialState(randomChess(987654321))
    game = play(game, [6, 7], [5, 5])
    game = playFirstLegal(game)

    const imported = mustImport(toGcn(game))
    expectSameGame(game, imported.game)
    expect(imported.game.randomSeed).toBe(game.randomSeed)
    for (const [id, piece] of Object.entries(game.pieces)) {
      expect(imported.game.pieces[id]?.typeId).toBe(piece.typeId)
    }
  })

  it('round-trips a portal move with its redirection trace event', () => {
    const variant = chaosLab()
    const king = pieceId(variant, 'Warden')
    const diver = pieceId(variant, 'Diver')
    variant.setup = [
      { typeId: king, team: 'white', x: 0, y: 7 },
      { typeId: king, team: 'black', x: 7, y: 0 },
      { typeId: diver, team: 'white', x: 1, y: 5 },
    ]
    const game = play(createInitialState(variant), [1, 5], [5, 5])
    const last = game.moveHistory.at(-1)!
    expect(last.move.to).toEqual({ x: 3, y: 3 })
    expect(last.move.finalTo).toEqual({ x: 5, y: 5 })

    const document = buildGcnDocument(game)
    expect(document.moves[0].trace?.events[0]).toMatchObject({
      kind: 'portal',
      to: { x: 3, y: 3 },
      finalTo: { x: 5, y: 5 },
    })
    const imported = mustImport(encodeGcn(document))
    expectSameGame(game, imported.game)
    expect(imported.game.board[5][5]).toBe(last.move.pieceId)
  })

  it('round-trips Crazyhouse pocket drops', () => {
    let game = createInitialState(crazyhouse())
    game = play(game, [4, 6], [4, 4])
    game = play(game, [3, 1], [3, 3])
    game = play(game, [4, 4], [3, 3])
    game = play(game, [4, 1], [4, 2])
    game = playDrop(game, 'Pawn', [4, 4])

    expect(game.moveHistory.at(-1)?.move.drop).toBeDefined()
    const document = buildGcnDocument(game)
    expect(document.moves.at(-1)?.drop?.typeId).toBe(game.moveHistory.at(-1)?.move.drop?.typeId)
    const imported = mustImport(encodeGcn(document))
    expectSameGame(game, imported.game)
    expect(imported.game.hands).toEqual(game.hands)
  })

  it('round-trips an explicit promotion choice', () => {
    const variant = classicChess()
    const king = pieceId(variant, 'King')
    const pawn = pieceId(variant, 'Pawn')
    const rook = pieceId(variant, 'Rook')
    variant.setup = [
      { typeId: king, team: 'white', x: 4, y: 7 },
      { typeId: king, team: 'black', x: 7, y: 0 },
      { typeId: pawn, team: 'white', x: 0, y: 1 },
    ]
    const game = play(createInitialState(variant), [0, 1], [0, 0], { promotionTypeId: rook })
    expect(game.moveHistory.at(-1)?.move.promotionTypeId).toBe(rook)

    const document = buildGcnDocument(game)
    expect(document.moves[0].promotionTypeId).toBe(rook)
    expect(document.moves[0].trace?.events.some((event) => event.kind === 'promotion' && event.promotionTypeId === rook)).toBe(true)
    const imported = mustImport(encodeGcn(document))
    expectSameGame(game, imported.game)
    expect(imported.game.pieces[game.board[0][0]!]?.typeId).toBe(rook)
  })

  it('treats a dice roll as authoritative move input', () => {
    const variant = classicChess()
    const king = pieceId(variant, 'King')
    const knight = pieceId(variant, 'Knight')
    const piece = variant.pieceTypes.find((candidate) => candidate.id === knight)!
    piece.flags.dice = true
    piece.move = [
      ...piece.move,
      { id: 'dice-forward', kind: 'leaper', vectors: [{ x: 0, y: -1 }], maxRange: 0 },
    ]
    variant.setup = [
      { typeId: king, team: 'white', x: 4, y: 7 },
      { typeId: king, team: 'black', x: 4, y: 0 },
      { typeId: knight, team: 'white', x: 4, y: 4 },
    ]
    const game = play(createInitialState(variant), [4, 4], [4, 3], { roll: 2 })
    expect(game.moveHistory.at(-1)?.move.roll).toBe(2)

    const document = buildGcnDocument(game)
    expect(document.moves[0].roll).toBe(2)
    const imported = mustImport(encodeGcn(document))
    expectSameGame(game, imported.game)

    document.moves[0].roll = 1
    const rejected = fromGcn(encodeGcn(document))
    expect(expectFailure(rejected)).toContain('illegal move at ply 0')
  })

  it('round-trips a Boss Fight pass without sentinel coordinates', () => {
    const variant = bossFight()
    variant.pieceTypes.find((piece) => piece.name === 'Boss')!.lives = 3
    const king = pieceId(variant, 'King')
    const knight = pieceId(variant, 'Knight')
    const pawn = pieceId(variant, 'Pawn')
    const boss = pieceId(variant, 'Boss')
    variant.setup = [
      { typeId: king, team: 'white', x: 0, y: 7 },
      { typeId: knight, team: 'white', x: 3, y: 2 },
      { typeId: pawn, team: 'white', x: 0, y: 6 },
      { typeId: boss, team: 'black', x: 4, y: 0 },
    ]
    variant.board.tiles = variant.board.tiles.map((row, y) => row.map((tile, x) =>
      [[4, 0], [0, 7], [0, 6], [0, 5]].some(([tx, ty]) => tx === x && ty === y) ? tile : { terrain: 'wall' as const },
    ))
    const hit = play(createInitialState(variant), [3, 2], [4, 0])
    const pass = staggerPass(hit)!
    const game = rollRandomPieces(applyMove(hit, pass, { san: true }), pass.pieceId)
    expect(game.moveHistory.at(-1)?.move.pass).toBe(true)

    const document = buildGcnDocument(game)
    expect(document.moves[1].pass).toBe(true)
    expect(document.moves[1].from).toBeUndefined()
    expect(document.moves[1].to).toBeUndefined()
    expect(document.moves[1].finalTo).toBeUndefined()
    const imported = mustImport(encodeGcn(document))
    expectSameGame(game, imported.game)
    expect(imported.game.moveHistory[1].move.pass).toBe(true)
  })

  it('records metadata, clocks, UTC timestamps, and notes', () => {
    const game = play(createInitialState(classicChess()), [4, 6], [4, 4])
    const playedAt = '2026-11-29T17:42:31.482Z'
    const document = buildGcnDocument(game, {
      meta: {
        event: 'Clocked friendly',
        players: [
          { team: 'white', name: 'Chris' },
          { team: 'black', name: 'Alex' },
        ],
        startedAt: '2026-11-29T17:41:20.184Z',
        source: 'goonchess',
      },
      clock: { initialMs: 300000, incrementMs: 2000, delayMs: 0 },
      moveClocks: [{ elapsedMs: 4210, remainingMs: 297790, playedAt }],
      notes: [{ author: 'Chris', text: 'A clock test' }, { text: 'Anonymous game note' }],
      moveNotes: [[{ author: 'Alex', text: 'The centre is yours' }]],
    })

    expect(document.meta).toMatchObject({
      event: 'Clocked friendly',
      startedAt: '2026-11-29T17:41:20.184Z',
      source: 'goonchess',
    })
    expect(document.meta?.players.map((player) => [player.team, player.name])).toEqual([
      ['white', 'Chris'],
      ['black', 'Alex'],
    ])
    expect(document.start?.clock).toMatchObject({ initialMs: 300000n, incrementMs: 2000n, delayMs: 0n })
    expect(document.moves[0].clock).toMatchObject({ elapsedMs: 4210n, remainingMs: 297790n, playedAt })
    expect(document.notes.map((note) => note.text)).toEqual(['A clock test', 'Anonymous game note'])
    expect(document.notes[1].author).toBeUndefined()
    expect(document.moves[0].notes[0]).toMatchObject({ author: 'Alex', text: 'The centre is yours' })

    const imported = mustImport(encodeGcnJson(document, true))
    expect(imported.document.meta?.event).toBe('Clocked friendly')
    expect(imported.document.moves[0].clock?.playedAt).toBe(playedAt)
  })

  it('replays mainline, branch, and nested fork lines', () => {
    let mainline = createInitialState(classicChess())
    mainline = play(mainline, [4, 6], [4, 4]) // e4
    mainline = play(mainline, [4, 1], [4, 3]) // e5

    let branch = createInitialState(classicChess())
    branch = play(branch, [4, 6], [4, 4])
    branch = play(branch, [2, 1], [2, 3]) // c5

    let nested = createInitialState(classicChess())
    nested = play(nested, [4, 6], [4, 4])
    nested = play(nested, [2, 1], [2, 3])
    nested = play(nested, [6, 7], [5, 5]) // Nf3

    const document = buildGcnDocument(mainline)
    const branchDocument = buildGcnDocument(branch)
    const nestedDocument = buildGcnDocument(nested)
    document.forks.push(
      create(ForkSchema, { id: 1, parent: 0, afterIndex: 0 }),
      create(ForkSchema, { id: 2, parent: 1, afterIndex: 1 }),
    )
    branchDocument.moves[1].fork = 1
    nestedDocument.moves[2].fork = 2
    document.moves.push(branchDocument.moves[1], nestedDocument.moves[2])

    const encoded = encodeGcn(document)
    const main = mustImport(encoded, { fork: 0 })
    expect(main.game.moveHistory.map((record) => record.san)).toEqual(['e4', 'e5'])
    const sideline = mustImport(encoded, { fork: 1 })
    expect(sideline.game.moveHistory.map((record) => record.san)).toEqual(['e4', 'c5'])
    const deep = mustImport(encoded, { fork: 2 })
    expect(deep.game.moveHistory.map((record) => record.san)).toEqual(['e4', 'c5', 'Nf3'])
  })

  it('rejects broken fork tables and noncontinuous indexes', () => {
    const base = play(createInitialState(classicChess()), [4, 6], [4, 4])

    const unknown = buildGcnDocument(base)
    unknown.moves[0].fork = 1
    expect(expectFailure(fromGcn(encodeGcn(unknown)))).toContain('unknown fork 1')

    const missingParent = buildGcnDocument(base)
    missingParent.forks.push(create(ForkSchema, { id: 1, parent: 99, afterIndex: 0 }))
    expect(expectFailure(fromGcn(encodeGcn(missingParent)))).toContain('missing parent fork')

    const cyclic = buildGcnDocument(base)
    cyclic.forks.push(
      create(ForkSchema, { id: 1, parent: 2, afterIndex: 0 }),
      create(ForkSchema, { id: 2, parent: 1, afterIndex: 0 }),
    )
    expect(expectFailure(fromGcn(encodeGcn(cyclic)))).toContain('cycle')

    const duplicate = buildGcnDocument(base)
    duplicate.moves.push(duplicate.moves[0])
    expect(expectFailure(fromGcn(encodeGcn(duplicate)))).toContain('duplicate move')
  })

  it('applies declared resign and timeout endings to an unfinished replay', () => {
    const game = play(createInitialState(classicChess()), [4, 6], [4, 4])
    for (const status of ['resign', 'timeout'] as const) {
      const document = buildGcnDocument(game)
      document.ending = create(EndingSchema, { winner: 'black', status })
      const imported = mustImport(encodeGcn(document))
      expect(imported.game.winner).toBe('black')
      expect(imported.game.status).toBe(status)
    }
  })

  it('rejects endings inconsistent with the board', () => {
    const mateDocument = buildGcnDocument(foolsMate())
    mateDocument.ending!.winner = 'white'
    expect(expectFailure(fromGcn(encodeGcn(mateDocument)))).toContain('ending disagrees')

    const active = play(createInitialState(classicChess()), [4, 6], [4, 4])
    const activeDocument = buildGcnDocument(active)
    activeDocument.ending = create(EndingSchema, { winner: 'black', status: 'checkmate' })
    expect(expectFailure(fromGcn(encodeGcn(activeDocument)))).toContain('unfinished replayed game')
  })

  it('pinpoints trace divergence strictly and warns leniently', () => {
    let game = createInitialState(turnChess(42))
    game = play(game, [6, 7], [5, 5])
    game = playFirstLegal(game)
    const strictDocument = buildGcnDocument(game)
    strictDocument.moves[1].trace!.randomSeedAfter = (strictDocument.moves[1].trace!.randomSeedAfter! + 1) >>> 0

    const strict = fromGcn(encodeGcn(strictDocument), { strictTrace: true })
    expect(expectFailure(strict)).toContain('trace divergence at ply 1')

    const lenient = mustImport(encodeGcn(strictDocument), { strictTrace: false })
    expect(lenient.warnings.some((warning) => warning.includes('trace divergence at ply 1'))).toBe(true)
    expectSameGame(game, lenient.game)
  })

  it('keeps ordinary games on variant-setup even when an ordinary start state is passed', () => {
    const game = foolsMate()
    const document = buildGcnDocument(game, { startState: createInitialState(game.variant) })
    expect(document.start?.kind).toBe('variant-setup')
    expect(document.start?.position).toBeUndefined()
    expectSameGame(game, mustImport(encodeGcn(document)).game)
  })

  it('rejects a start state that does not replay to the exported position', () => {
    const start = createInitialState(classicChess())
    const game = createInitialState(classicChess())
    game.turn = game.variant.teams[1].id
    expect(gameDescendsFrom(start, game)).toBe(false)
    expect(() => buildGcnDocument(game, { startState: start })).toThrow('does not replay')
  })

  it('round-trips a custom midgame start with zero and nonzero exported suffixes', () => {
    const start = play(createInitialState(classicChess()), [4, 6], [4, 4])
    const zeroDocument = buildGcnDocument(start, { startState: start })
    expect(zeroDocument.start?.kind).toBe('position')
    expect(zeroDocument.start?.position?.pieces.length).toBeGreaterThan(0)
    expect(zeroDocument.moves).toHaveLength(0)
    const zero = mustImport(encodeGcn(zeroDocument))
    expect(positionKey(zero.game)).toBe(positionKey(positionAsStart(start)))
    expect(zero.game.moveHistory).toHaveLength(0)
    expect(zero.game.plyOffset).toBe(start.moveHistory.length)

    const target = play(play(start, [4, 1], [4, 3]), [2, 6], [2, 4])
    const document = buildGcnDocument(target, { startState: start })
    expect(document.moves).toHaveLength(2)
    const imported = mustImport(encodeGcn(document))
    expect(positionKey(imported.game)).toBe(positionKey(target))
    expect(imported.game.moveHistory.map((record) => record.san)).toEqual(target.moveHistory.slice(1).map((record) => record.san))
    expect(imported.game.positionCounts?.[imported.game.startKey ?? '']).toBeGreaterThanOrEqual(1)
  })

  it('round-trips custom Random Chess positions with runtime piece types', () => {
    let game = createInitialState(randomChess(987654321))
    game = play(game, [6, 7], [5, 5])
    const runtimeIds = Object.keys(game.pieceTypes).filter((id) => id.startsWith('r|'))
    expect(runtimeIds.length).toBeGreaterThan(20)
    expect(Object.keys(game.pieceTypes).length).toBeGreaterThan(32)
    expect(runtimeIds.some((id) => id.includes('|') && id.includes(','))).toBe(true)

    const document = buildGcnDocument(game, { startState: game })
    expect(document.start?.kind).toBe('position')
    expect(document.start?.position?.pieces.map((piece) => piece.id)).toEqual(Object.keys(game.pieces))
    expect(document.start?.position?.extraPieceTypes).toHaveLength(runtimeIds.length)
    const imported = mustImport(encodeGcn(document))
    expect(positionKey(imported.game)).toBe(positionKey(positionAsStart(game)))
    expect(imported.game.randomSeed).toBe(game.randomSeed)
    expect(Object.keys(imported.game.pieces)).toEqual(Object.keys(game.pieces))
    for (const id of runtimeIds) {
      expect(imported.game.pieceTypes[id]).toBeDefined()
    }
    for (const [id, piece] of Object.entries(game.pieces)) {
      expect(imported.game.pieces[id]?.typeId).toBe(piece.typeId)
    }

    const target = playFirstLegal(playFirstLegal(game))
    const continuation = buildGcnDocument(target, { startState: game })
    expect(continuation.moves).toHaveLength(2)
    const replayed = mustImport(encodeGcn(continuation))
    expect(Object.keys(replayed.game.pieces)).toEqual(Object.keys(target.pieces))
    expect(replayed.game.randomSeed).toBe(target.randomSeed)
    expect(positionKey(replayed.game)).toBe(positionKey(target))
  })

  it('round-trips a custom start after random-piece promotion', () => {
    const variant = classicChess()
    const king = pieceId(variant, 'King')
    const pawn = pieceId(variant, 'Pawn')
    const rook = pieceId(variant, 'Rook')
    variant.pieceTypes.find((piece) => piece.id === pawn)!.flags.random = true
    variant.setup = [
      { typeId: king, team: 'white', x: 4, y: 7 },
      { typeId: king, team: 'black', x: 7, y: 0 },
      { typeId: pawn, team: 'white', x: 0, y: 1 },
    ]
    const game = play(createInitialState(variant), [0, 1], [0, 0], { promotionTypeId: rook })
    const movedId = game.moveHistory.at(-1)!.move.pieceId
    const runtimeTypeId = `r|${movedId}`
    expect(game.pieces[movedId]?.typeId).toBe(runtimeTypeId)
    expect(game.pieceTypes[runtimeTypeId]?.flags.random).toBe(true)

    const document = buildGcnDocument(game, { startState: game })
    expect(document.start?.position?.extraPieceTypes.some((piece) => piece.id === runtimeTypeId)).toBe(true)
    const imported = mustImport(encodeGcn(document))
    expect(imported.game.pieces[movedId]?.typeId).toBe(runtimeTypeId)
    expect(imported.game.pieceTypes[runtimeTypeId]?.name).toBe(game.pieceTypes[runtimeTypeId]?.name)
  })

  it('round-trips piece instance state, hands, scores, checks, captures, and dynamic types', () => {
    const base = createInitialState(crazyhouse())
    const id = base.board.flat().find((piece): piece is string => !!piece)!
    const inst = base.pieces[id]
    const extraType = { ...base.variant.pieceTypes[0], id: 'extra-test-type', name: 'Extra Test Type' }
    const custom: GameState = {
      ...base,
      pieces: {
        ...base.pieces,
        [id]: {
          ...inst,
          hasMoved: true,
          orientation: 3,
          lives: 2,
          staggered: true,
          staggerRecovered: true,
          promotedFrom: inst.typeId,
        },
      },
      pieceTypes: { ...base.pieceTypes, [extraType.id]: extraType },
      captured: [{ team: base.variant.teams[1].id, typeId: base.variant.pieceTypes[0].id, by: base.variant.teams[0].id }],
      scores: { ...base.scores, [base.variant.teams[0].id]: 7 },
      checks: { [base.variant.teams[0].id]: 1, [base.variant.teams[1].id]: 2 },
      hands: {
        ...base.hands,
        [base.variant.teams[0].id]: { [base.variant.pieceTypes[0].id]: 2 },
      },
    }
    const document = buildGcnDocument(custom, { startState: custom })
    expect(document.start?.kind).toBe('position')
    expect(document.start?.position?.extraPieceTypes.some((piece) => piece.id === extraType.id)).toBe(true)
    const imported = mustImport(encodeGcn(document))
    expect(imported.game.pieces[id]).toMatchObject({
      hasMoved: true,
      orientation: 3,
      lives: 2,
      staggered: true,
      staggerRecovered: true,
      promotedFrom: inst.typeId,
    })
    expect(imported.game.captured).toEqual(custom.captured)
    expect(imported.game.scores).toEqual(custom.scores)
    expect(imported.game.checks).toEqual(custom.checks)
    expect(imported.game.hands?.[base.variant.teams[0].id]?.[base.variant.pieceTypes[0].id]).toBe(2)
    expect(imported.game.pieceTypes[extraType.id]?.name).toBe(extraType.name)
  })

  it('preserves en-passant context in a custom starting position', () => {
    let game = createInitialState(classicChess())
    game = play(game, [0, 6], [0, 4])
    game = play(game, [7, 1], [7, 3])
    game = play(game, [0, 4], [0, 3])
    game = play(game, [1, 1], [1, 3])
    const document = buildGcnDocument(game, { startState: game })
    expect(document.start?.kind).toBe('position')
    expect(document.start?.position?.priorMove).toBeDefined()
    const imported = mustImport(encodeGcn(document))
    const enPassant = getLegalMoves(imported.game, 0, 3).find((move) => move.finalTo.x === 1 && move.finalTo.y === 2)
    expect(enPassant?.capturedAt).toEqual({ x: 1, y: 3 })
  })

  it('round-trips prior moves whose piece is no longer on the board', () => {
    const passing = createInitialState(classicChess())
    passing.priorMove = {
      pass: true,
      pieceId: 'stagger-pass',
      from: { ...PASS_SQUARE },
      to: { ...PASS_SQUARE },
      finalTo: { ...PASS_SQUARE },
      effects: [],
    }
    const passDocument = buildGcnDocument(passing, { startState: passing })
    expect(passDocument.start?.position?.priorMove?.pass).toBe(true)
    expect(mustImport(encodeGcn(passDocument)).game.priorMove?.pass).toBe(true)

    let exploding = createInitialState(atomic())
    exploding = play(exploding, [4, 6], [4, 4])
    exploding = play(exploding, [3, 1], [3, 3])
    exploding = play(exploding, [4, 4], [3, 3])
    const capture = exploding.moveHistory.at(-1)?.move
    expect(capture).toBeDefined()
    expect(exploding.pieces[capture!.pieceId]).toBeUndefined()
    const document = buildGcnDocument(exploding, { startState: exploding })
    const imported = mustImport(encodeGcn(document))
    expect(positionKey(imported.game)).toBe(positionKey(positionAsStart(exploding)))
  })

  it('rejects unknown effect kinds in variant and extra piece types', () => {
    const game = play(createInitialState(classicChess()), [4, 6], [4, 4])
    const ordinary = buildGcnDocument(game)
    ordinary.variant?.pieceTypes[0].effects.push(create(EffectSchema, { kind: 'wormhole' }))
    expect(expectFailure(fromGcn(encodeGcn(ordinary)))).toContain('unknown effect')

    const custom = createInitialState(classicChess())
    const extraType = { ...custom.variant.pieceTypes[0], id: 'extra-effect-test', name: 'Extra Effect Test' }
    custom.pieceTypes = { ...custom.pieceTypes, [extraType.id]: extraType }
    const document = buildGcnDocument(custom, { startState: custom })
    const extra = document.start?.position?.extraPieceTypes.find((piece) => piece.id === extraType.id)
    expect(extra).toBeDefined()
    extra!.effects.push(create(EffectSchema, { kind: 'wormhole' }))
    const result = fromGcn(encodeGcn(document))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('unknown effect')
  })

  it('rejects malicious hand keys and invalid dynamic piece types without polluting prototypes', () => {
    const start = positionAsStart(createInitialState(crazyhouse()))
    const typeId = start.variant.pieceTypes[0].id
    const malicious = buildGcnDocument(start, { startState: start })
    malicious.start?.position?.hands.push(create(TeamHandSchema, {
      team: '__proto__',
      pieces: { [typeId]: 1 },
    }))
    const rejected = fromGcn(encodeGcn(malicious))
    expect(rejected.ok).toBe(false)
    expect((Object.prototype as Record<string, unknown>)[typeId]).toBeUndefined()

    const custom = createInitialState(crazyhouse())
    const extraType = { ...custom.variant.pieceTypes[0], id: 'extra-invalid-test', name: 'Invalid Extra' }
    custom.pieceTypes = { ...custom.pieceTypes, [extraType.id]: extraType }
    const invalid = buildGcnDocument(custom, { startState: custom })
    const extra = invalid.start?.position?.extraPieceTypes.find((piece) => piece.id === extraType.id)
    expect(extra).toBeDefined()
    extra!.move[0]!.kind = 'not-a-kind'
    const invalidResult = fromGcn(encodeGcn(invalid))
    expect(invalidResult.ok).toBe(false)
    if (!invalidResult.ok) expect(invalidResult.error).toContain('invalid piece types')
  })

  it('rejects invalid prefixes, versions, corrupt payloads, and illegal moves', () => {
    expect(decodeGcn('gcn1.AAAA')).toMatchObject({ ok: false })
    expect(decodeGcn('gcn0.!!!')).toMatchObject({ ok: false })
    expect(decodeGcn(new Uint8Array([255, 255, 255]))).toMatchObject({ ok: false })
    expect(decodeGcn('not a game')).toMatchObject({ ok: false })

    const game = play(createInitialState(classicChess()), [4, 6], [4, 4])
    const wrongVersion = buildGcnDocument(game)
    wrongVersion.version = 1
    expect(decodeGcn(encodeGcn(wrongVersion))).toMatchObject({ ok: false })

    const illegal = buildGcnDocument(game)
    illegal.moves[0].to!.y = 3
    illegal.moves[0].finalTo!.y = 3
    expect(expectFailure(fromGcn(encodeGcn(illegal)))).toContain('illegal move at ply 0')
  })
})
