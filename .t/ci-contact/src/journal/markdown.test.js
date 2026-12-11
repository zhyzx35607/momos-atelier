import { describe, expect, it } from 'vitest'
import { escapeHtml, renderMarkdown } from './markdown.js'

describe('safe Markdown rendering', () => {
  it.each([
    ['<script>alert(1)</script>', '&lt;script&gt;alert(1)&lt;/script&gt;'],
    ['<img src=x onerror=alert(1)>', '&lt;img src=x onerror=alert(1)&gt;'],
    ['"hello" & it', '&quot;hello&quot; &amp; it'],
    ["'quoted'", '&#39;quoted&#39;'], ['plain text', 'plain text'], ['&lt;', '&amp;lt;'],
    ['<svg/onload=alert(1)>', '&lt;svg/onload=alert(1)&gt;'], ['a > b', 'a &gt; b'],
  ])('escapes %s', (input, expected) => expect(escapeHtml(input)).toBe(expected))
  it.each([
    ['# Heading', '<h1>Heading</h1>'], ['## Heading', '<h2>Heading</h2>'], ['###### Heading', '<h6>Heading</h6>'],
    ['**bold**', '<p><strong>bold</strong></p>'], ['*italic*', '<p><em>italic</em></p>'], ['`code`', '<p><code>code</code></p>'],
    ['- alpha\n- beta', '<ul><li>alpha</li><li>beta</li></ul>'], ['1. alpha\n2. beta', '<ol><li>alpha</li><li>beta</li></ol>'],
    ['> thought', '<blockquote>thought</blockquote>'], ['---', '<hr>'],
    ['[safe](https://example.org)', '<p><a href="https://example.org" rel="noopener noreferrer">safe</a></p>'],
    ['[unsafe](javascript:alert(1))', '<p>[unsafe](javascript:alert(1))</p>'],
  ])('renders markdown %s', (input, expected) => expect(renderMarkdown(input)).toContain(expected))
  it('escapes raw HTML inside markdown and fenced code', () => {
    expect(renderMarkdown('**<img src=x onerror=alert(1)>**')).toBe('<p><strong>&lt;img src=x onerror=alert(1)&gt;</strong></p>')
    expect(renderMarkdown('```\n<script>alert(1)</script>\n```')).toContain('&lt;script&gt;')
  })
  it('handles Windows newlines and blank paragraph boundaries', () => expect(renderMarkdown('one\r\n\r\ntwo')).toBe('<p>one</p>\n<p>two</p>'))
})
