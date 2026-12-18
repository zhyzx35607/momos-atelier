import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDraft, countWords, diffVersions, entries, journalPost, readDraft, readEntries, saveDraft, saveEntry, storageKey } from './store.js'

describe('local journal storage', () => {
  beforeEach(() => { localStorage.clear(); entries.splice(0, entries.length) })
  it('isolates drafts by object id and reads back only the draft fields', () => {
    saveDraft('local-first', { title: 'First', markdown: 'First body', wordGoalInput: '500', extra: 'ignored' }, localStorage)
    saveDraft('new', { title: 'Second', markdown: 'Second body', wordGoalInput: '800' }, localStorage)

    expect(readDraft('local-first', localStorage)).toEqual({ title: 'First', markdown: 'First body', wordGoalInput: '500' })
    expect(readDraft('new', localStorage)).toEqual({ title: 'Second', markdown: 'Second body', wordGoalInput: '800' })
  })
  it('clears only the specified draft', () => {
    saveDraft('local-first', { title: 'First', markdown: 'First body', wordGoalInput: '' }, localStorage)
    saveDraft('new', { title: 'Second', markdown: 'Second body', wordGoalInput: '800' }, localStorage)

    clearDraft('local-first', localStorage)

    expect(readDraft('local-first', localStorage)).toBeNull()
    expect(readDraft('new', localStorage)).toEqual({ title: 'Second', markdown: 'Second body', wordGoalInput: '800' })
  })
  it('does not throw when local draft cleanup is unavailable', () => {
    expect(clearDraft('local-first', { removeItem() { throw new Error('storage unavailable') } })).toBe(false)
  })
  it('counts visible Han characters and Latin or numeric runs, excluding Markdown syntax', () => {
    expect(countWords('## 今天的 Journal 2026!\n- 买了 2 apples\n- **开心** with [猫咪](https://example.com) and `code`')).toBe(16)
  })
  it.each([
    ['', 0],
    [' \n\t# > --- * & < > " \' ,。！？', 0],
    ['hello世界', 3],
    ['中文English2026写作', 5],
    ['&lt; &amp;', 2],
    ['<b>猫</b>', 3],
    ['# Heading\n\nfirst&second\n\n1. third\n2. fourth\n\n> fifth', 6],
    ['```javascript\nconst value = 42\n```', 3],
  ])('counts visible word boundaries in %j', (markdown, expected) => {
    expect(countWords(markdown)).toBe(expected)
  })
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

    expect(readEntries(localStorage)[0].wordGoal).toBeNull()
    expect(readEntries(localStorage)[0].versions).toEqual([
      { id: '1', number: 1, title: '旧标题', markdown: '旧正文', date: '2026-01-01' },
    ])
  })
  it('persists and restores an entry word goal', () => {
    const entry = saveEntry({ title: 'A day', markdown: 'Hello', wordGoal: 500 })

    expect(entry.wordGoal).toBe(500)
    expect(readEntries(localStorage)[0].wordGoal).toBe(500)
  })
  it('updates a word goal without adding a content version', () => {
    const first = saveEntry({ title: 'A day', markdown: 'First draft', wordGoal: 300 })
    const updated = saveEntry({ id: first.id, title: 'A day', markdown: 'First draft', wordGoal: 500 })

    expect(updated.wordGoal).toBe(500)
    expect(updated.versions).toEqual(first.versions)
    expect(readEntries(localStorage)[0].wordGoal).toBe(500)
  })
  it('preserves an omitted word goal and persists an explicit clear', () => {
    const first = saveEntry({ title: 'A day', markdown: 'First draft', wordGoal: 300 })
    const updated = saveEntry({ id: first.id, title: 'A day', markdown: 'Updated draft' })

    expect(updated.wordGoal).toBe(300)
    expect(readEntries(localStorage)[0].wordGoal).toBe(300)

    const cleared = saveEntry({ id: first.id, title: 'A day', markdown: 'Updated draft', wordGoal: null })
    expect(cleared.wordGoal).toBeNull()
    expect(readEntries(localStorage)[0].wordGoal).toBeNull()
    expect(cleared.versions).toEqual(updated.versions)
  })
  it.each([null, 0, -100, 1.5, '500', Number.MAX_SAFE_INTEGER + 1])('normalizes an invalid stored word goal %j without discarding the entry', wordGoal => {
    localStorage.setItem(storageKey, JSON.stringify([{
      id: 'local-invalid-goal',
      title: 'Draft',
      markdown: 'Text',
      date: '2026-01-01',
      wordGoal,
    }]))

    expect(readEntries(localStorage)[0].wordGoal).toBeNull()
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
  it('compares reloaded saved versions in either direction without changing history', () => {
    const first = saveEntry({ title: 'First title', markdown: 'Anchor one\nRemoved line\nAnchor two\nOld text\nAnchor three' })
    saveEntry({ id: first.id, title: 'Middle title', markdown: 'Intermediate text' })
    saveEntry({ id: first.id, title: 'Latest title', markdown: 'Anchor one\nAnchor two\nNew text\nAnchor three\nAdded line' })
    const storedBeforeComparison = localStorage.getItem(storageKey)
    const restored = readEntries(localStorage)
    const originalVersion = restored[0].versions[0]
    const latestVersion = restored[0].versions[2]

    expect(restored[0].versions.map(version => version.number)).toEqual([1, 2, 3])
    expect(diffVersions(originalVersion, latestVersion)).toEqual({
      rewritten: [
        { field: 'title', from: 'First title', to: 'Latest title' },
        { field: 'body', from: 'Old text', to: 'New text' },
      ],
      added: [{ field: 'body', text: 'Added line' }],
      deleted: [{ field: 'body', text: 'Removed line' }],
    })
    expect(diffVersions(latestVersion, originalVersion)).toEqual({
      rewritten: [
        { field: 'title', from: 'Latest title', to: 'First title' },
        { field: 'body', from: 'New text', to: 'Old text' },
      ],
      added: [{ field: 'body', text: 'Removed line' }],
      deleted: [{ field: 'body', text: 'Added line' }],
    })
    expect(localStorage.getItem(storageKey)).toBe(storedBeforeComparison)
    expect(readEntries(localStorage)).toEqual(restored)
  })
  it('returns no differences for the same saved version', () => {
    const entry = saveEntry({ title: 'A day', markdown: 'Same text\n\nAnother paragraph' })

    expect(diffVersions(entry.versions[0], entry.versions[0])).toEqual({ rewritten: [], added: [], deleted: [] })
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
