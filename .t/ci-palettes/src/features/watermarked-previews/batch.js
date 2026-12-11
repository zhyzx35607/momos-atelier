import { canvasToBlob, disposeArtworkImage, loadArtworkImage, renderArtwork } from '../artwork-export/image.js'
import { createZip } from '../delivery-gallery/store.js'

function drawSignature(canvas, settings) {
  const text = String(settings.text || '').trim()
  if (!text) throw new Error('请填写水印署名。')
  const context = canvas.getContext('2d')
  const shortEdge = Math.min(canvas.width, canvas.height)
  const padding = Math.min(Math.max(2, shortEdge * 0.035), shortEdge * 0.1)
  const availableWidth = canvas.width - padding * 2
  let fontSize = Math.min(80, shortEdge * 0.06)
  const font = () => `600 ${fontSize}px "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`
  context.font = font()
  const measuredWidth = context.measureText(text).width
  fontSize *= Math.min(1, availableWidth / (measuredWidth + fontSize * 0.16))
  context.font = font()
  const metrics = context.measureText(text)
  const ascent = metrics.actualBoundingBoxAscent ?? fontSize * 0.85
  const descent = metrics.actualBoundingBoxDescent ?? fontSize * 0.15
  const strokeWidth = fontSize * 0.1
  const right = String(settings.placement).endsWith('right')
  const top = String(settings.placement).startsWith('top')
  const x = right ? canvas.width - padding - metrics.width - strokeWidth / 2 : padding + strokeWidth / 2
  const y = top ? padding + ascent + strokeWidth / 2 : canvas.height - padding - descent - strokeWidth / 2
  context.save()
  context.globalAlpha = Math.min(1, Math.max(0, Number(settings.opacity ?? 0.6)))
  context.textBaseline = 'alphabetic'
  context.lineJoin = 'round'
  context.lineWidth = strokeWidth
  context.strokeStyle = '#30293e'
  context.fillStyle = '#ffffff'
  context.strokeText(text, x, y)
  context.fillText(text, x, y)
  context.restore()
}

export async function renderPreview(sourceDataUrl, settings) {
  await document.fonts?.ready
  const image = await loadArtworkImage(sourceDataUrl)
  try {
    const maxEdge = Number(settings.maxEdge) || 1600
    const format = settings.format === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    const canvas = renderArtwork(image, { maxWidth: maxEdge, maxHeight: maxEdge, format })
    drawSignature(canvas, settings)
    const blob = await canvasToBlob(canvas, format, 0.9)
    return { canvas, blob, width: canvas.width, height: canvas.height }
  } finally {
    disposeArtworkImage(image)
  }
}

function blobDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('无法读取生成的预览图片。'))
    reader.readAsDataURL(blob)
  })
}

export async function exportPreviewZip(items, settings, onProgress) {
  if (!items.length) throw new Error('请先勾选要导出的作品。')
  const entries = []
  const files = []
  const extension = settings.format === 'image/jpeg' ? 'jpg' : 'png'
  for (const [index, item] of items.entries()) {
    try {
      const result = await renderPreview(item.dataUrl, settings)
      const stem = String(item.name || '作品').replace(/\.[^.]+$/, '').replace(/[\\/<>:"|?*\u0000-\u001f\u007f]/g, '_').trim() || '作品'
      const number = String(index + 1).padStart(Math.max(2, String(items.length).length), '0')
      const name = `${number}-${stem.slice(0, 100)}-预览.${extension}`
      entries.push({ name, dataUrl: await blobDataUrl(result.blob) })
      files.push({ name, width: result.width, height: result.height, size: result.blob.size })
      onProgress?.(index + 1, items.length)
    } catch {
      throw new Error(`无法导出「${item.name || '未命名作品'}」，请确认图片可正常打开后重试。`)
    }
  }
  return { blob: createZip(entries), files }
}
