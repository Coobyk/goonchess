import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ArchiveEntry } from '../src/lib/archive'
import { GameArchive } from './archive'

type Sql = {
  exec: (query: string, ...binds: unknown[]) => {
    toArray: () => unknown[]
    one: () => unknown
  }
}

/**
 * A minimal Durable Object SQL stand-in so the archive logic can be exercised
 * in plain Node without spinning up workerd.
 */
function makeArchive() {
  const db = new DatabaseSync(':memory:')
  const sql: Sql = {
    exec(query: string, ...binds: unknown[]) {
      const statements = query
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean)
      if (statements.length > 1) {
        for (const statement of statements) db.exec(statement)
        return {
          toArray: () => [],
          one: () => undefined,
        }
      }
      const stmt = db.prepare(query)
      if (/^\s*(SELECT|WITH)\b/i.test(query)) {
        const rows = stmt.all(...(binds as never[]))
        return {
          toArray: () => rows as unknown[],
          one: () => rows[0] as unknown,
        }
      }
      stmt.run(...(binds as never[]))
      return {
        toArray: () => [],
        one: () => undefined,
      }
    },
  }
  const ctx = {
    storage: {
      sql,
      transactionSync: <T>(fn: () => T) => {
        db.exec('BEGIN')
        try {
          const value = fn()
          db.exec('COMMIT')
          return value
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      },
    },
  } as unknown as DurableObjectState
  return new GameArchive(ctx)
}

function privateSql(archive: GameArchive): Sql {
  return (archive as unknown as { sql: Sql }).sql
}

function entry(partial: Partial<ArchiveEntry> & Pick<ArchiveEntry, 'moves' | 'status' | 'winner'>): ArchiveEntry {
  return {
    variantKey: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    variantName: 'Classic Chess',
    source: 'local',
    positions: partial.moves
      .slice(0, Math.min(partial.moves.length, 24))
      .map((_, i) => i.toString(16).padStart(24, '0')),
    ...partial,
  }
}

