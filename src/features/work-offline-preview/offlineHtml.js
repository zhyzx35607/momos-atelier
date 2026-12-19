import { disposeArtworkImage, loadArtworkImage } from '../artwork-export/image.js'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink'
const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/'
const SVG_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'rect', 'path', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'symbol',
  'use', 'text', 'tspan', 'textPath', 'title', 'desc',
])
const SVG_ATTRIBUTES = new Set([
  'id', 'class', 'role', 'aria-hidden', 'aria-label', 'width', 'height', 'viewBox',
  'preserveAspectRatio', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'd', 'points', 'transform', 'fill', 'fill-opacity', 'fill-rule', 'stroke',
  'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'color',
  'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform',
  'spreadMethod', 'fx', 'fy', 'fr', 'clip-path', 'clip-rule', 'clipPathUnits', 'mask',
  'maskUnits', 'maskContentUnits', 'patternUnits', 'patternContentUnits',
  'patternTransform', 'vector-effect', 'paint-order', 'shape-rendering',
  'text-rendering', 'font-family', 'font-size', 'font-style', 'font-weight',
  'text-anchor', 'dominant-baseline', 'alignment-baseline', 'letter-spacing',
  'word-spacing', 'textLength', 'lengthAdjust', 'dx', 'dy', 'rotate', 'startOffset',
  'method', 'spacing', 'visibility', 'display',
])
const LOCAL_REFERENCE = /^#[A-Za-z_][\w:.-]*$/
const SVG_ERROR = '当前 SVG 含样式、脚本、外部引用或无法安全验证的内容，离线展示页未下载。请使用无样式和外链的静态 SVG 或本地 PNG、JPEG、WebP 图片。'
const IMAGE_ERROR = '无法读取当前图片，离线展示页未下载。请确认图片仍可读取后重试。'
const FORMAT_ERROR = '当前图片格式无法安全嵌入，离线展示页未下载。请使用 PNG、JPEG、WebP、GIF、AVIF、BMP、ICO 或静态 SVG 图片。'

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function safeFilename(title) {
  const cleaned = title.normalize('NFKC')
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^\.+|[. -]+$/g, '')
  const name = Array.from(cleaned).slice(0, 80).join('') || '未命名作品'
  return `momos-offline-${name}.html`
}

function safeSvg(svg) {
  if (typeof svg !== 'string' || !svg.trim() || /<!DOCTYPE|<!ENTITY/i.test(svg)) {
    throw new Error(SVG_ERROR)
  }
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = document.documentElement
  if (document.querySelector('parsererror') || root.localName !== 'svg' || root.namespaceURI !== SVG_NAMESPACE) {
    throw new Error(SVG_ERROR)
  }
  const nodes = [root, ...root.querySelectorAll('*')]
  const ids = new Set(nodes.map((node) => node.getAttribute('id')).filter(Boolean))
  const references = []

  for (const child of document.childNodes) {
    if (child.nodeType === 7 || child.nodeType === 10) throw new Error(SVG_ERROR)
  }
  for (const node of nodes) {
    if (node.namespaceURI !== SVG_NAMESPACE || !SVG_ELEMENTS.has(node.localName)) throw new Error(SVG_ERROR)
    for (const child of node.childNodes) {
      if (child.nodeType === 7) throw new Error(SVG_ERROR)
    }
    for (const attribute of node.attributes) {
      const { name, localName, namespaceURI, value } = attribute
      if (namespaceURI === XMLNS_NAMESPACE) {
        if (value !== SVG_NAMESPACE && value !== XLINK_NAMESPACE) throw new Error(SVG_ERROR)
        continue
      }
      if (name === 'xml:space' && namespaceURI === 'http://www.w3.org/XML/1998/namespace') continue
      if (localName === 'href' && (!namespaceURI || namespaceURI === XLINK_NAMESPACE)) {
        if (!LOCAL_REFERENCE.test(value)) throw new Error(SVG_ERROR)
        references.push(value.slice(1))
        continue
      }
      if (namespaceURI || (!SVG_ATTRIBUTES.has(name) && !/^data-v-[\w-]+$/.test(name))) throw new Error(SVG_ERROR)
      if (/[\\@]|\/\*|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw new Error(SVG_ERROR)
      if (/(?:javascript|vbscript|https?|file|blob|data)\s*:/i.test(value)) throw new Error(SVG_ERROR)
      const withoutReferences = value.replace(/url\(\s*(['"]?)(#[A-Za-z_][\w:.-]*)\1\s*\)/gi, (_, quote, reference) => {
        references.push(reference.slice(1))
        return ''
      })
      if (/url\s*\(/i.test(withoutReferences)) throw new Error(SVG_ERROR)
    }
  }
  if (references.some((id) => !ids.has(id))) throw new Error(SVG_ERROR)
  return new XMLSerializer().serializeToString(root)
}

function readBlob(blob, method) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error(IMAGE_ERROR))
    reader.onabort = () => reject(new Error(IMAGE_ERROR))
    reader[method](blob)
  })
}

