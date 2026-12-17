import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('favorites store', () => {
  let favorites

  beforeEach(async () => {
    localStorage.clear()
    vi.resetModules()
    favorites = await import('./favorites.js')
  })

  it('starts with no favorites', () => {
    expect(favorites.favoriteIds.value).toEqual([])
    expect(favorites.isFavorite('artwork-1')).toBe(false)
  })

  it('adds and removes favorites while returning the resulting state', () => {
    expect(favorites.toggleFavorite('artwork-1')).toBe(true)
    expect(favorites.favoriteIds.value).toEqual(['artwork-1'])
    expect(favorites.isFavorite('artwork-1')).toBe(true)

    expect(favorites.toggleFavorite('artwork-1')).toBe(false)
    expect(favorites.favoriteIds.value).toEqual([])
    expect(favorites.isFavorite('artwork-1')).toBe(false)
  })

  it('persists favorites across module reloads', async () => {
    favorites.toggleFavorite('artwork-1')
    favorites.toggleFavorite('artwork-2')

    expect(localStorage.length).toBeGreaterThan(0)

    vi.resetModules()
    favorites = await import('./favorites.js')

    expect(favorites.favoriteIds.value).toEqual(['artwork-1', 'artwork-2'])
    expect(favorites.isFavorite('artwork-1')).toBe(true)
    expect(favorites.isFavorite('artwork-2')).toBe(true)
  })

  it('clears favorites and keeps them cleared after reload', async () => {
    favorites.toggleFavorite('artwork-1')
    favorites.toggleFavorite('artwork-2')
    favorites.clearFavorites()

    expect(favorites.favoriteIds.value).toEqual([])

    vi.resetModules()
    favorites = await import('./favorites.js')

    expect(favorites.favoriteIds.value).toEqual([])
  })
})
