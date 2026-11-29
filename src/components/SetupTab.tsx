import { Copy, Eraser, FlipHorizontal, FlipVertical, Trash2 } from 'lucide-react'
import { PIECE_DRAG_TYPE } from '@/lib/dnd'
import { PieceGlyph } from './PieceGlyph'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'
import { useAppStore } from '@/store/useAppStore'
import { cn } from '@/lib/utils'

export function SetupTab() {
  const variant = useAppStore((s) => s.variant)
  const brush = useAppStore((s) => s.brush)
  const setBrush = useAppStore((s) => s.setBrush)
  const clearSetup = useAppStore((s) => s.clearSetup)
  const mirrorSetup = useAppStore((s) => s.mirrorSetup)
  const duplicateSide = useAppStore((s) => s.duplicateSide)

  const activeTeam = brush.team
  const teamIndex = (id: string) => variant.teams.findIndex((t) => t.id === id)

  const counts = variant.teams.map((t) => ({
    team: t,
    count: variant.setup.filter((s) => s.team === t.id).length,
  }))

  const needsRoyals = variant.winConditions.some(
    (w) => w.kind === 'checkmate' || w.kind === 'kingCapture',
  )
  const royalWarnings = needsRoyals
    ? variant.teams.filter(
        (t) =>
          !variant.setup.some(
            (s) => s.team === t.id && variant.pieceTypes.find((p) => p.id === s.typeId)?.flags.royal,
          ),
      )
    : []

  // Copying an army side-to-side only has a meaning with exactly two.
  const otherTeam = variant.teams.length === 2 ? variant.teams.find((t) => t.id !== activeTeam) : undefined

  return (
    <div className="min-w-0 max-w-full space-y-3 sm:space-y-4">
      <Card className="min-w-0 max-w-full gap-2 py-2 sm:gap-6 sm:py-6">
        <CardHeader className="hidden px-3 sm:grid sm:px-6">
          <CardTitle className="text-base">Place your army</CardTitle>
          <CardDescription>
            Tap a piece, then tap squares on the board. Use Erase to clear squares.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 px-3 sm:space-y-4 sm:px-6">
          <ToggleGroup
            type="single"
            aria-label="Team or erase brush"
            className="h-auto w-full flex-wrap justify-start p-0 sm:p-1"
            value={brush.mode === 'erase' ? 'erase' : activeTeam}
            onValueChange={(v) => {
              if (!v) return
              if (v === 'erase') setBrush({ ...brush, mode: 'erase' })
              else setBrush({ ...brush, mode: 'piece', team: v })
            }}
          >
            {variant.teams.map((t) => (
              <ToggleGroupItem key={t.id} value={t.id} className="pointer-coarse:min-h-11">
                <span className="size-2.5 rounded-full ring-1 ring-black/20" style={{ backgroundColor: t.color }} />
                {t.name}
              </ToggleGroupItem>
            ))}
            <ToggleGroupItem value="erase" className="pointer-coarse:min-h-11">
              <Eraser /> Erase
            </ToggleGroupItem>
          </ToggleGroup>

          <div className="scrollbar-none scroll-region flex min-w-0 w-full snap-x gap-2 overflow-x-auto sm:grid sm:grid-cols-3 sm:overflow-visible">
            {variant.pieceTypes.map((p) => {
              const active = brush.mode === 'piece' && brush.typeId === p.id && brush.team === activeTeam
              return (
                <button
                  key={p.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      PIECE_DRAG_TYPE,
                      JSON.stringify({ typeId: p.id, team: activeTeam }),
                    )
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() =>
                    setBrush({ mode: 'piece', terrain: brush.terrain, team: activeTeam, typeId: p.id })
                  }
                  className={cn(
                    'flex min-h-14 w-28 min-w-[6.75rem] flex-none snap-start items-center gap-2 overflow-hidden rounded-lg border p-2 text-left text-sm transition-colors active:bg-accent sm:w-auto sm:min-w-0',
                    active ? 'border-ring bg-accent' : 'hover:bg-accent/60',
                  )}
                >
                  <PieceGlyph piece={p} teamIndex={teamIndex(activeTeam)} size={26} contained />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">value {p.value}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="min-w-0 max-w-full">
        <CardHeader>
          <CardTitle className="text-base">Layout tools</CardTitle>
          <CardDescription>Symmetry helpers for building setups quickly.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button size="sm" variant="outline" className="w-full sm:w-auto" onClick={() => mirrorSetup('horizontal')}>
            <FlipHorizontal /> Mirror left/right
          </Button>
          <Button size="sm" variant="outline" className="w-full sm:w-auto" onClick={() => mirrorSetup('vertical')}>
            <FlipVertical /> Mirror top/bottom
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="w-full sm:w-auto"
            disabled={!otherTeam}
            onClick={() => otherTeam && duplicateSide(activeTeam, otherTeam.id)}
          >
            <Copy /> Copy to {otherTeam?.name ?? 'other team'}
          </Button>
          <Button size="sm" variant="outline" className="w-full text-destructive sm:w-auto" onClick={clearSetup}>
            <Trash2 /> Clear all
          </Button>
        </CardContent>
      </Card>

      <Card className="min-w-0 max-w-full">
        <CardHeader>
          <CardTitle className="text-base">Setup check</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            {counts.map(({ team, count }) => (
              <Badge key={team.id} variant="secondary" className="gap-1.5">
                <span className="size-2.5 rounded-full ring-1 ring-black/20" style={{ backgroundColor: team.color }} />
                {team.name}: {count}
              </Badge>
            ))}
          </div>
          {variant.setup.length === 0 && (
            <p className="text-muted-foreground">The board is empty. Place at least a royal piece per team.</p>
          )}
          {royalWarnings.map((t) => (
            <p key={t.id} className="text-rose-500">
              {t.name} has no royal piece, so checkmate-style conditions can never trigger.
            </p>
          ))}
          {variant.setup.length > 0 && royalWarnings.length === 0 && (
            <p className="text-muted-foreground">Both sides look ready.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
