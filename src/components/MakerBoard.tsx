import { useRef, useState } from 'react'
import { TerrainOverlay } from './TerrainOverlay'
import { BoardShell, tileBackground } from './BoardShell'
import { PieceGlyph } from './PieceGlyph'
import { boardCellSize, useElementWidth, useViewportHeight } from '@/lib/boardMetrics'
import { PIECE_DRAG_TYPE } from '@/lib/dnd'
import { useMediaQuery } from '@/lib/mediaQuery'
import { useAppStore } from '@/store/useAppStore'
import { cn } from '@/lib/utils'

export function MakerBoard({ interactive = true }: { interactive?: boolean }) {
  const variant = useAppStore((s) => s.variant)
  const brush = useAppStore((s) => s.brush)
  const portalPending = useAppStore((s) => s.portalPending)
  const selectedPieceTypeId = useAppStore((s) => s.selectedPieceTypeId)
  const paintTerrain = useAppStore((s) => s.paintTerrain)
  const linkPortal = useAppStore((s) => s.linkPortal)
  const placePiece = useAppStore((s) => s.placePiece)
  const eraseSquare = useAppStore((s) => s.eraseSquare)
  const setPortalPending = useAppStore((s) => s.setPortalPending)
  const [container, width] = useElementWidth<HTMLDivElement>()
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const paintingRef = useRef(false)
  const lastPaintedRef = useRef<string | null>(null)

  const isSm = useMediaQuery('(min-width: 640px)')
  const isXl = useMediaQuery('(min-width: 1280px)')
  const viewportHeight = useViewportHeight()
  const { width: cols, height: rows } = variant.board
  const maxBoardHeight = !isXl ? Math.max(210, viewportHeight - 340) : undefined
  const cell = boardCellSize(width, cols, 60, 22, isSm ? 44 : 0, maxBoardHeight, rows)

  const setupAt = (x: number, y: number) => variant.setup.find((s) => s.x === x && s.y === y)
  const pieceType = (id?: string) => variant.pieceTypes.find((p) => p.id === id)
  const teamIndex = (id: string) => variant.teams.findIndex((t) => t.id === id)

  const paintable =
    interactive &&
    (brush.mode === 'erase' ||
      (brush.mode === 'terrain' && brush.terrain !== 'portal' && brush.terrain !== 'oneway'))

  const paintSquare = (x: number, y: number) => {
    if (!paintable) return
    if (brush.mode === 'erase') {
      if (setupAt(x, y)) eraseSquare(x, y)
      return
    }
    if (brush.mode === 'terrain' && variant.board.tiles[y]?.[x]?.terrain !== brush.terrain) {
      paintTerrain(x, y, brush.terrain)
    }
  }

  const startPainting = (e: React.PointerEvent<HTMLButtonElement>, x: number, y: number) => {
    if (!paintable || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    paintingRef.current = true
    lastPaintedRef.current = `${x},${y}`
    paintSquare(x, y)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const continuePainting = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!paintable || !paintingRef.current) return
    const hit = document.elementFromPoint(e.clientX, e.clientY)
    const square = hit?.closest('[data-maker-square]')
    if (!(square instanceof HTMLElement)) return
    const x = Number(square.dataset.x)
    const y = Number(square.dataset.y)
    if (!Number.isInteger(x) || !Number.isInteger(y)) return
    const key = `${x},${y}`
    if (lastPaintedRef.current === key) return
    lastPaintedRef.current = key
    paintSquare(x, y)
  }

  const stopPainting = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!paintingRef.current) return
    paintingRef.current = false
    lastPaintedRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleClick = (x: number, y: number) => {
    if (!interactive) return
    if (brush.mode === 'erase') {
      eraseSquare(x, y)
      return
    }
    if (brush.mode === 'piece') {
      if (brush.typeId) placePiece(brush.typeId, brush.team, x, y)
      return
    }
    if (brush.terrain === 'portal' || brush.terrain === 'oneway') {
      if (!portalPending) {
        setPortalPending({ x, y })
        return
      }
      if (portalPending.x === x && portalPending.y === y) {
        setPortalPending(null)
        return
      }
      linkPortal(portalPending, { x, y }, brush.terrain === 'oneway')
      return
    }
    paintTerrain(x, y, brush.terrain)
  }

  return (
    <div ref={container} className="flex w-full justify-center">
      <BoardShell width={cols} height={rows} cellSize={cell} compactCoords={!isSm}>
        {Array.from({ length: rows }, (_, y) =>
          Array.from({ length: cols }, (_, x) => {
            const tile = variant.board.tiles[y]?.[x]
            const occupant = setupAt(x, y)
            const pt = pieceType(occupant?.typeId)
            const isPending = portalPending?.x === x && portalPending?.y === y
            const isDropTarget = dropTarget === `${x},${y}`
            const highlighted = !!pt && pt.id === selectedPieceTypeId && brush.mode === 'terrain'

            return (
              <button
                key={`${x}-${y}`}
                type="button"
                data-maker-square="true"
                data-x={x}
                data-y={y}
                onPointerDown={(e) => startPainting(e, x, y)}
                onPointerMove={continuePainting}
                onPointerUp={stopPainting}
                onPointerCancel={stopPainting}
                onClick={(e) => {
                  if (paintable && e.detail !== 0) return
                  handleClick(x, y)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (interactive) eraseSquare(x, y)
                }}
                onDragEnter={(e) => {
                  if (!interactive) return
                  e.preventDefault()
                  setDropTarget(`${x},${y}`)
                }}
                onDragOver={(e) => {
                  if (!interactive) return
                  e.preventDefault()
                  setDropTarget(`${x},${y}`)
                }}
                onDragLeave={(e) => {
                  // Moving from a square onto one of its children — the piece
                  // standing on it, say — is still being over the square. The
                  // drop mark used to blink off and on because of it.
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                  setDropTarget(null)
                }}
                onDrop={(e) => {
                  if (!interactive) return
                  e.preventDefault()
                  setDropTarget(null)
                  const raw = e.dataTransfer.getData(PIECE_DRAG_TYPE)
                  if (!raw) return
                  try {
                    const data = JSON.parse(raw) as { typeId: string; team: string }
                    if (data.typeId) placePiece(data.typeId, data.team, x, y)
                  } catch {
                    /* ignore malformed drags */
                  }
                }}
                className={cn(
                  'relative flex items-center justify-center p-0 outline-none',
                  interactive && 'cursor-pointer hover:brightness-105',
                  paintable && 'touch-none',
                )}
                style={{ backgroundColor: tileBackground(x, y) }}
              >
                <TerrainOverlay terrain={tile?.terrain} />
                {tile?.terrain === 'oneway' && (
                  <span className="absolute left-0.5 top-0.5 z-10 font-mono text-[9px] text-cyan-200">1→</span>
                )}

                {pt && occupant && (
                  <span className="relative z-10">
                    <PieceGlyph piece={pt} teamIndex={teamIndex(occupant.team)} size={Math.round(cell * 0.8)} />
                  </span>
                )}

                {highlighted && (
                  <span className="absolute inset-0 z-20 rounded-sm ring-2 ring-inset ring-ring" />
                )}
                {isPending && (
                  <span className="absolute inset-0 z-20 animate-pulse ring-2 ring-inset ring-amber-400" />
                )}
                {isDropTarget && (
                  <span className="absolute inset-0 z-20 bg-primary/25 ring-2 ring-inset ring-ring" />
                )}
              </button>
            )
          }),
        )}
      </BoardShell>
    </div>
  )
}
