/* Shared raster treatment for the pixel-art presentation: shrink, quantize
   with a Bayer threshold, harden the alpha, then let the caller scale the
   tiny canvas back up with nearest-neighbour pixels. */

const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
]

export function quantizePixelData(data: Uint8ClampedArray, width: number, height: number) {
  const levels = 4
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      const threshold = (BAYER4[(y % 4) * 4 + (x % 4)]! / 16 - 0.5) * 0.9
      for (let channel = 0; channel < 3; channel += 1) {
        const value = data[index + channel]! / 255
        const quantized = Math.max(0, Math.min(1, Math.round((value + threshold / levels) * levels) / levels))
        data[index + channel] = Math.round(quantized * 255)
      }
      const alpha = data[index + 3]!
      data[index + 3] = alpha < 48 ? 0 : alpha > 208 ? 255 : 160
    }
  }
}

/**
 * Draw an image inside a square low-resolution canvas, preserving its aspect
 * ratio the way `object-fit: contain` does.
 */
export function rasterizePixelImage(image: HTMLImageElement, resolution: number) {
  const canvas = document.createElement('canvas')
  canvas.width = resolution
  canvas.height = resolution
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.imageSmoothingEnabled = true
  context.clearRect(0, 0, resolution, resolution)
  const sourceWidth = image.naturalWidth || image.width || resolution
  const sourceHeight = image.naturalHeight || image.height || resolution
  const scale = Math.min(resolution / sourceWidth, resolution / sourceHeight)
  const drawWidth = Math.max(1, Math.round(sourceWidth * scale))
  const drawHeight = Math.max(1, Math.round(sourceHeight * scale))
  context.drawImage(
    image,
    Math.round((resolution - drawWidth) / 2),
    Math.round((resolution - drawHeight) / 2),
    drawWidth,
    drawHeight,
  )
  const pixels = context.getImageData(0, 0, resolution, resolution)
  quantizePixelData(pixels.data, resolution, resolution)
  context.putImageData(pixels, 0, 0)
  return canvas
}
