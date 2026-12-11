import { beforeEach, describe, expect, it } from 'vitest'
import { HEIGHT, WIDTH, WALL_KEY, WALL_LIMIT, activeEntries, brushMarks, brushWidth, commit, createHistory, pointAt, quadraticPoint, readWall, redo, replayPlan, saveWall, strokeSegment, undo } from './drawing.js'

const point = (x, y, p = 0.5, t = 0) => ({ x, y, p, t })
const stroke = (points, layer = 'ink', brush = 'pencil') => ({ kind: 'stroke', brush, layer, color: '#5f4674', size: 8, points })
const record = { id: 'one', title: 'Sakura', date: '2025-04-01T12:00:00Z', preview: 'data:image/png;base64,AA==', entries: [stroke([point(0, 0)])], visible: { ink: true, color: false, background: true } }
const rect = { left: 10, top: 20, width: 450, height: 280 }

describe('pressure input and Bézier geometry', () => {
  it('maps a zoomed canvas into native drawing coordinates', () => expect(pointAt(235, 160, rect, 0.7, 'pen', 12.7)).toEqual(point(WIDTH / 2, HEIGHT / 2, 0.7, 13)))
  it('clips captured input at drawing edges', () => expect(pointAt(-30, 620, rect, 1.4, 'pen')).toEqual(point(0, HEIGHT, 1)))
  it('uses constant mouse pressure', () => expect(pointAt(10, 20, rect, 0.99, 'mouse').p).toBe(0.5))
  it('preserves a tiny mark for zero pen pressure', () => expect(pointAt(10, 20, rect, 0, 'pen').p).toBe(0.08))
  it('falls back to normal pressure for unsupported devices', () => expect(pointAt(10, 20, rect, undefined, 'touch').p).toBe(0.5))
  it('varies brush width with pressure', () => expect(brushWidth(20, 0.25)).toBeLessThan(brushWidth(20, 0.75)))
  it('interpolates position and pressure along a quadratic curve', () => expect(quadraticPoint(point(0, 0, 0), point(20, 40, 1), point(40, 0, 0), 0.5)).toEqual({ x: 20, y: 20, p: 0.5 }))
  it('shares a midpoint between neighbouring curve segments', () => { const points = [point(0, 0), point(10, 20), point(20, 30)]; expect(strokeSegment(points, 1)[2]).toEqual(strokeSegment(points, 2)[0]) })
  it('extends the last curve to the pointer endpoint', () => { const curve = strokeSegment([point(0, 0), point(10, 0)], 1, true); expect(quadraticPoint(...curve, 1).x).toBe(10) })
  it('uses dense brush spacing and keeps each endpoint', () => { const curve = strokeSegment([point(0, 0), point(20, 0)], 1); expect(brushMarks(curve, 1)).toHaveLength(10); expect(brushMarks(curve, 6).at(-1)).toEqual({ x: 10, y: 0, p: 0.5 }) })
})

describe('undo and redo history', () => {
  it('starts empty', () => { const history = createHistory(); expect(activeEntries(history)).toEqual([]); expect(undo(history)).toBe(history); expect(redo(history)).toBe(history) })
  it('keeps 45 reversible steps', () => { let history = createHistory(); for (let i = 0; i < 45; i++) history = commit(history, stroke([point(i, i)])); expect(activeEntries(history)).toHaveLength(45); for (let i = 0; i < 45; i++) history = undo(history); expect(activeEntries(history)).toHaveLength(0); for (let i = 0; i < 45; i++) history = redo(history); expect(activeEntries(history).at(-1).points[0].x).toBe(44) })
  it('drops an abandoned redo branch after a new stroke', () => { const first = stroke([point(1, 1)]); const second = stroke([point(2, 2)], 'color'); const history = commit(undo(commit(commit(createHistory(), first), { kind: 'clear', layer: 'ink' })), second); expect(activeEntries(redo(history))).toEqual([first, second]) })
  it('reverses layer clear while preserving original history', () => { const original = commit(createHistory(), stroke([point(9, 5)], 'color')); const cleared = commit(original, { kind: 'clear', layer: 'color' }); expect(activeEntries(undo(cleared))).toEqual(original.entries); expect(activeEntries(redo(undo(cleared)))).toEqual(cleared.entries); expect(original.entries).toHaveLength(1) })
})

describe('stroke replay', () => {
  it('starts at the first point and reaches true stroke endpoint', () => { const item = stroke([point(10, 20), point(20, 30, 0.9, 16)]); expect(replayPlan([item])).toEqual([{ at: 0, entry: item, index: 0 }, { at: 16, entry: item, index: 1 }, { at: 16, entry: item, index: 1, finish: true }]) })
  it('keeps clear and eraser steps in original order', () => { const normal = stroke([point(0, 0)]); const erase = stroke([point(0, 0)], 'ink', 'erase'); expect(replayPlan([normal, { kind: 'clear', layer: 'ink' }, erase]).map(step => step.entry)).toEqual([normal, normal, { kind: 'clear', layer: 'ink' }, erase, erase]) })
  it('bounds replay time', () => { const plan = replayPlan(Array.from({ length: 600 }, () => stroke([point(0, 0)]))); expect(plan).toHaveLength(1200); expect(plan.at(-1).at).toBeCloseTo(26000) })
})

describe('visitor doodle wall', () => {
  beforeEach(() => localStorage.clear())
  it('stores and reads artwork with layer visibility', () => { expect(saveWall(localStorage, record, [])).toEqual([record]); expect(readWall(localStorage)).toEqual([record]) })
  it('places newest work first and caps wall size', () => { const older = Array.from({ length: WALL_LIMIT }, (_, index) => ({ ...record, id: String(index) })); expect(saveWall(localStorage, record, older).map(item => item.id)).toEqual([record.id, ...older.slice(0, -1).map(item => item.id)]) })
  it('recovers from malformed local data', () => { localStorage.setItem(WALL_KEY, '['); expect(readWall(localStorage)).toEqual([]) })
  it('rejects unsafe previews and out-of-range point data', () => { localStorage.setItem(WALL_KEY, JSON.stringify([{ ...record, preview: 'data:text/html,foo' }, { ...record, entries: [stroke([point(-50, 0)])] }, record])); expect(readWall(localStorage)).toEqual([record]) })
  it('rejects invalid pressure and non-finite point timestamps', () => { localStorage.setItem(WALL_KEY, JSON.stringify([{ ...record, entries: [stroke([{ x: 0, y: 0, p: 1.5, t: 0 }])] }, { ...record, entries: [stroke([{ x: 0, y: 0, p: 0.5, t: Infinity }])] }])); expect(readWall(localStorage)).toEqual([]) })
  it('rejects invalid layer visibility and brush types', () => { localStorage.setItem(WALL_KEY, JSON.stringify([{ ...record, visible: { ink: true, color: 1, background: true } }, { ...record, entries: [stroke([point(0, 0)], 'ink', 'unknown')] }])); expect(readWall(localStorage)).toEqual([]) })
  it('respects storage quota failures for saves', () => { expect(() => saveWall({ setItem() { throw Error('quota') } }, record, [])).toThrow('quota') })
})