async function record(archive: GameArchive, body: ArchiveEntry) {
  const response = await archive.fetch(
    new Request('https://archive.internal/record', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
  expect(response.status).toBe(201)
}

async function summary(archive: GameArchive, variant: string) {
  const response = await archive.fetch(new Request(`https://archive.internal/summary?variant=${variant}`))
  expect(response.status).toBe(200)
  return response.json() as Promise<{
    games: number
    wins: [number, number]
    draws: number
    averagePlies: number
    topMoves: { move: string; count: number }[]
    firstMoves: { move: string; count: number }[]
    endings: { status: string; count: number }[]
  }>
}

async function moves(archive: GameArchive, variant: string, position: string) {
  const response = await archive.fetch(
    new Request(`https://archive.internal/moves?variant=${variant}&position=${position}`),
  )
  expect(response.status).toBe(200)
  return response.json() as Promise<{
    games: number
    moves: { move: string; games: number; wins: [number, number]; draws: number }[]
  }>
}

describe('GameArchive tallies', () => {
  it('builds the variant summary from running tallies instead of rescanning games', async () => {
    const archive = makeArchive()
    const variant = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    await record(
      archive,
      entry({
        moves: ['e4', 'e5', 'Nf3'],
        status: 'checkmate',
        winner: 0,
      }),
    )
    await record(
      archive,
      entry({
        moves: ['e4', 'c5', 'Nf3'],
        status: 'resign',
        winner: 1,
      }),
    )
    await record(
      archive,
      entry({
        moves: ['d4', 'd5'],
        status: 'timeout',
        winner: 0,
      }),
    )

    const first = await summary(archive, variant)
    expect(first).toMatchObject({
      variantKey: variant,
      name: 'Classic Chess',
      games: 3,
      wins: [2, 1],
      draws: 0,
      averagePlies: 2.7,
      topMoves: [
        { move: 'Nf3', count: 2 },
        { move: 'e4', count: 2 },
        { move: 'c5', count: 1 },
        { move: 'd4', count: 1 },
        { move: 'd5', count: 1 },
        { move: 'e5', count: 1 },
      ],
      firstMoves: [
        { move: 'e4', count: 2 },
        { move: 'd4', count: 1 },
      ],
      endings: [
        { status: 'checkmate', count: 1 },
        { status: 'resign', count: 1 },
        { status: 'timeout', count: 1 },
      ],
    })

    // A second read must stay correct without depending on the games table scan path.
    const second = await summary(archive, variant)
    expect(second).toEqual(first)
  })

  it('backfills the summary tally once for games stored before the table existed', async () => {
    const archive = makeArchive()
    const variant = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    await record(
      archive,
      entry({
        variantKey: variant,
        variantName: 'Mini Chess',
        moves: ['a3', 'a6'],
        status: 'stalemate',
        winner: -1,
      }),
    )

    // Drop the precomputed row so the next read rebuilds from the games table.
    privateSql(archive).exec('DELETE FROM variant_summary WHERE variant_key = ?', variant)

    const rebuilt = await summary(archive, variant)
    expect(rebuilt).toMatchObject({
      games: 1,
      wins: [0, 0],
      draws: 1,
      topMoves: [
        { move: 'a3', count: 1 },
        { move: 'a6', count: 1 },
      ],
      firstMoves: [{ move: 'a3', count: 1 }],
      endings: [{ status: 'stalemate', count: 1 }],
    })

    await record(
      archive,
      entry({
        variantKey: variant,
        variantName: 'Mini Chess',
        moves: ['b3'],
        status: 'resign',
        winner: 0,
      }),
    )
    const after = await summary(archive, variant)
    expect(after.games).toBe(2)
    expect(after.firstMoves).toEqual([
      { move: 'a3', count: 1 },
      { move: 'b3', count: 1 },
    ])
    expect(after.endings).toEqual([
      { status: 'resign', count: 1 },
      { status: 'stalemate', count: 1 },
    ])
  })

  it('returns the opening explorer total in one query', async () => {
    const archive = makeArchive()
    const variant = 'cccccccccccccccccccccccccccccccc'
    const start = '000000000000000000000000'
    await record(
      archive,
      entry({
        variantKey: variant,
        moves: ['e4', 'e5'],
        positions: [start, '111111111111111111111111'],
        status: 'checkmate',
        winner: 0,
      }),
    )
    await record(
      archive,
      entry({
        variantKey: variant,
        moves: ['d4', 'd5'],
        positions: [start, '222222222222222222222222'],
        status: 'resign',
        winner: 1,
      }),
    )
    await record(
      archive,
      entry({
        variantKey: variant,
        moves: ['e4', 'c5'],
        positions: [start, '333333333333333333333333'],
        status: 'timeout',
        winner: 0,
      }),
    )

    const result = await moves(archive, variant, start)
    expect(result).toEqual({
      games: 3,
      moves: [
        { move: 'e4', games: 2, wins: [2, 0], draws: 0 },
        { move: 'd4', games: 1, wins: [0, 1], draws: 0 },
      ],
    })
  })

  it('rescans games once a day when the tally is stale or wrong', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-19T12:00:00Z'))

    const archive = makeArchive()
    const variant = 'dddddddddddddddddddddddddddddddd'
    await record(
      archive,
      entry({
        variantKey: variant,
        moves: ['e4', 'e5'],
        status: 'checkmate',
        winner: 0,
      }),
    )

    // Corrupt the running counters the way a bug or partial write might.
    privateSql(archive).exec(
      `UPDATE variant_summary
       SET top_moves = ?, first_moves = ?, endings = ?
       WHERE variant_key = ?`,
      JSON.stringify({ z9: 99 }),
      JSON.stringify({ z9: 99 }),
      JSON.stringify({ bogon: 99 }),
      variant,
    )

    // Still inside the day: keep serving the (wrong) cached tally.
    const stale = await summary(archive, variant)
    expect(stale.topMoves).toEqual([{ move: 'z9', count: 99 }])
    expect(stale.endings).toEqual([{ status: 'bogon', count: 99 }])

    // After a day, the next read rebuilds from the games table.
    vi.setSystemTime(new Date('2026-12-20T12:00:01Z'))
    const fixed = await summary(archive, variant)
    expect(fixed).toMatchObject({
      games: 1,
      topMoves: [
        { move: 'e4', count: 1 },
        { move: 'e5', count: 1 },
      ],
      firstMoves: [{ move: 'e4', count: 1 }],
      endings: [{ status: 'checkmate', count: 1 }],
    })
  })
})

afterEach(() => {
  vi.useRealTimers()
})
