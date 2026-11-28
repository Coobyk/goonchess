import { useEffect, useRef } from 'react'

function findScrollableAncestor(target: EventTarget | null, boundary: HTMLElement): HTMLElement | null {
  let node = target instanceof HTMLElement ? target : null
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node)
    const overflowY = style.overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) {
      return node
    }
    node = node.parentElement
  }
  if (boundary.scrollHeight > boundary.clientHeight + 1) {
    const style = window.getComputedStyle(boundary)
    if (style.overflowY === 'auto' || style.overflowY === 'scroll') return boundary
  }
  return null
}

function isDragExcluded(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(
    target.closest('[data-no-sheet-drag], [role="slider"], input[type="range"]'),
  )
}

function isDragHandle(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('[data-sheet-drag-handle]'))
}

/**
 * Native-feeling swipe-down-to-dismiss for mobile bottom sheets & mobile dialogs.
 *
 * Accepts DOM elements (via callback refs) so Radix Portals that mount/unmount
 * lazily always attach and clean up listeners reliably.
 *
 * Works when swiping down from:
 * - Any element marked `data-sheet-drag-handle` (grabber pill, header) via touch or mouse
 * - Anywhere inside the sheet body via touch once scrolled to the top (`scrollTop <= 0`)
 */
export function useSwipeToDismiss({
  enabled,
  panelEl,
  overlayEl,
  onDismiss,
}: {
  enabled: boolean
  panelEl: HTMLDivElement | null
  overlayEl: HTMLDivElement | null
  onDismiss: () => void
}) {
  const onDismissRef = useRef(onDismiss)
  const overlayRef = useRef(overlayEl)
  useEffect(() => {
    onDismissRef.current = onDismiss
  }, [onDismiss])
  useEffect(() => {
    overlayRef.current = overlayEl
  }, [overlayEl])

  useEffect(() => {
    if (!enabled || !panelEl) return
    const panel = panelEl

    let active = false
    let mode: 'undecided' | 'drag' | 'scroll' = 'undecided'
    let startX = 0
    let startY = 0
    let dragOriginY = 0
    let lastY = 0
    let lastTime = 0
    let velocity = 0
    let currentOffset = 0
    let sheetHeight = 360
    let fromHandle = false
    let scrollEl: HTMLElement | null = null
    let pointerId: number | null = null
    let closeTimer: number | null = null

    const clearStyles = () => {
      panel.style.transform = ''
      panel.style.transition = ''
      panel.style.willChange = ''
      const overlay = overlayRef.current
      if (overlay) {
        overlay.style.opacity = ''
        overlay.style.transition = ''
      }
    }

    const applyDrag = (offset: number) => {
      currentOffset = offset
      panel.style.transition = 'none'
      panel.style.willChange = 'transform'
      panel.style.transform = `translate3d(0, ${offset}px, 0)`
      const overlay = overlayRef.current
      if (overlay) {
        overlay.style.transition = 'none'
        overlay.style.opacity = String(Math.max(0.12, 1 - offset / Math.max(220, sheetHeight)))
      }
    }

    const finish = () => {
      if (!active) return
      active = false
      const wasDragging = mode === 'drag'
      mode = 'undecided'
      pointerId = null
      if (!wasDragging) return

      const threshold = Math.min(110, sheetHeight * 0.25)
      const shouldDismiss = currentOffset > threshold || velocity > 0.45

      if (shouldDismiss) {
        const reduced =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduced) {
          clearStyles()
          onDismissRef.current()
          return
        }
        panel.style.transition = 'transform 160ms ease-out'
        panel.style.transform = 'translate3d(0, 100%, 0)'
        const overlay = overlayRef.current
        if (overlay) {
          overlay.style.transition = 'opacity 160ms ease-out'
          overlay.style.opacity = '0'
        }
        closeTimer = window.setTimeout(() => {
          closeTimer = null
          clearStyles()
          onDismissRef.current()
        }, 150)
      } else {
        panel.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
        panel.style.transform = 'translate3d(0, 0, 0)'
        const overlay = overlayRef.current
        if (overlay) {
          overlay.style.transition = 'opacity 200ms ease-out'
          overlay.style.opacity = ''
        }
        window.setTimeout(() => {
          if (!active) clearStyles()
        }, 210)
      }
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || isDragExcluded(e.target)) return
      const touch = e.touches[0]
      active = true
      fromHandle = isDragHandle(e.target)
      mode = fromHandle ? 'drag' : 'undecided'
      startX = touch.clientX
      startY = touch.clientY
      dragOriginY = touch.clientY
      lastY = touch.clientY
      lastTime = performance.now()
      velocity = 0
      currentOffset = 0
      sheetHeight = Math.max(240, panel.getBoundingClientRect().height)
      scrollEl = fromHandle ? null : findScrollableAncestor(e.target, panel)
    }

    const onTouchMove = (e: TouchEvent) => {
      if (!active || e.touches.length !== 1) return
      const touch = e.touches[0]
      const dx = touch.clientX - startX
      const dy = touch.clientY - startY

      if (mode === 'undecided') {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
          mode = 'scroll'
          return
        }
        if (dy < -6) {
          mode = 'scroll'
          return
        }
        if (dy > 6) {
          const atTop = !scrollEl || scrollEl.scrollTop <= 0
          if (atTop) {
            mode = 'drag'
            dragOriginY = touch.clientY
          } else {
            mode = 'scroll'
            return
          }
        } else {
          return
        }
      }

      if (mode !== 'drag') return

      const offset = Math.max(0, touch.clientY - dragOriginY)
      if (offset > 0 || fromHandle) {
        if (e.cancelable) e.preventDefault()
      }
      const now = performance.now()
      const dt = Math.max(1, now - lastTime)
      velocity = (touch.clientY - lastY) / dt
      lastY = touch.clientY
      lastTime = now
      applyDrag(offset)
    }

    const onTouchEnd = () => finish()

    // Mouse / pen drag on handle & header (and non-interactive sheet chrome)
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0 || !e.isPrimary) return
      if (!isDragHandle(e.target) || isDragExcluded(e.target)) return
      if ((e.target as HTMLElement).closest('button, a, input, textarea, select')) return
      active = true
      fromHandle = true
      mode = 'drag'
      pointerId = e.pointerId
      startX = e.clientX
      startY = e.clientY
      dragOriginY = e.clientY
      lastY = e.clientY
      lastTime = performance.now()
      velocity = 0
      currentOffset = 0
      sheetHeight = Math.max(240, panel.getBoundingClientRect().height)
      try {
        panel.setPointerCapture(e.pointerId)
      } catch {
        /* best-effort */
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!active || pointerId !== e.pointerId || mode !== 'drag') return
      const now = performance.now()
      const dt = Math.max(1, now - lastTime)
      velocity = (e.clientY - lastY) / dt
      lastY = e.clientY
      lastTime = now
      applyDrag(Math.max(0, e.clientY - dragOriginY))
    }

    const onPointerUp = (e: PointerEvent) => {
      if (!active || pointerId !== e.pointerId) return
      if (panel.hasPointerCapture(e.pointerId)) {
        panel.releasePointerCapture(e.pointerId)
      }
      finish()
    }

    panel.addEventListener('touchstart', onTouchStart, { passive: true })
    panel.addEventListener('touchmove', onTouchMove, { passive: false })
    panel.addEventListener('touchend', onTouchEnd, { passive: true })
    panel.addEventListener('touchcancel', onTouchEnd, { passive: true })
    panel.addEventListener('pointerdown', onPointerDown)
    panel.addEventListener('pointermove', onPointerMove)
    panel.addEventListener('pointerup', onPointerUp)
    panel.addEventListener('pointercancel', onPointerUp)

    return () => {
      if (closeTimer !== null) window.clearTimeout(closeTimer)
      clearStyles()
      panel.removeEventListener('touchstart', onTouchStart)
      panel.removeEventListener('touchmove', onTouchMove)
      panel.removeEventListener('touchend', onTouchEnd)
      panel.removeEventListener('touchcancel', onTouchEnd)
      panel.removeEventListener('pointerdown', onPointerDown)
      panel.removeEventListener('pointermove', onPointerMove)
      panel.removeEventListener('pointerup', onPointerUp)
      panel.removeEventListener('pointercancel', onPointerUp)
    }
  }, [enabled, panelEl])
}
