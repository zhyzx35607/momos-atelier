import { describe, expect, it } from 'vitest'
import {
  deleteProjectPalette,
  extractImagePalette,
  loadPaletteProjects,
  makePaletteCss,
  moveSwatch,
  saveProjectPalette,
} from './palette.js'

describe('artwork palettes', () => {
  it('ignores fully transparent image pixels', () => {
    expect(extractImagePalette(new Uint8ClampedArray([255, 0, 255, 0, 18, 52, 86, 255]))).toEqual(['#123456'])
    expect(extractImagePalette(new Uint8ClampedArray([0, 0, 0, 0]))).toEqual([])
  })

  it('moves swatches without changing their values', () => {
    const swatches = [{ name: 'Petal', hex: '#ff8fab' }, { name: 'Ink', hex: '#4a4458' }]
    expect(moveSwatch(swatches, 1, -1)).toEqual([swatches[1], swatches[0]])
    expect(moveSwatch(swatches, 0, -1)).toEqual(swatches)
    expect(moveSwatch(swatches, 1, 1)).toEqual(swatches)
    expect(swatches.map((swatch) => swatch.name)).toEqual(['Petal', 'Ink'])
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

  it('keeps saved palettes scoped by project and updates or removes one palette', () => {
    const values = new Map()
    const storage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    }
    const first = saveProjectPalette('project-a', {
      id: 'palette-a',
      name: 'Warm',
      swatches: [{ name: 'Petal', hex: '#ff8fab' }],
    }, 'Project A', storage)
    saveProjectPalette('project-b', {
      id: 'palette-b',
      name: 'Cool',
      swatches: [{ name: 'Ink', hex: '#4a4458' }],
    }, 'Project B', storage)
    saveProjectPalette('project-a', {
      ...first,
      name: 'Warm revised',
      swatches: [{ ...first.swatches[0], hex: '#123456' }],
    }, 'Project A', storage)

    const projects = loadPaletteProjects(storage)
    expect(projects['project-a']).toHaveLength(1)
    expect(projects['project-a'][0]).toMatchObject({
      name: 'Warm revised',
      swatches: [{ name: 'Petal', hex: '#123456', rgb: [18, 52, 86] }],
    })
    expect(projects['project-b'].map((palette) => palette.name)).toEqual(['Cool'])
    expect(deleteProjectPalette('project-a', 'palette-a', storage)).toEqual({ 'project-b': expect.any(Array) })
  })
})
