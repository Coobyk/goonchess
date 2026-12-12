const MARGINS = { top: 10, right: 19, bottom: 21, left: 35 }
const HEIGHT = 126
const WIDTH = 360

/**
 * The scores, kept inside a window.
 *
 * A forced mate is scored in the tens of thousands of points, so the last few
 * moves of a game would otherwise flatten everything before them into a line
 * at zero. The window runs from -10 to +10 pawns; anything past it is drawn along the edge,
 * which is where a mate belongs.
 */
function clampScores(scores: number[]) {
  const cap = 1000
  return {
    cap,
    values: scores.map((score) => Math.max(-cap, Math.min(cap, score))),
  }
}

/**
 * The graph of a game.
 *
 * Positive scores favor the first army. The line in the middle is a level game, and
 * the area between the score and that line is shaded.
 *
 * Clicking a point goes to that position.
 */
export function AnalysisGraph({
  scores,
  variantName,
  current,
  onPick,
}: {
  /** The score after every move, from the first army's point of view. */
  scores: number[]
  variantName: string
  /** The move the game is on, marked on the graph. */
  current?: number | null
  /** Called with the move that was clicked. */
  onPick?: (ply: number) => void
}) {
  if (!scores.length) return null
  const { cap, values } = clampScores(scores)

  const plotWidth = WIDTH - MARGINS.left - MARGINS.right
  const plotHeight = HEIGHT - MARGINS.top - MARGINS.bottom

  /** The paper coordinate of a move. */
  const xAt = (index: number) =>
    MARGINS.left + (values.length > 1 ? (index / (values.length - 1)) * plotWidth : plotWidth / 2)
  /** The paper coordinate of a score; zero is the middle line. */
  const yAt = (score: number) => MARGINS.top + ((cap - score) / (2 * cap)) * plotHeight

  const zeroY = yAt(0)
  const linePoints = values.map((score, i) => `${xAt(i)},${yAt(score)}`).join(' ')
  const areaPath =
    `M ${xAt(0)} ${zeroY} ` +
    values.map((score, i) => `L ${xAt(i)} ${yAt(score)}`).join(' ') +
    ` L ${xAt(values.length - 1)} ${zeroY} Z`

  const yTicks = [-cap, -cap / 2, 0, cap / 2, cap]
  const xTicks = [...new Set([0, Math.floor((values.length - 1) / 2), values.length - 1])]
  const marker = current != null && current >= 0 && current < values.length ? current : null
  const formatScore = (score: number) => `${score > 0 ? '+' : score < 0 ? '−' : ''}${Math.abs(score) / 100}`
  const markerScore = marker === null ? null : values[marker]!
  const clamped = marker !== null && Math.abs(scores[marker]!) > cap

  /** The move under the pointer, from where it was clicked. */
  const moveAt = (clientX: number, rect: DOMRect) => {
    if (rect.width <= 0) return null
    const localX = ((clientX - rect.left) / rect.width) * WIDTH
    const at = (localX - MARGINS.left) / plotWidth
    const index = Math.round(at * (values.length - 1))
    return Math.max(0, Math.min(index, values.length - 1))
  }

  return (
    <div className="bg-muted/30 border-border/35 border px-2.5 py-2 sm:px-3">
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px]">
        <span className="font-semibold">Evaluation</span>
        {marker !== null && markerScore !== null && (
          <span className="text-muted-foreground text-right tabular-nums">
            {marker === 0 ? 'Start' : `Ply ${marker}`} · <span className="text-foreground font-semibold">{clamped ? (markerScore > 0 ? '≥' : '≤') : ''}{formatScore(markerScore)}</span>
          </span>
        )}
      </div>
      <div
        className={onPick ? 'cursor-pointer' : undefined}
        onClick={(event) => {
          const move = moveAt(event.clientX, event.currentTarget.getBoundingClientRect())
          if (move !== null) onPick?.(move)
        }}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          height={HEIGHT}
          className="text-muted-foreground block w-full"
          role="img"
          aria-label={`Evaluation chart for ${variantName}`}
        >
          {yTicks.map((tick) => (
            <line
              key={tick}
              x1={MARGINS.left}
              x2={WIDTH - MARGINS.right}
              y1={yAt(tick)}
              y2={yAt(tick)}
              stroke="currentColor"
              strokeOpacity={tick === 0 ? 0.66 : 0.22}
              strokeDasharray={tick === 0 ? undefined : "2 3"}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {yTicks.map((tick) => (
            <text
              key={`label-${tick}`}
              x={MARGINS.left - 5}
              y={yAt(tick) + 3}
              textAnchor="end"
              fontSize={10}
              fill="currentColor"
            >
              {formatScore(tick)}
            </text>
          ))}
          <path d={areaPath} className="fill-foreground" fillOpacity={0.09} stroke="none" />
          {values.length === 1 ? (
            <circle cx={xAt(0)} cy={yAt(values[0]!)} r={3} className="fill-foreground" />
          ) : (
            <polyline points={linePoints} fill="none" className="stroke-foreground" strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          )}
          {marker !== null && (
            <line
              x1={xAt(marker)}
              x2={xAt(marker)}
              y1={MARGINS.top}
              y2={HEIGHT - MARGINS.bottom}
              className="stroke-muted-foreground"
              strokeDasharray="3 2"
              strokeOpacity={0.85}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {marker !== null && (
            <circle cx={xAt(marker)} cy={yAt(values[marker]!)} r={3} className="fill-card stroke-foreground" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
          )}
          {xTicks.map((tick) => (
            <text
              key={`move-${tick}`}
              x={xAt(tick)}
              y={HEIGHT - 5}
              textAnchor="middle"
              fontSize={10}
              fill="currentColor"
            >
              {tick}
            </text>
          ))}
        </svg>
      </div>
      <div className="text-muted-foreground mt-1 flex flex-wrap justify-between gap-x-3 text-[10px]">
        <span>Pawns, capped at ±{cap / 100}</span>
        {onPick && <span>Select a point to jump</span>}
      </div>
    </div>
  )
}
