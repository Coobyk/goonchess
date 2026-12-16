import { create } from 'zustand'
import {
  BOARD_MAX,
  BOARD_MIN,
  DEFAULT_POINT_TARGET,
  defaultPieceFlags,
  DICE_SIDES,
  intentMatches,
  isPocketSquare,
  POCKET_SQUARE,
  type GameState,
  type Move,
  type PieceType,
  type Terrain,
  type Variant,
  type Vec,
} from '@/engine/types'
import { applyMove, controlledTeamId, createInitialState, dropOptions, getLegalMoves, rollRandomPieces, uid } from '@/engine/rules'
import { defaultVariant, reshuffleChess960, TEMPLATES } from '@/engine/templates'
import type { ThreatSettings } from '@/engine/threats'
import {
  DEFAULT_BOT_SETTINGS,
  humanSeatFor,
  isBotTeam,
  rollBotSide,
  type BotSettings,
} from '@/engine/ai/botSettings'
import { positionKey } from '@/engine/repetition'
import { clearHash, gameFromHash, gcnFromHash, variantFromHash } from '@/lib/encoding'
import { DEFAULT_ANALYSIS_SETTINGS, type AnalysisSettings } from '@/lib/analysis'
import {
  loadAnalysisSettings,
  loadBotSettings,
  loadClockSettings,
  loadLibrary,
  loadSoundEnabled,
  loadTheme,
  loadThreatSettings,
  loadTurnView,
  loadVariant,
  saveAnalysisSettings,
  saveBotSettings,
  saveClockSettings,
  saveLibrary,
  saveTheme,
  saveThreatSettings,
  saveTurnView,
  saveVariant,
  type SavedVariant,
  type TurnView,
} from '@/lib/persist'
import {
  preloadSounds,
  playSound,
  setSoundEnabled as applySoundEnabled,
} from '@/lib/sound'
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
} from '@/lib/clock'
import { pushRoute, routeFromLocation, type MakerTab, type Route, type View } from '@/lib/router'
import { fromPgn } from '@/lib/pgn'
import { undoPly } from '@/lib/replay'
import { fetchShare } from '@/lib/shares'
import { fromGcn, gameDescendsFrom, toGcn, toGcnBinary, toGcnJson, type GcnExportOptions, type GcnMoveClockInput } from '@/lib/gcn'
import { normalizeVariant, validateVariant } from '@/lib/variantValidation'
import { proveWork } from '@/lib/captcha'
import { toast } from 'sonner'
import {
  ApiError,
  connect,
  createRoom,
  writeSeatToken,
  type Connection,
  type CreateResult,
  type ServerMessage,
} from '@/lib/online'
import { CHAT_HISTORY, type MoveClockInfo } from '@/lib/protocol'

export type { MakerTab, View }

/** How the position is analysed. */
export type AnalysisMode = 'off' | 'engine' | 'computer'
export type Theme = 'dark' | 'light'

/**
 * A game played over a link. `seat` is which team this browser holds: null
 * means it is only watching, and everyone who opens the link without one of the
 * two saved tokens sees the board but cannot move.
 */
export interface OnlineGame {
  code: string
  seat: number | null
  status: 'connecting' | 'waiting' | 'playing' | 'over' | 'spectating'
  connected: boolean
  /** Which seats have a browser attached right now. */
  presence: [boolean, boolean]
  watchers: number
  error: string | null
  /** The chat of the room, oldest first. */
  chat: { from: number; text: string; at: number }[]
  /** An offer from the other seat that is waiting for an answer. */
  offer: { kind: 'undo' | 'rematch'; from: number } | null
}

interface AppState {
  variant: Variant
  game: GameState
  view: View
  makerTab: MakerTab
  theme: Theme
  soundEnabled: boolean
  analysis: AnalysisSettings
  threats: ThreatSettings
  turnView: TurnView
  library: SavedVariant[]

  /** The shared game this tab is in, if any. */
  online: OnlineGame | null
  shareLoading: boolean
  shareError: string | null

  selected: Vec | null
  legalMoves: Move[]
  undoStack: GameState[]
  /** UTC time this game began, for GCN metadata. */
  gameStartedAt: string
  /** Timing and acceptance time of each ply, aligned with the mainline moves. */
  moveClocks: (GcnMoveClockInput | undefined)[]
  bot: BotSettings
  /** The side the bot plays in the current game, when it plays one side. */
  botSide: string | null
  botThinking: boolean
  opponentOpen: boolean
  /** True while a piece is still gliding across the board. */
  boardAnimating: boolean
  /** A move that is waiting for the current animation to finish. */
  queuedMove: { move: Move; origin?: Vec; promotionTypeId?: string } | null
  /** While reviewing a finished game's history (graph / undo), bots stay stopped. */
  clock: ClockSettings
  clockState: ClockState
  /** Earlier versions of the variant, for undo. */
  variantHistory: Variant[]
  /** Versions that were undone, for redo. */
  variantFuture: Variant[]

  selectedPieceTypeId: string | null
  brush: Brush
  portalPending: Vec | null

  /* navigation */
  setView: (view: View) => void
  setMakerTab: (tab: MakerTab) => void
  applyRoute: (route: { view: View; makerTab: MakerTab; gameCode?: string | null; shareId?: string | null }) => void
  importGcnGame: (input: string | Uint8Array) => { ok: boolean; error?: string }
  loadSharedGame: (id: string) => Promise<void>
  setTheme: (theme: Theme) => void
  setSoundEnabled: (enabled: boolean) => void
  setAnalysis: (patch: Partial<AnalysisSettings>) => void
  setThreats: (patch: Partial<ThreatSettings>) => void
  setTurnView: (view: TurnView) => void

  /* variant editing */
  updateVariant: (updater: (v: Variant) => Variant) => void
  undoVariant: () => void
  redoVariant: () => void
  loadVariantIntoMaker: (v: Variant) => void
  /** Loads a variant and opens it in the Play view. */
  playVariant: (v: Variant) => void
  resizeBoard: (width: number, height: number) => void
  paintTerrain: (x: number, y: number, terrain: Terrain) => void
  linkPortal: (source: Vec, target: Vec, oneway: boolean) => void
  placePiece: (typeId: string, team: string, x: number, y: number) => void
  eraseSquare: (x: number, y: number) => void
  clearSetup: () => void
  mirrorSetup: (axis: 'horizontal' | 'vertical') => void
  duplicateSide: (fromTeam: string, toTeam: string) => void
  addPieceType: (piece?: Partial<PieceType>) => string
  updatePieceType: (id: string, patch: Partial<PieceType>) => void
  deletePieceType: (id: string) => void
  duplicatePieceType: (id: string) => void
  setSelectedPieceType: (id: string | null) => void
  setBrush: (brush: Brush) => void
  setPortalPending: (v: Vec | null) => void
  updateTeam: (id: string, patch: Partial<Variant['teams'][number]>) => void
  toggleWinCondition: (kind: 'checkmate' | 'kingCapture' | 'elimination' | 'points') => void
  setPointThreshold: (n: number) => void

