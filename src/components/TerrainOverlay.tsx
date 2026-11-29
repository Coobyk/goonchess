import type { Terrain } from '@/engine/types'

/**
 * The look of a square's terrain — one place that knows how walls, holes and
 * portals are drawn, whether the square is on a board or in a legend.
 */

const OVERLAY: Partial<Record<Terrain, string>> = {
  wall: 'terrain-wall',
  void: 'terrain-void',
  portal: 'terrain-portal',
  oneway: 'terrain-portal',
}

/** The square-sized wash a board square wears. */
export function TerrainOverlay({ terrain }: { terrain: Terrain | undefined }) {
  const style = terrain ? OVERLAY[terrain] : undefined
  if (!style) return null
  return <span className={`absolute inset-0 ${style}`} />
}

const SWATCH: Record<Terrain, string> = {
  normal:
    'border bg-[repeating-conic-gradient(var(--color-muted)_0%_25%,transparent_0%_50%)] bg-[length:6px_6px]',
  wall: 'border bg-[repeating-linear-gradient(45deg,transparent_0_2px,rgba(0,0,0,0.35)_2px_4px)]',
  void: 'border bg-black',
  portal: 'terrain-portal border',
  oneway: 'terrain-portal border',
}

/** The legend-sized sample next to a terrain's name. */
export function TerrainSwatch({
  terrain,
  className = '',
  children,
}: {
  terrain: Terrain
  className?: string
  children?: React.ReactNode
}) {
  return (
    <span className={`inline-block size-3 shrink-0 rounded-sm ${SWATCH[terrain]} ${className}`} aria-hidden>
      {children}
    </span>
  )
}
