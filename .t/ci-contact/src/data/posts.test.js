import { describe, expect, it } from 'vitest'
import { localizedPost, posts } from './posts.js'

describe('journal post localization', () => {
  it('provides translated copy and paragraphs for each locale', () => {
    for (const locale of ['zh-CN', 'en-US', 'ja-JP']) {
      for (const post of posts) {
        const text = localizedPost(post, locale)
        expect(text.title).toBeTruthy()
        expect(text.paragraphs.length).toBeGreaterThan(0)
        expect(text.tags.length).toBeGreaterThan(0)
      }
    }
  })
  it('preserves the original post as the Chinese source', () => {
    const post = posts[0]
    expect(localizedPost(post, 'zh-CN')).toBe(post)
  })
})
