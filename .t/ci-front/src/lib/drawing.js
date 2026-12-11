export const WIDTH = 900
export const HEIGHT = 560
export const LAYERS = ['background', 'color', 'ink']
export const WALL_KEY = 'momo-doodle-wall-v1'
export const WALL_LIMIT = 12

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export function pointAt(clientX, clientY, rect, pressure, pointerType, time = 0) {
  return {
    x: Math.round(clamp((clientX - rect.left) / (rect.width || 1), 0, 1) * WIDTH * 10) / 10,
    y: Math.round(clamp((clientY - rect.top) / (rect.height || 1), 0, 1) * HEIGHT * 10) / 10,
    p: pointerType === 'mouse' || !Number.isFinite(pressure) ? 0.5 : Math.round(clamp(pressure, 0.08, 1) * 100) / 100,
    t: Math.round(Math.max(0, time)),
  }
}

const lerp = (a, b, f) => ({
  x: a.x + (b.x - a.x) * f,
  y: a.y + (b.y - a.y) * f,
  p: a.p + (b.p - a.p) * f,
})

export function quadraticPoint(start, control, end, f) {
  return lerp(lerp(start, control, f), lerp(control, end, f), f)
}

// Midpoints make neighbouring segments share a tangent. The final segment
// reaches the pointer's actual endpoint when the visitor lifts their pen.
export function strokeSegment(points, index, finish = false) {
  if (!index) return null
  const before = points[index - 1]
  const current = points[index]
  const start = index >= 2 ? lerp(points[index - 2], before, 0.5) : before
  return finish
    ? [lerp(before, current, 0.5), current, current]
    : [start, before, lerp(before, current, 0.5)]
}

export function brushMarks(segment, spacing) {
  const [start, control, end] = segment
  const distance = Math.hypot(control.x - start.x, control.y - start.y) +
    Math.hypot(end.x - control.x, end.y - control.y)
  const count = Math.ceil(distance / Math.max(0.5, spacing))
  return Array.from({ length: count }, (_, i) => quadraticPoint(start, control, end, (i + 1) / count))
}

export function createHistory() {
  return { entries: [], cursor: 0 }
}

export function commit(history, entry) {
  const entries = [...history.entries.slice(0, history.cursor), entry]
  return { entries, cursor: entries.length }
}

export function undo(history) {
  return history.cursor ? { ...history, cursor: history.cursor - 1 } : history
}

export function redo(history) {
  return history.cursor < history.entries.length ? { ...history, cursor: history.cursor + 1 } : history
}

export function activeEntries(history) {
  return history.entries.slice(0, history.cursor)
}

export function brushWidth(size, pressure) {
  return size * (0.35 + 0.95 * clamp(pressure, 0, 1))
}

const grain = (seed) => {
  const n = Math.sin(seed * 87.31 + 11.7) * 43758.5453
  return n - Math.floor(n)
}

function disk(ctx, x, y, radius) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function sparkle(ctx, x, y, radius) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2
    const length = i % 2 ? radius * 0.24 : radius
    if (i === 0) ctx.moveTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length)
    else ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length)
  }
  ctx.closePath()
  ctx.fill()
}

function stamp(ctx, stroke, point) {
  const { x, y, p } = point
  const r = brushWidth(stroke.size, p) / 2
  const seed = x * 19 + y * 31
  ctx.save()
  ctx.fillStyle = stroke.color
  if (stroke.brush === 'erase') {
    ctx.globalCompositeOperation = 'destination-out'
    disk(ctx, x, y, r)
  } else if (stroke.brush === 'watercolor') {
    const wash = ctx.createRadialGradient(x, y, 0, x, y, r)
    wash.addColorStop(0, stroke.color + '42')
    wash.addColorStop(0.65, stroke.color + '27')
    wash.addColorStop(1, stroke.color + '00')
    ctx.fillStyle = wash
    disk(ctx, x, y, r)
    if (grain(seed) > 0.92) {
      ctx.globalAlpha = 0.17
      ctx.fillStyle = stroke.color
      disk(ctx, x + r * 0.61, y - r * 0.44, r * 0.18)
    }
  } else if (stroke.brush === 'stars') {
    ctx.globalAlpha = 0.35
    disk(ctx, x, y, Math.max(0.6, r * 0.15))
    ctx.globalAlpha = 0.92
    ctx.shadowColor = stroke.color
    ctx.shadowBlur = r * 0.75
    const offset = grain(seed + 1) - 0.5
    sparkle(ctx, x + offset * r, y - offset * r, Math.max(1.3, r * (0.35 + grain(seed) * 0.73)))
  } else {
    ctx.globalAlpha = 0.37
    disk(ctx, x, y, r * 0.56)
    for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = 0.09 + grain(seed + i * 3) * 0.35
      disk(ctx, x + (grain(seed + i * 3 + 1) - 0.5) * r * 2,
        y + (grain(seed + i * 3 + 2) - 0.5) * r * 2, Math.max(0.35, r * 0.14))
    }
  }
  ctx.restore()
}

