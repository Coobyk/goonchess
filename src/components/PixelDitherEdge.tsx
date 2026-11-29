import { fillStyle } from '@/lib/dither'
import { cn } from '@/lib/utils'

/** A tiny ordered-dither strip used as a hard retro edge on chrome. */
export function PixelDitherEdge({
  className,
  edge = 'bottom',
}: {
  className?: string
  edge?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute block',
        edge === 'top' || edge === 'bottom' ? 'inset-x-0 h-1.5' : 'inset-y-0 w-1.5',
        edge === 'bottom' && 'bottom-0',
        edge === 'top' && 'top-0',
        edge === 'left' && 'left-0',
        edge === 'right' && 'right-0',
        className,
      )}
      style={fillStyle('gradient', {
        color: 'orange',
        edge,
        length: 5,
        from: 0.75,
        to: 0,
        cell: 2,
      })}
    />
  )
}
