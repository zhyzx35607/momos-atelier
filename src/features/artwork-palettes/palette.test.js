import { describe, expect, it } from 'vitest'
import { extractImagePalette, makePaletteCss, moveSwatch } from './palette.js'

describe('artwork palettes', () => {
  it('ignores fully transparent image pixels', () => {
    expect(extractImagePalette(new Uint8ClampedArray([255, 0, 255, 0, 18, 52, 86, 255]))).toEqual(['#123456'])
    expect(extractImagePalette(new Uint8ClampedArray([0, 0, 0, 0]))).toEqual([])
  })

  it('moves swatches without changing their values', () => {
    const swatches = [{ name: 'Petal', hex: '#ff8fab' }, { name: 'Ink', hex: '#4a4458' }]
    expect(moveSwatch(swatches, 1, -1)).toEqual([swatches[1], swatches[0]])
    expect(moveSwatch(swatches, 0, -1)).toEqual(swatches)
  })

  it('normalizes CSS variable names and preserves swatch colors', () => {
    const css = makePaletteCss({ swatches: [
      { name: 'Rose Pink', hex: '#ff8fab' },
      { name: 'Rose Pink', hex: '#c8b6e2' },
      { name: '1st Shade', hex: '#123456' },
    ] })
    expect(css).toContain('--color-rose-pink: #ff8fab; /* RGB 255, 143, 171 */')
    expect(css).toContain('--color-rose-pink-2: #c8b6e2;')
    expect(css).toContain('--color-swatch-1st-shade: #123456;')
  })
})
