import { createApp, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { works } from '../../data/works.js'
import ContactSheetView from './ContactSheetView.vue'
import { BOARD_KEY, saveBoard } from '../artwork-revisions/board.js'

const routes = [
  { path: '/contact-sheet', component: ContactSheetView },
]

async function mountContactSheet(query = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push({ path: '/contact-sheet', query })
  await router.isReady()

  const container = document.createElement('div')
  document.body.append(container)
  const app = createApp({ render: () => h(RouterView) })
  app.use(router)
  app.mount(container)
  onTestFinished(() => {
    app.unmount()
    container.remove()
  })
  await nextTick()
  return { container, router }
}

function captureImageDecodes() {
  const images = []
  vi.stubGlobal('Image', function ImageFixture() {
    const image = document.createElement('img')
    images.push(image)
    return image
  })
  onTestFinished(() => vi.unstubAllGlobals())
  return images
}

describe('contact sheet view', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('restores an available portfolio SVG alongside a missing saved source', async () => {
    const work = works[1]
    sessionStorage.setItem('momo-contact-sheet-draft-v1:portfolio', JSON.stringify({
      items: [
        { id: 'upload:missing-file', title: '已失效的本地图片' },
        { id: work.id, title: '给客户看的标题', note: '保留作品备注' },
      ],
    }))

    const { container } = await mountContactSheet()
    const items = container.querySelectorAll('[data-testid="sheet-item"]')
    expect(items).toHaveLength(1)
    expect(items[0].querySelector('[data-testid="sheet-item-title"]').value).toBe('给客户看的标题')
    expect(items[0].querySelector('[data-testid="sheet-item-note"]').value).toBe('保留作品备注')
    expect(items[0].querySelector('.item-art > img')).toBeNull()
    const artwork = items[0].querySelector('.item-art > svg.work-art')
    expect(artwork).not.toBeNull()
    expect(artwork.getAttribute('viewBox')).toBe('0 0 300 240')
    expect(artwork.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet')
    expect(artwork.querySelector('linearGradient stop').getAttribute('stop-color')).toBe(work.palette[0])
    expect(items[0].querySelector('[data-testid="sheet-item-number"]').textContent).toBe('01')
    expect(container.querySelector('[data-testid="print-contact-sheet"]').disabled).toBe(false)
    expect(container.querySelector('.empty-sheet')).toBeNull()
  })

  it('shows the empty state when saved uploads and project resources are unavailable', async () => {
    saveBoard({
      briefId: 'project-empty',
      assets: [{ id: 'missing-image', name: '已失效项目图.png', dataUrl: '', selectedForDelivery: true }],
    })
    sessionStorage.setItem('momo-contact-sheet-draft-v1:project-empty', JSON.stringify({
      items: [
        { id: 'asset:missing-image', title: '已失效项目图' },
        { id: 'upload:missing-file', title: '已失效的本地图片' },
      ],
    }))

    const { container } = await mountContactSheet({ projectId: 'project-empty', projectName: '缺图项目' })
    expect(container.querySelectorAll('[data-testid="sheet-item"]')).toHaveLength(0)
    expect(container.querySelectorAll('.sheet-page')).toHaveLength(0)
    expect(container.querySelector('.empty-sheet strong').textContent).toBe('先选择要给客户看的作品')
    expect(container.querySelector('.selected-count').textContent).toBe('已选 0 张')
    expect(container.querySelector('[data-testid="print-contact-sheet"]').disabled).toBe(true)
    expect(container.querySelector('.source-list').textContent).not.toContain('已失效项目图')
  })

  it('keeps eleven project images ordered across layouts without changing their stored sources', async () => {
    const assets = Array.from({ length: 11 }, (_, index) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${index + 10}" height="20"><rect width="100%" height="100%" fill="#a8d8ea"/></svg>`
      return {
        id: `image-${index + 1}`,
        name: `项目图 ${index + 1}.svg`,
        type: 'image/svg+xml',
        dataUrl: `data:image/svg+xml,${encodeURIComponent(svg)}`,
        selectedForDelivery: true,
      }
    })
    saveBoard({ briefId: 'project-many', assets })
    const originalBoard = localStorage.getItem(BOARD_KEY)
    const { container } = await mountContactSheet({ projectId: 'project-many', projectName: '多图项目' })

    expect(Array.from(container.querySelectorAll('.sheet-page'), (page) => page.querySelectorAll('[data-testid="sheet-item"]').length))
      .toEqual([4, 4, 3])
    expect(Array.from(container.querySelectorAll('.item-art > img'), (image) => image.getAttribute('src')))
      .toEqual(assets.map((asset) => asset.dataUrl))
    expect(Array.from(container.querySelectorAll('[data-testid="sheet-item-number"]'), (number) => number.textContent))
      .toEqual(Array.from({ length: 11 }, (_, index) => String(index + 1).padStart(2, '0')))

    const firstItem = container.querySelector('[data-testid="sheet-item"]')
    const title = firstItem.querySelector('[data-testid="sheet-item-title"]')
    title.value = '客户选图标题'
    title.dispatchEvent(new Event('input', { bubbles: true }))
    const note = firstItem.querySelector('[data-testid="sheet-item-note"]')
    note.value = '仅在选图册中显示的备注'
    note.dispatchEvent(new Event('input', { bubbles: true }))
    firstItem.querySelectorAll('.item-order-controls button')[1].click()
    const pageSize = container.querySelector('[data-testid="page-size"]')
    pageSize.value = '9'
    pageSize.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()

    expect(Array.from(container.querySelectorAll('.sheet-page'), (page) => page.querySelectorAll('[data-testid="sheet-item"]').length))
      .toEqual([9, 2])
    expect(Array.from(container.querySelectorAll('.item-art > img'), (image) => image.getAttribute('src')))
      .toEqual([assets[1].dataUrl, assets[0].dataUrl, ...assets.slice(2).map((asset) => asset.dataUrl)])
    expect(Array.from(container.querySelectorAll('[data-testid="sheet-item-number"]'), (number) => number.textContent))
      .toEqual(Array.from({ length: 11 }, (_, index) => String(index + 1).padStart(2, '0')))
    expect(container.querySelectorAll('.item-print-title')[1].textContent).toBe('客户选图标题')
    expect(container.querySelectorAll('.item-print-note')[0].textContent).toBe('仅在选图册中显示的备注')
    expect(localStorage.getItem(BOARD_KEY)).toBe(originalBoard)
  })

  it('waits for preview images and keeps printing blocked until a failed image is removed', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    onTestFinished(() => print.mockRestore())
    saveBoard({
      briefId: 'project-loading',
      assets: [
        { id: 'available', name: '可用作品.svg', dataUrl: 'data:image/svg+xml,%3Csvg%20xmlns="http://www.w3.org/2000/svg"/%3E' },
        { id: 'broken', name: '损坏作品.png', dataUrl: 'data:image/png;base64,aW52YWxpZA==' },
      ],
    })
    const { container } = await mountContactSheet({ projectId: 'project-loading' })
    const printButton = container.querySelector('[data-testid="print-contact-sheet"]')
    const images = container.querySelectorAll('.item-art > img')
    expect(images).toHaveLength(2)
    expect(printButton.disabled).toBe(true)
    expect(container.querySelector('[data-testid="contact-sheet-loading"]').textContent).toBe('图片正在加载，完成后可打印。')
    printButton.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(print).not.toHaveBeenCalled()

    images[0].dispatchEvent(new Event('load'))
    await nextTick()
    expect(printButton.disabled).toBe(true)
    images[1].dispatchEvent(new Event('error'))
    await nextTick()
    expect(container.querySelector('[data-testid="contact-sheet-loading"]')).toBeNull()
    expect(container.querySelector('[data-testid="contact-sheet-image-error"]').textContent).toBe('有 1 张图片加载失败，请移除后重新添加。')
    expect(printButton.disabled).toBe(true)
    printButton.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(print).not.toHaveBeenCalled()

    container.querySelectorAll('[data-testid="sheet-item"]')[1].querySelector('.remove-item').click()
    await nextTick()
    expect(container.querySelectorAll('[data-testid="sheet-item"]')).toHaveLength(1)
    expect(container.querySelector('[data-testid="contact-sheet-image-error"]')).toBeNull()
    expect(printButton.disabled).toBe(false)
    printButton.click()
    expect(print).toHaveBeenCalledOnce()
  })

  it('reloads a shared project image after navigation and recovers when a failed source is selected again', async () => {
    const asset = {
      id: 'shared-image',
      name: '跨项目共享图.svg',
      dataUrl: 'data:image/svg+xml,%3Csvg%20xmlns="http://www.w3.org/2000/svg"/%3E',
      selectedForDelivery: true,
    }
    saveBoard({ briefId: 'project-shared-before', assets: [asset] })
    const { container, router } = await mountContactSheet({ projectId: 'project-shared-before' })
    const printButton = container.querySelector('[data-testid="print-contact-sheet"]')
    const firstImage = container.querySelector('.item-art > img')
    expect(printButton.disabled).toBe(true)
    firstImage.dispatchEvent(new Event('load'))
    await nextTick()
    expect(printButton.disabled).toBe(false)

    saveBoard({ briefId: 'project-shared-after', assets: [asset] })
    await router.push({ path: '/contact-sheet', query: { projectId: 'project-shared-after' } })
    await nextTick()
    const nextImage = container.querySelector('.item-art > img')
    expect(nextImage).not.toBe(firstImage)
    expect(nextImage.getAttribute('src')).toBe(asset.dataUrl)
    expect(printButton.disabled).toBe(true)
    expect(container.querySelector('[data-testid="contact-sheet-loading"]').textContent).toBe('图片正在加载，完成后可打印。')

    nextImage.dispatchEvent(new Event('error'))
    await nextTick()
    expect(printButton.disabled).toBe(true)
    expect(container.querySelector('[data-testid="contact-sheet-image-error"]')).not.toBeNull()
    container.querySelector('.remove-item').click()
    await nextTick()
    expect(container.querySelectorAll('[data-testid="sheet-item"]')).toHaveLength(0)
    container.querySelector('[aria-label="选择跨项目共享图"]').click()
    await nextTick()

    const retriedImage = container.querySelector('.item-art > img')
    expect(retriedImage).not.toBe(nextImage)
    expect(container.querySelector('[data-testid="contact-sheet-image-error"]')).toBeNull()
    expect(container.querySelector('[data-testid="contact-sheet-loading"]')).not.toBeNull()
    expect(printButton.disabled).toBe(true)
    retriedImage.dispatchEvent(new Event('load'))
    await nextTick()
    expect(container.querySelector('[data-testid="contact-sheet-loading"]')).toBeNull()
    expect(printButton.disabled).toBe(false)
  })

  it('skips a damaged upload while keeping a valid image available for printing', async () => {
    const decodingImages = captureImageDecodes()
    sessionStorage.setItem('momo-contact-sheet-draft-v1:portfolio', JSON.stringify({
      items: [{ id: works[1].id }],
    }))
    const { container } = await mountContactSheet()
    const printButton = container.querySelector('[data-testid="print-contact-sheet"]')
    expect(printButton.disabled).toBe(false)
    const input = container.querySelector('input[type="file"]')
    Object.defineProperty(input, 'files', { value: [
      new File(['invalid image'], '损坏上传.png', { type: 'image/png' }),
      new File(['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"/>'], '可用上传.svg', { type: 'image/svg+xml' }),
    ] })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(printButton.disabled).toBe(true)
    expect(container.querySelector('[data-testid="contact-sheet-loading"]').textContent).toBe('正在读取本地图片，请稍候。')
    await vi.waitFor(() => expect(decodingImages).toHaveLength(2))

    decodingImages.find((image) => image.src.startsWith('data:image/png')).dispatchEvent(new Event('error'))
    decodingImages.find((image) => image.src.startsWith('data:image/svg+xml')).dispatchEvent(new Event('load'))
    await vi.waitFor(() => expect(container.querySelectorAll('[data-testid="sheet-item"]')).toHaveLength(2))
    expect(container.querySelector('[data-testid="contact-sheet-upload-error"]').textContent).toBe('1 张图片无法读取，已跳过。请选择有效图片重试。')
    expect(container.querySelector('.source-list').textContent).toContain('可用上传')
    expect(container.querySelector('.source-list').textContent).not.toContain('损坏上传')
    expect(container.querySelectorAll('[data-testid="sheet-item-title"]')[1].value).toBe('可用上传')
    expect(printButton.disabled).toBe(true)

    container.querySelector('.item-art > img').dispatchEvent(new Event('load'))
    await nextTick()
    expect(container.querySelector('[data-testid="contact-sheet-loading"]')).toBeNull()
    expect(container.querySelector('[data-testid="contact-sheet-image-error"]')).toBeNull()
    expect(printButton.disabled).toBe(false)
    const savedDraft = JSON.parse(sessionStorage.getItem('momo-contact-sheet-draft-v1:portfolio'))
    expect(savedDraft.items.map((item) => item.title)).toEqual([works[1].title, '可用上传'])
  })

  it('ignores an earlier project upload while a new project upload is still decoding', async () => {
    const decodingImages = captureImageDecodes()
    sessionStorage.setItem('momo-contact-sheet-draft-v1:project-before', JSON.stringify({
      items: [{ id: works[1].id }],
    }))
    sessionStorage.setItem('momo-contact-sheet-draft-v1:project-after', JSON.stringify({
      items: [{ id: works[2].id }],
    }))
    const { container, router } = await mountContactSheet({ projectId: 'project-before' })
    const input = container.querySelector('input[type="file"]')
    Object.defineProperty(input, 'files', { configurable: true, value: [
      new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], '之前项目.svg', { type: 'image/svg+xml' }),
    ] })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(decodingImages).toHaveLength(1))

    await router.push({ path: '/contact-sheet', query: { projectId: 'project-after' } })
    await nextTick()
    const printButton = container.querySelector('[data-testid="print-contact-sheet"]')
    expect(container.querySelector('[data-testid="contact-sheet-loading"]')).toBeNull()
    expect(printButton.disabled).toBe(false)
    Object.defineProperty(input, 'files', { configurable: true, value: [
      new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], '当前项目.svg', { type: 'image/svg+xml' }),
    ] })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(decodingImages).toHaveLength(2))

    decodingImages[0].dispatchEvent(new Event('load'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(container.querySelectorAll('[data-testid="sheet-item"]')).toHaveLength(1)
    expect(container.querySelector('.source-list').textContent).not.toContain('之前项目')
    expect(container.querySelector('[data-testid="contact-sheet-loading"]').textContent).toBe('正在读取本地图片，请稍候。')
    expect(printButton.disabled).toBe(true)

    decodingImages[1].dispatchEvent(new Event('load'))
    await vi.waitFor(() => expect(container.querySelectorAll('[data-testid="sheet-item"]')).toHaveLength(2))
    expect(container.querySelectorAll('[data-testid="sheet-item-title"]')[1].value).toBe('当前项目')
    expect(container.querySelector('.source-list').textContent).not.toContain('之前项目')
    container.querySelector('.item-art > img').dispatchEvent(new Event('load'))
    await nextTick()
    expect(container.querySelector('[data-testid="contact-sheet-upload-error"]')).toBeNull()
    expect(printButton.disabled).toBe(false)
  })
})
