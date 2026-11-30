import { useEffect, useRef, useState } from "react"
import { toast } from 'sonner'
import { Bot, ChevronLeft, ChevronRight, ClipboardCopy, Download, FileText, Film, ImageIcon, Loader2, RotateCcw, Undo2, Trophy, FlipHorizontal2, Timer } from 'lucide-react'
import { GameBoard } from './GameBoard'
import { AnalysisPanel } from './AnalysisPanel'
import { LiveAnnouncer } from './LiveAnnouncer'
import { StatsPanel } from './StatsPanel'
import { CommunityPanel } from './CommunityPanel'
import { BotPlayer } from './BotPlayer'
import { ClockFor, ClockTicker } from './ClockTicker'
import { PieceGlyph } from './PieceGlyph'
import { WinConfetti } from './WinConfetti'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Separator } from './ui/separator'
import { Alert, AlertDescription, AlertTitle } from './ui/alert'
import { Label } from './ui/label'
import { ResponsivePanel } from './ui/bottom-sheet'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { useMediaQuery } from '@/lib/mediaQuery'
import { copyText } from '@/lib/clipboard'
import { useAppStore, selectViewerSeat } from '@/store/useAppStore'
import { OnlineBar } from './OnlineBar'
import { cn } from '@/lib/utils'
import { LEVELS, type BotLevel } from '@/engine/ai/search'
import { botLevelFor, isBotTeam, type BotSettings } from '@/engine/ai/botSettings'
import { CLOCK_PRESETS, clockIsOn } from '@/lib/clock'
import { toFen } from '@/lib/fen'
import { toPgn } from '@/lib/pgn'
import { downloadBlob, fileNameFor, positionName, renderBoardImage } from '@/lib/image'
import { playSound } from '@/lib/sound'
import { isPocketSquare, type GameState, type TeamConfig, type Variant } from '@/engine/types'

const ACTION_BUTTON_CLASS = 'h-11 min-h-11 w-full flex-col gap-0.5 px-1 text-xs md:h-8 md:min-h-8 md:w-auto md:flex-row md:gap-1.5 md:px-2.5'

const STATUS_TEXT: Partial<Record<GameState['status'], string>> = {
  checkmate: 'Checkmate',
  'royal-captured': 'Royal captured',
  eliminated: 'Army eliminated',
  points: 'Point target reached',
  stalemate: 'Stalemate — draw',
  timeout: 'Time ran out',
  threefold: 'Draw by threefold repetition',
  center: 'The king took the hill',
  'three-check': 'The third check',
  antichess: 'No pieces, or no move to make',
  race: 'The king reached the far rank',
  resign: 'Resigned',
  'predator-kill': 'The King slew the Predator',
  'predator-depletion': 'The Predator ate every pawn and minor piece',
  jealousy: 'The jealous King exploded',
}

/**
 * One side's nameplate: colour, name, clock, and what it has captured — or
 * what it still holds, in Crazyhouse.
 */
