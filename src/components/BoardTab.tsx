import { useState } from 'react'
import { Eraser, Grid3x3, Minus, Paintbrush, Plus } from 'lucide-react'
import { BOARD_MAX, BOARD_MIN } from '@/engine/types'
import type { Terrain } from '@/engine/types'
import { useAppStore } from '@/store/useAppStore'
import { Button } from './ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'
import { Badge } from './ui/badge'

const TERRAINS: { id: Terrain; label: string; hint: string }[] = [
  { id: 'normal', label: 'Open', hint: 'Ordinary square' },
  { id: 'wall', label: 'Wall', hint: 'Blocks movement and sliding' },
  { id: 'void', label: 'Void', hint: 'Empty hole, blocks everything' },
  { id: 'portal', label: 'Portal', hint: 'Tap two squares to link them both ways' },
  { id: 'oneway', label: 'One-way', hint: 'Tap source then destination' },
]

const clampBoardDimension = (n: number) => Math.max(BOARD_MIN, Math.min(BOARD_MAX, Math.round(n)))

function DimensionControl({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={value <= BOARD_MIN}
          onClick={() => onChange(clampBoardDimension(value - 1))}
        >
          <Minus />
        </Button>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={BOARD_MIN}
          max={BOARD_MAX}
          className="min-w-0 flex-1 text-center"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={value >= BOARD_MAX}
          onClick={() => onChange(clampBoardDimension(value + 1))}
        >
          <Plus />
        </Button>
      </div>
    </div>
  )
}

function BoardSizeControls({
  width,
  height,
  onApply,
}: {
  width: number
  height: number
  onApply: (width: number, height: number) => void
}) {
  const [w, setW] = useState(width)
  const [h, setH] = useState(height)

  return (
    <Card className="min-w-0 max-w-full gap-3 py-3 sm:gap-6 sm:py-6">
      <CardHeader className="px-3 sm:px-6">
        <CardTitle className="flex items-center gap-2 text-base">
          <Grid3x3 className="size-4" /> Board size
        </CardTitle>
        <CardDescription>From tiny 3×3 duels to sprawling 16×16 campaigns.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-3 sm:space-y-4 sm:px-6">
        <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
          <DimensionControl id="board-w" label="Columns" value={w} onChange={setW} />
          <DimensionControl id="board-h" label="Rows" value={h} onChange={setH} />
          <div className="flex items-center gap-2 max-sm:w-full">
            <Button className="max-sm:flex-1" onClick={() => onApply(w, h)}>
              Apply size
            </Button>
            <Badge variant="secondary" className="shrink-0">
              {width} × {height}
            </Badge>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Shrinking the board trims pieces and terrain outside the new bounds.
        </p>
      </CardContent>
    </Card>
  )
}

export function BoardTab() {
  const variant = useAppStore((s) => s.variant)
  const resizeBoard = useAppStore((s) => s.resizeBoard)
  const updateVariant = useAppStore((s) => s.updateVariant)
  const brush = useAppStore((s) => s.brush)
  const setBrush = useAppStore((s) => s.setBrush)
  const portalPending = useAppStore((s) => s.portalPending)
  const setPortalPending = useAppStore((s) => s.setPortalPending)

  const counts = variant.board.tiles
    .flat()
    .reduce<Record<string, number>>((acc, t) => {
      acc[t.terrain] = (acc[t.terrain] ?? 0) + 1
      return acc
    }, {})

  return (
    <div className="min-w-0 max-w-full space-y-3 sm:space-y-4">
      <Card className="min-w-0 max-w-full gap-2 py-2 sm:gap-6 sm:py-6">
        <CardHeader className="hidden px-3 sm:grid sm:px-6">
          <CardTitle className="flex items-center gap-2 text-base">
            <Paintbrush className="size-4" /> Terrain brush
          </CardTitle>
          <CardDescription>Pick a terrain, then tap or swipe across squares on the board.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 px-3 sm:space-y-4 sm:px-6">
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Terrain brush"
            className="grid h-auto w-full grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:justify-start"
            value={brush.mode === 'terrain' ? brush.terrain : ''}
            onValueChange={(v) => {
              if (!v) return
              setBrush({ ...brush, mode: 'terrain', terrain: v as Terrain })
            }}
          >
            {TERRAINS.map((t) => (
              <ToggleGroupItem
                key={t.id}
                value={t.id}
                title={t.hint}
                className="min-h-10 w-full px-2 text-xs data-[state=on]:border-ring data-[state=on]:bg-accent sm:w-auto sm:px-3 sm:text-sm"
              >
                {t.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="hidden rounded-md bg-muted/60 px-3 py-1.5 text-xs text-muted-foreground sm:block sm:py-2">
            {portalPending
              ? 'Portal started — tap the destination square.'
              : (TERRAINS.find((t) => t.id === brush.terrain)?.hint ?? '')}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {portalPending && (
              <Button size="sm" variant="outline" onClick={() => setPortalPending(null)}>
                Cancel portal link
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                updateVariant((v) => ({
                  ...v,
                  board: {
                    ...v.board,
                    tiles: v.board.tiles.map((row) =>
                      row.map(() => ({ terrain: 'normal' as Terrain })),
                    ),
                  },
                }))
              }
            >
              <Eraser /> Clear terrain
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(counts).map(([terrain, n]) => (
              <Badge key={terrain} variant="secondary" className="capitalize">
                {terrain}: {n}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      <BoardSizeControls
        key={`${variant.board.width}x${variant.board.height}`}
        width={variant.board.width}
        height={variant.board.height}
        onApply={resizeBoard}
      />
    </div>
  )
}
