import { createZip } from '../delivery-gallery/store.js'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

function isValidSvg(svg) {
  if (typeof svg !== 'string' || !svg.trim() || typeof DOMParser === 'undefined') return false

  try {
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
    const root = document.documentElement
    return root?.localName === 'svg' && root.namespaceURI === SVG_NAMESPACE
      && document.getElementsByTagNameNS('*', 'parsererror').length === 0
  } catch {
    return false
  }
}

function safeTitle(name) {
  const title = String(name ?? '').trim().replace(/\.svg$/i, '')
  const safe = Array.from(title
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')).slice(0, 50).join('')
  if (!safe || safe === '.' || safe === '..') return '未命名作品'
  return safe
}

function svgDataUrl(svg) {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export async function createSelectedArtworkZip(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('请先选择要导出的作品。')

  const width = Math.max(2, String(items.length).length)
  const files = Array.from(items, (item, index) => {
    if (!item || typeof item !== 'object' || !isValidSvg(item.svg)) {
      throw new Error(`「${String(item?.name || '未命名作品')}」不是有效的 SVG，无法导出原图。`)
    }

    const number = String(index + 1).padStart(width, '0')
    const name = `${number}-${safeTitle(item.name)}-原图.svg`
    return { id: String(item.id ?? ''), name, size: new TextEncoder().encode(item.svg).byteLength, dataUrl: svgDataUrl(item.svg) }
  })

  return {
    blob: createZip(files),
    files: files.map(({ id, name, size }) => ({ id, name, size })),
  }
}
