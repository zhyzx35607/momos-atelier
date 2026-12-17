import { ref } from 'vue'

const FAVORITES_STORAGE_KEY = 'momo-gallery-favorites-v1'

function readFavoriteIds() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(FAVORITES_STORAGE_KEY))
    return Array.isArray(saved)
      ? [...new Set(saved.filter((id) => typeof id === 'string' && id))]
      : []
  } catch {
    return []
  }
}

function saveFavoriteIds() {
  try {
    globalThis.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds.value))
  } catch {}
}

export const favoriteIds = ref(readFavoriteIds())

export function isFavorite(id) {
  const artworkId = String(id ?? '')
  return Boolean(artworkId) && favoriteIds.value.includes(artworkId)
}

export function toggleFavorite(id) {
  const artworkId = String(id ?? '')
  if (!artworkId) return false

  const isCurrentlyFavorite = isFavorite(artworkId)
  favoriteIds.value = isCurrentlyFavorite
    ? favoriteIds.value.filter((favoriteId) => favoriteId !== artworkId)
    : [...favoriteIds.value, artworkId]
  saveFavoriteIds()
  return !isCurrentlyFavorite
}

export function clearFavorites() {
  favoriteIds.value = []
  saveFavoriteIds()
}
