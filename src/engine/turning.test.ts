import { describe, expect, it } from 'vitest'
import {
  applyMove,
  cloneState,
  createInitialState,
  getLegalMoves,
  hasAnyLegalMove,
  isInCheck,
  legalMovesForTeam,
  legalOptionsForTeam,
} from './rules'
import { turnChess } from './templates'
import type { GameState } from './types'
import { positionKey } from './repetition'
import { nextSeed } from './rand'
import { replayMoves } from '@/lib/replay'

type State = ReturnType<typeof createInitialState>

function fixedTurnChess(seed: number) {
  const variant = turnChess(seed)
  const ids = new Map<string, string>()
  for (const type of variant.pieceTypes) ids.set(type.id, type.name.toLowerCase())
  for (const type of variant.pieceTypes) type.id = ids.get(type.id)!
  for (const setup of variant.setup) setup.typeId = ids.get(setup.typeId) ?? setup.typeId
  return variant
}

function bare(seed = 123): State {
  const game = createInitialState(fixedTurnChess(seed))
  for (const row of game.board) row.fill(null)
  game.pieces = {}
  return game
}

function place(game: GameState, name: string, team: string, x: number, y: number, orientation = 0): string {
  const type = game.variant.pieceTypes.find((piece) => piece.name === name)!
  const id = `${type.id}|${team}|${x},${y}`
  game.pieces[id] = { id, typeId: type.id, team, hasMoved: false, orientation }
  game.board[y][x] = id
  return id
}

function targets(game: GameState, x: number, y: number): string[] {
  return getLegalMoves(game, x, y).map((move) => `${move.finalTo.x},${move.finalTo.y}`)
}


function reducedRxd8(seed = 1) {
  const game = bare(seed)
  place(game, 'King', 'white', 7, 7)
  place(game, 'Queen', 'white', 4, 0)
  const rookId = place(game, 'Rook', 'white', 3, 4)
  place(game, 'King', 'black', 2, 0)
  place(game, 'Rook', 'black', 3, 0)
  place(game, 'Queen', 'black', 1, 6)
  place(game, 'Pawn', 'black', 1, 1)
  place(game, 'Pawn', 'black', 2, 1)
  game.turn = 'white'
  const capture = getLegalMoves(game, 3, 4).find(
    (move) => move.finalTo.x === 3 && move.finalTo.y === 0,
  )
  expect(capture).toBeTruthy()
  return { game, capture: capture!, rookId }
}

function firstMove(game: State) {
  const move = legalMovesForTeam(game, game.turn)[0]
  expect(move).toBeTruthy()
  return applyMove(game, move)
}