  /* game */
  selectSquare: (x: number, y: number, origin?: Vec) => void
  /** Picks a piece up out of the pocket, ready to drop it on the board. */
  selectPocket: (typeId: string) => void
  playMove: (move: Move, origin?: Vec, promotionTypeId?: string) => void
  pendingPromotion: { move: Move; origin?: Vec } | null
  choosePromotion: (typeId: string) => void
  cancelPromotion: () => void
  loadPosition: (state: GameState, history?: GameState[], tracking?: { gameStartedAt?: string; moveClocks?: (GcnMoveClockInput | undefined)[] }) => void
  resetGame: () => void
  /** The position a puzzle started from, so the puzzle can be set up again. */
  puzzleStart: GameState | null
  /** The puzzle on the board, so it survives moving between views. */
  puzzle: {
    from: { x: number; y: number }
    to: { x: number; y: number }
    side: string
    gain: number
    difficulty: string
    themes: string[]
    movesBefore: number
  } | null
  /** Whether the puzzle on the board was solved. Null while unsolved. */
  puzzleVerdict: boolean | null
  setPuzzleStart: (state: GameState | null) => void
  setPuzzle: (puzzle: {
    from: { x: number; y: number }
    to: { x: number; y: number }
    side: string
    gain: number
    difficulty: string
    themes: string[]
    movesBefore: number
  } | null) => void
  setPuzzleVerdict: (verdict: boolean | null) => void
  /** How the position is analysed: not at all, live, or the whole game. */
  analysisMode: AnalysisMode
  setAnalysisMode: (mode: AnalysisMode) => void
  /** What the last analysis found, for the bar beside the board. */
  analysisResult: { score: number; depth: number; best?: { from: Vec; to: Vec } | null } | null
  setAnalysisResult: (result: { score: number; depth: number; best?: { from: Vec; to: Vec } | null } | null) => void
  undo: () => void
  /** Goes back to the position after a given number of moves. */
  jumpToPly: (ply: number) => void

  /* online play */
  /** Connects to a shared game, claiming a free seat if there is one. */
  joinOnline: (code: string) => void
  leaveOnline: () => void
  /** Creates a room behind the hidden captcha and joins it, in the chosen seat. */
  startOnlineGame: (seat?: number | 'random') => Promise<CreateResult>
  resignOnline: () => void
  /** Offers and answers, and the room's chat. */
  offerOnlineUndo: () => void
  offerOnlineRematch: () => void
  respondOnlineOffer: (accept: boolean) => void
  sendOnlineChat: (text: string) => void

  /* bot */
  setBot: (patch: Partial<BotSettings>) => void
  setBotThinking: (thinking: boolean) => void
  setOpponentOpen: (open: boolean) => void
  setBoardAnimating: (busy: boolean) => void

  /* clock */
  setClock: (settings: ClockSettings) => void
  tickClock: () => void

  /* library */
  addCurrentToLibrary: (name?: string) => void
  loadFromLibrary: (id: string) => void
  deleteFromLibrary: (id: string) => void
  importVariant: (json: string) => { ok: boolean; error?: string }
  exportVariant: () => string
  exportGcnOptions: () => GcnExportOptions
  exportGcn: () => string
  exportGcnBinary: () => Uint8Array
  exportGcnJson: () => string
}

export interface Brush {
  mode: 'terrain' | 'piece' | 'erase'
  terrain: Terrain
  team: string
  typeId: string | null
}

/**
 * The game this page opens with. A shared variant — or a shared variant plus
 * the game the URL carries — wins over the saved one. The hash is consumed
 * when it held only a variant, so later edits persist; a game that played
 * back out of the hash keeps it, so a reload plays the game again.
 */
function localVariant(input: unknown): Variant | null {
  const normalized = normalizeVariant(input)
  if (!normalized) return null
  const validation = validateVariant(normalized, { onlinePlay: false })
  return validation.ok ? validation.value : null
}

function initialSetup(route: Route): {
  variant: Variant
  game: GameState
  stack: GameState[]
  gameStartedAt: string
  moveClocks: (GcnMoveClockInput | undefined)[]
} {
  const startedNow = new Date().toISOString()
  const gcn = gcnFromHash()
  if (gcn) {
    const imported = fromGcn(gcn)
    if (imported.ok) {
      const mainline = imported.document.moves
        .filter((move) => move.fork === 0)
        .sort((a, b) => a.index - b.index)
      return {
        variant: imported.game.variant,
        game: imported.game,
        stack: imported.states,
        gameStartedAt: imported.document.meta?.startedAt || startedNow,
        moveClocks: mainline.map((move) => move.clock
          ? {
              ...(move.clock.elapsedMs !== undefined ? { elapsedMs: Number(move.clock.elapsedMs) } : {}),
              ...(move.clock.remainingMs !== undefined ? { remainingMs: Number(move.clock.remainingMs) } : {}),
              ...(move.clock.playedAt !== undefined ? { playedAt: move.clock.playedAt } : {}),
            }
          : undefined),
      }
    }
  }

  const fromHash = variantFromHash()
  let variant = fromHash ? localVariant(fromHash) : null
  if (!variant) {
    const saved = loadVariant()
    if (saved) variant = localVariant(saved)
  }
  if (!variant) variant = defaultVariant()

  const pgn = gameFromHash()
  const imported = pgn ? (fromPgn(pgn, variant) ?? fromPgn(pgn)) : null
  if (imported) {
    return { variant: imported.game.variant, game: imported.game, stack: imported.states, gameStartedAt: startedNow, moveClocks: [] }
  }
  if (fromHash || pgn || gcn) clearHash()
  // Refreshing ordinary Play starts a new game. A Maker view or a shared
  // position must keep the setup saved in it.
  if (route.view === 'play' && !route.gameCode && !route.shareId && !fromHash && !pgn && !gcn && variant.id === 'chess960') {
    variant = reshuffleChess960(variant)
    saveVariant(variant)
  }
  const game = createInitialState(variant)
  return { variant, game, stack: [game], gameStartedAt: startedNow, moveClocks: [] }
}

