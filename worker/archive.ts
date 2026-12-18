/**
 * The game archive: one Durable Object for the whole site, with a SQLite
 * database inside it.
 *
 * Three tables feed the statistics. `games` keeps every finished game — its
 * moves as a JSON list and how it ended. `variants` and `variant_summary`
 * keep running tallies per ruleset, so the summary reads a couple of rows
 * instead of recounting games. `position_moves` is the opening explorer: for
 * the first few moves of every game, which move was played from which
 * position, and how those games ended. A game writes one row to each of the
 * tallies and one per opening move, which keeps it well inside the free
 * plan's daily row budget.
 *
 * It is a SQLite-backed object like the rooms, so the migration in
 * wrangler.toml creates it on the first deploy and there is nothing to set up.
 */
import {
  EXPLORER_DEPTH,
  type ArchiveEntry,
  type ArchiveSummary,
  type ExplorerMove,
  type VariantSummary,
} from '../src/lib/archive'
import { decodeGcn } from '../src/lib/gcn'
import { MAX_SHARE_BYTES, MAX_SHARE_COUNT, SHARE_ID_LENGTH, SHARE_ID_PATTERN, SHARE_TTL_MS, normalizeShareGcn } from '../src/lib/share'
import { json } from './http'

export const ARCHIVE_RECORD_URL = 'https://archive.internal/record'
const ARCHIVE_NAME = 'global'

/** The single archive the whole site writes to. */
export function archiveStub(env: Env): DurableObjectStub {
  return env.ARCHIVE.get(env.ARCHIVE.idFromName(ARCHIVE_NAME))
}

const LIST_LIMIT = 12
/** Rescan games into the tally at most this often, in case the counters drift. */
const SUMMARY_REBUILD_MS = 24 * 60 * 60 * 1000

const SCHEMA = `
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  variant_key TEXT NOT NULL,
  source TEXT NOT NULL,
  winner INTEGER NOT NULL,
  status TEXT NOT NULL,
  plies INTEGER NOT NULL,
  moves TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS games_by_variant ON games (variant_key, id);
CREATE TABLE IF NOT EXISTS variants (
  variant_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  games INTEGER NOT NULL DEFAULT 0,
  wins0 INTEGER NOT NULL DEFAULT 0,
  wins1 INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  plies INTEGER NOT NULL DEFAULT 0,
  last_played INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  gcn TEXT NOT NULL,
  ip TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shares_created_at ON shares(created_at);
CREATE TABLE IF NOT EXISTS used_share_challenges (
  challenge TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_used_share_challenges_created_at ON used_share_challenges(created_at);
CREATE TABLE IF NOT EXISTS position_moves (
  variant_key TEXT NOT NULL,
  position TEXT NOT NULL,
  move TEXT NOT NULL,
  games INTEGER NOT NULL DEFAULT 0,
  wins0 INTEGER NOT NULL DEFAULT 0,
  wins1 INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (variant_key, position, move)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS variant_summary (
  variant_key TEXT PRIMARY KEY,
  top_moves TEXT NOT NULL,
  first_moves TEXT NOT NULL,
  endings TEXT NOT NULL,
  rebuilt_at INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
`

type Row = Record<string, SqlStorageValue>
type CountMap = Record<string, number>

interface SummaryCounts {
  topMoves: CountMap
  firstMoves: CountMap
  endings: CountMap
}

function parseCounts(value: SqlStorageValue): CountMap {
  try {
    const parsed = JSON.parse(String(value)) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as CountMap) : {}
  } catch {
    return {}
  }
}

function bump(counts: CountMap, key: string) {
  counts[key] = (counts[key] ?? 0) + 1
}

function ranked(counts: CountMap, limit?: number): { key: string; count: number }[] {
  const entries = Object.entries(counts)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  return limit === undefined ? entries : entries.slice(0, limit)
}

