import { describe, expect, it } from 'vitest'
import { quantizePixelData } from './pixelRaster'

describe('quantizePixelData', () => {
  it('orders midtones into a Bayer-dithered pattern', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4)
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 96
      data[i + 1] = 96
      data[i + 2] = 96
      data[i + 3] = 255
    }

    quantizePixelData(data, 4, 4)

    const reds = Array.from({ length: 16 }, (_, i) => data[i * 4])
    expect(new Set(reds).size).toBeGreaterThan(1)
    expect(Math.min(...reds)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...reds)).toBeLessThanOrEqual(255)
  })

  it('hardens translucent edges into chunky alpha steps', () => {
    const data = new Uint8ClampedArray([
      255, 0, 0, 20,
      255, 0, 0, 128,
      255, 0, 0, 240,
      255, 0, 0, 255,
    ])

    quantizePixelData(data, 2, 2)

    expect([data[3], data[7], data[11], data[15]]).toEqual([0, 160, 255, 255])
  })
})
