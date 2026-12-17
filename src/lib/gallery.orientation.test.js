import { describe, expect, it } from 'vitest'
import { works } from '../data/works.js'
import { filterWorks, getOrientation, getWorkOrientation } from './gallery.js'

const sampleWorks = Object.freeze([
  Object.freeze({ id: 'wide-portrait', category: 'portrait', width: 601, height: 600 }),
  Object.freeze({ id: 'square-scene', category: 'scene', width: 600, height: 600 }),
  Object.freeze({ id: 'tall-portrait', category: 'portrait', width: 600, height: 601 }),
  Object.freeze({ id: 'wide-scene', category: 'scene', width: 900, height: 500 }),
  Object.freeze({ id: 'square-portrait', category: 'portrait', width: 500, height: 500 }),
  Object.freeze({ id: 'tall-animal', category: 'animal', width: 500, height: 700 }),
])

describe('gallery orientation filtering', () => {
  it('classifies dimensions independently of the subject category', () => {
    expect(getOrientation(601, 600)).toBe('landscape')
    expect(getOrientation(600, 601)).toBe('portrait')
    expect(getOrientation(600, 600)).toBe('square')
    expect(getWorkOrientation(sampleWorks[0])).toBe('landscape')
  })

  it('does not classify missing, nonnumeric or nonpositive dimensions', () => {
    for (const invalidDimension of [undefined, null, '600', 0, -1, NaN, Infinity]) {
      expect(getOrientation(invalidDimension, 600)).toBeNull()
      expect(getOrientation(600, invalidDimension)).toBeNull()
    }
    expect(getWorkOrientation()).toBeNull()
    expect(getWorkOrientation({})).toBeNull()
  })

  it('keeps existing all/category filtering when orientation is omitted or all', () => {
    expect(filterWorks(sampleWorks, 'all')).toEqual(sampleWorks)
    expect(filterWorks(sampleWorks, 'all', 'all')).toEqual(sampleWorks)
    expect(filterWorks(sampleWorks, 'portrait')).toEqual([
      sampleWorks[0], sampleWorks[2], sampleWorks[4],
    ])
    expect(filterWorks(sampleWorks, 'portrait', 'all')).toEqual(
      filterWorks(sampleWorks, 'portrait'),
    )
  })

  it.each([
    ['landscape', ['wide-portrait', 'wide-scene']],
    ['portrait', ['tall-portrait', 'tall-animal']],
    ['square', ['square-scene', 'square-portrait']],
  ])('filters %s by original dimensions without changing source order', (orientation, expectedIds) => {
    const result = filterWorks(sampleWorks, 'all', orientation)
    expect(result.map(({ id }) => id)).toEqual(expectedIds)
    expect(result.every((work) => sampleWorks.includes(work))).toBe(true)
  })

  it.each([
    ['portrait', 'landscape', ['wide-portrait']],
    ['portrait', 'portrait', ['tall-portrait']],
    ['portrait', 'square', ['square-portrait']],
    ['scene', 'landscape', ['wide-scene']],
    ['scene', 'square', ['square-scene']],
    ['animal', 'portrait', ['tall-animal']],
  ])('intersects category %s with orientation %s', (category, orientation, expectedIds) => {
    expect(filterWorks(sampleWorks, category, orientation).map(({ id }) => id)).toEqual(expectedIds)
  })

  it('returns an empty result for unmatched combinations and empty galleries', () => {
    expect(filterWorks(sampleWorks, 'animal', 'square')).toEqual([])
    expect(filterWorks(sampleWorks, 'scene', 'portrait')).toEqual([])
    expect(filterWorks([], 'all', 'landscape')).toEqual([])
  })

  it('provides positive original dimensions for every gallery work', () => {
    expect(works.every(({ width, height }) => (
      Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
    ))).toBe(true)
  })
})
