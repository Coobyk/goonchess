/**
 * One game, one Durable Object.
 *
 * It owns the board: the variant, the seats, and the position after every
 * move. Browsers send intent — "this piece to that square" — never a position,
 * so a modified client cannot move a piece it does not own, play out of turn,
 * or quietly change the variant halfway through. The rules it validates with
 * are the same `src/engine/rules.ts` the board uses, because that file has no
 * DOM in it.
 *
 * Everything is stored in two keys, one row each, because the number of rows
 * written is the tightest part of the free plan.
 */
import { applyMove, createInitialState, rollRandomPieces } from '../src/engine/rules'
import { reshuffleChess960 } from '../src/engine/templates'
import type { GameState, Variant, Vec } from '../src/engine/types'
import {
  clockIsOn,
  flagFell,
  initialClockState,
  NO_CLOCK,
  projectedClock,
  settleClock,
  flagFall,
  type ClockSettings,
  type ClockState,
} from '../src/lib/clock'
import { replayMoves, replayStates, resolveMove, undoPly } from '../src/lib/replay'
import { archiveEntry } from '../src/lib/archive'
import { ARCHIVE_RECORD_URL, archiveStub } from './archive'
import { CHAT_HISTORY, CHAT_MAX_LENGTH, type ChatLine, type ClientMessage as Message, type MoveClockInfo, type OfferKind } from '../src/lib/protocol'
import { hashToken, randomToken } from './ids'
import { CREATE_PATH, json } from './http'

/** A room nobody ever joined is not worth keeping. */
const EMPTY_ROOM_TTL = 24 * 60 * 60 * 1000
/** A game that was played survives a week, which covers a slow correspondence one. */
const PLAYED_ROOM_TTL = 7 * 24 * 60 * 60 * 1000
const MAX_MESSAGE = 8 * 1024
/** A flag check wakes a little early rather than risk waking late. */
const ALARM_GRACE_MS = 500

interface Meta {
  code: string
  variant: Variant
  createdAt: number
  /** sha256 of each seat's secret. Null means the seat is free. */
  seats: (string | null)[]
  startedAt: number | null
  /** The time control the room enforces, chosen by whoever made the link. */
  clock: ClockSettings
  /** A link made with "random" sides deals them again for every game. */
  randomSide?: boolean
}

/** The board and its clock travel in one row, so a move writes one record. */
interface StoredGame {
  game: GameState
  clock: ClockState | null
  moveClocks?: MoveClockInfo[]
}

interface Attachment {
  /** 0 or 1 for the two players, null for anyone watching. */
  seat: number | null
}

