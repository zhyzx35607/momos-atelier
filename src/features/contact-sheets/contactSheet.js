export const CONTACT_SHEET_LAYOUTS = [4, 9]

export function normalizeContactSheetItem(item, index = 0) {
  const sourceItem = item && typeof item === 'object' && !Array.isArray(item) ? item : {}
  const source = sourceItem.image ?? {}
  return {
    ...sourceItem,
    id: String(sourceItem.id ?? sourceItem.assetId ?? `artwork-${index + 1}`),
    title: String(sourceItem.title ?? sourceItem.name ?? `作品 ${index + 1}`),
    note: String(sourceItem.note ?? ''),
    imageSrc: String(sourceItem.imageSrc ?? sourceItem.imageUrl ?? sourceItem.src ?? sourceItem.dataUrl ?? source.dataUrl ?? ''),
  }
}

export function normalizeContactSheetItems(items = []) {
  return Array.isArray(items)
    ? items.filter((item) => item && typeof item === 'object' && !Array.isArray(item)).map(normalizeContactSheetItem)
    : []
}

export function reorderContactSheetItems(items = [], fromIndex, toIndex) {
  const reordered = Array.isArray(items) ? [...items] : []
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)
    || fromIndex < 0 || fromIndex >= reordered.length || toIndex < 0 || toIndex >= reordered.length) return reordered
  const [item] = reordered.splice(fromIndex, 1)
  reordered.splice(toIndex, 0, item)
  return reordered
}

export function paginateContactSheetItems(items, perPage = 4) {
  const pageSize = CONTACT_SHEET_LAYOUTS.includes(Number(perPage)) ? Number(perPage) : CONTACT_SHEET_LAYOUTS[0]
  const numbered = normalizeContactSheetItems(items).map((item, index) => ({ ...item, number: index + 1 }))
  const pages = []
  for (let start = 0; start < numbered.length; start += pageSize) {
    pages.push(numbered.slice(start, start + pageSize))
  }
  return pages
}