export const useAppStore = create<AppState>((set, get) => {
  const initialRoute = routeFromLocation()
  const setup = initialSetup(initialRoute)
  const initial = setup.variant
  applyThemeToDom(loadTheme())

  /** The live socket, kept out of the store because it is not renderable. */
  let room: Connection | null = null
  let shareRequestId = 0
  let shareAbort: AbortController | null = null

  const cancelShareLoad = () => {
    shareRequestId += 1
    shareAbort?.abort()
    shareAbort = null
    if (get().shareLoading) set({ shareLoading: false })
  }

  const initialBot = { ...DEFAULT_BOT_SETTINGS, ...loadBotSettings() }
  const initialClock = loadClockSettings()
  // Download every sound right away: the first move must play instantly even
  // in a fresh session with an empty cache.
  preloadSounds()

  /** The side the bot plays right now — rolled for every new game. */
  const sideFor = (bot: BotSettings, variant: Variant, previous: string | null) => {
    if (bot.mode !== 'one') return null
    if (bot.side === 'random') return rollBotSide(variant, previous)
    return bot.side
  }

  /** A fresh board for a variant: opening position, reset clock, nothing held over. */
  const freshGame = (variant: Variant) => {
    const game = createInitialState(variant)
    return {
      variant,
      game,
      selected: null,
      legalMoves: [] as Move[],
      pendingPromotion: null,
      analysisResult: null,
      undoStack: [game],
      gameStartedAt: new Date().toISOString(),
      moveClocks: [],
      clockState: initialClockState(get().clock, variant),
      botSide: sideFor(get().bot, variant, get().botSide),
      puzzle: null,
      puzzleStart: null,
      puzzleVerdict: null,
    }
  }

  /**
   * Whether the local player may touch the board. In a shared game that means
   * holding the seat that is to move, with the socket still up.
   */
  const mayAct = (online: OnlineGame | null, game: GameState): boolean => {
    if (!online) return true
    if (online.seat === null || online.status !== 'playing') return false
    // A move made while the socket is down would never reach the room.
    if (!online.connected) {
      set({ online: { ...online, error: 'offline' } })
      return false
    }
    return game.turn === game.variant.teams[online.seat]?.id
  }

  /**
   * A move's position joins the history; a move made after rewinding replaces
   * what came after it.
   */
  const pushHistory = (from: GameState, next: GameState): GameState[] =>
    [...get().undoStack.slice(0, from.moveHistory.length + 1), next]

  const commit = (variant: Variant) => {
    // Editing the variant ends a shared game: the room has its own copy.
    if (get().online) get().leaveOnline()
    saveVariant(variant)
    const previous = get().variant
    set({
      ...freshGame(variant),
      variantHistory: [...get().variantHistory, previous].slice(-60),
      variantFuture: [],
    })
  }

  /** Sets the variant without touching the undo history. */
  const commitDirect = (variant: Variant, history: Variant[], future: Variant[]) => {
    if (get().online) get().leaveOnline()
    saveVariant(variant)
    set({ ...freshGame(variant), variantHistory: history, variantFuture: future })
  }

  /**
   * The room's clock is the truth, but its timestamps are the server's clock.
   * Rebasing to this browser makes the display tick from the moment it arrived.
   */
  const rebaseClock = (state: ClockState | null | undefined): ClockState | null =>
    state ? { ...state, lastMoveAt: state.running ? Date.now() : null } : null

  const resizeMoveClocks = (clocks: (GcnMoveClockInput | undefined)[], length: number) =>
    Array.from({ length }, (_, index) => clocks[index])

  /** Server timing wins whenever the room sends it; older rooms fall back to local tracking. */
  const authoritativeMoveClocks = (
    clocks: MoveClockInfo[] | undefined,
    length: number,
    fallback: (GcnMoveClockInput | undefined)[] = [],
  ) => clocks
    ? Array.from({ length }, (_, index) => clocks[index] ?? {})
    : resizeMoveClocks(fallback, length)

  /** Folds a message from the room into the store. */
  const receive = (code: string, message: ServerMessage) => {
    const online = get().online
    if (!online || online.code !== code) return

    if (message.t === 'hello') {
      if (message.you.token) writeSeatToken(code, message.you.token)
      const game = message.game ?? createInitialState(message.variant)
      const clock = message.clock ?? NO_CLOCK
      const clockState =
        rebaseClock(message.clockState) ??
        initialClockState(clock, message.variant)
      set({
        variant: message.variant,
        game,
        clock,
        clockState,
        undoStack: [game],
        gameStartedAt: message.startedAt ? new Date(message.startedAt).toISOString() : new Date().toISOString(),
        moveClocks: authoritativeMoveClocks(message.moveClocks, game.moveHistory.length),
        selected: null,
        legalMoves: [],
        pendingPromotion: null,
        queuedMove: null,
        online: {
          ...online,
          seat: message.you.seat,
          status: game.winner
            ? 'over'
            : message.you.seat === null
              ? 'spectating'
              : message.started
                ? 'playing'
                : 'waiting',
          presence: [!!message.seats[0], !!message.seats[1]],
          connected: true,
          error: null,
        },
      })
      return
    }

    if (message.t === 'presence') {
      // Both browsers are here: the game started on the server, so the
      // waiting player is now playing. The server only sends `state` once,
      // to the player who was already there, so this is where the handoff
      // from "waiting" to "playing" has to happen.
      const both = message.presence[0] && message.presence[1]
      set({
        online: {
          ...online,
          presence: [!!message.presence[0], !!message.presence[1]],
          watchers: message.watchers,
          status:
            online.status === 'waiting' && both
              ? get().game.winner
                ? 'over'
                : 'playing'
              : online.status,
        },
      })
      return
    }

    if (message.t === 'chat') {
      set({
        online: {
          ...online,
          chat: [...online.chat, { from: message.from, text: message.text, at: message.at }].slice(-CHAT_HISTORY),
        },
      })
      return
    }

    if (message.t === 'offer') {
      const mine = message.seat === online.seat
      set({ online: { ...online, offer: { kind: message.kind, from: message.seat } } })
      if (!mine) {
        toast(
          message.kind === 'undo'
            ? 'The other player asks to take the last move back.'
            : 'The other player asks for a rematch.',
        )
      }
      return
    }

    if (message.t === 'offer-accepted') {
      set({ online: { ...online, offer: null } })
      toast(message.kind === 'undo' ? 'The last move was taken back.' : 'Rematch — a new game begins.')
      return
    }

    if (message.t === 'offer-declined') {
      set({ online: { ...online, offer: null } })
      toast('The offer was declined.')
      return
    }

    if (message.t === 'seat') {
      // A random-side rematch dealt this browser a new side for the new game.
      set({ online: { ...online, seat: message.seat } })
      const team = get().variant.teams[message.seat]?.name
      if (team) toast(`You are ${team} this game.`)
      return
    }

    if (message.t === 'error') {
      // A refused move comes back with the position the room holds, because the
      // board moved before the room had agreed to it.
      const state = message.game
      if (!state) {
        set({ online: { ...online, error: message.code } })
        return
      }
      const ply = state.moveHistory.length
      const history = get().undoStack
      const stack = history.length >= ply + 1 ? history.slice(0, ply) : []
      stack.push(state)
      set({
        game: state,
        undoStack: stack,
        moveClocks: authoritativeMoveClocks(message.moveClocks, ply, get().moveClocks),
        clockState: rebaseClock(message.clockState) ?? get().clockState,
        selected: null,
        legalMoves: [],
        pendingPromotion: null,
        queuedMove: null,
        online: { ...online, error: message.code },
      })
      return
    }

    // A position from the room. Our own move is already on the board, so an
    // echo of it changes nothing; anything longer is the opponent's.
    const local = get().game
    const next = message.game
    const serverStartedAt = message.startedAt ? new Date(message.startedAt).toISOString() : null
    if (
      positionKey(next) === positionKey(local) &&
      next.winner === local.winner &&
      next.status === local.status
    ) {
      // The move is already on the board; the clock that came with the echo is
      // still the room's, so it replaces the local countdown.
      const echoed = rebaseClock(message.clockState)
      set({
        ...(echoed ? { clockState: echoed } : {}),
        ...(serverStartedAt ? { gameStartedAt: serverStartedAt } : {}),
        moveClocks: authoritativeMoveClocks(message.moveClocks, next.moveHistory.length, get().moveClocks),
      })
      return
    }

    const fresh = next.moveHistory.length > local.moveHistory.length
    const shrank = next.moveHistory.length < local.moveHistory.length
    // A player can resign before moving, so ply count alone cannot detect
    // the transition to a new opening.
    const rematched = !!local.winner && !next.winner && next.moveHistory.length === 0
    const last = next.moveHistory[next.moveHistory.length - 1]
    if (fresh && last) playSound(last.move.capturedId ? 'capture' : 'move')

    const nextClocks = authoritativeMoveClocks(message.moveClocks, next.moveHistory.length, get().moveClocks)
    if (!message.moveClocks && fresh && next.moveHistory.length && !nextClocks[next.moveHistory.length - 1]) {
      nextClocks[next.moveHistory.length - 1] = { playedAt: new Date().toISOString() }
    }

    set({
      ...(rematched ? { variant: next.variant } : {}),
      game: next,
      moveClocks: nextClocks,
      ...(serverStartedAt
        ? { gameStartedAt: serverStartedAt }
        : shrank && next.moveHistory.length === 0
          ? { gameStartedAt: new Date().toISOString() }
          : {}),
      // A move taken back, or a rematch, rewinds the history: the board shows
      // what the room holds, and the take-backs start from there.
      undoStack: fresh
        ? pushHistory(local, next)
        : shrank || rematched
          ? [next]
          : get().undoStack,
      selected: null,
      legalMoves: [],
      pendingPromotion: null,
      queuedMove: null,
      clockState: rebaseClock(message.clockState) ?? get().clockState,
      online: {
        ...online,
        status: next.winner ? 'over' : online.seat === null ? 'spectating' : 'playing',
        error: null,
      },
    })
  }

  return {
    variant: initial,
    game: setup.game,
    view: initialRoute.view,
    makerTab: initialRoute.makerTab,
    theme: loadTheme(),
    soundEnabled: loadSoundEnabled(),
    analysis: { ...DEFAULT_ANALYSIS_SETTINGS, ...loadAnalysisSettings() },
    threats: loadThreatSettings(),
    turnView: loadTurnView(),
    library: loadLibrary(),
    online: null,
    shareLoading: false,
    shareError: null,
    bot: initialBot,
    botSide: sideFor(initialBot, initial, null),
    botThinking: false,
    opponentOpen: false,
    clock: initialClock,
    clockState: initialClockState(initialClock, initial),
    variantHistory: [],
    variantFuture: [],
    selected: null,
    legalMoves: [],
    // Every position the game has been in, the opening one first.
    undoStack: setup.stack,
    gameStartedAt: setup.gameStartedAt,
    moveClocks: setup.moveClocks,
    pendingPromotion: null,
    boardAnimating: false,
    queuedMove: null,
    puzzleStart: null,
    puzzle: null,
    puzzleVerdict: null,
    analysisMode: 'off',
    analysisResult: null,
    selectedPieceTypeId: initial.pieceTypes[0]?.id ?? null,
    brush: { mode: 'terrain', terrain: 'wall', team: initial.teams[0]?.id ?? 'white', typeId: null },
    portalPending: null,

    setView: (view) => {
      cancelShareLoad()
      set({ view })
      pushRoute(view, get().makerTab, view === 'play' ? (get().online?.code ?? null) : null)
    },
    setMakerTab: (makerTab) => {
      const { brush, variant } = get()
      const next: { makerTab: MakerTab; brush?: Brush } = { makerTab }
      // The brush follows the tab: terrain paints on the board, pieces land
      // in setup.
      if (makerTab === 'setup' && brush.mode === 'terrain') {
        next.brush = { ...brush, mode: 'piece', typeId: variant.pieceTypes[0]?.id ?? null }
      } else if (makerTab === 'board' && brush.mode === 'piece') {
        next.brush = { ...brush, mode: 'terrain' }
      }
      set(next)
      if (get().view === 'maker') pushRoute('maker', makerTab)
    },
    applyRoute: ({ view, makerTab, gameCode, shareId }) => {
      cancelShareLoad()
      // /g/<code> is a live room; /s/<id> is a stored GCN.
      if (gameCode) {
        get().joinOnline(gameCode)
        return
      }
      if (get().online) get().leaveOnline()
      set({ view, makerTab })
      if (shareId) void get().loadSharedGame(shareId)
    },

    importGcnGame: (input) => {
      const result = fromGcn(input)
      if (!result.ok) return { ok: false, error: result.error }
      const moveClocks = result.document.moves
        .filter((move) => move.fork === 0)
        .sort((a, b) => a.index - b.index)
        .map((move) => move.clock
          ? {
              ...(move.clock.elapsedMs !== undefined ? { elapsedMs: Number(move.clock.elapsedMs) } : {}),
              ...(move.clock.remainingMs !== undefined ? { remainingMs: Number(move.clock.remainingMs) } : {}),
              ...(move.clock.playedAt !== undefined ? { playedAt: move.clock.playedAt } : {}),
            }
          : undefined)
      get().loadPosition(result.game, result.states, {
        gameStartedAt: result.document.meta?.startedAt || new Date().toISOString(),
        moveClocks,
      })
      return { ok: true }
    },

    loadSharedGame: async (id) => {
      shareAbort?.abort()
      const requestId = ++shareRequestId
      const controller = new AbortController()
      shareAbort = controller
      set({ shareLoading: true, shareError: null })
      try {
        const share = await fetchShare(id, controller.signal)
        if (requestId !== shareRequestId || controller.signal.aborted) return
        const imported = get().importGcnGame(share.gcn)
        if (!imported.ok) throw new Error(imported.error ?? 'The stored GCN is invalid.')
        if (requestId !== shareRequestId || controller.signal.aborted) return
        set({ shareLoading: false, shareError: null })
      } catch (error) {
        if (requestId !== shareRequestId || controller.signal.aborted) return
        if (error instanceof DOMException && error.name === 'AbortError') return
        set({
          shareLoading: false,
          shareError: error instanceof Error ? error.message : 'The shared game could not be loaded.',
        })
      } finally {
        if (requestId === shareRequestId && shareAbort === controller) shareAbort = null
      }
    },
    setTheme: (theme) => {
      saveTheme(theme)
      applyThemeToDom(theme)
      set({ theme })
    },
    setSoundEnabled: (enabled) => {
      applySoundEnabled(enabled)
      if (enabled) preloadSounds()
      set({ soundEnabled: enabled })
    },
    setAnalysis: (patch) => {
      const analysis = { ...get().analysis, ...patch }
      saveAnalysisSettings(analysis)
      set({ analysis })
    },

    setThreats: (patch) => {
      const threats = { ...get().threats, ...patch }
      saveThreatSettings(threats)
      set({ threats })
    },
    setTurnView: (turnView) => {
      saveTurnView(turnView)
      set({ turnView })
    },

    updateVariant: (updater) => {
      const next = updater(get().variant)
      commit(next)
    },

    undoVariant: () => {
      const history = get().variantHistory
      if (!history.length) return
      const previous = history[history.length - 1]
      const current = get().variant
      commitDirect(previous, history.slice(0, -1), [...get().variantFuture, current])
    },

    redoVariant: () => {
      const future = get().variantFuture
      if (!future.length) return
      const next = future[future.length - 1]
      const current = get().variant
      commitDirect(next, [...get().variantHistory, current], future.slice(0, -1))
    },

    loadVariantIntoMaker: (v) => commit(structuredClone(v)),

    playVariant: (v) => {
      // A variant from the library is played, not edited: the Maker is one
      // click away for anyone who wants to change it.
      commit(structuredClone(v))
      set({ view: 'play', makerTab: 'board' })
      pushRoute('play', 'board', null)
    },

    resizeBoard: (width, height) => {
      const v = get().variant
      const w = Math.max(BOARD_MIN, Math.min(BOARD_MAX, Math.round(width)))
      const h = Math.max(BOARD_MIN, Math.min(BOARD_MAX, Math.round(height)))
      const tiles = Array.from({ length: h }, (_, y) =>
        Array.from({ length: w }, (_, x) => v.board.tiles[y]?.[x] ?? { terrain: 'normal' as Terrain }),
      )
      const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h
      commit({
        ...v,
        board: { ...v.board, width: w, height: h, tiles },
        setup: v.setup.filter((s) => inBounds(s.x, s.y)),
      })
    },

    paintTerrain: (x, y, terrain) => {
      const v = get().variant
      if (!v.board.tiles[y]?.[x]) return
      const tiles = v.board.tiles.map((row) => row.map((t) => ({ ...t })))
      const tile = tiles[y][x]
      tile.terrain = terrain
      if (terrain === 'portal' || terrain === 'oneway') {
        if (!tile.target) tile.target = { x: v.board.width - 1 - x, y: v.board.height - 1 - y }
      } else {
        delete tile.target
      }
      commit({ ...v, board: { ...v.board, tiles } })
    },

    linkPortal: (source, target, oneway) => {
      const v = get().variant
      const tiles = v.board.tiles.map((row) => row.map((t) => ({ ...t })))
      if (!tiles[source.y]?.[source.x] || !tiles[target.y]?.[target.x]) return
      tiles[source.y][source.x] = { terrain: oneway ? 'oneway' : 'portal', target }
      if (!oneway) {
        tiles[target.y][target.x] = { terrain: 'portal', target: { x: source.x, y: source.y } }
      }
      commit({ ...v, board: { ...v.board, tiles } })
      set({ portalPending: null })
    },
    placePiece: (typeId, team, x, y) => {
      const v = get().variant
      const setup = v.setup.filter((s) => !(s.x === x && s.y === y))
      setup.push({ typeId, team, x, y })
      commit({ ...v, setup })
    },

    eraseSquare: (x, y) => {
      const v = get().variant
      commit({ ...v, setup: v.setup.filter((s) => !(s.x === x && s.y === y)) })
    },

    clearSetup: () => commit({ ...get().variant, setup: [] }),

    mirrorSetup: (axis) => {
      const v = get().variant
      const { width, height } = v.board
      const setup = v.setup.map((s) => ({
        ...s,
        x: axis === 'horizontal' ? width - 1 - s.x : s.x,
        y: axis === 'vertical' ? height - 1 - s.y : s.y,
      }))
      commit({ ...v, setup })
    },

    duplicateSide: (fromTeam, toTeam) => {
      const v = get().variant
      const { width, height } = v.board
      const source = v.setup.filter((s) => s.team === fromTeam)
      const mirrored = source.map((s) => ({
        typeId: s.typeId,
        team: toTeam,
        x: width - 1 - s.x,
        y: height - 1 - s.y,
      }))
      const kept = v.setup.filter((s) => s.team !== toTeam)
      commit({ ...v, setup: [...kept, ...mirrored] })
    },

    addPieceType: (piece) => {
      const v = get().variant
      const id = uid()
      const created: PieceType = {
        id,
        name: piece?.name ?? 'New Piece',
        icon: piece?.icon ?? 'custom',
        symbol: piece?.symbol ?? '★',
        value: piece?.value ?? 1,
        move: piece?.move ?? [
          { id: uid(), kind: 'leaper', vectors: [{ x: 0, y: -1 }], maxRange: 0 },
        ],
        capture: piece?.capture ?? [],
        flags: defaultPieceFlags(piece?.flags),
        effects: piece?.effects ?? [],
        promotion: piece?.promotion ?? null,
      }
      commit({ ...v, pieceTypes: [...v.pieceTypes, created] })
      set({ selectedPieceTypeId: id })
      return id
    },

    updatePieceType: (id, patch) => {
      const v = get().variant
      commit({
        ...v,
        pieceTypes: v.pieceTypes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      })
    },

    deletePieceType: (id) => {
      const v = get().variant
      set({ selectedPieceTypeId: v.pieceTypes.find((p) => p.id !== id)?.id ?? null })
      commit({
        ...v,
        pieceTypes: v.pieceTypes
          .filter((p) => p.id !== id)
          .map((p) => ({
            ...p,
            promotion: p.promotion?.typeIds.includes(id) ? null : p.promotion,
            effects: p.effects.filter((e) => !(e.kind === 'spawn' && e.pieceTypeId === id)),
          })),
        setup: v.setup.filter((s) => s.typeId !== id),
      })
    },

    duplicatePieceType: (id) => {
      const v = get().variant
      const source = v.pieceTypes.find((p) => p.id === id)
      if (!source) return
      const copy: PieceType = { ...structuredClone(source), id: uid(), name: `${source.name} copy` }
      commit({ ...v, pieceTypes: [...v.pieceTypes, copy] })
      set({ selectedPieceTypeId: copy.id })
    },

    setSelectedPieceType: (selectedPieceTypeId) => set({ selectedPieceTypeId }),
    setBrush: (brush) => set({ brush }),
    setPortalPending: (portalPending) => set({ portalPending }),

    updateTeam: (id, patch) => {
      const v = get().variant
      commit({
        ...v,
        teams: v.teams.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      })
    },

    toggleWinCondition: (kind) => {
      const v = get().variant
      const existing = v.winConditions.find((w) => w.kind === kind)
      let winConditions
      if (existing) {
        winConditions = v.winConditions.filter((w) => w.kind !== kind)
      } else {
        winConditions = [
          ...v.winConditions,
          { id: uid(), kind, threshold: kind === 'points' ? DEFAULT_POINT_TARGET : undefined },
        ]
      }
      commit({ ...v, winConditions })
    },

    setPointThreshold: (n) => {
      const v = get().variant
      commit({
        ...v,
        winConditions: v.winConditions.map((w) =>
          w.kind === 'points' ? { ...w, threshold: n } : w,
        ),
      })
    },

    selectSquare: (x, y, origin) => {
      const { game, selected, legalMoves, bot, botSide } = get()
      if (game.winner) return
      // In a shared game only the player whose turn it is may touch the board.
      if (!mayAct(get().online, game)) return
      // The bot plays its own side — the human cannot touch it.
      if (isBotTeam(bot, game.turn, botSide)) return
      if (selected) {
        const move = legalMoves.find((m) => intentMatches(m, { finalTo: { x, y } }))
        if (move) {
          const options = move.promotionOptions ?? []
          if (options.length > 1) {
            // The pawn is on its way to the promotion square; the choice opens
            // once it lands, so the square is not left picked up.
            set({ pendingPromotion: { move, origin }, selected: null, legalMoves: [] })
            return
          }
          get().playMove(move, origin, options[0])
          return
        }
      }
      // A piece in limbo is chosen on the square it was struck on, even
      // though the striker stands on it now.
      const controlled = controlledTeamId(game.variant, game.turn)
      if (Object.values(game.pieces).some((p) => p.team === controlled && p.displaced?.x === x && p.displaced?.y === y)) {
        const limboMoves = getLegalMoves(game, x, y)
        if (limboMoves.length) {
          set({ selected: { x, y }, legalMoves: limboMoves, pendingPromotion: null })
          return
        }
      }
      const pieceId = game.board[y]?.[x]
      if (pieceId) {
        const inst = game.pieces[pieceId]
        if (inst && inst.team === controlledTeamId(game.variant, game.turn)) {
          // A piece that rolls to move gets its die rolled when it is picked up.
          const piece = game.pieceTypes[inst.typeId]
          let position = game
          if (piece?.flags.dice) {
            const value = 1 + Math.floor(Math.random() * DICE_SIDES)
            position = { ...game, roll: { pieceId, value } }
            set({ game: position })
          }
          set({
            selected: { x, y },
            legalMoves: getLegalMoves(position, x, y),
            // Touching the board again abandons a promotion that was left
            // waiting, rather than playing it later by surprise.
            pendingPromotion: null,
          })
          return
        }
      }
      set({ selected: null, legalMoves: [], pendingPromotion: null })
    },

    selectPocket: (typeId) => {
      const { game, bot, botSide, selected, legalMoves } = get()
      if (game.winner) return
      // The same gates as touching the board: your turn, your side, connected.
      if (!mayAct(get().online, game)) return
      if (isBotTeam(bot, game.turn, botSide)) return
      // The pocket piece picked up by the off-board square — no real square is
      // ever selected while a drop is being lined up.
      const holding = selected && isPocketSquare(selected)
      if (holding && (legalMoves[0]?.drop?.typeId ?? null) === typeId) {
        set({ selected: null, legalMoves: [], pendingPromotion: null })
        return
      }
      set({
        selected: { ...POCKET_SQUARE },
        legalMoves: dropOptions(game, controlledTeamId(game.variant, game.turn))
          .filter((option) => option.move.drop?.typeId === typeId)
          .map((option) => option.move),
        pendingPromotion: null,
      })
    },

    choosePromotion: (typeId) => {
      const pending = get().pendingPromotion
      if (!pending) return
      set({ pendingPromotion: null })
      // The pawn is already standing on the promotion square, so the move is
      // played from there: the piece turns into the chosen one in place.
      get().playMove(pending.move, pending.move.finalTo, typeId)
    },

    cancelPromotion: () => set({ pendingPromotion: null }),

    loadPosition: (state, history, tracking) => {
      set({
        variant: state.variant,
        game: state,
        gameStartedAt: tracking?.gameStartedAt ?? new Date().toISOString(),
        moveClocks: tracking?.moveClocks ?? [],
        selected: null,
        legalMoves: [],
        // A loaded game may come with every position it passed through, so
        // the move list and the graph can step back through them.
        undoStack: history?.length ? history : [state],
        pendingPromotion: null,
      })
    },

    playMove: (move, origin, promotionTypeId) => {
      const { game, boardAnimating } = get()
      const online = get().online
      // A shared game's time control came with the room; the move is still
      // settled locally for an instant display and replaced by the room's own
      // numbers when the position comes back.
      const clock = get().clock
      const clockState = get().clockState
      if (game.winner) return
      if (!mayAct(online, game)) return
      // What the board looked like before this move, so a move the room never
      // accepted can be taken back again.
      const before = { game, undoStack: get().undoStack, clockState, moveClocks: get().moveClocks }
      if (boardAnimating) {
        // A piece is still gliding across the board. The move waits its turn,
        // so an animation is never cut in half.
        set({ queuedMove: { move, origin, promotionTypeId } })
        return
      }
      // The clock runs while the player thinks, so the time is settled first.
      const now = Date.now()
      const mover = game.turn
      if (clockIsOn(clock) && flagFell(clockState, mover, now) && !online) {
        // The flag fell before the move was made. Online, the room owns the
        // flag, so the move is still sent and the room decides.
        const fallen = flagFall(game, clockState, mover)
        set({
          game: fallen.game,
          clockState: fallen.clock,
          selected: null,
          legalMoves: [],
          pendingPromotion: null,
        })
        return
      }
      const clockNext = clockIsOn(clock)
        ? settleClock(clockState, clock, mover, now)
        : clockState

      const playedAt = new Date(now).toISOString()
      const moveClock: GcnMoveClockInput = clockIsOn(clock)
        ? {
            elapsedMs: clockState.running && clockState.lastMoveAt !== null ? Math.max(0, now - clockState.lastMoveAt) : 0,
            remainingMs: clockNext.times[mover] ?? 0,
            playedAt,
          }
        : { playedAt }
      const moveClocks = [...get().moveClocks.slice(0, game.moveHistory.length), moveClock]

      const next = applyMove(game, { ...move, promotionTypeId }, { origin, san: true })
      // A piece marked random turns into another kind after every move. The
      // piece that has just moved keeps its kind, so a promotion is seen.
      const settled = rollRandomPieces(next, move.pieceId)
      set({
        game: settled,
        selected: null,
        legalMoves: [],
        pendingPromotion: null,
        // The position the move leads to joins the history.
        undoStack: pushHistory(game, next),
        clockState: clockNext,
        moveClocks,
      })

      // The board already shows the move; the room validates it and sends the
      // position back. A rejection arrives as a correction.
      if (online) {
        const sent =
          room?.send({
            t: 'move',
            from: move.from,
            to: move.to,
            finalTo: move.finalTo,
            roll: move.roll,
            promotionTypeId,
            origin,
            drop: move.drop,
          }) ?? false
        if (!sent) {
          // The socket was down, so the move never left. Put the board back
          // instead of leaving it ahead of the room.
          set({
            game: before.game,
            undoStack: before.undoStack,
            clockState: before.clockState,
            moveClocks: before.moveClocks,
            selected: null,
            legalMoves: [],
            online: { ...online, error: 'offline' },
          })
        } else {
          const current = get().online
          if (current?.error) set({ online: { ...current, error: null } })
        }
      }
    },

    resetGame: () => {
      // Online, playing again requires both players. Never reset only this
      // browser's board: offer a rematch, or accept the opponent's offer.
      const online = get().online
      if (online) {
        if (!online.connected || online.seat === null || !get().game.winner) return
        if (online.offer?.kind === 'rematch' && online.offer.from !== online.seat) {
          get().respondOnlineOffer(true)
        } else {
          get().offerOnlineRematch()
        }
        return
      }
      const current = get().variant
      // A puzzle is part of the game, so restarting means starting the puzzle
      // over, not going back to the opening position.
      const puzzle = get().puzzleStart
      // A game that is dealt afresh every time — Chess960 — gets a new board
      // when it is played again, and keeps everything else about the variant.
      const freshSetup = TEMPLATES.find((t) => t.id === current.id)?.freshSetup
      const variant = puzzle ? current : freshSetup?.(current) ?? current
      const start = puzzle ?? createInitialState(variant)
      if (variant !== current && current.id === 'chess960') saveVariant(variant)
      set({
        variant,
        game: start,
        selected: null,
        legalMoves: [],
        undoStack: [start],
        gameStartedAt: new Date().toISOString(),
        moveClocks: [],
        queuedMove: null,
        pendingPromotion: null,
        clockState: initialClockState(get().clock, variant),
        // A new game means a new side for a bot that plays at random.
        botSide: sideFor(get().bot, variant, get().botSide),
      })
    },

    setPuzzleStart: (state) => set({ puzzleStart: state }),
    setPuzzle: (puzzle) => set({ puzzle, puzzleVerdict: puzzle ? null : get().puzzleVerdict }),
    setPuzzleVerdict: (puzzleVerdict) => set({ puzzleVerdict }),

    setAnalysisMode: (mode) => set({ analysisMode: mode }),
    setAnalysisResult: (result) => set({ analysisResult: result ? { ...result, score: Math.max(-1000, Math.min(1000, result.score)) } : null }),

    jumpToPly: (ply) => {
      const { undoStack } = get()
      // The history holds the opening and every position after it, so the
      // last one is the position the game is on.
      const total = undoStack.length - 1
      const target = Math.max(0, Math.min(Math.floor(ply), total))
      const last = undoStack[total]
      if (target === total) {
        set({
          game: last,
          selected: null,
          legalMoves: [],
          pendingPromotion: null,
          queuedMove: null,
        })
        return
      }
      const position = undoStack[target]
      if (!position) return
      set({
        game: position,
        selected: null,
        legalMoves: [],
        pendingPromotion: null,
        queuedMove: null,
      })
    },

    joinOnline: (code) => {
      if (get().online?.code === code) return
      room?.close()
      set({
        view: 'play',
        makerTab: 'board',
        // The room's own time control arrives with the hello.
        clock: NO_CLOCK,
        clockState: initialClockState(NO_CLOCK, get().variant),
        online: {
          code,
          seat: null,
          status: 'connecting',
          connected: false,
          presence: [false, false],
          watchers: 0,
          error: null,
          chat: [],
          offer: null,
        },
        selected: null,
        legalMoves: [],
        pendingPromotion: null,
      })
      pushRoute('play', 'board', code)
      room = connect(code, {
        onOpenChange: (connected) => {
          const current = get().online
          if (!current || current.code !== code) return
          set({ online: { ...current, connected, error: connected ? null : current.error } })
        },
        onMessage: (message) => receive(code, message),
      })
    },

    leaveOnline: () => {
      room?.close()
      room = null
      if (!get().online) return
      // Back to this browser's own settings; the room's clock stays with it.
      const clock = loadClockSettings()
      set({
        online: null,
        clock,
        clockState: initialClockState(clock, get().variant),
      })
    },

    startOnlineGame: async (seat) => {
      const variant = normalizeVariant(get().variant) ?? get().variant
      if (variant.teams.length !== 2) throw new Error('needs_two_teams')
      const validation = validateVariant(variant)
      if (!validation.ok) {
        throw new ApiError(
          'bad_variant',
          validation.errors[0] ?? 'The variant is not playable.',
          validation.errors.slice(0, 8),
        )
      }
      // The proof is the only thing standing between a script and a thousand
      // rooms, so it is asked for before the request goes out.
      const proof = await proveWork()
      const created = await createRoom(variant, proof, get().clock, seat)
      writeSeatToken(created.code, created.token)
      get().joinOnline(created.code)
      return created
    },

    resignOnline: () => room?.send({ t: 'resign' }),

    offerOnlineUndo: () => room?.send({ t: 'offer', kind: 'undo' }),
    offerOnlineRematch: () => {
      const { online, game } = get()
      if (!online?.connected || online.seat === null || !game.winner || online.offer) return
      room?.send({ t: 'offer', kind: 'rematch' })
    },
    respondOnlineOffer: (accept) => {
      const offer = get().online?.offer
      if (!offer) return
      room?.send({ t: 'offer-response', kind: offer.kind, accept })
      if (!accept) set({ online: get().online ? { ...get().online!, offer: null } : null })
    },
    sendOnlineChat: (text) => {
      const trimmed = text.trim()
      if (!trimmed) return
      room?.send({ t: 'chat', text: trimmed })
    },

    undo: () => {
      // A shared game has no undo: the other player has already seen the move.
      if (get().online) return
      const { game, undoStack, bot, botSide } = get()
      // The history holds the opening and every position after it, so the one
      // before the position the game is on is in it.
      const ply = game.moveHistory.length
      if (ply === 0) return
      let target = ply - 1
      const before = undoStack[target]
      // When the bot is playing, take back its move and the human's with it,
      // so it is the human's turn again.
      if (before && isBotTeam(bot, before.turn, botSide) && target >= 1) target -= 1
      // Undo a forced pass with the move that caused it, or it immediately plays again.
      target = undoPly(game.moveHistory, target)
      const prev = undoStack[target]
      if (!prev) return
      const { clockState } = get()
      set({
        game: prev,
        undoStack: undoStack.slice(0, target + 1),
        moveClocks: get().moveClocks.slice(0, target),
        // The side now to move thinks again — the time spent reviewing is not
        // charged to it, the same as when a room grants the take-back.
        ...(clockState.running
          ? { clockState: { ...clockState, lastMoveAt: Date.now() } }
          : {}),
        selected: null,
        legalMoves: [],
        queuedMove: null,
        pendingPromotion: null,
      })
    },

    setBot: (patch) => {
      const bot = { ...get().bot, ...patch }
      saveBotSettings(bot)
      set({ bot, botSide: sideFor(bot, get().variant, get().botSide) })
    },

    setBotThinking: (botThinking) => set({ botThinking }),
    setOpponentOpen: (opponentOpen) => set({ opponentOpen }),

    setBoardAnimating: (busy) => {
      if (busy) {
        set({ boardAnimating: true })
        return
      }
      const queued = get().queuedMove
      if (!queued) {
        set({ boardAnimating: false })
        return
      }
      // The board is free again, so the waiting move can be played.
      set({ boardAnimating: false, queuedMove: null })
      get().playMove(queued.move, queued.origin, queued.promotionTypeId)
    },

    setClock: (settings) => {
      // An online game's time control came with the link.
      if (get().online) return
      saveClockSettings(settings)
      set({
        clock: settings,
        clockState: initialClockState(settings, get().variant),
      })
    },

    tickClock: () => {
      const { clock, clockState, game } = get()
      if (!clockIsOn(clock) || game.winner) return
      if (!clockState.running || clockState.lastMoveAt === null) return
      const now = Date.now()
      const elapsed = now - clockState.lastMoveAt!
      if (elapsed <= 0) return
      const side = game.turn
      if (flagFell(clockState, side, now)) {
        if (get().online) {
          // The room calls the flag; the display just holds at zero until it
          // says so.
          set({ clockState: projectedClock(clockState, side, now) })
          return
        }
        const fallen = flagFall(game, clockState, side)
        set({
          clockState: fallen.clock,
          game: fallen.game,
          selected: null,
          legalMoves: [],
        })
        return
      }
      set({ clockState: projectedClock(clockState, side, now) })
    },

    addCurrentToLibrary: (name) => {
      const { variant, library } = get()
      const savedName = (name ?? variant.name).trim() || variant.name
      const normalized = savedName.toLowerCase()
      const existing = library.find((entry) => entry.name.trim().toLowerCase() === normalized)
      const entry: SavedVariant = {
        id: existing?.id ?? uid(),
        name: savedName,
        updatedAt: Date.now(),
        variant: structuredClone({ ...variant, name: savedName }),
      }
      const next = [
        entry,
        ...library.filter((item) => item.name.trim().toLowerCase() !== normalized),
      ]
      saveLibrary(next)
      set({ library: next, variant: { ...variant, name: entry.name } })
      saveVariant({ ...variant, name: entry.name })
    },

    loadFromLibrary: (id) => {
      const entry = get().library.find((l) => l.id === id)
      if (entry) commit(structuredClone(entry.variant))
    },

    deleteFromLibrary: (id) => {
      const next = get().library.filter((l) => l.id !== id)
      saveLibrary(next)
      set({ library: next })
    },

    importVariant: (json) => {
      try {
        const parsed = JSON.parse(json)
        const normalized = localVariant(parsed)
        if (!normalized) return { ok: false, error: 'That JSON is not a valid variant.' }
        commit(normalized)
        return { ok: true }
      } catch (e) {
        return { ok: false, error: (e as Error).message }
      }
    },

    exportVariant: () => JSON.stringify(get().variant, null, 2),

    exportGcnOptions: () => {
      const { clock, clockState, game, gameStartedAt, moveClocks, undoStack, puzzleStart } = get()
      const timed = clockIsOn(clock)
      const slicedClocks = moveClocks.slice(0, game.moveHistory.length)
      const lastPlayedAt = slicedClocks[slicedClocks.length - 1]?.playedAt
      const customStart = !!(game.positionCounts || game.priorMove || game.plyOffset)
      const undoStart = undoStack[0]
      const candidates = [
        puzzleStart,
        // A reconnecting or spectating client has only the current position in
        // its undo stack. When the complete move list is present, replaying
        // from the variant setup preserves the earlier moves and their clocks.
        ...(undoStart && undoStart !== game ? [undoStart] : []),
        ...(!customStart ? [createInitialState(game.variant)] : []),
        ...(undoStart ? [undoStart] : []),
      ].filter((start, index, all): start is GameState => !!start && all.indexOf(start) === index)
      const startCandidate = candidates.find((start) => gameDescendsFrom(start, game))
      return {
        meta: {
          players: game.variant.teams.map((team) => ({ team: team.id, name: team.name })),
          startedAt: gameStartedAt,
          endedAt: game.winner ? (lastPlayedAt ?? new Date().toISOString()) : undefined,
          source: 'goonchess',
        },
        clock: timed
          ? { initialMs: clock.minutes * 60_000, incrementMs: clock.increment * 1000, delayMs: 0 }
          : undefined,
        moveClocks: slicedClocks,
        startState: startCandidate,
        clockMs: timed && game.winner ? { ...clockState.times } : undefined,
      }
    },
    exportGcn: () => toGcn(get().game, get().exportGcnOptions()),
    exportGcnBinary: () => toGcnBinary(get().game, get().exportGcnOptions()),
    exportGcnJson: () => toGcnJson(get().game, get().exportGcnOptions()),
  }
})

