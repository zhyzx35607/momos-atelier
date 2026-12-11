export const PALETTE_STORAGE_KEY = 'momo-artwork-palettes'

export function hexToRgb(hex) {
  const value = String(hex).replace(/^#/, '')
  if (!/^[\da-f]{6}$/i.test(value)) return null
  return [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16))
}

export function rgbToHex(red, green, blue) {
  return `#${[red, green, blue].map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')).join('')}`
}

export function extractImagePalette(rgba, limit = 8) {
  if (limit <= 0) return []
  const bins = new Map()
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if (rgba[index + 3] === 0) continue
    const hex = rgbToHex(rgba[index], rgba[index + 1], rgba[index + 2])
    const key = [rgba[index], rgba[index + 1], rgba[index + 2]].map((channel) => Math.floor(channel / 32)).join(',')
    const bin = bins.get(key) ?? { count: 0, colors: new Map() }
    bin.count++
    bin.colors.set(hex, (bin.colors.get(hex) ?? 0) + 1)
    bins.set(key, bin)
  }

  const palette = []
  for (const bin of [...bins.values()].sort((first, second) => second.count - first.count)) {
    const hex = [...bin.colors].sort((first, second) => second[1] - first[1])[0]?.[0]
    if (hex && !palette.some((color) => colorDistance(color, hex) < 28)) palette.push(hex)
    if (palette.length === limit) break
  }
  return palette
}

function colorDistance(first, second) {
  const left = hexToRgb(first)
  const right = hexToRgb(second)
  return Math.hypot(...left.map((channel, index) => channel - right[index]))
}

export function moveSwatch(swatches, index, direction) {
  const next = [...swatches]
  const target = index + direction
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) return next
  const current = next[index]
  next[index] = next[target]
  next[target] = current
  return next
}

export function createPaletteId() {
  return globalThis.crypto?.randomUUID?.() ?? `palette-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function normalizeSwatch(swatch = {}, index = 0) {
  const color = String(swatch.hex ?? '').toLowerCase()
  return {
    id: String(swatch.id || `swatch-${index + 1}`),
    name: String(swatch.name || `Color ${index + 1}`),
    hex: hexToRgb(color) ? color : '#000000',
    rgb: hexToRgb(color) ?? [0, 0, 0],
  }
}

function normalizePalette(palette = {}, projectName = '') {
  return {
    id: String(palette.id || createPaletteId()),
    name: String(palette.name || 'Untitled palette'),
    projectName: String(palette.projectName || projectName),
    swatches: Array.isArray(palette.swatches) ? palette.swatches.map(normalizeSwatch) : [],
  }
}

export function loadPaletteProjects(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem(PALETTE_STORAGE_KEY)
    const parsed = saved ? JSON.parse(saved) : null
    if (!parsed || typeof parsed.projects !== 'object' || !parsed.projects) return {}
    return Object.fromEntries(Object.entries(parsed.projects).map(([projectId, palettes]) => [
      projectId,
      Array.isArray(palettes) ? palettes.map((palette) => normalizePalette(palette)) : [],
    ]))
  } catch {
    return {}
  }
}

export function savePaletteProjects(projects, storage = globalThis.localStorage) {
  storage?.setItem(PALETTE_STORAGE_KEY, JSON.stringify({ version: 1, projects }))
}

export function saveProjectPalette(projectId, palette, projectName = '', storage = globalThis.localStorage) {
  const projects = loadPaletteProjects(storage)
  const palettes = projects[projectId] ?? []
  const normalized = normalizePalette({ ...palette, projectName }, projectName)
  const index = palettes.findIndex((saved) => saved.id === normalized.id)
  if (index < 0) palettes.push(normalized)
  else palettes[index] = normalized
  projects[projectId] = palettes
  savePaletteProjects(projects, storage)
  return normalized
}

export function deleteProjectPalette(projectId, paletteId, storage = globalThis.localStorage) {
  const projects = loadPaletteProjects(storage)
  projects[projectId] = (projects[projectId] ?? []).filter((palette) => palette.id !== paletteId)
  if (!projects[projectId].length) delete projects[projectId]
  savePaletteProjects(projects, storage)
  return projects
}

export function cssVariableName(name, index = 0) {
  const slug = String(name || `color-${index + 1}`)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || `color-${index + 1}`
  return `--color-${/^[0-9]/.test(slug) ? `swatch-${slug}` : slug}`
}

export function makePaletteCss(palette) {
  const names = new Set()
  const declarations = palette.swatches.map((swatch, index) => {
    const baseName = cssVariableName(swatch.name, index)
    let name = baseName
    let suffix = 2
    while (names.has(name)) name = `${baseName}-${suffix++}`
    names.add(name)
    const rgb = hexToRgb(swatch.hex) ?? [0, 0, 0]
    return `  ${name}: ${swatch.hex}; /* RGB ${rgb.join(', ')} */`
  })
  return `:root {\n${declarations.join('\n')}\n}\n`
}

export function makePaletteJson(palette) {
  return `${JSON.stringify({
    name: palette.name,
    swatches: palette.swatches.map((swatch) => ({
      name: swatch.name,
      hex: swatch.hex,
      rgb: hexToRgb(swatch.hex),
    })),
  }, null, 2)}\n`
}

export function paletteCardBlob(palette) {
  const card = document.createElement('canvas')
  const columns = 4
  const rows = Math.max(1, Math.ceil(palette.swatches.length / columns))
  card.width = 1000
  card.height = 220 + rows * 180
  const context = card.getContext('2d')
  if (!context) return Promise.reject(new Error('PNG export is not available in this browser.'))
  context.fillStyle = '#fff9ec'
  context.fillRect(0, 0, card.width, card.height)
  context.fillStyle = '#4a4458'
  context.font = '600 36px sans-serif'
  context.fillText(palette.name || 'Color palette', 42, 58)
  context.font = '18px sans-serif'
  context.fillStyle = '#8b8496'
  context.fillText(palette.projectName || '', 42, 91)

  palette.swatches.forEach((swatch, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    const x = 42 + column * 235
    const y = 125 + row * 180
    const rgb = hexToRgb(swatch.hex) ?? [0, 0, 0]
    context.fillStyle = swatch.hex
    context.fillRect(x, y, 210, 100)
    context.fillStyle = '#4a4458'
    context.font = '600 20px sans-serif'
    context.fillText(swatch.name || `Color ${index + 1}`, x, y + 128)
    context.font = '16px monospace'
    context.fillText(`${swatch.hex.toUpperCase()}  RGB ${rgb.join(', ')}`, x, y + 153)
  })
  return new Promise((resolve, reject) => card.toBlob((blob) => {
    if (blob) resolve(blob)
    else reject(new Error('PNG export could not be created.'))
  }, 'image/png'))
}
