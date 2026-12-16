import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialState } from '../src/engine/rules'
import { chess960 } from '../src/engine/templates'
import type { Variant } from '../src/engine/types'
import { GameRoom } from './game-room'
import worker from './index'

const VARIANT = '760cf7ec4eefb48ef2821e6512e34427'
const OTHER_VARIANT = '753bc0ed692a3fcd13392b6ab8ce0492'
const POSITION = '0123456789abcdef01234567'

/** An in-memory stand-in for caches.default that honors max-age like the real one. */
class MemoryCache {
  private store = new Map<string, { body: string; expires: number }>()

  async match(request: Request): Promise<Response | undefined> {
    const entry = this.store.get(request.url)
    if (!entry || entry.expires <= Date.now()) return undefined
    return new Response(entry.body, {
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  }

  async put(request: Request, response: Response): Promise<void> {
    const maxAge = /max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')
    this.store.set(request.url, {
      body: await response.text(),
      expires: Date.now() + (maxAge ? Number(maxAge[1]) * 1000 : 0),
    })
  }
}

function makeEnv(archive: { calls: number }, body: unknown = { games: 1, variants: [] }): Env {
  const stub = {
    fetch: async () => {
      archive.calls += 1
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  }
  const namespace = { idFromName: () => ({}), get: () => stub }
  return { ASSETS: {}, GAME: namespace, ARCHIVE: namespace } as unknown as Env
}

function makeCtx(): { ctx: ExecutionContext; drain: () => Promise<void> } {
  const pending: Promise<unknown>[] = []
  const ctx = {
    waitUntil: (p: Promise<unknown>) => pending.push(p),
    passThroughOnException: () => {},
  } as unknown as ExecutionContext
  return { ctx, drain: async () => Promise.all(pending).then(() => {}) }
}

async function get(path: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  return worker.fetch(new Request(`https://goonchess.com${path}`), env, ctx)
}

describe('stats summary cache', () => {
  beforeEach(() => {
    vi.stubGlobal('caches', { default: new MemoryCache() })
  })

  it('serves a repeated summary from the cache instead of the archive', async () => {
    const archive = { calls: 0 }
    const env = makeEnv(archive)
    const first = makeCtx()
    const a = await get(`/api/stats/summary?variant=${VARIANT}`, env, first.ctx)
    await first.drain()
    expect(a.status).toBe(200)
    expect(a.headers.get('cache-control')).toBe('no-store')
    const second = makeCtx()
    const b = await get(`/api/stats/summary?variant=${VARIANT}`, env, second.ctx)
    expect(await b.text()).toBe(await a.text())
    expect(archive.calls).toBe(1)
  })

  it('caches per variant, not across variants', async () => {
    const archive = { calls: 0 }
    const env = makeEnv(archive)
    const ctx = makeCtx()
    await get(`/api/stats/summary?variant=${VARIANT}`, env, ctx.ctx)
    await get(`/api/stats/summary?variant=${OTHER_VARIANT}`, env, ctx.ctx)
    await ctx.drain()
    expect(archive.calls).toBe(2)
  })

  it('does not cache a failed archive answer', async () => {
    const archive = { calls: 0 }
    const failing = {
      fetch: async () => {
        archive.calls += 1
        return new Response('nope', { status: 500 })
      },
    }
    const namespace = { idFromName: () => ({}), get: () => failing }
    const env = { ASSETS: {}, GAME: namespace, ARCHIVE: namespace } as unknown as Env
    const ctx = makeCtx()
    const a = await get(`/api/stats/summary?variant=${VARIANT}`, env, ctx.ctx)
    await ctx.drain()
    const b = await get(`/api/stats/summary?variant=${VARIANT}`, env, ctx.ctx)
    expect(a.status).toBe(502)
    expect(b.status).toBe(502)
    expect(archive.calls).toBe(2)
  })

  it('leaves the cheap explorer endpoint uncached', async () => {
    const archive = { calls: 0 }
    const env = makeEnv(archive, { games: 0, moves: [] })
    const ctx = makeCtx()
    const path = `/api/stats/moves?variant=${VARIANT}&position=${POSITION}`
    await get(path, env, ctx.ctx)
    await ctx.drain()
    await get(path, env, ctx.ctx)
    await ctx.drain()
    expect(archive.calls).toBe(2)
  })
})


describe('online Chess960', () => {
  it('deals one different opening on room creation and one shared opening on rematch', async () => {
    const input = chess960()
    const stored = new Map<string, unknown>()
    const socket = (seat: number) => ({ deserializeAttachment: () => ({ seat }), send: vi.fn() })
    const white = socket(0)
    const black = socket(1)
    const ctx = {
      storage: {
        get: async (key: string) => structuredClone(stored.get(key)),
        put: async (key: string, value: unknown) => { stored.set(key, structuredClone(value)) },
        setAlarm: async () => {},
      },
      getWebSockets: () => [white, black],
    } as unknown as DurableObjectState
    const env = {} as Env
    const room = new GameRoom(ctx, env)
    const created = await room.create({ code: 'abcdefghjk', token: 'test-token', variant: input })
    expect(created.status).toBe(201)
    const meta = stored.get('meta') as { variant: Variant; startedAt: number | null }
    const opening = createInitialState(meta.variant)
    expect(opening.startKey).not.toBe(createInitialState(input).startKey)

    // Emulate a persisted room that finished before either player moved.
    stored.set('meta', { ...meta, startedAt: Date.now() - 1000 })
    stored.set('game', { game: { ...opening, winner: 'black', status: 'resign' }, clock: null })
    const reloaded = new GameRoom(ctx, env)
    await reloaded.webSocketMessage(white as unknown as WebSocket, JSON.stringify({ t: 'offer', kind: 'rematch' }))
    await reloaded.webSocketMessage(black as unknown as WebSocket, JSON.stringify({ t: 'offer-response', kind: 'rematch', accept: true }))
    const states = (peer: typeof white) => peer.send.mock.calls.map(([raw]) => JSON.parse(raw)).filter((message) => message.t === 'state')
    const [rematch] = states(white)
    expect(states(black)).toEqual([rematch])
    expect(rematch.game.startKey).not.toBe(opening.startKey)
    expect(rematch.game.variant).toEqual((stored.get('meta') as { variant: Variant }).variant)
    expect(rematch.game.winner).toBeNull()
  })
})