function TeamPlate({
  team,
  other,
  variant,
  game,
  crazyhouse,
  threeCheck,
  pocketPick,
  dark,
}: {
  team: TeamConfig
  other: TeamConfig
  variant: Variant
  game: GameState
  crazyhouse: boolean
  threeCheck: boolean
  pocketPick: string | null
  dark: boolean
}) {
  const selectPocket = useAppStore((s) => s.selectPocket)
  const value = (typeId: string) =>
    variant.pieceTypes.find((p) => p.id === typeId)?.value ?? 0
  const lost = game.captured
    .filter((c) => c.team === team.id)
    .sort((a, b) => a.typeId.localeCompare(b.typeId))
  const material = lost.reduce((sum, c) => sum + value(c.typeId), 0)
  // The difference, not what each side has taken: equal material shows nothing.
  const advantage =
    game.captured.filter((c) => c.team === other.id).reduce((sum, c) => sum + value(c.typeId), 0) -
    material
  const pocket = Object.entries(game.hands?.[team.id] ?? {}).filter(([, count]) => count > 0)
  return (
    <div
      className={cn(
        'pixel-inset-panel flex w-full max-w-xl items-center gap-2 rounded-lg px-2.5 py-1.5 sm:gap-3 sm:px-3 sm:py-2',
        game.turn === team.id && !game.winner
          ? 'border-foreground bg-secondary ring-1 ring-foreground/15'
          : 'bg-card',
      )}
    >
      <span
        className="size-2.5 rounded-full ring-1 ring-black/20"
        style={{ backgroundColor: team.color }}
      />
      <span className="min-w-0 truncate text-sm font-medium">{team.name}</span>
      {threeCheck && (
        <span className="text-muted-foreground text-xs tabular-nums" title="Checks given">
          {game.checks?.[team.id] ?? 0}/3 checks
        </span>
      )}
      <span className="shrink-0 font-semibold [&>span]:text-sm sm:[&>span]:text-base">
        <ClockFor team={team.id} />
      </span>
      <div className="scrollbar-none flex min-w-0 flex-1 items-center justify-end gap-1 overflow-x-auto">
        {crazyhouse ? (
          pocket.length === 0 ? (
            <span className="text-muted-foreground text-xs">Pocket empty</span>
          ) : (
            pocket.map(([typeId, count]) => {
              const pt = variant.pieceTypes.find((p) => p.id === typeId)
              const held = pocketPick === typeId
              const canDrop = !game.winner && game.turn === team.id
              return (
                <button
                  key={typeId}
                  type="button"
                  title={`${pt?.name ?? 'Piece'} in the pocket — tap to pick it up`}
                  aria-label={`Drop ${pt?.name ?? 'piece'} (${count} in pocket)`}
                  aria-pressed={held}
                  onClick={() => selectPocket(typeId)}
                  disabled={!canDrop}
                  className={cn(
                    'flex min-h-10 min-w-10 items-center justify-center gap-0.5 rounded-md border px-2 py-1 transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11',
                    held ? 'border-foreground bg-secondary' : 'border-transparent hover:bg-muted',
                    !canDrop && 'opacity-60',
                  )}
                >
                  <PieceGlyph
                    piece={pt}
                    teamIndex={variant.teams.findIndex((t) => t.id === team.id)}
                    size={18}
                    contained
                    smooth
                  />
                  <span className="text-xs tabular-nums">×{count}</span>
                </button>
              )
            })
          )
        ) : (
          Object.entries(
            lost.reduce(
              (g, c) => {
                ;(g[c.typeId] ??= []).push(c)
                return g
              },
              {} as Record<string, typeof lost>,
            ),
          ).map(([typeId, grp]) => {
            const pt = variant.pieceTypes.find((p) => p.id === typeId)
            return (
              <div key={typeId} className="flex -space-x-2">
                {grp.map((_c, i) => (
                  <span key={i} title={pt?.name}>
                    <PieceGlyph piece={pt} teamIndex={dark ? 0 : 1} size={18} muted contained smooth />
                  </span>
                ))}
              </div>
            )
          })
        )}
      </div>
      {advantage !== 0 && (
        <span className="text-muted-foreground text-xs tabular-nums">
          {advantage > 0 ? '+' : ''}
          {advantage} pts
        </span>
      )}
    </div>
  )
}

