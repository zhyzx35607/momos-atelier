import { describe, expect, it } from 'vitest'
import { works } from './data/works.js'
import { localizedWork } from './data/works.js'

describe('localized portfolio metadata', () => {
  it('provides complete title and descriptions across all three languages', () => {
    for (const work of works) {
      for (const locale of ['zh-CN', 'en-US', 'ja-JP']) {
        const item = localizedWork(work, locale)
        expect(item.title).toBeTruthy()
        expect(item.desc).toBeTruthy()
        expect(item.tools).toBeTruthy()
      }
    }
  })
})
