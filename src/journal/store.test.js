import { beforeEach, describe, expect, it, vi } from 'vitest'
import { diffVersions, entries, journalPost, readEntries, saveEntry, storageKey } from './store.js'

describe('local journal storage', () => {
  beforeEach(() => { localStorage.clear(); entries.splice(0, entries.length) })
  it('creates a browser-local entry with a safe route id', () => {
    const entry = saveEntry({ title: 'A day', markdown: '# Hello' })
    expect(entry.id).toMatch(/^local-[a-z0-9-]+$/)
    expect(readEntries(localStorage)).toEqual([entry])
    expect(entry.versions).toHaveLength(1)
    expect(entry.versions[0]).toMatchObject({ title: 'A day', markdown: '# Hello' })
    expect(journalPost(entry).excerpt).toContain('Hello')
  })
  it('preserves independent snapshots and does not add duplicate versions', () => {
    const first = saveEntry({ title: 'Old', markdown: 'One' })
    const same = saveEntry({ id: first.id, title: 'Old', markdown: 'One' })
    expect(same.versions).toHaveLength(1)
    const updated = saveEntry({ id: first.id, title: 'New', markdown: 'Two' })
    expect(entries).toHaveLength(1)
    expect(readEntries(localStorage)[0].title).toBe('New')
    expect(updated.id).toBe(first.id)
    expect(updated.versions).toHaveLength(2)
    expect(updated.versions.map(({ title, markdown }) => ({ title, markdown }))).toEqual([
      { title: 'Old', markdown: 'One' },
      { title: 'New', markdown: 'Two' },
    ])
    saveEntry({ id: first.id, title: 'Latest', markdown: 'Three' })
    expect(readEntries(localStorage)[0].versions[0]).toMatchObject({ title: 'Old', markdown: 'One' })
  })
  it('records title-only changes as versions', () => {
    const first = saveEntry({ title: 'First title', markdown: 'Same text' })
    const updated = saveEntry({ id: first.id, title: 'Second title', markdown: 'Same text' })
    expect(updated.versions).toHaveLength(2)
    expect(updated.versions.at(-1)).toMatchObject({ title: 'Second title', markdown: 'Same text' })
  })
  it('migrates legacy entries into an initial saved version', () => {
    localStorage.setItem(storageKey, JSON.stringify([
      { id: 'local-legacy', title: '旧标题', markdown: '旧正文', date: '2026-01-01' },
    ]))

    expect(readEntries(localStorage)[0].versions).toEqual([
      { id: '1', number: 1, title: '旧标题', markdown: '旧正文', date: '2026-01-01' },
    ])
  })
  it('only adds a version when saved content changes and preserves prior snapshots', () => {
    const first = saveEntry({ title: 'A day', markdown: 'First draft' })
    const originalVersion = { ...first.versions[0] }
    const unchanged = saveEntry({ id: first.id, title: ' A day ', markdown: 'First draft' })

    expect(unchanged.versions).toEqual([originalVersion])

    const updated = saveEntry({ id: first.id, title: 'A day', markdown: 'Updated draft' })
    expect(updated.versions).toHaveLength(2)
    expect(updated.versions[0]).toEqual(originalVersion)
    expect(updated.versions[1]).toMatchObject({ number: 2, title: 'A day', markdown: 'Updated draft' })
  })
  it('reports rewritten, added, and deleted text between saved versions', () => {
    const result = diffVersions(
      { title: '原标题', markdown: '保留\n旧行\n结束' },
      { title: '新标题', markdown: '保留\n新行\n新增\n结束' },
    )
    expect(result.rewritten).toEqual([
      { field: 'title', from: '原标题', to: '新标题' },
      { field: 'body', from: '旧行', to: '新行' },
    ])
    expect(result.added).toEqual([{ field: 'body', text: '新增' }])

    expect(diffVersions(
      { title: '手帐', markdown: '保留\n删除行\n结束' },
      { title: '手帐', markdown: '保留\n结束' },
    ).deleted).toEqual([{ field: 'body', text: '删除行' }])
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
  it('ignores malformed stored version snapshots without discarding the entry', () => {
    localStorage.setItem(storageKey, JSON.stringify([{
      id: 'local-ok',
      title: 'Current',
      markdown: 'Text',
      date: '2026-01-01',
      versions: [
        { id: '1', number: 1, title: 'Old', markdown: 'Earlier', date: '2026-01-01' },
        { id: 2, number: 2, title: 'Bad id', markdown: 'x', date: '2026-01-01' },
        { id: '3', number: 3, title: 'Bad date', markdown: 'x', date: 'not a date' },
      ],
    }]))
    expect(readEntries(localStorage)[0].versions).toEqual([
      { id: '1', number: 1, title: 'Old', markdown: 'Earlier', date: '2026-01-01' },
    ])
  })
  it('surfaces quota errors without silently losing a save', () => {
    const entry = saveEntry({ title: 'Saved', markdown: 'Before' })
    const existing = JSON.stringify(entries)
    vi.stubGlobal('localStorage', { setItem() { throw Error('quota') } })
    expect(() => saveEntry({ title: 'x', markdown: 'y' })).toThrow('quota')
    expect(JSON.stringify(entries)).toBe(existing)
    expect(entries[0]).toEqual(entry)
    vi.unstubAllGlobals()
  })
})
