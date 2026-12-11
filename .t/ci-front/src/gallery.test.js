import { describe, expect, it } from 'vitest'
import { works, localizedWork } from './data/works.js'
import { clampComparison, clampPan, extractPalette, filterWorks, relatedWorks } from './lib/gallery.js'

describe('portfolio data and filtering', () => {
  it('contains sixteen distinct original vector illustrations', () => {
    expect(works).toHaveLength(16)
    expect(new Set(works.map(work => work.id)).size).toBe(16)
    expect(works.every(work => work.palette.length === 5)).toBe(true)
    expect(works.every(work => /^#[0-9a-f]{6}$/i.test(work.palette[0]))).toBe(true)
    expect(works.every(work => work.tools.length === 3)).toBe(true)
  })
  it.each(['all', 'portrait', 'scene', 'fantasy', 'animal', 'daily'])('filters category %s', category => {
    const result = filterWorks(works, category)
    expect(result.length).toBe(category === 'all' ? 16 : works.filter(w => w.category === category).length)
    expect(result.every(work => category === 'all' || work.category === category)).toBe(true)
  })
  it('localizes work title, description, tools and tags', () => {
    const work = works[0]
    expect(localizedWork(work, 'en-US')).toMatchObject({ title: work.en, desc: work.enDesc })
    expect(localizedWork(work, 'ja-JP')).toMatchObject({ title: work.jp, desc: work.jpDesc })
    expect(localizedWork(work, 'en-US').tools).toBe(work.tools[1])
  })
  it('recommends related work first and does not recommend itself', () => {
    const result = relatedWorks(works, works[0])
    expect(result).toHaveLength(3)
    expect(result[0].category).toBe(works[0].category)
    expect(result.some(work => work.id === works[0].id)).toBe(false)
  })
})
describe('gallery interaction math', () => {
  it.each([[0, 0], [51, 51], [100, 100], [-10, 0], [110, 100]])('clamps comparison value %s', (value, expected) => expect(clampComparison(value)).toBe(expected))
  it.each([[-100, -50], [-30, -30], [0, 0], [30, 30], [100, 50]])('clamps pan %s', (value, expected) => expect(clampPan(value, 100, 2)).toBe(expected))
  it('does not pan when zoom is at one', () => expect(clampPan(80, 100, 1)).toBe(0))
  it('extracts up to five distinct dominant colors and skips transparent pixels', () => {
    const palette = extractPalette(new Uint8ClampedArray([
      255, 0, 0, 255, 250, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255,
      0, 0, 0, 0,
    ]))
    expect(palette).toHaveLength(3)
    expect(palette).toContain('#ff0000')
  })
  it('handles empty palette samples and a custom result cap', () => {
    expect(extractPalette([])).toEqual([])
    expect(extractPalette(new Uint8ClampedArray([0, 0, 0, 255]), 0)).toEqual([])
    expect(extractPalette(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 1)).toHaveLength(1)
  })
})
