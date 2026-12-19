import { createApp, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WorkArt from '../../components/WorkArt.vue'
import { artScenes } from '../../data/artScenes.js'
import { disposeArtworkImage, loadArtworkImage } from '../artwork-export/image.js'
import { createOfflineWorkExport } from './offlineHtml.js'

vi.mock('../artwork-export/image.js', () => ({
  loadArtworkImage: vi.fn(),
  disposeArtworkImage: vi.fn(),
}))

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fedcba"/></svg>'
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='), character => character.charCodeAt(0))

function parsePage(html) {
  return new DOMParser().parseFromString(html, 'text/html')
}

function artworkSource(html) {
  return parsePage(html).querySelector('img[data-work-artwork]').getAttribute('src')
}

function artworkSvg(html) {
  const source = artworkSource(html)
  return new DOMParser().parseFromString(decodeURIComponent(source.slice(source.indexOf(',') + 1)), 'image/svg+xml')
}

function fetchBlob(blob) {
  const fetch = vi.fn().mockResolvedValue({ ok: true, blob: vi.fn().mockResolvedValue(blob) })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

beforeEach(() => {
  vi.clearAllMocks()
  loadArtworkImage.mockResolvedValue({ naturalWidth: 1, naturalHeight: 1 })
})

afterEach(() => vi.unstubAllGlobals())

describe('single-work offline HTML', () => {
  it('escapes the current title and body while preserving Chinese and line breaks', async () => {
    const title = '云朵 & <春天> "画册"'
    const body = '第一行：风和日丽。\n\n<img src=x onerror="probe()"><script>probe()</script>\n末行 & 收尾'
    const { html, filename } = await createOfflineWorkExport({ title, body, svg: SVG })
    const page = parsePage(html)

    expect(page.title).toBe(title)
    expect(page.querySelectorAll('main[data-offline-work]')).toHaveLength(1)
    expect(page.querySelectorAll('h1[data-work-title]')).toHaveLength(1)
    expect(page.querySelectorAll('section[data-work-body]')).toHaveLength(1)
    expect(page.querySelectorAll('img[data-work-artwork]')).toHaveLength(1)
    expect(page.querySelector('[data-work-title]').textContent).toBe(title)
    expect(page.querySelector('[data-work-body]').textContent).toBe(body)
    expect(page.querySelectorAll('script, [onerror], [data-work-body] img, iframe, form, a')).toHaveLength(0)
    expect(html).toContain('white-space: pre-wrap')
    expect(html).toContain('@media (max-width: 520px)')
    expect(filename).toBe('momos-offline-云朵-&--春天---画册.html')
    expect(artworkSvg(html).documentElement.outerHTML).toBe(new DOMParser().parseFromString(SVG, 'image/svg+xml').documentElement.outerHTML)
  })

  it('includes the restrictive CSP and embeds every artwork resource', async () => {
    const { html } = await createOfflineWorkExport({ title: '春', body: '正文', svg: SVG })
    const page = parsePage(html)
    const content = page.querySelector('meta[http-equiv="Content-Security-Policy"]').content
    const directives = Object.fromEntries(content.split(';').map(directive => directive.trim().split(/\s+/)).map(([name, ...values]) => [name, values]))

    for (const directive of ['default-src', 'script-src', 'connect-src', 'object-src', 'base-uri', 'form-action']) {
      expect(directives[directive]).toEqual(["'none'"])
    }
    expect(directives['img-src']).toEqual(['data:'])
    expect(directives['style-src']).toEqual(["'unsafe-inline'"])
    expect(page.querySelectorAll('[href], [srcset], [poster], [data], link, script, object, embed')).toHaveLength(0)
    expect(artworkSource(html)).toMatch(/^data:image\/svg\+xml;charset=UTF-8,/)
    expect(page.querySelector('style').textContent).not.toMatch(/@import\b|url\s*\(/i)
  })

  it('preserves the actual non-default scene, saved palette, and local Vue gradient references', async () => {
    const palette = ['#123456', '#234567', '#345678', '#456789', '#56789a']
    const container = document.createElement('div')
    const app = createApp({ render: () => h(WorkArt, { workId: 'cloud-tea', palette }) })
    app.mount(container)
    try {
      const source = container.querySelector('svg')
      const { html } = await createOfflineWorkExport({ title: '已保存的云朵', body: '', svg: source.outerHTML })
      const embedded = artworkSvg(html).documentElement
      const scene = embedded.querySelector('g[stroke-linejoin="round"]')
      expect(scene.children).toHaveLength(artScenes['cloud-tea'].length)
      expect(Array.from(scene.children, shape => shape.getAttribute('d'))).toEqual(artScenes['cloud-tea'].map(shape => shape.attrs.d ?? null))
      expect(embedded.querySelector('linearGradient stop').getAttribute('stop-color')).toBe(palette[0])
      expect(embedded.querySelector('rect').getAttribute('fill')).toBe(`url(#${embedded.querySelector('linearGradient').id})`)
      expect(Array.from(embedded.querySelectorAll('[fill]'), shape => shape.getAttribute('fill'))).toEqual(Array.from(source.querySelectorAll('[fill]'), shape => shape.getAttribute('fill')))
      expect(embedded.querySelectorAll('style, script, foreignObject, image')).toHaveLength(0)
    } finally {
      app.unmount()
    }
  })

  it('supports existing local fragment references and strips outer SVG whitespace only', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><path id="shape" d="M0 0L10 10"/></defs><use xlink:href="#shape"/></svg>'
    const { html } = await createOfflineWorkExport({ title: '本地引用', svg: `\n${svg}\n` })
    expect(artworkSvg(html).querySelector('use').getAttribute('xlink:href')).toBe('#shape')
  })

  it('leaves source objects unchanged and exports only the supplied work fields', async () => {
    const source = Object.freeze({ title: '保存的作品', body: '保存的正文', svg: SVG, account: 'PRIVATE_ACCOUNT', draft: 'PRIVATE_DRAFT', otherWork: 'UNRELATED_WORK' })
    const before = JSON.stringify(source)
    const { html } = await createOfflineWorkExport(source)
    expect(JSON.stringify(source)).toBe(before)
    expect(html).not.toMatch(/PRIVATE_ACCOUNT|PRIVATE_DRAFT|UNRELATED_WORK/)
  })

  it.each(['zh-CN', 'en-US', 'ja-JP'])('uses the supported language %s', async lang => {
    const { html } = await createOfflineWorkExport({ title: '作品', svg: SVG, lang })
    expect(parsePage(html).documentElement.lang).toBe(lang)
  })

  it('uses safe defaults for missing titles, bodies, and unsupported languages', async () => {
    const { html, filename } = await createOfflineWorkExport({ title: '  ', svg: SVG, lang: '"><script>probe()</script>' })
    const page = parsePage(html)
    expect(page.querySelector('[data-work-title]').textContent).toBe('未命名作品')
    expect(page.querySelector('[data-work-body]').textContent).toBe('')
    expect(page.documentElement.lang).toBe('zh-CN')
    expect(filename).toBe('momos-offline-未命名作品.html')
  })

  it('makes Unicode filenames bounded and safe for download', async () => {
    const title = `../云\u202e朵/\\:*?"<>|\u0000\n${'🌸'.repeat(90)}`
    const { filename } = await createOfflineWorkExport({ title, svg: SVG })
    const name = filename.slice('momos-offline-'.length, -'.html'.length)
    expect(name).toContain('云-朵')
    expect(name).not.toMatch(/[<>:"/\\|?*\u0000-\u0020\u007f\u202a-\u202e\u2066-\u2069]/)
    expect(name).not.toMatch(/^\./)
    expect(Array.from(name)).toHaveLength(80)
  })

  it.each([
    '', ' ', '<svg xmlns="http://www.w3.org/2000/svg"><path></svg>',
    '<html xmlns="http://www.w3.org/1999/xhtml"/>',
    '<svg xmlns="http://www.w3.org/2000/svg"><script>probe()</script></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" onload="probe()"/>',
    '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">unsafe</div></foreignObject></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><style>path { fill: red }</style></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path style="fill:red"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.test/a.png"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://example.test/a.svg#shape"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><use href="#missing"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(https://example.test/a.svg#paint)"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="u\\72l(https://example.test/a.svg)"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(/*hidden*/#paint)"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="jAvAsCrIpT:probe()"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:custom="https://example.test/"><custom:rect/></svg>',
    '<!DOCTYPE svg [<!ENTITY test "content">]><svg xmlns="http://www.w3.org/2000/svg">&test;</svg>',
    '<?xml-stylesheet href="https://example.test/style.css"?><svg xmlns="http://www.w3.org/2000/svg"/>',
    '<svg xmlns="http://www.w3.org/2000/svg"><?probe content?></svg>',
  ])('rejects unsafe or invalid SVG %#', async svg => {
    await expect(createOfflineWorkExport({ title: '拒绝下载', svg })).rejects.toThrow('当前 SVG 含样式、脚本、外部引用或无法安全验证的内容')
  })
})

describe('offline artwork image embedding', () => {
  it.each(['blob:local-image', 'data:image/png;base64,existing'])('embeds a readable PNG from %s without changing its bytes', async imageUrl => {
    const fetch = fetchBlob(new Blob([PNG], { type: 'image/png' }))
    const { html } = await createOfflineWorkExport({ title: '本地图片', body: '说明', imageUrl })
    const source = artworkSource(html)
    const decoded = Uint8Array.from(atob(source.split(',')[1]), character => character.charCodeAt(0))
    expect(fetch).toHaveBeenCalledWith(imageUrl)
    expect(source).toMatch(/^data:image\/png;base64,/)
    expect(decoded).toEqual(PNG)
    expect(loadArtworkImage).toHaveBeenCalledWith(source)
    expect(disposeArtworkImage).toHaveBeenCalledWith(await loadArtworkImage.mock.results[0].value)
  })

  it('validates raw SVG read from a local image URL using the same SVG rules', async () => {
    fetchBlob(new Blob([SVG], { type: 'image/svg+xml;charset=utf-8' }))
    const { html } = await createOfflineWorkExport({ title: '本地 SVG', imageUrl: 'blob:svg-image' })
    expect(artworkSvg(html).querySelector('rect').getAttribute('fill')).toBe('#fedcba')
    expect(loadArtworkImage).not.toHaveBeenCalled()
  })

  it('rejects a malicious SVG stored in a Blob', async () => {
    fetchBlob(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" onload="probe()"/>'], { type: 'image/svg+xml' }))
    await expect(createOfflineWorkExport({ title: '恶意 SVG', imageUrl: 'blob:unsafe' })).rejects.toThrow('当前 SVG 含样式、脚本、外部引用或无法安全验证的内容')
  })

  it.each(['https://example.test/a.png', 'http://example.test/a.png', '//example.test/a.png', '/images/a.png', 'file:///a.png', 'javascript:probe()', 'data:text/html,test'])('rejects remote or unsupported image URL %s before fetching', async imageUrl => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(createOfflineWorkExport({ title: '远程图片', imageUrl })).rejects.toThrow('远程图片无法嵌入离线展示页')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reports an unreadable local Blob', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('missing blob')))
    await expect(createOfflineWorkExport({ title: '不可读', imageUrl: 'blob:expired' })).rejects.toThrow('无法读取当前图片')
  })

  it('rejects a failed local response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    await expect(createOfflineWorkExport({ title: '失败响应', imageUrl: 'blob:failed' })).rejects.toThrow('无法读取当前图片')
  })

  it.each([
    new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/png' }),
    new Blob([PNG], { type: 'image/jpeg' }),
    new Blob([PNG], { type: 'text/html' }),
    new Blob([], { type: 'image/png' }),
  ])('rejects unsupported, empty, or mislabeled raster content %#', async blob => {
    fetchBlob(blob)
    await expect(createOfflineWorkExport({ title: '无效图片', imageUrl: 'blob:invalid' })).rejects.toThrow('当前图片格式无法安全嵌入')
    expect(loadArtworkImage).not.toHaveBeenCalled()
  })

  it('blocks corrupt or truncated raster data when browser decoding fails', async () => {
    fetchBlob(new Blob([PNG.slice(0, 12)], { type: 'image/png' }))
    loadArtworkImage.mockRejectedValue(new Error('decode failed'))
    await expect(createOfflineWorkExport({ title: '损坏图片', imageUrl: 'blob:truncated' })).rejects.toThrow('无法读取当前图片')
    expect(loadArtworkImage).toHaveBeenCalledOnce()
  })
})
