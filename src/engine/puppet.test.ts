import { describe, expect, it } from 'vitest'
import { applyMove, controlledTeamId, createInitialState, getLegalMoves } from './rules'
import { resolveMove } from '../lib/replay'
import { puppetChess } from './templates'
import { searchBestMove } from './ai/search'
import type { GameState } from './types'

function moveFrom(state: GameState, fx: number, fy: number, tx: number, ty: number) {
  const move = getLegalMoves(state, fx, fy).find((m) => m.finalTo.x === tx && m.finalTo.y === ty)
  expect(move, `no legal move ${fx},${fy} -> ${tx},${ty}`).toBeTruthy()
  return move!
}

describe('puppet chess', () => {
  it('crosses the hands: each actor controls the opposing army', () => {
    const game = createInitialState(puppetChess())
    expect(controlledTeamId(game.variant, 'white')).toBe('black')
    expect(controlledTeamId(game.variant, 'black')).toBe('white')
    // White's opening move is made with a black pawn.
    const pawn = moveFrom(game, 4, 1, 4, 3)
    const next = applyMove(game, pawn)
    expect(next.turn).toBe('black')
    expect(next.pieces[pawn.pieceId].team).toBe('black')
  })

  it('lets the bot move only the army the acting side controls', () => {
    const game = createInitialState(puppetChess())
    const result = searchBestMove(game, { team: 'white', level: 'casual', seed: 1, analyze: true })
    expect(result.move).toBeTruthy()
    expect(game.pieces[result.move!.pieceId]?.team).toBe('black')
  })

  it('keeps pieces working for their own color and credits that color with mate', () => {
    let game = createInitialState(puppetChess())
    // In ordinary chess this is fool's mate. Here the actors are crossed:
    // White moves Black's pieces, while Black moves White's.
    for (const step of [
      [4, 1, 4, 3], // Black e7-e5, chosen by White
      [5, 6, 5, 5], // White f2-f3, chosen by Black
      [0, 1, 0, 2], // Black a7-a6, chosen by White
      [6, 6, 6, 4], // White g2-g4, chosen by Black
      [3, 0, 7, 4], // Black Qd8-h4 mate, chosen by White
    ] as const) {
      game = applyMove(game, moveFrom(game, step[0], step[1], step[2], step[3]))
    }
    expect(game.status).toBe('checkmate')
    // Black's queen delivered mate, so Black wins even though White chose the move.
    expect(game.winner).toBe('black')
  })

  it('accepts a controlled enemy piece and rejects the actor’s own piece', () => {
    const game = createInitialState(puppetChess())
    expect(resolveMove(game, {
      from: { x: 4, y: 1 },
      to: { x: 4, y: 3 },
      finalTo: { x: 4, y: 3 },
    })).toHaveProperty('move')
    expect(resolveMove(game, {
      from: { x: 4, y: 6 },
      to: { x: 4, y: 4 },
      finalTo: { x: 4, y: 4 },
    })).toEqual({ error: 'illegal_move' })
  })

  it('credits royal capture to the army the capturing piece belongs to', () => {
    const variant = puppetChess()
    const king = variant.pieceTypes.find((p) => p.name === 'King')!
    const rook = variant.pieceTypes.find((p) => p.name === 'Rook')!
    variant.setup = [
      { typeId: king.id, team: 'black', x: 0, y: 0 },
      { typeId: rook.id, team: 'black', x: 4, y: 1 },
      { typeId: king.id, team: 'white', x: 4, y: 7 },
    ]
    const game = createInitialState(variant)
    // White chooses the move, but it is Black's rook that takes the white royal.
    const capture = moveFrom(game, 4, 1, 4, 7)
    const next = applyMove(game, capture)
    expect(next.status).toBe('royal-captured')
    expect(next.winner).toBe('black')
  })

  it('does not let the actor expose the controlled army’s own king', () => {
    const variant = puppetChess()
    const king = variant.pieceTypes.find((p) => p.name === 'King')!
    const rook = variant.pieceTypes.find((p) => p.name === 'Rook')!
    variant.setup = [
      { typeId: king.id, team: 'black', x: 4, y: 0 },
      { typeId: rook.id, team: 'black', x: 4, y: 1 },
      { typeId: rook.id, team: 'white', x: 4, y: 7 },
      { typeId: king.id, team: 'white', x: 0, y: 7 },
    ]
    const game = createInitialState(variant)
    // White controls the pinned black rook, but it still may not expose the black king.
    expect(getLegalMoves(game, 4, 1).some((m) => m.finalTo.x !== 4)).toBe(false)
  })
})