export class GameArchive {
  private ctx: DurableObjectState
  private sql: SqlStorage

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx
    this.sql = ctx.storage.sql
    this.sql.exec(SCHEMA)
    // Older archives created the table without rebuilt_at; ignore if it is already there.
    try {
      this.sql.exec('ALTER TABLE variant_summary ADD COLUMN rebuilt_at INTEGER NOT NULL DEFAULT 0')
    } catch {
      /* column exists */
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/share' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { gcn?: unknown; challenge?: unknown }
      const result = await this.createShare(body.gcn, body.challenge, request.headers.get('x-share-ip') ?? 'unknown')
      if ('error' in result) {
        const status = result.error === 'share_rate_limited'
          ? 429
          : result.error === 'invalid_share'
            ? 400
            : result.error === 'challenge_reused'
              ? 403
              : 507
        return json({ error: result.error }, status)
      }
      return json({ id: result.id, path: `/s/${result.id}` }, result.created ? 201 : 200)
    }
    if (url.pathname.startsWith('/share/')) {
      const id = decodeURIComponent(url.pathname.slice('/share/'.length))
      const row = SHARE_ID_PATTERN.test(id) ? this.getShare(id) : null
      if (!row) return json({ error: 'share_not_found' }, 404)
      return json({ id: row.id, path: `/s/${row.id}`, gcn: row.gcn, createdAt: row.createdAt })
    }
    if (url.pathname === '/record' && request.method === 'POST') {
      this.record((await request.json()) as ArchiveEntry)
      return json({ ok: true }, 201)
    }
    if (url.pathname === '/moves') {
      return json(this.moves(url.searchParams.get('variant') ?? '', url.searchParams.get('position') ?? ''))
    }
    if (url.pathname === '/summary') {
      const variant = url.searchParams.get('variant')
      return variant ? json(this.variantSummary(variant)) : json(this.summary())
    }
    return json({ error: 'not_found' }, 404)
  }

  private record(entry: ArchiveEntry) {
    const now = Date.now()
    const won0 = entry.winner === 0 ? 1 : 0
    const won1 = entry.winner === 1 ? 1 : 0
    const drawn = entry.winner === -1 ? 1 : 0
    this.ctx.storage.transactionSync(() => {
      const { counts: summary, rebuiltAt } = this.summaryCounts(entry.variantKey)
      for (const move of entry.moves) bump(summary.topMoves, move)
      if (entry.moves.length) bump(summary.firstMoves, entry.moves[0])
      bump(summary.endings, entry.status)
      this.sql.exec(
        `INSERT INTO games (variant_key, source, winner, status, plies, moves, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        entry.variantKey,
        entry.source,
        entry.winner,
        entry.status,
        entry.moves.length,
        JSON.stringify(entry.moves),
        now,
      )
      this.sql.exec(
        `INSERT INTO variants (variant_key, name, games, wins0, wins1, draws, plies, last_played)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?)
         ON CONFLICT (variant_key) DO UPDATE SET
           name = excluded.name,
           games = games + 1,
           wins0 = wins0 + excluded.wins0,
           wins1 = wins1 + excluded.wins1,
           draws = draws + excluded.draws,
           plies = plies + excluded.plies,
           last_played = excluded.last_played`,
        entry.variantKey,
        entry.variantName,
        won0,
        won1,
        drawn,
        entry.moves.length,
        now,
      )
      // Keep the rebuild clock: a normal game must not push the daily rescan out forever.
      this.saveSummaryCounts(entry.variantKey, summary, rebuiltAt)
      const opening = Math.min(entry.positions.length, entry.moves.length, EXPLORER_DEPTH)
      for (let ply = 0; ply < opening; ply++) {
        this.sql.exec(
          `INSERT INTO position_moves (variant_key, position, move, games, wins0, wins1, draws)
           VALUES (?, ?, ?, 1, ?, ?, ?)
           ON CONFLICT (variant_key, position, move) DO UPDATE SET
             games = games + 1,
             wins0 = wins0 + excluded.wins0,
             wins1 = wins1 + excluded.wins1,
             draws = draws + excluded.draws`,
          entry.variantKey,
          entry.positions[ply],
          entry.moves[ply],
          won0,
          won1,
          drawn,
        )
      }
    })
  }

  private moves(variant: string, position: string): { games: number; moves: ExplorerMove[] } {
    const rows = this.sql
      .exec<Row>(
        `SELECT move, games, wins0, wins1, draws, SUM(games) OVER () AS total
         FROM position_moves
         WHERE variant_key = ? AND position = ?
         ORDER BY games DESC, move LIMIT ?`,
        variant,
        position,
        LIST_LIMIT,
      )
      .toArray()
    return {
      games: Number(rows[0]?.total ?? 0),
      moves: rows.map((row) => ({
        move: String(row.move),
        games: Number(row.games),
        wins: [Number(row.wins0), Number(row.wins1)],
        draws: Number(row.draws),
      })),
    }
  }

  /**
   * Read the tally row. Rebuild from `games` when missing or older than a day,
   * so a drifted counter heals itself without scanning on every page load.
   */
  private summaryCounts(variant: string): { counts: SummaryCounts; rebuiltAt: number } {
    const row = this.sql
      .exec<Row>(
        'SELECT top_moves, first_moves, endings, rebuilt_at FROM variant_summary WHERE variant_key = ?',
        variant,
      )
      .toArray()[0]
    const rebuiltAt = Number(row?.rebuilt_at ?? 0)
    if (row && rebuiltAt > Date.now() - SUMMARY_REBUILD_MS) {
      return {
        counts: {
          topMoves: parseCounts(row.top_moves),
          firstMoves: parseCounts(row.first_moves),
          endings: parseCounts(row.endings),
        },
        rebuiltAt,
      }
    }
    return this.rebuildSummaryCounts(variant)
  }

  private rebuildSummaryCounts(variant: string): { counts: SummaryCounts; rebuiltAt: number } {
    const counts: SummaryCounts = { topMoves: {}, firstMoves: {}, endings: {} }
    const games = this.sql
      .exec<Row>('SELECT moves, status FROM games WHERE variant_key = ? ORDER BY id', variant)
      .toArray()
    for (const game of games) {
      let moves: unknown
      try {
        moves = JSON.parse(String(game.moves))
      } catch {
        continue
      }
      if (!Array.isArray(moves)) continue
      for (const move of moves) {
        if (typeof move === 'string') bump(counts.topMoves, move)
      }
      if (typeof moves[0] === 'string') bump(counts.firstMoves, moves[0])
      bump(counts.endings, String(game.status))
    }
    const rebuiltAt = Date.now()
    this.saveSummaryCounts(variant, counts, rebuiltAt)
    return { counts, rebuiltAt }
  }

  private saveSummaryCounts(variant: string, counts: SummaryCounts, rebuiltAt: number) {
    this.sql.exec(
      `INSERT INTO variant_summary (variant_key, top_moves, first_moves, endings, rebuilt_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (variant_key) DO UPDATE SET
         top_moves = excluded.top_moves,
         first_moves = excluded.first_moves,
         endings = excluded.endings,
         rebuilt_at = excluded.rebuilt_at`,
      variant,
      JSON.stringify(counts.topMoves),
      JSON.stringify(counts.firstMoves),
      JSON.stringify(counts.endings),
      rebuiltAt,
    )
  }

  private variantSummary(variant: string): VariantSummary {
    const row = this.sql
      .exec<Row>('SELECT name, games, wins0, wins1, draws, plies FROM variants WHERE variant_key = ?', variant)
      .toArray()[0]
    const games = Number(row?.games ?? 0)
    const counts = row ? this.summaryCounts(variant).counts : { topMoves: {}, firstMoves: {}, endings: {} }
    return {
      variantKey: variant,
      name: String(row?.name ?? ''),
      games,
      wins: [Number(row?.wins0 ?? 0), Number(row?.wins1 ?? 0)],
      draws: Number(row?.draws ?? 0),
      averagePlies: games ? Math.round((Number(row?.plies ?? 0) / games) * 10) / 10 : 0,
      topMoves: ranked(counts.topMoves, LIST_LIMIT).map(({ key, count }) => ({ move: key, count })),
      firstMoves: ranked(counts.firstMoves, LIST_LIMIT).map(({ key, count }) => ({ move: key, count })),
      endings: ranked(counts.endings).map(({ key, count }) => ({ status: key, count })),
    }
  }

  /** Return a stored share payload, or null when the id is unknown or expired. */
  private getShare(id: string) {
    const row = this.sql.exec<Row>('SELECT id, gcn, created_at AS createdAt FROM shares WHERE id = ?', id).toArray()[0] as
      | { id: string; gcn: string; createdAt: number }
      | undefined
    if (row && Number(row.createdAt) < Date.now() - SHARE_TTL_MS) {
      this.sql.exec('DELETE FROM shares WHERE id = ?', id)
      return undefined
    }
    return row
  }

  /** Remove expired rows, then oldest-first rows if the fixed storage budget is full. */
  private pruneShares(incomingBytes: number) {
    const now = Date.now()
    this.sql.exec('DELETE FROM shares WHERE created_at < ?', now - SHARE_TTL_MS)
    this.sql.exec('DELETE FROM used_share_challenges WHERE created_at < ?', now - 10 * 60_000)
    for (;;) {
      const stats = this.sql.exec<Row>('SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(gcn)), 0) AS bytes FROM shares').one()
      if (Number(stats?.count ?? 0) < MAX_SHARE_COUNT && Number(stats?.bytes ?? 0) + incomingBytes <= MAX_SHARE_BYTES) return
      const oldest = this.sql
        .exec<Row>('SELECT id FROM shares ORDER BY created_at ASC, id ASC LIMIT 100')
        .toArray()
      if (!oldest.length) return
      for (const row of oldest) this.sql.exec('DELETE FROM shares WHERE id = ?', row.id)
    }
  }

  /**
   * A proof-of-work challenge may create one share. The challenge itself is
   * only a random signed token, so storing it here does not reveal a secret.
   */
  private consumeShareChallenge(challenge: unknown): boolean {
    if (typeof challenge !== 'string' || challenge.length > 256) return false
    const now = Date.now()
    this.sql.exec('DELETE FROM used_share_challenges WHERE created_at < ?', now - 10 * 60_000)
    const existing = this.sql.exec<Row>('SELECT challenge FROM used_share_challenges WHERE challenge = ?', challenge).toArray()[0]
    if (existing) return false
    this.sql.exec('INSERT INTO used_share_challenges (challenge, created_at) VALUES (?, ?)', challenge, now)
    return true
  }

  /** Content-addressed storage: reposting the same game is idempotent. */
  private async createShare(gcnInput: unknown, challenge: unknown, ip: string) {
    if (!this.consumeShareChallenge(challenge)) return { error: 'challenge_reused' as const }
    const gcn = normalizeShareGcn(gcnInput)
    if (!gcn || !decodeGcn(gcn).ok) return { error: 'invalid_share' as const }
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(gcn)))
    const alphabet = '0123456789abcdefghjkmnpqrstvwxyz'
    let id = '', bits = 0, value = 0
    for (const byte of hash) {
      value = (value << 8) | byte; bits += 8
      while (bits >= 5) { id += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; if (id.length >= SHARE_ID_LENGTH) break }
      if (id.length >= SHARE_ID_LENGTH) break
    }
    id = id.slice(0, SHARE_ID_LENGTH)
    const existing = this.getShare(id)
    if (existing?.gcn === gcn) return { id, created: false }
    if (existing) return { error: 'share_collision' as const }
    const now = Date.now()
    const recent = Number(this.sql.exec<Row>('SELECT COUNT(*) AS count FROM shares WHERE ip = ? AND created_at > ?', ip, now - 60_000).one()?.count ?? 0)
    if (recent >= 10) return { error: 'share_rate_limited' as const }
    this.pruneShares(gcn.length)
    const stats = this.sql.exec<Row>('SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(gcn)), 0) AS bytes FROM shares').one()
    if (Number(stats?.count ?? 0) >= MAX_SHARE_COUNT || Number(stats?.bytes ?? 0) + gcn.length > MAX_SHARE_BYTES) {
      return { error: 'share_storage_full' as const }
    }
    this.sql.exec('INSERT INTO shares (id, gcn, ip, created_at) VALUES (?, ?, ?, ?)', id, gcn, ip, now)
    return { id, created: true }
  }

  private summary(): ArchiveSummary {
    const total = this.sql.exec<Row>('SELECT COALESCE(SUM(games), 0) AS games FROM variants').one()
    const variants = this.sql
      .exec<Row>(`SELECT variant_key, name, games FROM variants ORDER BY games DESC, name LIMIT ${LIST_LIMIT}`)
      .toArray()
    return {
      games: Number(total.games),
      variants: variants.map((row) => ({
        variantKey: String(row.variant_key),
        name: String(row.name),
        games: Number(row.games),
      })),
    }
  }
}
