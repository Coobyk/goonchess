import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Copy, Eye, Flag, Loader2, MessageCircle, MoreHorizontal, Radio, Send, Share2, Undo2, WifiOff, X } from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import { Button } from './ui/button'
import { Input } from './ui/input'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
  BottomSheetTrigger,
  ResponsivePanel,
} from './ui/bottom-sheet'
import { cn } from '@/lib/utils'
import { copyText } from '@/lib/clipboard'
import { CHAT_MAX_LENGTH } from '@/lib/protocol'
import { pathFor } from '@/lib/router'
import { useMediaQuery } from '@/lib/mediaQuery'

/**
 * The strip above a shared board: which side you are, whether the other player
 * is here, and the one thing the person who made the link needs — a way to send
 * it. Offers to take a move back or to play again are answered here, and so is
 * the chat.
 */
export function OnlineBar() {
  const online = useAppStore((s) => s.online)
  const variant = useAppStore((s) => s.variant)
  const game = useAppStore((s) => s.game)
  const resign = useAppStore((s) => s.resignOnline)
  const offerUndo = useAppStore((s) => s.offerOnlineUndo)
  const offerRematch = useAppStore((s) => s.offerOnlineRematch)
  const respondOffer = useAppStore((s) => s.respondOnlineOffer)
  const sendChat = useAppStore((s) => s.sendOnlineChat)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const isSm = useMediaQuery('(min-width: 640px)')

  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), 4000)
    return () => window.clearTimeout(timer)
  }, [confirming])

  if (!online) return null

  const other = online.seat === null ? null : (online.seat + 1) % 2
  const myTeam = online.seat === null ? null : variant.teams[online.seat]?.id
  const turnTeam = game.turn
  const myTurn = !!myTeam && turnTeam === myTeam
  const nameOf = (seat: number) => variant.teams[seat]?.name ?? `team ${seat + 1}`
  const gameUrl = `${window.location.origin}${pathFor('play', 'board', online.code)}`

  const copy = async () => {
    if (await copyText(gameUrl, 'Game link')) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    }
  }

  const share = async () => {
    if (typeof navigator.share !== 'function') {
      await copy()
      return
    }
    try {
      await navigator.share({ title: 'Play me on Goonchess', text: 'Join my Goonchess game:', url: gameUrl })
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return
      await copy()
    }
  }

  let tone: 'muted' | 'live' | 'warn' = 'muted'
  if (!online.connected) tone = 'warn'
  else if (online.status === 'playing' && myTurn) tone = 'live'

  let label: string
  if (!online.connected) label = 'Reconnecting…'
  else if (online.status === 'connecting') label = 'Joining the game…'
  else if (online.status === 'spectating') label = 'Watching this game'
  else if (online.status === 'waiting') label = 'Waiting for an opponent'
  else if (online.status === 'over') label = 'Game over'
  else if (myTurn) label = 'Your move'
  else label = 'Waiting for the other player'

  const mobileLabel =
    !online.connected ? 'Reconnecting…'
    : online.status === 'waiting' ? 'Waiting…'
    : online.status === 'playing' && myTurn ? 'Your move'
    : online.status === 'playing' ? 'Waiting…'
    : label

  const statusIcon = !online.connected ? (
    <WifiOff className="size-4 shrink-0" />
  ) : online.status === 'spectating' ? (
    <Eye className="size-4 shrink-0" />
  ) : (
    <Radio className={cn('size-4 shrink-0', tone === 'live' && 'animate-pulse')} />
  )

  const errorText = online.error === 'not_your_turn'
    ? 'That move was not yours to make.'
    : online.error === 'offline'
      ? 'The connection is down — moves are paused until it is back.'
      : online.error
        ? 'The room refused that move. The board was put back.'
        : null

  const chatPanel = (
    <div className="space-y-3">
      <div className="scroll-region max-h-56 space-y-2 overflow-y-auto pr-1" aria-live="polite">
        {online.chat.length === 0 && (
          <p className="text-muted-foreground text-xs">Nothing said yet. Say hello.</p>
        )}
        {online.chat.map((line, index) => (
          <p key={index} className="text-sm leading-snug sm:text-xs">
            <span className={cn('font-medium', line.from === online.seat && 'text-primary')}>
              {line.from === online.seat ? 'You' : nameOf(line.from)}
            </span>{' '}
            {line.text}
          </p>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          sendChat(draft)
          setDraft('')
        }}
      >
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={CHAT_MAX_LENGTH}
          placeholder="Say something…"
          className="min-h-11 text-base"
          aria-label="Chat message"
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="sentences"
        />
        <Button
          type="submit"
          size="icon"
          variant="secondary"
          className="size-11 shrink-0"
          disabled={!draft.trim()}
          aria-label="Send chat message"
        >
          <Send />
        </Button>
      </form>
    </div>
  )

  const chatBadge = online.chat.length > 0 && (
    <span className="bg-primary text-primary-foreground absolute -top-1 -right-1 grid min-w-4 rounded-full px-1 text-[10px] leading-4 font-semibold">
      {online.chat.length > 99 ? '99' : online.chat.length}
    </span>
  )

  const offerText = online.offer?.from === online.seat
    ? `You offered ${online.offer.kind === 'undo' ? 'a take-back' : 'a rematch'} — waiting for an answer.`
    : online.offer?.kind === 'undo'
      ? 'Take the last move back?'
      : 'Play the game again?'

  if (!isSm) {
    return (
      <div className="w-full max-w-xl space-y-2">
        <div
          className={cn(
            'pixel-inset-panel flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm',
            tone === 'live' && 'border-primary/40 bg-primary/5',
            tone === 'warn' && 'border-destructive/40 bg-destructive/5',
          )}
        >
          {statusIcon}
          <span className="min-w-0 flex-1 truncate font-medium">{mobileLabel}</span>
          {!online.connected && <Loader2 className="size-4 shrink-0 animate-spin" />}
          {online.status === 'waiting' ? (
            <span className="flex shrink-0 items-center gap-1.5">
              <Button size="sm" className="min-h-11 px-3" onClick={share}>
                <Share2 /> Share
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="size-10"
                aria-label="Copy game link"
                onClick={copy}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
            </span>
          ) : (
            <span className="flex shrink-0 items-center gap-1.5">
              <ResponsivePanel
                open={chatOpen}
                onOpenChange={setChatOpen}
                trigger={
                  <Button size="icon" variant="ghost" className="relative size-11" aria-label="Chat">
                    <MessageCircle />
                    {chatBadge}
                  </Button>
                }
                title="Chat"
                description="Messages are only for this room."
                popoverClassName="w-72 p-3"
                popoverAlign="end"
              >
                {chatPanel}
              </ResponsivePanel>
              <BottomSheet open={moreOpen} onOpenChange={setMoreOpen}>
                <BottomSheetTrigger asChild>
                  <Button size="icon" variant="ghost" className="size-11" aria-label="More game actions">
                    <MoreHorizontal />
                  </Button>
                </BottomSheetTrigger>
                <BottomSheetContent>
                  <BottomSheetHeader>
                    <BottomSheetTitle>Game actions</BottomSheetTitle>
                    <BottomSheetDescription>
                      Room <span className="font-mono">/g/{online.code}</span>
                    </BottomSheetDescription>
                  </BottomSheetHeader>
                  <div className="space-y-1">
                    <Button
                      variant="ghost"
                      className="min-h-11 w-full justify-start"
                      onClick={() => {
                        void copy()
                        setMoreOpen(false)
                      }}
                    >
                      {copied ? <Check /> : <Copy />} Copy link
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-11 w-full justify-start"
                      onClick={() => {
                        void share()
                        setMoreOpen(false)
                      }}
                    >
                      <Share2 /> Share
                    </Button>
                    {online.status === 'playing' && !online.offer && game.moveHistory.length > 0 && (
                      <Button
                        variant="ghost"
                        className="min-h-11 w-full justify-start"
                        onClick={() => {
                          offerUndo()
                          setMoreOpen(false)
                        }}
                      >
                        <Undo2 /> Take back
                      </Button>
                    )}
                    {online.status === 'over' && online.seat !== null && !online.offer && (
                      <Button
                        variant="ghost"
                        className="min-h-11 w-full justify-start"
                        disabled={!online.connected}
                        onClick={() => {
                          offerRematch()
                          setMoreOpen(false)
                        }}
                      >
                        <Undo2 /> Rematch
                      </Button>
                    )}
                    {online.status === 'playing' && (
                      <Button
                        variant={confirming ? 'destructive' : 'ghost'}
                        className="min-h-11 w-full justify-start"
                        onClick={() => {
                          if (!confirming) {
                            setConfirming(true)
                            return
                          }
                          setConfirming(false)
                          resign()
                          setMoreOpen(false)
                        }}
                      >
                        <Flag /> {confirming ? 'Confirm resign' : 'Resign'}
                      </Button>
                    )}
                  </div>
                </BottomSheetContent>
              </BottomSheet>
            </span>
          )}
        </div>

        {(errorText || (online.status === 'playing' && other !== null && !online.presence[other])) && (
          <div className="text-muted-foreground flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1">
              {errorText ?? 'Opponent is offline — the game waits for them.'}
            </span>
          </div>
        )}

        {online.offer && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-primary/5 px-2.5 py-2">
            <span className="min-w-0 flex-1 text-xs leading-snug">{offerText}</span>
            {online.offer.from !== online.seat && (
              <span className="flex w-full gap-2">
                <Button size="sm" variant="secondary" className="h-11 flex-1" onClick={() => respondOffer(true)}>
                  <Check /> Accept
                </Button>
                <Button size="sm" variant="ghost" className="h-11 flex-1" onClick={() => respondOffer(false)}>
                  <X /> Decline
                </Button>
              </span>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'pixel-inset-panel flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2 text-sm',
        tone === 'live' && 'border-primary/40 bg-primary/5',
        tone === 'warn' && 'border-destructive/40 bg-destructive/5',
      )}
    >
      <span className="flex items-center gap-2 font-medium">
        {statusIcon}
        {label}
      </span>

      {online.seat !== null && (
        <span className="text-muted-foreground">
          You are {nameOf(online.seat)}
        </span>
      )}

      {online.status === 'waiting' && (
        <span className="text-muted-foreground">Share the link — the first person to open it takes the other side.</span>
      )}

      {online.status === 'playing' && other !== null && !online.presence[other] && (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <AlertTriangle className="size-3.5" /> Opponent is offline — the game waits for them.
        </span>
      )}

      {errorText && (
        <span className="flex items-center gap-1.5 text-destructive">
          <AlertTriangle className="size-3.5" />
          {errorText}
        </span>
      )}

      {/* An offer from the other seat, answered where it arrived. */}
      {online.offer && (
        <span className="flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-2 py-1">
          <span className="text-xs">{offerText}</span>
          {online.offer.from !== online.seat && (
            <>
              <Button size="sm" variant="secondary" className="h-6 px-2 text-xs" onClick={() => respondOffer(true)}>
                <Check /> Accept
              </Button>
              <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => respondOffer(false)}>
                <X /> Decline
              </Button>
            </>
          )}
        </span>
      )}

      <span className="ml-auto flex items-center gap-2">
        <span className="text-muted-foreground hidden font-mono text-xs sm:inline">/g/{online.code}</span>
        <Button size="sm" variant="outline" onClick={copy}>
          {copied ? <Check /> : <Copy />} Copy link
        </Button>
        <Button size="sm" variant="outline" onClick={share}>
          <Share2 /> Share
        </Button>
        {/* A take-back needs the other player to agree; so does a rematch. */}
        {online.status === 'playing' && !online.offer && game.moveHistory.length > 0 && (
          <Button size="sm" variant="ghost" onClick={offerUndo}>
            <Undo2 /> Take back
          </Button>
        )}
        {online.status === 'over' && online.seat !== null && !online.offer && (
          <Button size="sm" variant="ghost" onClick={offerRematch} disabled={!online.connected}>
            <Undo2 /> Rematch
          </Button>
        )}
        <ResponsivePanel
          open={chatOpen}
          onOpenChange={setChatOpen}
          trigger={
            <Button size="sm" variant="ghost" aria-label="Chat" className="relative">
              <MessageCircle /> Chat
              {online.chat.length > 0 && (
                <span className="bg-primary text-primary-foreground ml-0.5 rounded-full px-1.5 text-[10px] font-semibold">
                  {online.chat.length}
                </span>
              )}
            </Button>
          }
          title="Chat"
          description="Messages are only for this room."
          popoverClassName="w-72 p-3"
          popoverAlign="end"
        >
          {chatPanel}
        </ResponsivePanel>
        {online.status === 'playing' && (
          <Button
            size="sm"
            variant={confirming ? 'destructive' : 'ghost'}
            onClick={() => {
              if (!confirming) {
                setConfirming(true)
                return
              }
              setConfirming(false)
              resign()
            }}
          >
            <Flag /> {confirming ? 'Confirm?' : 'Resign'}
          </Button>
        )}
        {!online.connected && <Loader2 className="size-4 animate-spin" />}
      </span>
    </div>
  )
}
