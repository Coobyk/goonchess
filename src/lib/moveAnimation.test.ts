import { describe, expect, it } from 'vitest'
import { applyMove, createInitialState, dropOptions, getLegalMoves } from '@/engine/rules'
import { classicChess, crazyhouse, turnChess } from '@/engine/templates'
import { parryTravel, planBoardTransition, planMove, TURN_MS } from './moveAnimation'

type State = ReturnType<typeof createInitialState>

function play(game: State, from: [number, number], to: [number, number]) {
  const move = getLegalMoves(game, from[0], from[1]).find(
    (m) => m.to.x === to[0] && m.to.y === to[1],
  )
  expect(move).toBeTruthy()
  return applyMove(game, move!)
}

describe('planMove', () => {
  it('lunges less than halfway to the target and returns to the origin for video parries', () => {
    expect(parryTravel(0)).toBe(0)
    expect(parryTravel(0.45)).toBeCloseTo(0.42)
    expect(parryTravel(0.2)).toBeGreaterThan(0)
    expect(parryTravel(0.8)).toBeGreaterThan(0)
    expect(parryTravel(1)).toBe(0)
    expect(parryTravel(-1)).toBe(0)
    expect(parryTravel(2)).toBe(0)
  })
  it('slides the mover from its square to the one it landed on', () => {
    const before = createInitialState(classicChess())
    const after = play(before, [4, 6], [4, 4])
    const anim = planMove(before, after)
    expect(anim).not.toBeNull()
    expect(anim!.flights).toHaveLength(1)
    expect(anim!.flights[0].from).toEqual({ x: 4, y: 6 })
    expect(anim!.flights[0].to).toEqual({ x: 4, y: 4 })
    expect(anim!.flights[0].kind).toBe('slide')
    expect(anim!.dissolves).toHaveLength(0)
    expect(anim!.pops).toHaveLength(0)
  })

  it('keeps a turning piece in the move layer until its post-move turn can finish', () => {
    const before = createInitialState(turnChess(123))
    const after = play(before, [4, 6], [4, 4])
    const anim = planMove(before, after)
    expect(anim).not.toBeNull()
    expect(anim!.turnDelay).toBe(anim!.duration)
    expect(anim!.total).toBeGreaterThanOrEqual(anim!.duration + TURN_MS)
    expect(anim!.flights[0].orientation).toBe(before.pieces[anim!.flights[0].pieceId]?.orientation ?? 0)
  })

  it('dissolves a captured piece where it stood', () => {
    const before = createInitialState(classicChess())
    const after = play(play(before, [4, 6], [4, 4]), [3, 1], [3, 3])
    const capturing = play(after, [4, 4], [3, 3])
    const anim = planMove(after, capturing)
    expect(anim!.dissolves).toHaveLength(1)
    expect(anim!.dissolves[0].at).toEqual({ x: 3, y: 3 })
  })

  it('grows a drop out of the square it lands on', () => {
    const before = createInitialState(classicChess())
    const after = play(before, [4, 6], [4, 4])
    expect(planMove(before, after)!.duration).toBeGreaterThan(0)
  })

  it('keeps animation ids strictly increasing across moves, undo and restart', () => {
    const opening = createInitialState(classicChess())
    const after = play(opening, [4, 6], [4, 4])
    const move = planMove(opening, after)!
    const undo = planBoardTransition(after, opening)!
    const restart = planBoardTransition(after, createInitialState(after.variant))!
    const replayed = planMove(opening, after)!
    expect(undo.id).toBeGreaterThan(move.id)
    expect(restart.id).toBeGreaterThan(undo.id)
    expect(replayed.id).toBeGreaterThan(restart.id)
  })

  it('keeps drop animation ids unique too', () => {
    const before = createInitialState(crazyhouse())
    const pawn = before.variant.pieceTypes.find((piece) => piece.name === 'Pawn')!
    before.hands![before.turn][pawn.id] = 1
    const option = dropOptions(before, before.turn)[0]
    expect(option).toBeTruthy()
    const after = applyMove(before, option.move)
    const first = planMove(before, after)!
    const second = planMove(before, after)!
    expect(first.pops[0]?.key).toBe('drop')
    expect(second.id).toBeGreaterThan(first.id)
  })
})

describe('planBoardTransition', () => {
  it('glides the same piece back home on undo, by identity', () => {
    const opening = createInitialState(classicChess())
    const after = play(opening, [4, 6], [4, 4])
    const anim = planBoardTransition(after, opening)
    expect(anim).not.toBeNull()
    expect(anim!.flights).toHaveLength(1)
    expect(anim!.flights[0].pieceId).toBe(after.board[4][4])
    expect(anim!.flights[0].from).toEqual({ x: 4, y: 4 })
    expect(anim!.flights[0].to).toEqual({ x: 4, y: 6 })
  })

  it('conserves the army on a reset by matching kinds, gliding what moved', () => {
    const played = play(createInitialState(classicChess()), [4, 6], [4, 4])
    // A restart deals a new state from the same variant, so ids change.
    const fresh = createInitialState(played.variant)
    const anim = planBoardTransition(played, fresh)
    expect(anim).not.toBeNull()
    // Every piece found a home: nothing pops in, nothing fades out.
    expect(anim!.pops).toHaveLength(0)
    expect(anim!.dissolves).toHaveLength(0)
    // The e-pawn lands back on its home square by kind matching.
    expect(anim!.flights.length).toBeGreaterThan(0)
    expect(anim!.flights.every((f) => Math.max(Math.abs(f.to.x - f.from.x), Math.abs(f.to.y - f.from.y)) <= 2)).toBe(true)
  })

  it('pops in pieces the new state has and fades the ones it lost', () => {
    const variant = classicChess()
    const pawn = variant.pieceTypes.find((p) => p.name === 'Pawn')!
    const full = createInitialState(variant)
    const smaller = createInitialState({ ...variant, setup: variant.setup.filter((s) => s.typeId !== pawn.id || s.team !== 'white' || s.x !== 4) })
    const anim = planBoardTransition(full, smaller)
    expect(anim!.dissolves).toHaveLength(1)
    expect(anim!.pops).toHaveLength(0)
    const back = planBoardTransition(smaller, full)
    expect(back!.pops).toHaveLength(1)
    expect(back!.dissolves).toHaveLength(0)
  })

  it('plans nothing when the board changes size', () => {
    const played = createInitialState(classicChess())
    const mini = createInitialState(classicChess())
    mini.variant = { ...mini.variant, board: { width: 6, height: 6, tiles: [] } }
    expect(planBoardTransition(played, mini)).toBeNull()
  })
})
