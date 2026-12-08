export const CONTACT_SHEET_LAYOUTS = [4, 9]

export function normalizeContactSheetItem(item = {}, index = 0) {
  const source = item.image ?? {}
  return {
    ...item,
    id: String(item.id ?? item.assetId ?? `artwork-${index + 1}`),
    title: String(item.title ?? item.name ?? `作品 ${index + 1}`),
    note: String(item.note ?? ''),
    imageSrc: String(item.imageSrc ?? item.imageUrl ?? item.src ?? item.dataUrl ?? source.dataUrl ?? ''),
  }
}

export function normalizeContactSheetItems(items = []) {
  return Array.isArray(items) ? items.map(normalizeContactSheetItem) : []
}

export function reorderContactSheetItems(items, fromIndex, toIndex) {
  const reordered = [...items]
  if (fromIndex < 0 || fromIndex >= reordered.length || toIndex < 0 || toIndex >= reordered.length) return reordered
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