/** The three strengths, as a compact row of buttons. */
function StrengthButtons({
  level,
  onChange,
}: {
  level: BotLevel
  onChange: (level: BotLevel) => void
}) {
  return (
    <ToggleGroup
      type="single"
      className="shrink-0"
      value={level}
      onValueChange={(value) => value && onChange(value as BotLevel)}
    >
      {(Object.keys(LEVELS) as BotLevel[]).map((option) => (
        <ToggleGroupItem key={option} value={option} className="flex-1 py-1 px-2 text-xs">
          {LEVELS[option].label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/**
 * The score sheet: every move of the game, clickable to go back to that
 * position. It is its own component so it can sit in the sidebar on a wide
 * screen and in a tab on a narrow one.
 */
function MoveHistoryCard() {
  const game = useAppStore((s) => s.game)
  const variant = useAppStore((s) => s.variant)
  const undoStack = useAppStore((s) => s.undoStack)
  const jumpToPly = useAppStore((s) => s.jumpToPly)
  // The moves of the whole game, even when the board has been moved back to an
  // earlier position.
  const fullMoves = undoStack[undoStack.length - 1]?.moveHistory ?? game.moveHistory
  const currentPly = game.moveHistory.length
  const moveHistoryRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = moveHistoryRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
  }, [fullMoves.length])

  return (
    <Card className="py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-sm">Move history</CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        <Separator className="mb-2" />
        <div ref={moveHistoryRef} className="scroll-region max-h-48 min-h-12 overflow-y-auto pr-1">
          {fullMoves.length === 0 ? (
            <p className="text-xs text-muted-foreground">No moves yet.</p>
          ) : (
            <ol className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => jumpToPly(0)}
                  className={cn(
                    'flex min-h-10 w-full items-baseline gap-2 rounded px-2.5 py-2 text-left font-mono text-xs transition-colors hover:bg-accent',
                    currentPly === 0 && 'bg-accent',
                  )}
                >
                  <span className="w-5 text-right text-muted-foreground">0</span>
                  <span className="w-10 truncate text-muted-foreground">start</span>
                  <span className="text-muted-foreground">the opening position</span>
                </button>
              </li>
              {fullMoves.map((rec, i) => {
                const ply = i + 1
                const current = ply === currentPly
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => jumpToPly(ply)}
                      title="Go to this position"
                      className={cn(
                        'flex min-h-10 w-full items-baseline gap-2 rounded px-2.5 py-2 text-left font-mono text-xs transition-colors hover:bg-accent',
                        current && 'bg-accent',
                        i % 2 === 0 ? 'dark:bg-white/5' : 'bg-black/5 dark:bg-transparent',
                      )}
                    >
                      <span className="w-5 text-right text-muted-foreground">{ply}</span>
                      <span className="w-10 truncate text-muted-foreground">
                        {variant.teams.find((t) => t.id === rec.team)?.name ?? rec.team}
                      </span>
                      <span>{rec.notation}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </CardContent>
    </Card>
  )
}


/** A one-row move strip for phones: step with the arrows or tap a move chip. */
function MoveTicker() {
  const game = useAppStore((s) => s.game)
  const undoStack = useAppStore((s) => s.undoStack)
  const jumpToPly = useAppStore((s) => s.jumpToPly)
  const fullMoves = undoStack[undoStack.length - 1]?.moveHistory ?? game.moveHistory
  const currentPly = game.moveHistory.length
  const stripRef = useRef<HTMLDivElement>(null)
  const [fades, setFades] = useState({ left: false, right: false })

  useEffect(() => {
    const strip = stripRef.current
    const chip = strip?.querySelector<HTMLElement>('[data-current="true"]')
    if (!strip || !chip) return
    // Nearest-edge scrolling moves the strip as little as possible — centering
    // would slide every pill sideways on each move and slice the leftmost one
    // in half even when only a few moves were played.
    chip.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  }, [currentPly, fullMoves.length])

  // Soft edge fades turn clipped pills into a deliberate overflow cue: the
  // fade only appears on a side that actually has more pills hidden behind it.
  useEffect(() => {
    const strip = stripRef.current
    if (!strip) return
    const update = () => {
      const max = strip.scrollWidth - strip.clientWidth
      setFades({ left: strip.scrollLeft > 4, right: strip.scrollLeft < max - 4 })
    }
    update()
    strip.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(strip)
    return () => {
      strip.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [fullMoves.length])

  return (
    <div className="flex w-full max-w-xl items-center gap-2 lg:hidden" aria-label="Move navigation">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 shrink-0"
        aria-label="Previous move"
        disabled={currentPly === 0}
        onClick={() => jumpToPly(currentPly - 1)}
      >
        <ChevronLeft />
      </Button>
      <div
        ref={stripRef}
        className="pixel-inset-panel scroll-region scrollbar-none scroll-pl-2 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto rounded-xl bg-card px-2 py-1"
        style={(() => {
          const mask =
            fades.left && fades.right
              ? 'linear-gradient(to right, transparent, black 24px, black calc(100% - 24px), transparent)'
              : fades.left
                ? 'linear-gradient(to right, transparent, black 24px)'
                : fades.right
                  ? 'linear-gradient(to right, black calc(100% - 24px), transparent)'
                  : undefined
          return { maskImage: mask, WebkitMaskImage: mask }
        })()}
      >
        {fullMoves.length === 0 ? (
          <span className="text-muted-foreground flex min-h-10 items-center px-2 text-xs">No moves yet.</span>
        ) : (
          <>
            <button
              type="button"
              data-current={currentPly === 0}
              onClick={() => jumpToPly(0)}
              className={cn(
                'min-h-10 shrink-0 rounded-md px-2.5 font-mono text-xs transition-colors hover:bg-accent',
                currentPly === 0 ? 'bg-accent font-semibold' : 'text-muted-foreground',
              )}
            >
              Start
            </button>
            {fullMoves.map((rec, index) => {
              const ply = index + 1
              const current = ply === currentPly
              return (
                <button
                  key={index}
                  type="button"
                  data-current={current}
                  title={`Go to move ${ply}: ${rec.notation}`}
                  onClick={() => jumpToPly(ply)}
                  className={cn(
                    'min-h-10 shrink-0 rounded-md px-2.5 font-mono text-xs transition-colors hover:bg-accent',
                    current ? 'bg-accent font-semibold' : 'text-muted-foreground',
                  )}
                >
                  {rec.notation}
                </button>
              )
            })}
          </>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 shrink-0"
        aria-label="Next move"
        disabled={currentPly >= fullMoves.length}
        onClick={() => jumpToPly(currentPly + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  )
}

export function PlayView() {
  const game = useAppStore((s) => s.game)
  const theme = useAppStore((s) => s.theme)
  const variant = useAppStore((s) => s.variant)
  const threeCheck = variant.winConditions.some((w) => w.kind === 'threeCheck')
  const crazyhouse = !!variant.rules?.includes('crazyhouse')
  const selected = useAppStore((s) => s.selected)
  const legalMoves = useAppStore((s) => s.legalMoves)
  // A drop waits on the off-board square: no real square is ever selected.
  const pocketPick =
    selected && isPocketSquare(selected)
      ? legalMoves[0]?.drop?.typeId ?? null
      : null
  const resetGame = useAppStore((s) => s.resetGame)
  const undo = useAppStore((s) => s.undo)
  const online = useAppStore((s) => s.online)
  // A shared game cannot be taken back: the other player already saw the move.
  const canUndo = useAppStore((s) => s.undoStack.length > 1) && !online
  const turnView = useAppStore((s) => s.turnView)
  const setTurnView = useAppStore((s) => s.setTurnView)
  const bot = useAppStore((s) => s.bot)
  const botSide = useAppStore((s) => s.botSide)
  // The viewer's team sits at the bottom of the board — a shared game's seat,
  // or the human's side against a single bot — so the nameplates follow the
  // flip: own team below, opponent above.
  const viewerSeat = useAppStore(selectViewerSeat)
  const seatFlipped = viewerSeat !== null && viewerSeat % 2 === 1
  const topTeamIndex = seatFlipped ? 0 : 1
  const bottomTeamIndex = seatFlipped ? 1 : 0
  const setBot = useAppStore((s) => s.setBot)
  const clock = useAppStore((s) => s.clock)
  const setClock = useAppStore((s) => s.setClock)
  const botThinking = useAppStore((s) => s.botThinking)
  const opponentOpen = useAppStore((s) => s.opponentOpen)
  const setOpponentOpen = useAppStore((s) => s.setOpponentOpen)
  const undoStack = useAppStore((s) => s.undoStack)
  const exportGcn = useAppStore((s) => s.exportGcn)
  const exportGcnBinary = useAppStore((s) => s.exportGcnBinary)
  const exportGcnJson = useAppStore((s) => s.exportGcnJson)
  const soundPack = useAppStore((s) => s.soundPack)
  const [exportOpen, setExportOpen] = useState(false)
  const [pgnExport, setPgnExport] = useState<{ text: string; filename: string } | null>(null)
  const [gcnExport, setGcnExport] = useState<{ text: string; binary: Uint8Array; json: string; filename: string } | null>(null)
  /** Fraction of the game video already rendered, while it records. */
  const [rendering, setRendering] = useState<number | null>(null)
  const exportTriggerRef = useRef<HTMLButtonElement>(null)

  const prevWinner = useRef(game.winner)

  useEffect(() => {
    if (game.winner && game.winner !== prevWinner.current) {
      playSound(game.winner === 'draw' ? 'draw' : 'win')
    }
    prevWinner.current = game.winner
  }, [game.winner])

  useEffect(() => {
    if (game.winner) {
      toast.message(game.winner === 'draw' ? 'Draw' : `${game.winner} wins`, {
        description: STATUS_TEXT[game.status] ?? '',
      })
    }
  }, [game.winner, game.status])

  // Wide screens get the whole sidebar; narrow ones get a tab strip, so the
  // page is not one long column under the board.
  const wide = useMediaQuery('(min-width: 1024px)')

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
      <WinConfetti />
      <BotPlayer />
      <ClockTicker />
      <Dialog open={pgnExport !== null} onOpenChange={(open) => !open && setPgnExport(null)}>
        <DialogContent
          className="sm:max-w-xl [&>[data-slot=dialog-close]]:-m-3.5 [&>[data-slot=dialog-close]]:p-3.5"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            exportTriggerRef.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="size-4" /> Export game as PGN
            </DialogTitle>
            <DialogDescription>
              View the game notation, copy it, or download a .pgn file.
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-3">
            <Label htmlFor="export-pgn">Game PGN</Label>
            <Textarea
              id="export-pgn"
              readOnly
              value={pgnExport?.text ?? ''}
              className="h-64 max-h-[34dvh] min-h-24 field-sizing-fixed font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                className="min-h-11 w-full sm:w-auto"
                onClick={async () => {
                  if (!pgnExport) return
                  await copyText(pgnExport.text, 'PGN')
                }}
              >
                <ClipboardCopy /> Copy PGN
              </Button>
              <Button
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                onClick={() => {
                  if (!pgnExport) return
                  downloadBlob(
                    new Blob([pgnExport.text], { type: 'application/x-chess-pgn;charset=utf-8' }),
                    pgnExport.filename,
                  )
                  toast.success('Game saved as PGN')
                }}
              >
                <Download /> Download PGN
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={gcnExport !== null} onOpenChange={(open) => !open && setGcnExport(null)}>
        <DialogContent
          className="sm:max-w-xl [&>[data-slot=dialog-close]]:-m-3.5 [&>[data-slot=dialog-close]]:p-3.5"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            exportTriggerRef.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="size-4" /> Export game as GCN
            </DialogTitle>
            <DialogDescription>
              Copy the transport string, download compact binary protobuf, or download editable ProtoJSON.
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-3">
            <Label htmlFor="export-gcn">Game GCN</Label>
            <Textarea
              id="export-gcn"
              readOnly
              value={gcnExport?.text ?? ''}
              className="h-40 max-h-[30dvh] min-h-24 field-sizing-fixed font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                className="min-h-11 w-full sm:w-auto"
                onClick={async () => {
                  if (!gcnExport) return
                  await copyText(gcnExport.text, 'GCN')
                }}
              >
                <ClipboardCopy /> Copy GCN
              </Button>
              <Button
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                onClick={() => {
                  if (!gcnExport) return
                  downloadBlob(new Blob([gcnExport.binary as BlobPart], { type: 'application/x-protobuf' }), gcnExport.filename)
                  toast.success('Game saved as GCN')
                }}
              >
                <Download /> Download .gcn
              </Button>
              <Button
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                onClick={() => {
                  if (!gcnExport) return
                  downloadBlob(
                    new Blob([gcnExport.json], { type: 'application/json;charset=utf-8' }),
                    gcnExport.filename.replace(/\.gcn$/, '.gcn.json'),
                  )
                  toast.success('Game saved as GCN JSON')
                }}
              >
                <Download /> Download .gcn.json
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <div className="flex min-w-0 flex-col items-center gap-2.5 lg:gap-4">
        <OnlineBar />
        {game.winner && (
          <Alert className="w-full max-w-xl">
            <Trophy className="size-4" />
            <AlertTitle>
              {game.winner === 'draw'
                ? 'Draw'
                : `${variant.teams.find((t) => t.id === game.winner)?.name ?? game.winner}${
                    isBotTeam(bot, game.winner, botSide) ? ' (bot)' : ''
                  } wins`}
            </AlertTitle>
            <AlertDescription className="flex items-center justify-between gap-4">
              <span>{STATUS_TEXT[game.status] ?? 'Game over'}</span>
              <Button
                size="sm"
                onClick={resetGame}
                disabled={!!online && (
                  !online.connected || online.seat === null ||
                  (!!online.offer && (online.offer.kind !== 'rematch' || online.offer.from === online.seat))
                )}
              >
                {online?.offer?.kind === 'rematch'
                  ? online.offer.from === online.seat ? 'Rematch requested' : 'Accept rematch'
                  : 'Play again'}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <TeamPlate
          team={variant.teams[topTeamIndex]}
          other={variant.teams[bottomTeamIndex]}
          variant={variant}
          game={game}
          crazyhouse={crazyhouse}
          threeCheck={threeCheck}
          pocketPick={pocketPick}
          dark={theme === 'dark'}
        />
        <div className="w-full">
          <GameBoard />
        </div>
        <TeamPlate
          team={variant.teams[bottomTeamIndex]}
          other={variant.teams[topTeamIndex]}
          variant={variant}
          game={game}
          crazyhouse={crazyhouse}
          threeCheck={threeCheck}
          pocketPick={pocketPick}
          dark={theme === 'dark'}
        />
        <MoveTicker />
        <div className={cn('w-full max-w-xl gap-2 md:flex md:w-auto md:flex-wrap md:items-center md:justify-center', online ? 'flex' : 'grid grid-cols-3')}>
          {!online && (
            <>
              <Button variant="outline" size="sm" className={cn('order-2 md:order-none', ACTION_BUTTON_CLASS)} onClick={resetGame}>
                <RotateCcw /> Restart
              </Button>
              <Button variant="outline" size="sm" className={cn('order-1 md:order-none', ACTION_BUTTON_CLASS)} onClick={undo} disabled={!canUndo}>
                <Undo2 /> Undo
              </Button>
            </>
          )}

          {!online && (
          <ResponsivePanel
              open={opponentOpen}
              onOpenChange={setOpponentOpen}
              trigger={
                <Button variant={bot.mode === 'off' ? 'outline' : 'secondary'} size="sm" className={cn('order-3 md:order-none', ACTION_BUTTON_CLASS)}>
                {botThinking ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Bot />
                )}
                {bot.mode === 'all'
                    ? 'Bot vs Bot'
                    : bot.mode === 'one'
                      ? bot.side === 'random'
                        ? 'Bot · Random'
                        : `Bot · ${variant.teams.find((t) => t.id === bot.side)?.name ?? ''}`
                      : 'Opponent'}
              </Button>
              }
              title="Opponent"
              description="Choose whether you play a friend, one bot, or watch bots play."
              popoverClassName="w-80"
            >
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="hidden md:block">
                    <Label className="text-sm">Opponent</Label>
                  </div>
                  <ToggleGroup
                    type="single"
                    className="w-full"
                    value={bot.mode}
                    onValueChange={(value) => {
                      if (!value) return
                      const mode = value as BotSettings['mode']
                      setBot({
                        mode,
                        side:
                          mode === 'one'
                            ? (bot.side ?? variant.teams[1]?.id ?? null)
                            : bot.side,
                      })
                    }}
                  >
                    <ToggleGroupItem value="off" className="flex-1 py-1 px-2">
                      Two players
                    </ToggleGroupItem>
                    <ToggleGroupItem value="one" className="flex-1 py-1 px-2">
                      One bot
                    </ToggleGroupItem>
                    <ToggleGroupItem value="all" className="flex-1 py-1 px-2">
                      Bot vs Bot
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>

                {bot.mode === 'one' && (
                  <div className="space-y-2">
                    {variant.teams.length === 2 ? (
                      <>
                        <Label className="text-sm">You play</Label>
                        <ToggleGroup
                          type="single"
                          className="w-full"
                          // The bot holds the other side, so the pick is read
                          // and written as the bot's team.
                          value={
                            bot.side === 'random'
                              ? 'random'
                              : (variant.teams.find((t) => t.id !== bot.side)?.id ?? '')
                          }
                          onValueChange={(value) => {
                            if (!value) return
                            setBot({
                              side:
                                value === 'random'
                                  ? 'random'
                                  : (variant.teams.find((t) => t.id !== value)?.id ?? null),
                            })
                          }}
                        >
                          {variant.teams.map((team) => (
                            <ToggleGroupItem key={team.id} value={team.id} className="flex-1 py-1 px-2">
                              {team.name}
                            </ToggleGroupItem>
                          ))}
                          <ToggleGroupItem value="random" className="flex-1 py-1 px-2">
                            Random
                          </ToggleGroupItem>
                        </ToggleGroup>
                      </>
                    ) : (
                      <>
                        <Label className="text-sm">The bot plays</Label>
                        <ToggleGroup
                          type="single"
                          className="w-full"
                          value={bot.side ?? ''}
                          onValueChange={(value) => value && setBot({ side: value })}
                        >
                          {variant.teams.map((team) => (
                            <ToggleGroupItem key={team.id} value={team.id} className="flex-1 py-1 px-2">
                              {team.name}
                            </ToggleGroupItem>
                          ))}
                          <ToggleGroupItem value="random" className="flex-1 py-1 px-2">
                            Random
                          </ToggleGroupItem>
                        </ToggleGroup>
                      </>
                    )}
                    {bot.side === 'random' && (
                      <p className="text-xs text-muted-foreground">
                        {botSide
                          ? `This game the bot has ${variant.teams.find((t) => t.id === botSide)?.name ?? botSide} — you have the rest. A new game rolls again.`
                          : 'A new game rolls the side again.'}
                      </p>
                    )}
                  </div>
                )}

                {bot.mode !== 'off' && (
                  <div className="space-y-2">
                    <Label className="text-sm">Strength</Label>
                    {bot.mode === 'all'
                      ? variant.teams.map((team) => (
                          <div key={team.id} className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm">{team.name}</span>
                            <StrengthButtons
                              level={botLevelFor(bot, team.id)}
                              onChange={(level) =>
                                setBot({ levels: { ...bot.levels, [team.id]: level } })
                              }
                            />
                          </div>
                        ))
                      : (
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm">Bot</span>
                            <StrengthButtons
                              level={bot.level}
                              onChange={(level) => setBot({ level })}
                            />
                          </div>
                        )}
                    <p className="text-xs text-muted-foreground">
                      {bot.mode === 'all'
                        ? ''
                        : LEVELS[bot.level].hint}
                    </p>
                  </div>
                )}

                <Separator />
                <p className="text-xs text-muted-foreground">
                  {bot.mode === 'all'
                    ? ''
                    : "The bot plays with Goonchess's own rules engine, so it works in every variant — custom pieces, portals, blasts and all."}
                </p>
              </div>
          </ResponsivePanel>
          )}

          <ResponsivePanel
              open={exportOpen}
              onOpenChange={setExportOpen}
              trigger={
                <Button ref={exportTriggerRef} variant="outline" size="sm" className={cn('order-6 md:order-none', ACTION_BUTTON_CLASS)}>
                <Download /> Export
              </Button>
              }
              title="Export"
              description="Save or copy this position and game."
              popoverClassName="w-72"
              onCloseAutoFocus={(event) => {
                if (pgnExport) event.preventDefault()
              }}
            >
              <div className="space-y-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 w-full justify-start lg:min-h-8"
                  onClick={async () => {
                    const blob = await renderBoardImage(game, {
                      labels: true,
                      highlightLastMove: true,
                    })
                    if (!blob) {
                      toast.error('The board could not be drawn.')
                      return
                    }
                    downloadBlob(blob, fileNameFor(positionName(game), 'png'))
                    toast.success('Position saved as an image')
                  }}
                >
                  <ImageIcon /> Save position as PNG
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 w-full justify-start lg:min-h-8"
                  onClick={() => {
                    setPgnExport({
                      text: toPgn(game),
                      filename: fileNameFor(positionName(game), 'pgn'),
                    })
                    setExportOpen(false)
                  }}
                >
                  <FileText /> View game as PGN
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 w-full justify-start lg:min-h-8"
                  onClick={() => {
                    setGcnExport({
                      text: exportGcn(),
                      binary: exportGcnBinary(),
                      json: exportGcnJson(),
                      filename: fileNameFor(positionName(game), 'gcn'),
                    })
                    setExportOpen(false)
                  }}
                >
                  <FileText /> Export game as GCN
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 w-full justify-start lg:min-h-8"
                  disabled={rendering !== null}
                  onClick={async () => {
                    const states = undoStack.length ? undoStack : [game]
                    if (states.length < 2) {
                      toast.error('Play some moves first — there is nothing to film yet.')
                      return
                    }
                    setRendering(0)
                    try {
                      const { exportGameVideo } = await import('@/lib/videoExport')
                      const blob = await exportGameVideo(states, {
                        packId: soundPack,
                        onProgress: setRendering,
                      })
                      const ext = blob.type === 'video/mp4' ? 'mp4' : 'webm'
                      downloadBlob(blob, fileNameFor(positionName(game), ext))
                      toast.success('Video saved')
                    } catch (cause) {
                      toast.error(
                        cause instanceof Error ? cause.message : 'Video export failed',
                      )
                    } finally {
                      setRendering(null)
                    }
                  }}
                >
                  {rendering !== null ? <Loader2 className="animate-spin" /> : <Film />}
                  {rendering !== null
                    ? `Rendering video… ${Math.round(rendering * 100)}%`
                    : 'Save game as video'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 w-full justify-start lg:min-h-8"
                  onClick={async () => {
                    const fen = toFen(game)
                    if (!fen) {
                      toast.error('This variant cannot be written as FEN.')
                      return
                    }
                    await copyText(fen, 'FEN')
                  }}
                >
                  <ClipboardCopy /> Copy position as FEN
                </Button>
              </div>
          </ResponsivePanel>

          {!online && (
          <ResponsivePanel
              trigger={
                <Button variant={clockIsOn(clock) ? 'secondary' : 'outline'} size="sm" className={cn('order-4 md:order-none', ACTION_BUTTON_CLASS)}>
                <Timer /> Clock
              </Button>
              }
              title="Clock"
              description="Minutes per side, with seconds added after every move."
              popoverClassName="w-80"
            >
              <div className="space-y-3">
                <div className="hidden md:block">
                  <p className="text-sm font-medium">Time control</p>
                  <p className="text-muted-foreground text-xs">
                    Minutes per side, with seconds added after every move. The clock starts with the
                    first move and stops when the game ends.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {CLOCK_PRESETS.map((preset) => (
                    <Button
                      key={preset.label}
                      size="sm"
                      variant={
                        clock.minutes === preset.minutes && clock.increment === preset.increment
                          ? 'secondary'
                          : 'outline'
                      }
                      onClick={() => setClock({ minutes: preset.minutes, increment: preset.increment })}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
                <p className="text-muted-foreground text-xs">
                  Changing the time control restarts the clock.
                </p>
              </div>
          </ResponsivePanel>
          )}

          <ResponsivePanel
              trigger={
                <Button variant={turnView !== 'off' ? 'secondary' : 'outline'} size="sm" className={cn('order-5 md:order-none', ACTION_BUTTON_CLASS)}>
                <FlipHorizontal2 /> Turn view
              </Button>
              }
              title="Turn view"
              description="For two players sharing one screen."
              popoverClassName="w-80"
            >
              <div className="space-y-3">
                <div className="hidden md:block">
                  <p className="text-sm font-medium">Turn view</p>
                  <p className="text-xs text-muted-foreground">
                    For two players sharing one screen. The change happens after each move lands.
                  </p>
                </div>
                <ToggleGroup
                  type="single"
                  className="w-full"
                  value={turnView}
                  onValueChange={(value) => {
                    if (value) setTurnView(value as 'off' | 'board' | 'pieces')
                  }}
                >
                  <ToggleGroupItem value="off" className="flex-1 py-1 px-2">
                    Off
                  </ToggleGroupItem>
                  <ToggleGroupItem value="board" className="flex-1 py-1 px-2">
                    Flip board
                  </ToggleGroupItem>
                  <ToggleGroupItem value="pieces" className="flex-1 py-1 px-2">
                    Turn pieces
                  </ToggleGroupItem>
                </ToggleGroup>
                <p className="text-xs text-muted-foreground">
                  <span className="text-foreground">Flip board</span> rotates the whole board 180° so
                  the side to move is at the bottom. <span className="text-foreground">Turn pieces</span>{' '}
                  keeps the squares still and rotates the pieces to face the player whose turn it is —
                  handy when the opponent sits across an iPad.
                </p>
              </div>
          </ResponsivePanel>
        </div>
      </div>

      <aside className="flex min-w-0 flex-col gap-3 lg:gap-4">
        <LiveAnnouncer />
        {wide ? (
          <>
            <AnalysisPanel />
            <MoveHistoryCard />
            <CommunityPanel />
            <StatsPanel />
          </>
        ) : (
          <Tabs defaultValue="moves">
            <TabsList className="w-full">
              <TabsTrigger value="moves" className="flex-1">
                Moves
              </TabsTrigger>
              <TabsTrigger value="analysis" className="flex-1">
                Analysis
              </TabsTrigger>
              <TabsTrigger value="stats" className="flex-1">
                Stats
              </TabsTrigger>
            </TabsList>
            <TabsContent value="moves">
              <MoveHistoryCard />
            </TabsContent>
            <TabsContent value="analysis">
              <AnalysisPanel />
            </TabsContent>
            <TabsContent value="stats">
              <div className="space-y-3">
                <CommunityPanel />
                <StatsPanel />
              </div>
            </TabsContent>
          </Tabs>
        )}
      </aside>
    </div>
  )
}

