import { ditherMaskStyle } from '@/lib/dither'
import { cn } from '@/lib/utils'
import { mateIn } from '@/engine/ai/score'

/**
 * The bar beside the board.
 *
 * It shows how the position stands: the taller the light part, the better it
 * is for the first army, and the number in the middle says by how much. It
 * only appears when the analysis is switched on, because it says nothing the
 * analysis does not.
 */
export function EvalBar({
  score,
  className,
  orientation = 'vertical',
}: {
  /** The score in centipawns, from the first army's point of view. */
  score: number
  className?: string
  orientation?: 'vertical' | 'horizontal'
}) {
  const inMoves = mateIn(score)
  // A pawn is a long way; anything past that is mate.
  const clamped = Math.max(-10, Math.min(10, score / 100))
  // The first army is at the bottom of the board, so it fills from there.
  const share = 50 + clamped * 5
  const label =
    inMoves !== null ? `M${inMoves}` : `${score >= 0 ? '+' : '−'}${Math.abs(clamped).toFixed(1)}`

  if (orientation === 'horizontal') {
    return (
      <div
        className={cn(
          'relative h-5 w-full shrink-0 overflow-hidden rounded-sm border bg-zinc-800',
          className,
        )}
        title={`${label} for the first army`}
        aria-label={`The position stands at ${label}`}
      >
        {/* The first army's share, filled from the left. */}
        <div
          className="absolute inset-y-0 left-0 bg-zinc-100 transition-[width] duration-500"
          style={{ width: `${share}%`, ...ditherMaskStyle(0.8125, { cell: 2 }) }}
        />
        <span className="absolute inset-0 grid place-items-center text-center font-mono text-[10px] leading-none font-semibold tabular-nums mix-blend-difference text-white">
          {label}
        </span>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'relative flex h-full w-5 shrink-0 overflow-hidden rounded-sm border bg-zinc-800',
        className,
      )}
      title={`${label} for the first army`}
      aria-label={`The position stands at ${label}`}
    >
      {/* The first army's share, filled from the bottom. */}
      <div
        className="absolute inset-x-0 bottom-0 bg-zinc-100 transition-[height] duration-500"
        style={{ height: `${share}%`, ...ditherMaskStyle(0.8125, { cell: 2 }) }}
      />
      <span
        className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-mono text-[10px] leading-none font-semibold tabular-nums mix-blend-difference text-white"
        style={{ writingMode: 'vertical-rl' }}
      >
        {label}
      </span>

    </div>
  )
}
