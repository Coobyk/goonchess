import { describe, expect, it } from 'vitest'
import { controlledTeamId, createInitialState, legalMovesForTeam } from './rules'
import { chess960, reshuffleChess960, TEMPLATES } from './templates'
import type { Variant } from './types'

describe('built-in templates', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s builds a playable game', (_id, template) => {
    const variant = template.build()
    expect(variant.pieceTypes.length).toBeGreaterThan(0)
    expect(variant.teams.length).toBeGreaterThanOrEqual(2)
    expect(variant.setup.length).toBeGreaterThan(0)

    const game = createInitialState(variant)
    // Every setup piece is on the board where it was placed.
    for (const placed of variant.setup) {
      expect(game.board[placed.y][placed.x], `${variant.id}: (${placed.x},${placed.y}) occupied`).not.toBeNull()
    }
    // The side to move has somewhere to go.
    expect(legalMovesForTeam(game, controlledTeamId(game.variant, game.turn)).length, `${variant.id}: opening moves`).toBeGreaterThan(0)
  })
})

function backRank(variant: Variant, y: number): string {
  return variant.setup.filter((piece) => piece.y === y).sort((a, b) => a.x - b.x)
    .map((piece) => {
      const icon = variant.pieceTypes.find((type) => type.id === piece.typeId)!.icon
      return icon === 'knight' ? 'N' : icon[0].toUpperCase()
    }).join('')
}

describe('Chess960', () => {
  it('deals different mirrored legal openings without moving the pawns', () => {
    let variant = chess960()
    for (let i = 0; i < 100; i++) {
      const next = reshuffleChess960(variant)
      const rank = backRank(next, 7)
      expect(rank).not.toBe(backRank(variant, 7))
      expect(rank).toBe(backRank(next, 0))
      expect([...rank].sort().join('')).toBe('BBKNNQRR')
      expect((rank.lastIndexOf('B') - rank.indexOf('B')) % 2).toBe(1)
      const king = rank.indexOf('K')
      expect(king).toBeGreaterThan(rank.indexOf('R'))
      expect(king).toBeLessThan(rank.lastIndexOf('R'))
      expect(next.setup.filter((piece) => piece.y === 1 || piece.y === 6))
        .toEqual(variant.setup.filter((piece) => piece.y === 1 || piece.y === 6))
      variant = next
    }
  })

  it('does not overwrite a custom back rank', () => {
    const variant = chess960()
    variant.setup = variant.setup.filter((piece) => piece.x !== 0 || piece.y !== 0)
    expect(reshuffleChess960(variant)).toBe(variant)
  })
})
