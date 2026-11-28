import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { BarChart3, Flame } from 'lucide-react'
import { useAppStore, selectViewerSeat } from '@/store/useAppStore'
import {
  dayKey,
  liveStreakDays,
  loadStats,
  loadStreak,
  recordPlayDay,
  recordResult,
  saveStreak,
  saveStats,
  type PlayStreak,
  type Stats,
} from '@/lib/stats'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'

/** The local calendar day, updated when midnight passes. */
function useToday() {
  const [today, setToday] = useState(() => dayKey(new Date()))
  useEffect(() => {
    let timer: number | undefined
    const schedule = () => {
      const now = new Date()
      const midnight = new Date(now)
      midnight.setHours(24, 0, 0, 0)
      timer = window.setTimeout(() => {
        setToday(dayKey(new Date()))
        schedule()
      }, Math.max(1, midnight.getTime() - now.getTime()))
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])
  return today
}

/**
 * Keeps track of how the games went.
 *
 * This tally stays in the browser — it is only what was played on this
 * device. The site-wide move statistics are in `CommunityPanel`.
 */
export function StatsPanel() {
  const game = useAppStore((s) => s.game)
  const variant = useAppStore((s) => s.variant)
  const online = useAppStore((s) => s.online)
  const viewerSeat = useAppStore(selectViewerSeat)
  const [stats, setStats] = useState<Stats>(() => loadStats())
  const [streak, setStreak] = useState<PlayStreak>(() => loadStreak())
  const recorded = useRef<string | null>(null)
  const today = useToday()

  // Note the result once the game is over. A finished game — win, loss or
  // draw — marks the day as played and keeps the streak going.
  useEffect(() => {
    if (!game.winner) return
    const key = `${variant.id}:${game.moveHistory.length}:${game.winner}`
    if (recorded.current === key) return
    recorded.current = key
    // Games the viewer only watched — a spectated room, or bots playing each
    // other — record nothing: there is no "you" in them.
    if (viewerSeat === null && (online || useAppStore.getState().bot.mode === 'all')) return
    // "You" is the seat you hold, or your side against a single bot — and the
    // first army where the idea of your side does not apply.
    const you = variant.teams[viewerSeat ?? 0]?.id
    const result =
      game.winner === 'draw' ? ('draw' as const) : game.winner === you ? ('win' as const) : ('loss' as const)
    const next = recordResult(loadStats(), variant.id, result)
    saveStats(next)
    // oxlint-disable-next-line set-state-in-effect -- the finished game is external data written before refreshing its view.
    setStats(next)
    const finishedToday = dayKey(new Date())
    const nextStreak = recordPlayDay(loadStreak(), finishedToday)
    saveStreak(nextStreak)
    setStreak(nextStreak)
    // First finished game of the day: announce the streak.
    if (streak.lastDay !== finishedToday) {
      if (nextStreak.days === 1) {
        toast('Your streak started! 🔥', {
          description: 'Come back tomorrow to make it 2 days in a row.',
        })
      } else {
        toast(`Day ${nextStreak.days} in a row! 🔥`, {
          description: 'Come back tomorrow to keep the streak going.',
        })
      }
    }
  }, [game, variant, online, viewerSeat, streak])

  const row = stats[variant.id]
  const others = Object.entries(stats).filter(([id]) => id !== variant.id)
  const streakDays = liveStreakDays(streak, today)

  return (
    <Card className="py-4">
      <CardHeader className="px-4">
        <CardTitle className="flex items-center gap-2 text-sm">
          <BarChart3 className="text-muted-foreground size-4" /> Games played
        </CardTitle>
      </CardHeader>
      <CardContent className="min-w-0 space-y-2 px-4 text-sm">
        {!row && others.length === 0 && (
          <p className="text-muted-foreground text-xs">
            No finished games yet. The tally is kept in this browser only.
          </p>
        )}
        {row && (
          <div className="space-y-1">
            <p className="text-sm font-medium">{variant.name}</p>
            <p className="text-muted-foreground font-mono text-xs leading-relaxed break-words">
              {row.games} played · {row.wins} won · {row.losses} lost · {row.draws} drawn
            </p>
          </div>
        )}
        {others.length > 0 && (
          <div className="space-y-1 border-t pt-2">
            {others.slice(0, 4).map(([id, value]) => (
              <p key={id} className="text-muted-foreground font-mono text-[11px] leading-relaxed break-words">
                {id}: {value.games} played · {value.wins} won
              </p>
            ))}
          </div>
        )}
        {streakDays > 0 && (
          <p
            className={cn(
              'flex items-center gap-1 border-t pt-2 font-medium',
              streakDays >= 5 ? 'text-amber-500' : 'text-foreground',
            )}
          >
            <Flame className="size-3.5" />
            {streakDays === 1 ? '1 day' : `${streakDays} days`} in a row
            {streak.best > streakDays && (
              <span className="text-muted-foreground font-normal">· best {streak.best}</span>
            )}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
