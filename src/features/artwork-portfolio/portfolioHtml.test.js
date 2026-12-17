import { describe, expect, it } from 'vitest'
import { createArtworkPortfolioHtml } from './portfolioHtml.js'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'

describe('artwork portfolio HTML', () => {
  it('returns a responsive standalone page with escaped captions and embedded SVG data', () => {
    const html = createArtworkPortfolioHtml([
      { title: '春 & <夏>', description: '线条 "柔和" & <明亮>', svg: SVG },
    ], '小林的作品集 & 展览')
    const dataUri = html.match(/src="(data:image\/svg\+xml[^\"]+)"/)[1]

    expect(html).toContain('<meta charset="UTF-8">')
    expect(html).toContain('<title>小林的作品集 &amp; 展览</title>')
    expect(html).toContain('<h1>小林的作品集 &amp; 展览</h1>')
    expect(html).toContain('<h2>春 &amp; &lt;夏&gt;</h2>')
    expect(html).toContain('<p>线条 &quot;柔和&quot; &amp; &lt;明亮&gt;</p>')
    expect(decodeURIComponent(dataUri.slice(dataUri.indexOf(',') + 1))).toBe(SVG)
    expect(html).toContain('grid-template-columns: repeat(auto-fit')
    expect(html).toContain('@media (max-width: 520px)')
    expect(html).not.toMatch(/<script\b|<link\b|https?:\/\//i)
  })

  it('uses the default portfolio title and omits empty descriptions', () => {
    const html = createArtworkPortfolioHtml([{ title: '纸上花园', description: '', svg: SVG }])

    expect(html).toContain('<title>我的作品集</title>')
    expect(html).toContain('<h1>我的作品集</h1>')
    expect(html).not.toContain('<p></p>')
  })

  it('keeps the selection order and leaves source artwork unchanged', () => {
    const items = Object.freeze([
      Object.freeze({ title: '第二张', description: '第二张的描述', svg: `\n${SVG}\n` }),
      Object.freeze({ title: '第一张', description: '第一张的描述', svg: SVG }),
    ])
    const html = createArtworkPortfolioHtml(items)

    expect(html.indexOf('<h2>第二张</h2>')).toBeLessThan(html.indexOf('<h2>第一张</h2>'))
    expect(html).toContain(encodeURIComponent(`\n${SVG}\n`))
    expect(items[0]).toEqual({ title: '第二张', description: '第二张的描述', svg: `\n${SVG}\n` })
  })

  it('does not turn title or description markup into HTML elements', () => {
    const html = createArtworkPortfolioHtml([
      { title: '<script>bad()</script>', description: '<img src="https://example.com">', svg: SVG },
    ], '</title><script>bad()</script>')
    const document = new DOMParser().parseFromString(html, 'text/html')

    expect(document.title).toBe('</title><script>bad()</script>')
    expect(document.querySelector('h2').textContent).toBe('<script>bad()</script>')
    expect(document.querySelector('p').textContent).toBe('<img src="https://example.com">')
    expect(document.querySelectorAll('script')).toHaveLength(0)
    expect(document.querySelectorAll('img')).toHaveLength(1)
  })

  it.each([[], null, undefined, '作品'])('rejects empty selections: %j', (items) => {
    expect(() => createArtworkPortfolioHtml(items)).toThrow('请先选择要导出的作品。')
  })

  it.each(['', '  ', null, undefined])('rejects missing or blank SVG with the work title: %j', (svg) => {
    expect(() => createArtworkPortfolioHtml([{ title: '缺图的作品', description: '', svg }]))
      .toThrow('「缺图的作品」缺少可用的 SVG')
  })

  it('rejects invalid and sparse items rather than silently exporting a partial portfolio', () => {
    expect(() => createArtworkPortfolioHtml([{ title: '好作品', svg: SVG }, null]))
      .toThrow('「未命名作品」缺少可用的 SVG')
    expect(() => createArtworkPortfolioHtml(new Array(1)))
      .toThrow('「未命名作品」缺少可用的 SVG')
  })
})