function hasRasterSignature(type, bytes) {
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end))
  switch (type) {
    case 'image/png': return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)
    case 'image/jpeg': return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    case 'image/webp': return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
    case 'image/gif': return ['GIF87a', 'GIF89a'].includes(ascii(0, 6))
    case 'image/avif': return ascii(4, 8) === 'ftyp' && /avif|avis/.test(ascii(8, 32))
    case 'image/bmp': return ascii(0, 2) === 'BM'
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon': return bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0
    default: return false
  }
}

async function embeddedArtwork({ svg, imageUrl }) {
  if (!imageUrl) return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(safeSvg(svg))}`
  if (typeof imageUrl !== 'string' || !/^(?:blob:|data:image\/)/i.test(imageUrl)) {
    throw new Error('远程图片无法嵌入离线展示页，下载已阻止。请先使用本地图片。')
  }
  let blob
  try {
    const response = await fetch(imageUrl)
    if (!response.ok) throw new Error(IMAGE_ERROR)
    blob = await response.blob()
  } catch {
    throw new Error(IMAGE_ERROR)
  }
  const type = blob.type.split(';')[0].trim().toLowerCase()
  if (type === 'image/svg+xml') {
    const source = await readBlob(blob, 'readAsText')
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(safeSvg(source))}`
  }
  const bytes = new Uint8Array(await readBlob(blob, 'readAsArrayBuffer'))
  if (!hasRasterSignature(type, bytes)) throw new Error(FORMAT_ERROR)
  const dataUri = await readBlob(new Blob([bytes], { type }), 'readAsDataURL')
  let image
  try {
    image = await loadArtworkImage(dataUri)
  } catch {
    throw new Error(IMAGE_ERROR)
  } finally {
    disposeArtworkImage(image)
  }
  return dataUri
}

export async function createOfflineWorkExport({ title, body, svg, imageUrl, lang = 'zh-CN' }) {
  const savedTitle = String(title ?? '').trim() || '未命名作品'
  const savedBody = String(body ?? '')
  const artwork = await embeddedArtwork({ svg, imageUrl })
  const language = ['zh-CN', 'en-US', 'ja-JP'].includes(lang) ? lang : 'zh-CN'
  const html = `<!doctype html>
<html lang="${language}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; style-src 'unsafe-inline'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(savedTitle)}</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #302b32; background: #f7f4ef; }
    * { box-sizing: border-box; }
    body { margin: 0; }
    main { width: min(960px, 100% - 40px); margin: 0 auto; padding: 48px 0 64px; }
    h1 { margin: 0 0 24px; font-size: clamp(1.7rem, 5vw, 2.8rem); line-height: 1.3; overflow-wrap: anywhere; }
    img { display: block; width: 100%; max-height: 76vh; object-fit: contain; border-radius: 16px; background: #fff; }
    section { margin-top: 24px; font-size: 1.05rem; line-height: 1.85; white-space: pre-wrap; overflow-wrap: anywhere; }
    @media (max-width: 520px) { main { width: calc(100% - 28px); padding: 28px 0 40px; } img { border-radius: 10px; } }
    @media print { :root { background: white; } main { width: 100%; padding: 0; } img { max-height: 65vh; } }
  </style>
</head>
<body>
  <main data-offline-work>
    <h1 data-work-title>${escapeHtml(savedTitle)}</h1>
    <img data-work-artwork src="${escapeHtml(artwork)}" alt="${escapeHtml(savedTitle)}">
    <section data-work-body>${escapeHtml(savedBody)}</section>
  </main>
</body>
</html>`
  return { html, filename: safeFilename(savedTitle) }
}
