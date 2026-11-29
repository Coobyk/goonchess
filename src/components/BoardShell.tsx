import type { ReactNode } from 'react'
import { SmoothBoardPiecesContext } from '@/lib/boardPieceRendering'
import { cn } from '@/lib/utils'

/** Ink that stays legible on the board's fixed light and dark squares. */
function coordinateInk(x: number, y: number) {
  return (x + y) % 2 === 0 ? '#6f4527' : '#f8e8ca'
}

export function BoardShell({
  width,
  height,
  cellSize,
  children,
  className,
  showLabels = true,
  flip = false,
  overlay,
  ariaLabel = 'Board',
  allowOverflow = false,
  compactCoords = false,
}: {
  width: number
  height: number
  cellSize: number
  children: ReactNode
  className?: string
  showLabels?: boolean
  /** Show the board from the other side: ranks and files count backwards. */
  flip?: boolean
  /** Drawn on top of the squares, aligned to the grid. */
  overlay?: ReactNode
  /** What a screen reader hears when it reaches the board. */
  ariaLabel?: string
  allowOverflow?: boolean
  /** Tuck coordinates into the board squares instead of using outside gutters. */
  compactCoords?: boolean
}) {
  const ranks = Array.from({ length: height }, (_, i) => (flip ? i + 1 : height - i))
  const files = Array.from({ length: width }, (_, i) =>
    String.fromCharCode(97 + (flip ? width - 1 - i : i)),
  )
  const externalLabels = showLabels && !compactCoords
  const insideLabels = showLabels && compactCoords

  return (
    <div className={cn('inline-flex select-none flex-col', className)}>
      <div className="flex">
        {externalLabels && (
          <div
            className="text-muted-foreground flex flex-col items-end pr-1.5 font-mono text-[10px]"
            style={{ height: height * cellSize }}
          >
            {ranks.map((r) => (
              <span key={r} className="flex flex-1 items-center">
                {r}
              </span>
            ))}
          </div>
        )}
        {/* The squares are clipped to the rounded board; the overlay is not,
            so a piece of UI opened above the far rank can leave the board. */}
        <div
          className="relative"
          style={{ width: width * cellSize, height: height * cellSize }}
        >
          <div
            className={cn('board-grid-shadow grid absolute inset-0 rounded-lg', !allowOverflow && 'overflow-hidden')}
            role="grid"
            aria-label={ariaLabel}
            style={{
              gridTemplateColumns: `repeat(${width}, ${cellSize}px)`,
              gridTemplateRows: `repeat(${height}, ${cellSize}px)`,
            }}
          >
            <SmoothBoardPiecesContext.Provider value={true}>
              {children}
            </SmoothBoardPiecesContext.Provider>
            {insideLabels &&
              ranks.map((rank, dy) => {
                const x = flip ? width - 1 : 0
                const y = flip ? height - 1 - dy : dy
                return (
                  <span
                    key={`rank-${rank}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute z-[6] flex select-none items-start justify-start pt-[3px] pl-[4px] font-mono text-[9px] leading-none font-semibold"
                    style={{
                      left: 0,
                      top: dy * cellSize,
                      width: cellSize,
                      height: cellSize,
                      color: coordinateInk(x, y),
                    }}
                  >
                    {rank}
                  </span>
                )
              })}
            {insideLabels &&
              files.map((file, dx) => {
                const x = flip ? width - 1 - dx : dx
                const y = flip ? 0 : height - 1
                return (
                  <span
                    key={`file-${file}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute z-[6] flex select-none items-end justify-end pr-[4px] pb-[3px] font-mono text-[9px] leading-none font-semibold"
                    style={{
                      left: dx * cellSize,
                      top: (height - 1) * cellSize,
                      width: cellSize,
                      height: cellSize,
                      color: coordinateInk(x, y),
                    }}
                  >
                    {file}
                  </span>
                )
              })}
          </div>
          {overlay && (
            <div className="pointer-events-none absolute inset-0 z-40">
              <SmoothBoardPiecesContext.Provider value={true}>
                {overlay}
              </SmoothBoardPiecesContext.Provider>
            </div>
          )}
        </div>
        {externalLabels && (
          <div
            className="text-muted-foreground flex flex-col pl-1.5 font-mono text-[10px]"
            style={{ height: height * cellSize }}
          >
            {ranks.map((r) => (
              <span key={r} className="flex flex-1 items-center">
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
      {externalLabels && (
        <div className="flex">
          <div className="w-4" />
          <div
            className="text-muted-foreground grid pt-1 text-center font-mono text-[10px]"
            style={{ gridTemplateColumns: `repeat(${width}, ${cellSize}px)` }}
          >
            {files.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// oxlint-disable-next-line only-export-components -- kept here for backwards-compatible imports.
export function tileBackground(x: number, y: number) {
  return (x + y) % 2 === 0 ? 'var(--board-light)' : 'var(--board-dark)'
}
