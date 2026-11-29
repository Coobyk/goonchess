import { Trash2 } from 'lucide-react'
import type { MovePattern, Vec } from '@/engine/types'
import { Button } from './ui/button'
import { Checkbox } from './ui/checkbox'
import { Slider } from './ui/slider'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'
import { cn } from '@/lib/utils'

const R = 4
const SIZE = R * 2 + 1

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0)
const same = (a: Vec, b: Vec) => a.x === b.x && a.y === b.y

export function PatternGrid({
  pattern,
  onChange,
  onRemove,
}: {
  pattern: MovePattern
  onChange: (p: MovePattern) => void
  onRemove: () => void
}) {
  const cells: { x: number; y: number }[] = []
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) cells.push({ x, y })

  const toggle = (v: Vec) => {
    if (v.x === 0 && v.y === 0) return
    if (pattern.kind === 'leaper') {
      const exists = pattern.vectors.some((p) => same(p, v))
      const vectors = exists
        ? pattern.vectors.filter((p) => !same(p, v))
        : [...pattern.vectors, v]
      onChange({ ...pattern, vectors })
    } else {
      const dir = { x: sign(v.x), y: sign(v.y) }
      const exists = pattern.vectors.some((p) => same(p, dir))
      const vectors = exists
        ? pattern.vectors.filter((p) => !same(p, dir))
        : [...pattern.vectors, dir]
      onChange({ ...pattern, vectors })
    }
  }

  const onRay = (dir: Vec, x: number, y: number) => {
    if (dir.x === 0 && dir.y === 0) return false
    if (dir.x !== 0 && dir.y !== 0) {
      return sign(x) === dir.x && sign(y) === dir.y && Math.abs(x) === Math.abs(y)
    }
    if (dir.x !== 0) return y === 0 && sign(x) === dir.x
    return x === 0 && sign(y) === dir.y
  }

  const isActive = (x: number, y: number) => {
    if (x === 0 && y === 0) return false
    if (pattern.kind === 'leaper') return pattern.vectors.some((p) => p.x === x && p.y === y)
    return pattern.vectors.some((dir) => onRay(dir, x, y))
  }

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-lg border p-2 sm:p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          value={pattern.kind}
          onValueChange={(v) => {
            if (!v) return
            onChange({ ...pattern, kind: v as MovePattern['kind'], vectors: [] })
          }}
          size="sm"
        >
          <ToggleGroupItem value="leaper" className="min-h-11">Leaper</ToggleGroupItem>
          <ToggleGroupItem value="slider" className="min-h-11">Slider</ToggleGroupItem>
        </ToggleGroup>
        <Button variant="ghost" size="icon" onClick={onRemove} aria-label="Remove pattern">
          <Trash2 className="text-muted-foreground" />
        </Button>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row">
        <div
          className="mx-auto grid w-full max-w-[324px] shrink-0 grid-cols-9 gap-px rounded-md bg-border p-px sm:mx-0 sm:w-[216px]"
          style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))` }}
        >
          {cells.map(({ x, y }) => {
            const active = isActive(x, y)
            const center = x === 0 && y === 0
            return (
              <button
                key={`${x},${y}`}
                type="button"
                disabled={center}
                onClick={() => toggle({ x, y })}
                title={pattern.kind === 'leaper' ? `dx ${x}, dy ${y}` : `direction ${sign(x)},${sign(y)}`}
                className={cn(
                  'flex aspect-square w-full items-center justify-center rounded-[2px] transition-all active:scale-90',
                  center
                    ? 'bg-background'
                    : active
                      ? 'bg-primary shadow-[inset_0_0_0_1px_var(--primary-foreground)]'
                      : 'bg-background hover:bg-muted active:bg-accent',
                )}
              >
                {center && <span className="size-2 rounded-full bg-foreground" />}
              </button>
            )
          })}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3 text-xs">
          {pattern.kind === 'slider' ? (
            <label className="space-y-2">
              <span className="text-muted-foreground">
                Range: {pattern.maxRange > 0 ? `${pattern.maxRange} squares` : 'unlimited'}
              </span>
              <Slider
                min={0}
                max={8}
                step={1}
                value={[pattern.maxRange]}
                onValueChange={([v]) => onChange({ ...pattern, maxRange: v })}
                className="py-3 pointer-coarse:min-h-11"
              />
            </label>
          ) : null}
          <p className="text-muted-foreground leading-relaxed">
            {pattern.kind === 'leaper'
              ? 'Tap squares to add jump destinations. This piece leaps exactly to those offsets.'
              : 'Tap a square to aim a ray in that direction; the piece slides until blocked.'}
          </p>
          <label className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-md px-1 transition-colors active:bg-accent/70">
            <Checkbox
              checked={!!pattern.firstMoveOnly}
              onCheckedChange={(v) => onChange({ ...pattern, firstMoveOnly: v === true })}
            />
            <span className="text-muted-foreground">Only before this piece first moves</span>
          </label>
          <div className="break-words text-muted-foreground font-mono">
            {pattern.vectors.length
              ? pattern.vectors.map((v) => `(${v.x},${v.y})`).join(' ')
              : 'none'}
          </div>
        </div>
      </div>
    </div>
  )
}
