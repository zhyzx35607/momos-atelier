import { describe, expect, it } from 'vitest'
import { works } from '../data/works.js'
import { clampComparison, clampPan, extractPalette, filterWorks, relatedWorks } from './gallery.js'

describe('gallery helpers', () => {
  it('ships sixteen distinct original scenes and five-color palettes', () => {
    expect(works).toHaveLength(16)
    expect(new Set(works.map(({ id }) => id)).size).toBe(16)
    expect(works.every(({ palette }) => palette.length === 5)).toBe(true)
  })
  it('filters all works or a selected category', () => {
    expect(filterWorks(works, 'all')).toHaveLength(16)
    expect(filterWorks(works, 'animal').every(({ category }) => category === 'animal')).toBe(true)
  })
  it('suggests same-category works first and excludes the current one', () => {
    const current = works.find(({ id }) => id === 'mint-cat')
    const picks = relatedWorks(works, current)
    expect(picks).toHaveLength(3)
    expect(picks.every(({ id }) => id !== current.id)).toBe(true)
    expect(picks[0].category).toBe('animal')
  })
  it('clamps comparison slider values at both ends', () => {
    expect(clampComparison(-20)).toBe(0)
    expect(clampComparison(135)).toBe(100)
    expect(clampComparison('47')).toBe(47)
  })
  it('clamps pan offset to the viewport overflow at current zoom', () => {
    expect(clampPan(1000, 200, 2)).toBe(100)
    expect(clampPan(-1000, 200, 2)).toBe(-100)
    expect(clampPan(15, 200, 1)).toBe(0)
  })
  it('extracts up to five dominant opaque colors and ignores transparent pixels', () => {
    const rgba = new Uint8ClampedArray([
      240, 20, 30, 255, 239, 21, 31, 255, 238, 19, 29, 255,
      10, 220, 80, 255, 10, 220, 80, 255, 20, 30, 240, 255,
      0, 0, 0, 0,
    ])
    expect(extractPalette(rgba)).toEqual(['#ef151f', '#0adc50', '#141ef0'])
    expect(extractPalette(rgba, 0)).toEqual([])
  })
})
