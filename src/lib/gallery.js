export const workOrientations = {
  all: ['全部方向', 'All orientations', 'すべての向き'],
  landscape: ['横向', 'Landscape', '横向き'],
  portrait: ['纵向', 'Portrait', '縦向き'],
  square: ['方形', 'Square', '正方形'],
}

export function getOrientation(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  if (width === height) return 'square'
  return width > height ? 'landscape' : 'portrait'
}

export function getWorkOrientation(work) {
  return getOrientation(work?.width, work?.height)
}

export function filterWorks(works, category = 'all', orientation = 'all') {
  if (category === 'all' && orientation === 'all') return works
  return works.filter((work) =>
    (category === 'all' || work.category === category)
    && (orientation === 'all' || getWorkOrientation(work) === orientation))
}

export function relatedWorks(works, current, limit = 3) {
  const others = works.filter((work) => work.id !== current.id)
  return [
    ...others.filter((work) => work.category === current.category),
    ...others.filter((work) => work.category !== current.category),
  ].slice(0, limit)
}

export function clampComparison(value) {
  return Math.min(100, Math.max(0, Number(value) || 0))
}

export function clampPan(offset, size, zoom) {
  const max = Math.max(0, (size * (zoom - 1)) / 2)
  return Math.min(max, Math.max(-max, offset))
}

/** Rank broad color families by pixel count while retaining a real sampled hex. */
export function extractPalette(rgba, limit = 5) {
  if (limit <= 0) return []
  const bins = new Map()
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue
    const rgb = [rgba[i], rgba[i + 1], rgba[i + 2]]
    const key = rgb.map((channel) => Math.floor(channel / 24)).join(',')
    const hex = '#' + rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')
    const bin = bins.get(key) ?? { count: 0, colors: new Map() }
    bin.count++
    bin.colors.set(hex, (bin.colors.get(hex) ?? 0) + 1)
    bins.set(key, bin)
  }
  const ranked = [...bins.values()].sort((a, b) => b.count - a.count)
  const palette = []
  for (const bin of ranked) {
    const hex = [...bin.colors.entries()].sort((a, b) => b[1] - a[1])[0][0]
    const rgb = (value) => [1, 3, 5].map((start) => Number.parseInt(value.slice(start, start + 2), 16))
    const similar = palette.some((previous) => Math.hypot(...rgb(hex).map((value, i) => value - rgb(previous)[i])) < 36)
    if (!similar) palette.push(hex)
    if (palette.length === limit) break
  }
  return palette
}