export function paintSample(ctx, stroke, index, finish = false) {
  const points = stroke.points
  if (!index) {
    if (!finish) stamp(ctx, stroke, points[0])
    return
  }
  const rate = { watercolor: 0.17, pencil: 0.1, stars: 0.65, erase: 0.17 }[stroke.brush]
  const segment = strokeSegment(points, index, finish)
  for (const mark of brushMarks(segment, stroke.size * rate)) stamp(ctx, stroke, mark)
}

export function drawEntry(contexts, entry) {
  const ctx = contexts[entry.layer]
  if (entry.kind === 'clear') {
    ctx.clearRect(0, 0, WIDTH, HEIGHT)
    return
  }
  for (let i = 0; i < entry.points.length; i++) paintSample(ctx, entry, i)
  paintSample(ctx, entry, entry.points.length - 1, true)
}

export function createLayerContexts(doc = document) {
  return Object.fromEntries(LAYERS.map((layer) => {
    const canvas = doc.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    return [layer, canvas.getContext('2d')]
  }))
}

export function composite(ctx, contexts, visible) {
  for (const layer of LAYERS) if (visible[layer]) ctx.drawImage(contexts[layer].canvas, 0, 0)
}

export function makeCard(source, doc = document) {
  const canvas = doc.createElement('canvas')
  canvas.width = WIDTH + 96
  canvas.height = HEIGHT + 160
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff9ec'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#fff1f5'
  ctx.fillRect(48, 48, WIDTH, HEIGHT)
  ctx.drawImage(source, 48, 48)
  ctx.fillStyle = '#e5628c'
  ctx.font = '600 30px cursive'
  ctx.textAlign = 'center'
  ctx.fillText("Momo’s Atelier", canvas.width / 2, HEIGHT + 117)
  return canvas
}

const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/
const isNumber = Number.isFinite
const validPoint = (point) => point && [point.x, point.y, point.p, point.t].every(isNumber) &&
  point.x >= 0 && point.x <= WIDTH && point.y >= 0 && point.y <= HEIGHT && point.p >= 0 && point.p <= 1 && point.t >= 0
const validEntry = (entry) => entry && LAYERS.includes(entry.layer) &&
  (entry.kind === 'clear' || (entry.kind === 'stroke' &&
    ['watercolor', 'pencil', 'stars', 'erase'].includes(entry.brush) &&
    typeof entry.color === 'string' && /^#[a-f\d]{6}$/i.test(entry.color) && isNumber(entry.size) &&
    entry.size >= 1 && entry.size <= 56 && Array.isArray(entry.points) &&
    entry.points.length > 0 && entry.points.every(validPoint)))

export function readWall(storage) {
  try {
    const records = JSON.parse(storage.getItem(WALL_KEY))
    if (!Array.isArray(records)) return []
    return records.filter((record) => record && typeof record.id === 'string' &&
      typeof record.title === 'string' && typeof record.date === 'string' && typeof record.preview === 'string' &&
      PNG.test(record.preview) && Array.isArray(record.entries) && record.entries.every(validEntry) &&
      record.visible && LAYERS.every((layer) => typeof record.visible[layer] === 'boolean')).slice(0, WALL_LIMIT)
  } catch {
    return []
  }
}

export function saveWall(storage, record, previous) {
  const wall = [record, ...previous].slice(0, WALL_LIMIT)
  storage.setItem(WALL_KEY, JSON.stringify(wall))
  return wall
}

export function replayPlan(entries) {
  let at = 0
  const events = []
  for (const entry of entries) {
    if (events.length) at += 135
    if (entry.kind === 'clear') {
      events.push({ at, entry })
      continue
    }
    for (let index = 0; index < entry.points.length; index++) {
      if (index) at += clamp(entry.points[index].t - entry.points[index - 1].t, 1, 55)
      events.push({ at, entry, index })
    }
    events.push({ at, entry, index: entry.points.length - 1, finish: true })
  }
  const factor = Math.min(1, 26000 / (at || 1))
  return factor < 1 ? events.map((event) => ({ ...event, at: event.at * factor })) : events
}
