import { beforeEach, describe, expect, it, vi } from 'vitest'
import { entries, journalPost, readEntries, saveEntry, storageKey } from './store.js'

describe('local journal storage', () => {
  beforeEach(() => { localStorage.clear(); entries.splice(0, entries.length) })
  it('creates a browser-local entry with a safe route id', () => {
    const entry = saveEntry({ title: 'A day', markdown: '# Hello' })
    expect(entry.id).toMatch(/^local-[a-z0-9-]+$/)
    expect(readEntries(localStorage)).toEqual([entry])
    expect(journalPost(entry).excerpt).toContain('Hello')
  })
  it('updates an existing local entry without duplicating it', () => {
    const first = saveEntry({ title: 'Old', markdown: 'One' })
    const updated = saveEntry({ id: first.id, title: 'New', markdown: 'Two' })
    expect(entries).toHaveLength(1)
    expect(readEntries(localStorage)[0].title).toBe('New')
    expect(updated.id).toBe(first.id)
  })
  it.each(['not json', '{"bad":true}', '[{"id":"bad","title":"x"}]', '[null]'])('safely ignores malformed stored data', value => {
    localStorage.setItem(storageKey, value)
    expect(readEntries(localStorage)).toEqual([])
  })
  it('rejects unknown ids and malformed entry fields', () => {
    localStorage.setItem(storageKey, JSON.stringify([
      { id: 'local-ok', title: 'ok', markdown: '# ok', date: '2026-01-01' },
      { id: 'https://example.org', title: 'unsafe', markdown: 'x', date: '2026-01-01' },
      { id: 'local-no', title: 2, markdown: 'x', date: '2026-01-01' },
    ]))
    expect(readEntries(localStorage)).toHaveLength(1)
  })
  it('surfaces quota errors without silently losing a save', () => {
    vi.stubGlobal('localStorage', { setItem() { throw Error('quota') } })
    expect(() => saveEntry({ title: 'x', markdown: 'y' })).toThrow('quota')
    vi.unstubAllGlobals()
  })
})