export class GameRoom {
  private ctx: DurableObjectState
  private env: Env
  private meta: Meta | null = null
  private game: GameState | null = null
  private clock: ClockState | null = null
  private moveClocks: MoveClockInfo[] = []
  /** Who is offering an undo or a rematch, per kind. One live offer per kind. */
  private offers = new Map<OfferKind, number>()
  /** The last few chat lines. They live in memory: a restart loses them. */
  private chat: ChatLine[] = []

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx
    this.env = env
  }

  private async load(): Promise<{
    meta: Meta
    game: GameState | null
    clock: ClockState | null
  } | null> {
    if (!this.meta) {
      this.meta = (await this.ctx.storage.get<Meta>('meta')) ?? null
      const raw = await this.ctx.storage.get<GameState | StoredGame>('game')
      // Rooms made before clocks existed stored the game on its own.
      if (raw && 'game' in raw) {
        this.game = raw.game
        this.clock = raw.clock
        this.moveClocks = alignMoveClocks(raw.moveClocks, raw.game.moveHistory.length)
      } else {
        this.game = (raw as GameState | undefined) ?? null
        this.clock = null
        this.moveClocks = alignMoveClocks(undefined, this.game?.moveHistory.length ?? 0)
      }
    }
    if (!this.meta) return null
    // Older rooms were made without a time control.
    if (!this.meta.clock) this.meta.clock = NO_CLOCK
    return { meta: this.meta, game: this.game, clock: this.clock }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === CREATE_PATH) {
      if (request.method !== 'POST') return json({ error: 'method' }, 405)
      const body = (await request.json()) as {
        code: string
        token: string
        variant: Variant
        clock?: unknown
      }
      return this.create(body)
    }

    if (request.headers.get('Upgrade') === 'websocket') return this.connect(url)

    // Anything else is a read of the room: does this link still play?
    const loaded = await this.load()
    if (!loaded) return json({ error: 'not_found' }, 404)
    return json({
      code: loaded.meta.code,
      name: loaded.meta.variant.name,
      seats: loaded.meta.seats.map((seat) => seat !== null),
      started: loaded.meta.startedAt !== null,
      over: !!loaded.game?.winner,
      width: loaded.meta.variant.board.width,
      height: loaded.meta.variant.board.height,
    })
  }

  /** Called by the Worker when a game is created. */
  async create(body: {
    code: string
    token: string
    variant: Variant
    clock?: unknown
    /**
     * The seat the link's creator takes, or 'random' to deal it again for
     * every game. Anything unexpected defaults to the first seat.
     */
    seat?: unknown
  }): Promise<Response> {
    if (await this.ctx.storage.get('meta')) return json({ error: 'exists' }, 409)

    const randomSide = body.seat === 'random'
    const creatorSeat = randomSide ? Math.floor(Math.random() * 2) : body.seat === 1 ? 1 : 0
    const seats: (string | null)[] = [null, null]
    seats[creatorSeat] = await hashToken(body.token)
    const meta: Meta = {
      code: body.code,
      variant: body.variant.id === 'chess960' ? reshuffleChess960(body.variant) : body.variant,
      createdAt: Date.now(),
      seats,
      startedAt: null,
      clock: normalizeClock(body.clock),
      randomSide,
    }
    await this.ctx.storage.put('meta', meta)
    await this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM_TTL)
    this.meta = meta
    return json({ ok: true }, 201)
  }

  /**
   * Putting the connection in the hibernation API means an idle game costs no
   * duration: the object leaves memory and the socket wakes it on a message.
   */
  private async connect(url: URL): Promise<Response> {
    const loaded = await this.load()
    if (!loaded) return json({ error: 'not_found' }, 404)
    const { meta } = loaded

    // A token is the whole identity system: whoever holds one holds a seat.
    const token = url.searchParams.get('token')
    const hash = token ? await hashToken(token) : null
    let seat = hash ? meta.seats.findIndex((held) => held === hash) : -1
    let issued: string | null = null

    if (seat < 0 && url.searchParams.get('spectate') !== '1') {
      // Opening the shared link claims the free seat, which is the whole point
      // of the link: one person sends it, the other one plays.
      const free = meta.seats.indexOf(null)
      if (free >= 0) {
        issued = randomToken()
        meta.seats[free] = await hashToken(issued)
        await this.ctx.storage.put('meta', meta)
        seat = free
      }
    }

    if (seat >= 0 && meta.startedAt === null && meta.seats.every((held) => held !== null)) {
      // Both seats are taken: the game begins.
      const fresh = createInitialState(meta.variant)
      const clock = clockIsOn(meta.clock)
        ? initialClockState(meta.clock, fresh.variant)
        : null
      meta.startedAt = Date.now()
      await this.ctx.storage.put('meta', meta)
      this.game = fresh
      this.clock = clock
      this.moveClocks = []
      await this.save()
      await this.scheduleAlarm(meta, fresh, clock)
      // The player who was already waiting needs the opening position.
      this.broadcast({ t: 'state', game: fresh, clockState: clock, moveClocks: alignMoveClocks(this.moveClocks, fresh.moveHistory.length), startedAt: meta.startedAt })
    }

    // A room can sit for days. If a flag fell while nobody was here, the game
    // is already over before the hello goes out.
    if (this.game) await this.flagIfNeeded(meta, this.game, this.clock)

    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ seat: seat >= 0 ? seat : null } satisfies Attachment)

    server.send(
      JSON.stringify({
        t: 'hello',
        you: { seat: seat >= 0 ? seat : null, token: issued },
        variant: meta.variant,
        game: this.game,
        clock: meta.clock,
        clockState: this.displayClock(this.game, this.clock),
        moveClocks: alignMoveClocks(this.moveClocks, this.game?.moveHistory.length ?? 0),
        seats: meta.seats.map((held) => held !== null),
        started: meta.startedAt !== null,
        startedAt: meta.startedAt,
        name: meta.variant.name,
        teams: meta.variant.teams.map((team) => team.id),
        chat: this.chat,
      }),
    )
    this.announce()

    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return
    const attachment = ws.deserializeAttachment() as Attachment | null
    const seat = attachment?.seat ?? null

    let message: Message
    try {
      message = JSON.parse(raw) as Message
    } catch {
      return send(ws, { t: 'error', code: 'bad_message' })
    }

    if (seat === null) return send(ws, { t: 'error', code: 'spectator' })

    if (message.t === 'resign') return this.resign(seat)
    if (message.t === 'move') return this.move(seat, message)
    if (message.t === 'offer') return this.offer(seat, message.kind)
    if (message.t === 'offer-response') return this.offerResponse(seat, message.kind, message.accept)
    if (message.t === 'chat') return this.chatLine(seat, message.text)
  }

  async webSocketClose(): Promise<void> {
    // The object may have been evicted while the socket was open.
    this.meta = null
    this.game = null
    this.clock = null
    this.moveClocks = []
    this.announce()
  }

  private async move(
    seat: number,
    message: Extract<Message, { t: 'move' }>,
  ): Promise<void> {
    const loaded = await this.load()
    if (!loaded?.game) return
    const { meta, game } = loaded
    if (game.winner) return

    const now = Date.now()
    let clock = loaded.clock
    // The room owns the clock: a move that arrives after the flag fell does
    // not count, and the game is already lost.
    if (clock && clockIsOn(meta.clock) && flagFell(clock, game.turn, now)) {
      await this.finishTimeout(meta, game, clock)
      return
    }

    const refusedClock = this.displayClock(game, loaded.clock)
    if (game.turn !== meta.variant.teams[seat]?.id) {
      return this.reject(seat, 'not_your_turn', game, refusedClock)
    }

    const from = vec(message.from)
    const to = vec(message.to)
    const finalTo = vec(message.finalTo)
    if (!from || !to || !finalTo) return this.reject(seat, 'bad_move', game, refusedClock)

    const resolved = resolveMove(game, {
      from,
      to,
      finalTo,
      drop: message.drop,
      promotionTypeId: message.promotionTypeId,
      roll: message.roll,
    })
    if ('error' in resolved) return this.reject(seat, resolved.error, game, refusedClock)
    const { move } = resolved

    const timed = !!(clock && clockIsOn(meta.clock))
    const elapsedMs = timed && clock!.running && clock!.lastMoveAt !== null ? Math.max(0, now - clock!.lastMoveAt) : 0
    if (timed) clock = settleClock(clock!, meta.clock, game.turn, now)

    const origin = message.origin && vec(message.origin) ? message.origin : undefined
    const next = rollRandomPieces(
      applyMove(game, move, { origin, san: true }),
      move.pieceId,
    )
    // A game that ends here stops the clock.
    if (next.winner && clock) clock = { ...clock, running: false, lastMoveAt: null }

    const playedClock: MoveClockInfo = timed
      ? { elapsedMs, remainingMs: clock?.times[game.turn] ?? 0, playedAt: new Date(now).toISOString() }
      : { playedAt: new Date(now).toISOString() }
    this.game = next
    this.clock = clock
    this.moveClocks = [...alignMoveClocks(this.moveClocks, game.moveHistory.length), playedClock]
    await this.save()
    await this.scheduleAlarm(meta, next, clock)
    this.broadcast({ t: 'state', game: next, clockState: clock, moveClocks: this.moveClocks, startedAt: meta.startedAt })
    if (next.winner) await this.archive(meta, next)
  }

  private async resign(seat: number): Promise<void> {
    const loaded = await this.load()
    if (!loaded?.game || loaded.game.winner) return
    const { meta, game } = loaded
    const other = meta.variant.teams[(seat + 1) % meta.variant.teams.length]?.id
    if (!other) return

    const next: GameState = { ...game, winner: other, status: 'resign' }
    const clock = this.clock ? { ...this.clock, running: false, lastMoveAt: null } : null
    this.game = next
    this.clock = clock
    await this.save()
    await this.scheduleAlarm(meta, next, clock)
    this.broadcast({ t: 'state', game: next, clockState: clock, moveClocks: this.moveClocks, startedAt: meta.startedAt })
    await this.archive(meta, next)
  }

  /**
   * An offer to take the last move back, or to play the whole game again.
   * It stands until the other seat answers it or replaces it.
   */
  private async offer(seat: number, kind: OfferKind): Promise<void> {
    const loaded = await this.load()
    const game = loaded?.game
    if (!game) return
    // An undo asks for a move that exists; a rematch asks for a game that is
    // over. The two never apply at the same time.
    if (kind === 'undo' && (game.winner || !game.moveHistory.length)) return
    if (kind === 'rematch' && !game.winner) return
    // Offering to yourself is only possible with two browsers in one seat,
    // and it would answer itself.
    if (this.offers.get(kind) === seat) return
    this.offers.set(kind, seat)
    this.broadcast({ t: 'offer', kind, seat })
  }

  private async offerResponse(
    seat: number,
    kind: OfferKind,
    accept: boolean,
  ): Promise<void> {
    const from = this.offers.get(kind)
    if (from === undefined || from === seat) return
    this.offers.delete(kind)
    if (!accept) {
      this.broadcast({ t: 'offer-declined', kind })
      return
    }
    if (kind === 'undo') await this.undo()
    else await this.rematch()
    this.broadcast({ t: 'offer-accepted', kind })
  }

  /** One move back, including any forced passes it caused. */
  private async undo(): Promise<void> {
    const loaded = await this.load()
    if (!loaded?.game || loaded.game.winner) return
    const { meta, game } = loaded
    const history = game.moveHistory
    if (!history.length) return

    const rebuilt = replayMoves(meta.variant, history.slice(0, undoPly(history)), (record) => ({
      origin: record.origin,
      san: true,
    }))
    // The clock hands back to the side that is to move again; the time that
    // was spent stays spent.
    const clock = this.clock
      ? { ...this.clock, lastMoveAt: Date.now(), running: true }
      : null
    this.game = rebuilt
    this.clock = clock
    this.moveClocks = alignMoveClocks(this.moveClocks, game.moveHistory.length).slice(0, undoPly(history))
    await this.save()
    await this.scheduleAlarm(meta, rebuilt, clock)
    this.broadcast({ t: 'state', game: rebuilt, clockState: clock, moveClocks: this.moveClocks, startedAt: meta.startedAt })
  }

  /** The same room, the whole game from the start again. */
  private async rematch(): Promise<void> {
    const loaded = await this.load()
    if (!loaded?.game?.winner) return
    const { meta } = loaded
    meta.startedAt = Date.now()
    // A link made with random sides deals them again: half the time the
    // players trade seats for the new game, half the time they stay.
    if (meta.randomSide && Math.random() < 0.5) {
      meta.seats.reverse()
      for (const ws of this.ctx.getWebSockets()) {
        const attachment = ws.deserializeAttachment() as Attachment | null
        if (attachment?.seat === null || attachment?.seat === undefined) continue
        const seat = 1 - attachment.seat
        ws.serializeAttachment({ seat } satisfies Attachment)
        send(ws, { t: 'seat', seat })
      }
    }
    if (meta.variant.id === 'chess960') {
      meta.variant = reshuffleChess960(meta.variant)
    }
    if (meta.variant.rules?.includes('turning')) {
      meta.variant = { ...meta.variant, randomSeed: Math.floor(Math.random() * 2 ** 31) }
    }
    await this.ctx.storage.put('meta', meta)
    const fresh = createInitialState(meta.variant)
    const clock = clockIsOn(meta.clock)
      ? initialClockState(meta.clock, fresh.variant)
      : null
    this.game = fresh
    this.clock = clock
    this.moveClocks = []
    await this.save()
    await this.scheduleAlarm(meta, fresh, clock)
    this.broadcast({ t: 'state', game: fresh, clockState: clock, moveClocks: [], startedAt: meta.startedAt })
  }

  /** A line of chat, trimmed and capped, passed on to everybody. */
  private chatLine(seat: number, text: unknown): void {
    if (typeof text !== 'string') return
    const trimmed = text.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH)
    if (!trimmed) return
    const line: ChatLine = { from: seat, text: trimmed, at: Date.now() }
    this.chat = [...this.chat, line].slice(-CHAT_HISTORY)
    this.broadcast({ t: 'chat', from: seat, text: trimmed, at: line.at })
  }

  /**
   * Refuses a move and hands back the position the room actually holds. The
   * browser applies moves optimistically, so a rejection has to undo the board
   * it is showing rather than only complain about it.
   */
  private reject(
    seat: number,
    code: string,
    game: GameState | null = null,
    clockState: ClockState | null = null,
  ) {
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as Attachment | null
      if (attachment?.seat === seat) {
        send(ws, { t: 'error', code, game: game ?? undefined, clockState: clockState ?? undefined, moveClocks: alignMoveClocks(this.moveClocks, game?.moveHistory.length ?? 0) })
      }
    }
  }

  private broadcast(message: unknown) {
    const data = JSON.stringify(message)
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(data)
      } catch {
        /* a socket that is already gone */
      }
    }
  }

  private announce() {
    const sockets = this.ctx.getWebSockets()
    const present = sockets.map((ws) => (ws.deserializeAttachment() as Attachment | null)?.seat ?? null)
    this.broadcast({
      t: 'presence',
      presence: [present.includes(0), present.includes(1)],
      watchers: present.filter((seat) => seat === null).length,
    })
  }

  /** One row: the board and the clock that goes with it. */
  private async save(): Promise<void> {
    if (!this.game) return
    await this.ctx.storage.put('game', { game: this.game, clock: this.clock, moveClocks: this.moveClocks } satisfies StoredGame)
  }

  /**
   * Wakes the room for the next thing that has to happen by itself: the side
   * to move running out of time, or the room's own expiry, whichever is first.
   */
  private async scheduleAlarm(
    meta: Meta,
    game: GameState | null,
    clock: ClockState | null,
  ): Promise<void> {
    const ttl =
      (meta.startedAt ?? meta.createdAt) +
      (meta.startedAt !== null ? PLAYED_ROOM_TTL : EMPTY_ROOM_TTL)
    let at = ttl
    if (game && !game.winner && clock?.running && clock.lastMoveAt !== null) {
      const left = Math.max(0, clock.times[game.turn] ?? 0)
      at = Math.min(at, clock.lastMoveAt + left + ALARM_GRACE_MS)
    }
    await this.ctx.storage.setAlarm(Math.max(Date.now(), at))
  }

  /** The clock as the side to move sees it right now, for a fresh connection. */
  private displayClock(game: GameState | null, clock: ClockState | null): ClockState | null {
    if (!game || !clock || game.winner) return clock
    return projectedClock(clock, game.turn, Date.now())
  }

  /** Ends the game if the side to move has run out of time. */
  private async flagIfNeeded(
    meta: Meta,
    game: GameState | null,
    clock: ClockState | null,
  ): Promise<boolean> {
    if (!game || game.winner || !clock || !flagFell(clock, game.turn, Date.now())) return false
    await this.finishTimeout(meta, game, clock)
    return true
  }

  /** The side to move ran out of time: the other side wins. */
  private async finishTimeout(meta: Meta, game: GameState, clock: ClockState): Promise<void> {
    const { game: next, clock: nextClock } = flagFall(game, clock, game.turn)
    this.game = next
    this.clock = nextClock
    await this.save()
    await this.scheduleAlarm(meta, next, nextClock)
    this.broadcast({ t: 'state', game: next, clockState: nextClock, moveClocks: alignMoveClocks(this.moveClocks, next.moveHistory.length), startedAt: meta.startedAt })
    await this.archive(meta, next)
  }

  /**
   * Hands a finished game to the archive for the move statistics. The room
   * already checked every move, so the game goes in as it was played. A
   * failure here never touches the game itself.
   */
  private async archive(meta: Meta, game: GameState): Promise<void> {
    try {
      const entry = await archiveEntry(meta.variant, replayStates(game), game.moveHistory, game, 'online')
      if (!entry) return
      await archiveStub(this.env).fetch(ARCHIVE_RECORD_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(entry),
      })
    } catch {
      /* the statistics are not worth losing a game over */
    }
  }

  async alarm(): Promise<void> {
    const loaded = await this.load()
    if (!loaded) return
    const { meta } = loaded
    // The clock's alarm can come before the room's expiry.
    if (await this.flagIfNeeded(meta, loaded.game, loaded.clock)) return

    const expiry =
      (meta.startedAt ?? meta.createdAt) +
      (meta.startedAt !== null ? PLAYED_ROOM_TTL : EMPTY_ROOM_TTL)
    if (Date.now() < expiry) {
      await this.scheduleAlarm(meta, loaded.game, loaded.clock)
      return
    }

    await this.ctx.storage.deleteAll()
    this.meta = null
    this.game = null
    this.clock = null
  }
}

/* ------------------------------------------------------------------ helpers */

function alignMoveClocks(clocks: MoveClockInfo[] | undefined, length: number): MoveClockInfo[] {
  return Array.from({ length }, (_, index) => clocks?.[index] ?? {})
}

function normalizeClock(value: unknown): ClockSettings {
  if (!value || typeof value !== 'object') return NO_CLOCK
  const { minutes, increment } = value as Partial<ClockSettings>
  if (!Number.isInteger(minutes) || !Number.isInteger(increment)) return NO_CLOCK
  const m = Math.max(0, Math.min(180, minutes!))
  const i = Math.max(0, Math.min(180, increment!))
  return m > 0 ? { minutes: m, increment: i } : NO_CLOCK
}

function vec(value: unknown): Vec | null {
  if (!value || typeof value !== 'object') return null
  const { x, y } = value as Vec
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null
  return { x, y }
}

function send(ws: WebSocket, message: unknown) {
  try {
    ws.send(JSON.stringify(message))
  } catch {
    /* ignore */
  }
}

