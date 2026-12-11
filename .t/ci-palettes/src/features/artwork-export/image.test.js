import { describe, expect, it } from 'vitest'
import { fitDimensions } from './image.js'

describe('artwork export dimensions', () => {
  it('fits a landscape image inside pixel bounds without changing its proportions', () => {
    expect(fitDimensions(6000, 4000, 1600, 1600)).toEqual({ width: 1600, height: 1067 })
  })

  it('keeps small images at their decoded size instead of upscaling them', () => {
    expect(fitDimensions(480, 320, 1600, 1200)).toEqual({ width: 480, height: 320 })
  })

  it('fits portrait images by height when that bound is tighter', () => {
    expect(fitDimensions(3000, 6000, 1800, 1200)).toEqual({ width: 600, height: 1200 })
  })
})
