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

/** The square size a board of `cols` columns fits into `containerWidth`,
 * leaving room for the coordinate labels around it. */
export function boardCellSize(containerWidth: number, cols: number, max = 64, min = 20, labelReserve = 44) {
  if (!containerWidth) return max
  const raw = Math.floor((containerWidth - labelReserve) / cols)
  return Math.max(min, Math.min(max, raw))
}
