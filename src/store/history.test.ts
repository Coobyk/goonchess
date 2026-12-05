import { describe, expect, it, vi } from 'vitest'
import { decodeGame, encodeGame } from '@/lib/encoding'
import { fromPgn } from '@/lib/pgn'
import { applyMove, createInitialState, getLegalMoves, staggerPass } from '@/engine/rules'
import { bossFight, classicChess } from '@/engine/templates'
import { decodeGcn } from '@/lib/gcn'
import { replayMoves, undoPly } from '@/lib/replay'
import { positionKey } from '@/engine/repetition'

vi.hoisted(() => { vi.stubGlobal('document', { documentElement: { classList: { toggle() {} }, style: {} } }) })
vi.mock('sonner', () => ({ toast: vi.fn() }))
import { useAppStore } from './useAppStore'

const store = () => useAppStore.getState()

describe('imported games keep their history', () => {
  it('lets the move list and the graph step through a PGN game', () => {
    const result = fromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5')
    expect(result).toBeTruthy()
    store().loadPosition(result!.game, result!.states)

    // The opening plus every ply the sheet played.
    expect(store().undoStack).toHaveLength(6)
    expect(store().undoStack.at(-1)?.moveHistory).toHaveLength(5)
    expect(store().game.moveHistory).toHaveLength(5)
    expect(undoPly(result!.game.moveHistory)).toBe(4)
    expect(undoPly([])).toBe(0)

    store().jumpToPly(2)
    expect(store().game.moveHistory).toHaveLength(2)
    store().jumpToPly(0)
    expect(store().game.moveHistory).toHaveLength(0)
    store().jumpToPly(5)
    expect(store().game.moveHistory).toHaveLength(5)
  })

  it('round-trips the move list through the URL encoding', () => {
    const result = fromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6')
    expect(result).toBeTruthy()
    const replayed = fromPgn(decodeGame(encodeGame(result!.game)))
    expect(replayed?.game.moveHistory).toHaveLength(6)
  })

  it('records a forced pass in history and undoes it with the preceding real move', () => {
    const variant = bossFight()
    const placements: [string, string, number, number][] = [['King', 'white', 0, 7], ['Knight', 'white', 3, 2], ['Pawn', 'white', 0, 6], ['Boss', 'black', 4, 0]]
    variant.setup = placements.map(([name, team, x, y]) => ({
      typeId: variant.pieceTypes.find((p) => p.name === name)!.id, team, x, y,
    }))
    variant.board.tiles = variant.board.tiles.map((row, y) => row.map((tile, x) =>
      [[4, 0], [0, 7], [0, 6], [0, 5]].some(([tx, ty]) => tx === x && ty === y) ? tile : { terrain: 'wall' },
    ))
    const opening = createInitialState(variant)
    store().setBot({ mode: 'off' })
    store().loadPosition(opening, [opening])
    store().playMove(getLegalMoves(opening, 3, 2).find((m) => m.capturedId)!)
    const hit = store().game
    store().playMove(staggerPass(hit)!)
    const passed = store().game
    expect(passed.moveHistory.at(-1)?.move.pass).toBe(true)
    const roomUndo = replayMoves(variant, passed.moveHistory.slice(0, undoPly(passed.moveHistory)))
    expect(positionKey(roomUndo)).toBe(positionKey(opening))
    expect(roomUndo.moveHistory).toHaveLength(0)
    expect(staggerPass(roomUndo)).toBeUndefined()
    expect(store().undoStack).toHaveLength(3)
    store().jumpToPly(1)
    expect(store().game).toBe(hit)
    store().jumpToPly(2)
    expect(store().game).toBe(passed)
    store().playMove(getLegalMoves(passed, 0, 6).find((m) => m.finalTo.y === 5)!)
    store().undo()
    expect(store().game).toBe(passed)
    store().undo()
    expect(store().game).toBe(opening)
    expect(store().undoStack).toEqual([opening])
  })

  it('keeps a history-less loaded position as the GCN export start', () => {
    const opening = createInitialState(classicChess())
    store().setBot({ mode: 'off' })
    store().loadPosition(opening)
    const move = getLegalMoves(opening, 4, 6).find((candidate) => candidate.finalTo.y === 4)
    expect(move).toBeDefined()
    store().playMove(move!)

    expect(store().undoStack[0]).toBe(opening)
    const exported = decodeGcn(store().exportGcn())
    expect(exported.ok).toBe(true)
    if (exported.ok) {
      expect(exported.document.start?.kind).toBe('variant-setup')
      expect(exported.document.moves).toHaveLength(1)
    }
  })

  it('exports a complete move list and clocks when only the current online state is hydrated', () => {
    const play = (state: ReturnType<typeof createInitialState>, from: [number, number], to: [number, number]) => {
      const move = getLegalMoves(state, from[0], from[1]).find(
        (candidate) => candidate.finalTo.x === to[0] && candidate.finalTo.y === to[1],
      )
      expect(move).toBeDefined()
      return applyMove(state, move!, { san: true })
    }
    let game = createInitialState(classicChess())
    game = play(game, [4, 6], [4, 4])
    game = play(game, [4, 1], [4, 3])
    expect(game.moveHistory).toHaveLength(2)

    store().setBot({ mode: 'off' })
    store().loadPosition(game, undefined, {
      moveClocks: [
        { elapsedMs: 1200, remainingMs: 298800, playedAt: '2026-01-01T00:00:01.000Z' },
        { elapsedMs: 800, remainingMs: 299200, playedAt: '2026-01-01T00:00:02.000Z' },
      ],
    })
    expect(store().undoStack).toEqual([game])

    const exported = decodeGcn(store().exportGcn())
    expect(exported.ok).toBe(true)
    if (exported.ok) {
      expect(exported.document.start?.kind).toBe('variant-setup')
      expect(exported.document.moves).toHaveLength(2)
      expect(Number(exported.document.moves[0].clock?.elapsedMs)).toBe(1200)
      expect(Number(exported.document.moves[1].clock?.elapsedMs)).toBe(800)
    }
  })
})
