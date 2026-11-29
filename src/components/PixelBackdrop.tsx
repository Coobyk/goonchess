import { fillStyle, DitherShader } from '@/lib/dither'
import { cn } from '@/lib/utils'

/**
 * The site's ambient dither: a sparse chessboard haze that gets denser toward
 * the edges, leaving the centre quiet enough for text and the board.
 */
const BACKDROP_FIELD = `
float field(vec2 uv, vec2 res, float t) {
  float aspect = res.x / res.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec2 c = (uv - 0.5) * vec2(aspect, 1.0);

  float checker = mod(floor(uv.x * res.x / 9.0) + floor(uv.y * res.y / 9.0), 2.0);
  float diagonal = 0.5 + 0.5 * sin((p.x * 3.0 - p.y * 4.0) + t * 0.16);
  float edge = smoothstep(0.12, 0.72, length(c));
  float centreQuiet = mix(0.25, 1.0, edge);
  float tone = (0.035 + checker * 0.035 + diagonal * 0.045) * centreQuiet + edge * 0.04;
  return clamp(tone, 0.0, 0.18);
}
`

export function PixelBackdrop() {
  return (
    <DitherShader
      field={BACKDROP_FIELD}
      matrix="bayer2"
      levels={5}
      cell={5}
      fps={12}
      speed={0.5}
      stillTime={6}
      palette={["--background", "--dither-ink"]}
      className="fixed inset-0 -z-10 opacity-80"
      fallback={
        <div className="pixel-backdrop-fallback absolute inset-0" aria-hidden="true" />
      }
    />
  )
}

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