describe('turn chess', () => {
  it('starts as ordinary chess', () => {
    const game = createInitialState(turnChess(1))
    expect(legalMovesForTeam(game, game.turn)).toHaveLength(20)
  })

  it('randomly turns the moved piece one eighth left, right, or not at all', () => {
    const seen = new Set<number>()
    for (let seed = 1; seed <= 30; seed++) {
      const game = createInitialState(turnChess(seed))
      const move = getLegalMoves(game, 4, 6).find((candidate) => candidate.finalTo.x === 4 && candidate.finalTo.y === 4)
      expect(move).toBeTruthy()
      const next = applyMove(game, move!)
      const orientation = next.pieces[move!.pieceId].orientation ?? 0
      expect(orientation === 0 || orientation === 1 || orientation === 7).toBe(true)
      expect(next.randomSeed).not.toBe(game.randomSeed)
      seen.add(orientation!)
    }
    expect(seen).toEqual(new Set([0, 1, 7]))
  })

  it('turns every surviving piece independently after a move, moved or not', () => {
    let sawMixed = false
    let sawUntouchedTurned = false
    for (let seed = 1; seed <= 30; seed++) {
      const game = createInitialState(turnChess(seed))
      const move = getLegalMoves(game, 4, 6).find((candidate) => candidate.finalTo.x === 4 && candidate.finalTo.y === 4)
      expect(move).toBeTruthy()
      const next = applyMove(game, move!)
      const orientations = Object.values(next.pieces).map((piece) => piece.orientation ?? 0)
      expect(orientations).toHaveLength(32)
      expect(orientations.every((orientation) => orientation === 0 || orientation === 1 || orientation === 7)).toBe(true)
      if (new Set(orientations).size > 1) sawMixed = true
      // Pieces neither player has touched are part of the lottery too.
      const untouched = Object.entries(next.pieces).filter(([id]) => id !== move!.pieceId)
      if (untouched.some(([, piece]) => (piece.orientation ?? 0) !== 0)) sawUntouchedTurned = true
    }
    expect(sawMixed).toBe(true)
    expect(sawUntouchedTurned).toBe(true)
  })

  it('double-steps two squares in whatever direction the pawn is facing', () => {
    const expected: Record<number, string> = {
      0: '4,2',
      1: '6,2',
      2: '6,4',
      3: '6,6',
      4: '4,6',
      5: '2,6',
      6: '2,4',
      7: '2,2',
    }
    for (let orientation = 0; orientation < 8; orientation++) {
      const game = bare()
      place(game, 'King', 'white', 7, 0)
      place(game, 'King', 'black', 0, 7)
      place(game, 'Pawn', 'white', 4, 4, orientation)
      expect(targets(game, 4, 4)).toContain(expected[orientation])
    }
  })

  it('dashes straight past whatever stands in the way of the charge', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Pawn', 'white', 4, 4, 1)
    // A friend sitting on the in-between diagonal square cannot stop the dash.
    place(game, 'Knight', 'white', 5, 3)
    const moves = targets(game, 4, 4)
    expect(moves).not.toContain('5,3')
    expect(moves).toContain('6,2')
  })

  it('keeps the honest slide for a pawn that still faces forward', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Pawn', 'white', 4, 4, 0)
    // As in chess: a piece directly in front means no two-square step.
    place(game, 'Knight', 'white', 4, 3)
    expect(targets(game, 4, 4)).not.toContain('4,2')
  })

  it('never lets a turned rook slide through pieces', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Rook', 'white', 4, 4, 1)
    // The dash belongs to first-move charges only: the rook's diagonal slide
    // still stops at the first piece it meets.
    place(game, 'Knight', 'white', 5, 3)
    expect(targets(game, 4, 4)).not.toContain('6,2')
  })

  it('stops the dash at the landing square like any quiet move', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Pawn', 'white', 4, 4, 1)
    // The in-between square is free, but a friend on the landing square
    // means there is no charge at all — the dash is not a capture.
    place(game, 'Knight', 'white', 6, 2)
    expect(targets(game, 4, 4)).not.toContain('6,2')
    expect(targets(game, 4, 4)).toContain('5,3')
  })

  it('turns a rook’s orthogonal slide into a diagonal slide', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Rook', 'white', 4, 4, 1)

    const moves = targets(game, 4, 4)
    expect(moves).toContain('5,3')
    expect(moves).toContain('5,5')
    expect(moves).toContain('3,3')
    expect(moves).toContain('3,5')
    expect(moves).not.toContain('5,4')
    expect(moves).not.toContain('4,5')
  })

  it('turns a bishop’s diagonal slide into an orthogonal slide', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Bishop', 'white', 4, 4, 1)

    const moves = targets(game, 4, 4)
    expect(moves).toContain('5,4')
    expect(moves).toContain('4,5')
    expect(moves).toContain('3,4')
    expect(moves).toContain('4,3')
    expect(moves).not.toContain('5,5')
    expect(moves).not.toContain('3,3')
  })

  it('turns a pawn’s quiet step diagonally', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Pawn', 'white', 4, 4, 1)

    const moves = targets(game, 4, 4)
    expect(moves).toContain('5,3')
    expect(moves).not.toContain('4,3')
  })

  it('turns a black pawn in board coordinates after mirroring its forward direction', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Pawn', 'black', 4, 4, 1)

    const moves = targets(game, 4, 4)
    expect(moves).toContain('3,5')
    expect(moves).not.toContain('4,5')
  })

  it('walks a turned horse two square steps diagonally', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Knight', 'white', 3, 3, 1)

    const moves = targets(game, 3, 3)
    expect(moves).toContain('5,5')
    expect(moves).toContain('5,1')
    expect(moves).toContain('1,5')
    expect(moves).toContain('1,1')
    expect(moves).toHaveLength(4)
    expect(moves).not.toContain('4,5')
    expect(moves).not.toContain('5,4')
  })

  it('keeps a horse a horse after a quarter turn', () => {
    const game = bare()
    place(game, 'King', 'white', 7, 0)
    place(game, 'King', 'black', 0, 7)
    place(game, 'Knight', 'white', 3, 3, 2)

    const moves = targets(game, 3, 3)
    expect(moves).toContain('4,5')
    expect(moves).toContain('5,4')
    expect(moves).not.toContain('5,5')
  })

  it('does not let a future turn forbid black moves after the reduced Rxd8 position', () => {
    // The legacy PGN does not carry orientations, so this is the reduced final
    // position rather than a replay of the reported game.
    const { game, capture, rookId } = reducedRxd8()
    const next = applyMove(game, capture)

    expect(next.pieces[rookId]?.orientation ?? 0).toBe(7)
    expect(isInCheck(next, 'black')).toBe(false)
    expect(next.status).toBe('active')
    expect(hasAnyLegalMove(next, 'black')).toBe(true)

    const queenMove = getLegalMoves(next, 1, 6).find(
      (move) => move.finalTo.x === 1 && move.finalTo.y === 7,
    )
    expect(queenMove).toBeTruthy()

    const after = applyMove(next, queenMove!)
    expect((after.pieces[rookId]?.orientation ?? 0) % 2).toBe(0)
    expect(isInCheck(after, 'black')).toBe(true)
  })

  it('makes team move generation agree with the per-piece oracle after Rxd8', () => {
    const { game, capture } = reducedRxd8()
    const next = applyMove(game, capture)
    const key = (move: { pieceId: string; finalTo: { x: number; y: number }; capturedId?: string }) =>
      `${move.pieceId}|${move.finalTo.x},${move.finalTo.y}|${move.capturedId ?? ''}`
    const slow: string[] = []
    for (let y = 0; y < next.board.length; y++) {
      for (let x = 0; x < next.board[y].length; x++) {
        const id = next.board[y][x]
        if (!id || next.pieces[id]?.team !== 'black') continue
        slow.push(...getLegalMoves(next, x, y).map(key))
      }
    }
    expect(legalMovesForTeam(next, 'black').map(key).sort()).toEqual(slow.sort())
  })

  it('turns the pieces exactly once for an accepted move', () => {
    const { game, capture } = reducedRxd8()
    const survivors = new Set(Object.keys(game.pieces))
    survivors.delete(capture.capturedId!)
    let seed = (game.randomSeed ?? game.variant.randomSeed ?? 1) >>> 0
    for (const _ of [...survivors].sort()) seed = nextSeed(seed)

    const next = applyMove(game, capture)
    expect(next.randomSeed).toBe(seed)
    expect(Object.keys(next.pieces).sort()).toEqual([...survivors].sort())

    const generated = legalOptionsForTeam(game, 'white').find(
      (option) => option.move.pieceId === capture.pieceId && option.move.finalTo.x === capture.finalTo.x && option.move.finalTo.y === capture.finalTo.y,
    )
    expect(generated?.next.randomSeed).toBe(next.randomSeed)
    for (const id of Object.keys(next.pieces)) {
      expect(generated?.next.pieces[id]?.orientation ?? 0).toBe(next.pieces[id].orientation ?? 0)
    }
  })

  it('judges a noCheck move before the turn that would move the rook away', () => {
    const game = bare(2)
    game.variant.rules = [...(game.variant.rules ?? []), 'noCheck']
    place(game, 'King', 'white', 7, 7)
    place(game, 'King', 'black', 0, 0)
    const rookId = place(game, 'Rook', 'black', 1, 6)
    game.turn = 'black'

    expect(targets(game, 1, 6)).not.toContain('7,6')

    game.variant.rules = game.variant.rules.filter((rule) => rule !== 'noCheck')
    const checking = getLegalMoves(game, 1, 6).find(
      (move) => move.finalTo.x === 7 && move.finalTo.y === 6,
    )
    expect(checking).toBeTruthy()
    const next = applyMove(game, checking!)
    expect((next.pieces[rookId]?.orientation ?? 0) % 2).toBe(1)
    expect(isInCheck(next, 'white')).toBe(false)
  })

  it('replays the same random turns from the game seed', () => {
    let game = createInitialState(turnChess(123))
    game = firstMove(game)
    game = firstMove(game)
    game = firstMove(game)

    const replayed = replayMoves(game.variant, game.moveHistory)
    expect(replayed.randomSeed).toBe(game.randomSeed)
    expect(positionKey(replayed)).toBe(positionKey(game))
    for (const id of Object.keys(game.pieces)) {
      expect(replayed.pieces[id]?.orientation ?? 0).toBe(game.pieces[id].orientation ?? 0)
    }
  })

  it('treats different piece orientations as different positions', () => {
    const game = createInitialState(turnChess(123))
    const copy = cloneState(game)
    const id = game.board[6][4]!
    copy.pieces[id] = { ...copy.pieces[id], orientation: 1 }
    expect(positionKey(copy)).not.toBe(positionKey(game))
  })
})
