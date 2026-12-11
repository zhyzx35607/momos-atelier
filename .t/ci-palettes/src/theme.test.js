import { beforeEach, describe, expect, it, vi } from 'vitest'
import { initialTheme } from './theme.js'

describe('theme preference restoration', () => {
  beforeEach(() => localStorage.clear())
  it.each([['day', 'day'], ['night', 'night']])('uses saved %s preference', (saved, expected) => {
    localStorage.setItem('momo-theme', saved)
    expect(initialTheme(localStorage)).toBe(expected)
  })
  it('uses system preference if there is no saved theme', () => expect(initialTheme(localStorage, true)).toBe('night'))
  it('defaults to day if there is no saved or dark preference', () => expect(initialTheme(localStorage)).toBe('day'))
  it('ignores invalid saved themes', () => { localStorage.setItem('momo-theme', 'purple'); expect(initialTheme(localStorage)).toBe('day') })
  it('works when storage is unavailable', () => expect(initialTheme({ getItem() { throw Error('blocked') } }, true)).toBe('night'))
  it('applies and persists an immediate theme toggle', async () => {
    vi.resetModules()
    const theme = await import('./theme.js')
    theme.applyTheme('day')
    theme.toggleTheme()
    expect(theme.theme.value).toBe('night')
    expect(document.documentElement.dataset.theme).toBe('night')
    expect(localStorage.getItem('momo-theme')).toBe('night')
  })
})