/**
 * A game the URL carries is kept only while it is still the game on the
 * board. Stepping through its moves is still that game; the first move off
 * the sheet — or another variant or game entirely — drops it from the hash.
 */
useAppStore.subscribe((state, prev) => {
  if (state.game === prev.game) return
  if (typeof window === 'undefined' || !window.location.hash) return
  if (positionKey(state.game) === positionKey(prev.game)) return
  if (prev.undoStack.includes(state.game)) return
  clearHash()
})

/**
 * The position the game is actually on — the top of the history, not the one
 * being reviewed. Read it through `useAppStore(selectLatestGame)`.
 */
export const selectLatestGame = (s: AppState): GameState =>
  s.undoStack[s.undoStack.length - 1] ?? s.game

/** The seat the human plays from — online or against the bot — or null for a
 * spectator, who watches every side. */
export const selectViewerSeat = (s: AppState): number | null =>
  s.online ? s.online.seat : humanSeatFor(s.variant, s.bot, s.botSide)

function applyThemeToDom(theme: Theme) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  const edgeColor = theme === 'dark' ? '#000000' : '#ffffff'
  root.style?.setProperty?.('--edge-top', edgeColor)
  root.style?.setProperty?.('--edge-bottom', edgeColor)
  const themeMeta = document.querySelector?.<HTMLMetaElement>('meta[name="theme-color"]')
  if (themeMeta) themeMeta.content = edgeColor
}
