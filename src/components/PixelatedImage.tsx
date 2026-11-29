import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { rasterizePixelImage } from '@/lib/pixelRaster'

const pixelCache = new Map<string, string>()
const pixelPending = new Map<string, Promise<string>>()

/* cyrb53: a small stable key, so cache keys do not duplicate large image
   data URLs in memory. */
function sourceHash(src: string) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < src.length; i += 1) {
    const ch = src.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36)
}

async function renderPixelated(src: string, resolution: number): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const next = new Image()
    next.decoding = 'async'
    next.onload = () => resolve(next)
    next.onerror = () => reject(new Error('The piece image could not be loaded.'))
    next.src = src
  })

  const canvas = rasterizePixelImage(image, resolution)
  return canvas ? canvas.toDataURL('image/png') : src
}

type PixelatedImageProps = {
  src: string
  alt: string
  width: number
  height: number
  draggable?: boolean
  style?: CSSProperties
  className?: string
  /** Width and height of the intermediate pixel canvas. */
  resolution?: number
  smooth?: boolean
}

function SmoothImage({
  src,
  alt,
  width,
  height,
  draggable,
  style,
  className,
}: PixelatedImageProps) {
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      draggable={draggable}
      className={className}
      style={{ imageRendering: 'auto', ...style }}
    />
  )
}

/**
 * An image forced through a tiny ordered-dithered canvas. The browser scales
 * the small result back up with nearest-neighbour pixels, so smooth chess SVG
 * art becomes intentionally chunky instead of merely sharp.
 */
export function PixelatedImage(props: PixelatedImageProps) {
  if (props.smooth) return <SmoothImage {...props} />
  return <PixelatedImageInner {...props} />
}

function PixelatedImageInner({
  src,
  alt,
  width,
  height,
  draggable,
  style,
  className,
  resolution,
}: PixelatedImageProps) {
  const pixelResolution = resolution ?? Math.max(12, Math.round(width * 0.5))
  const key = useMemo(() => `${pixelResolution}:${sourceHash(src)}`, [pixelResolution, src])
  const [completed, setCompleted] = useState<{ key: string; url: string } | null>(null)
  const pixelSrc = pixelCache.get(key) ?? (completed?.key === key ? completed.url : src)

  useEffect(() => {
    if (pixelCache.has(key)) return
    let cancelled = false
    let pending = pixelPending.get(key)
    if (!pending) {
      pending = renderPixelated(src, pixelResolution)
      pixelPending.set(key, pending)
      void pending.then(
        () => pixelPending.delete(key),
        () => pixelPending.delete(key),
      )
    }
    void pending
      .then((url) => {
        pixelCache.set(key, url)
        if (!cancelled) setCompleted({ key, url })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [key, pixelResolution, src])

  return (
    <img
      src={pixelSrc}
      alt={alt}
      width={width}
      height={height}
      draggable={draggable}
      className={className}
      style={{ imageRendering: 'pixelated', ...style }}
    />
  )
}
