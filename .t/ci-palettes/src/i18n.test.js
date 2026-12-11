import { beforeEach, describe, expect, it, vi } from 'vitest'
import { languages, locale, setLocale, tr } from './i18n.js'

describe('locale preferences', () => {
  beforeEach(() => { localStorage.clear(); setLocale('zh-CN') })
  it.each(['zh-CN', 'en-US', 'ja-JP'])('selects and remembers %s', code => {
    expect(setLocale(code)).toBe(true)
    expect(locale.value).toBe(code)
    expect(localStorage.getItem('momo-locale')).toBe(code)
    expect(document.documentElement.lang).toBe(code)
  })
  it('rejects unknown language values', () => { expect(setLocale('fr-FR')).toBe(false); expect(locale.value).toBe('zh-CN') })
  it('provides three languages and defaults to Chinese', () => { expect(Object.keys(languages)).toHaveLength(3); expect(tr('中文', 'English', '日本語')).toBe('中文') })
  it.each([['en-US', 'English'], ['ja-JP', '日本語']])('translates to %s', (code, expected) => { setLocale(code); expect(tr('中文', 'English', '日本語')).toBe(expected) })
  it('restores a saved language at module start', async () => {
    localStorage.setItem('momo-locale', 'ja-JP')
    vi.resetModules()
    const module = await import('./i18n.js')
    expect(module.locale.value).toBe('ja-JP')
  })
})
