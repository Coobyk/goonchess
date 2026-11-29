import { useCallback, useEffect, useState } from 'react'

/** How wide an element is, live — the boards size their squares from this. */
export function useElementWidth<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null)
  const [width, setWidth] = useState(0)
  const measure = useCallback((next: T | null) => {
    setNode(next)
    setWidth(next?.getBoundingClientRect().width ?? 0)
  }, [])
  useEffect(() => {
    if (!node) return
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setWidth(entry.contentRect.width)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])
  return [measure, width] as const
}

/** The visible viewport height, live — lets mobile boards fit alongside controls on short phones. */
export function useViewportHeight() {
  const [height, setHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 844,
  )
  useEffect(() => {
    const update = () => setHeight(window.innerHeight)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return height
}

/** The square size a board of `cols` columns fits into `containerWidth`,
 * leaving room for the coordinate labels around it. Optional `maxHeight`
 * and `rows` cap the cell size so the full board fits vertically on short screens. */
export function boardCellSize(
  containerWidth: number,
  cols: number,
  max = 64,
  min = 20,
  labelReserve = 44,
  maxHeight?: number,
  rows?: number,
) {
  if (!containerWidth) return max
  const byWidth = Math.floor((containerWidth - labelReserve) / cols)
  const byHeight =
    maxHeight && rows && rows > 0 ? Math.floor(maxHeight / rows) : Number.POSITIVE_INFINITY
  const raw = Math.min(byWidth, byHeight)
  return Math.max(min, Math.min(max, raw))
}
