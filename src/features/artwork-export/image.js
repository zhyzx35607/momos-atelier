const PLACEMENTS = new Set([
  'top-left', 'top-center', 'top-right',
  'center-left', 'center', 'center-right',
  'bottom-left', 'bottom-center', 'bottom-right',
])

export const EXPORT_PRESETS = [
  { id: 'client-preview', label: 'Client preview', maxWidth: 1600, maxHeight: 1600, quality: 0.86 },
  { id: 'portfolio-web', label: 'Portfolio web', maxWidth: 2400, maxHeight: 2400, quality: 0.9 },
]

function positiveInteger(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.round(number) : fallback
}

export function fitDimensions(sourceWidth, sourceHeight, maxWidth, maxHeight) {
  const width = Number(sourceWidth)
  const height = Number(sourceHeight)
  const boundsWidth = positiveInteger(maxWidth, width)
  const boundsHeight = positiveInteger(maxHeight, height)
  if (!(width > 0 && height > 0)) throw new Error('The artwork has no readable dimensions.')

  const scale = Math.min(1, boundsWidth / width, boundsHeight / height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function loadImageUrl(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This image could not be decoded.'))
    image.src = url
  })
}

export async function loadArtworkImage(source) {
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    if (typeof createImageBitmap === 'function') {
      try {
        return await createImageBitmap(source, { imageOrientation: 'from-image' })
      } catch {
        // Some browsers lack the imageOrientation option; their image element decoder applies EXIF orientation.
      }
    }
    const url = URL.createObjectURL(source)
    try {
      return await loadImageUrl(url)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  if (typeof source === 'string') return loadImageUrl(source)
  if (source && Number(source.naturalWidth || source.width) > 0 && Number(source.naturalHeight || source.height) > 0) return source
  throw new Error('Choose a readable image before creating an export.')
}

function clampOpacity(value) {
  const opacity = Number(value)
  return Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 0.35
}

function clampPadding(value, width, height) {
  const padding = Number(value)
  return Number.isFinite(padding) ? Math.max(0, Math.min(Math.round(padding), Math.floor(Math.min(width, height) / 2))) : 24
}

function placementPoint(placement, left, top, right, bottom, width, height) {
  const value = PLACEMENTS.has(placement) ? placement : 'bottom-right'
  const horizontal = value.endsWith('left') ? left : value.endsWith('right') ? right : (left + right) / 2
  const vertical = value.startsWith('top') ? top : value.startsWith('bottom') ? bottom : (top + bottom) / 2
  return {
    x: value.endsWith('left') ? horizontal : value.endsWith('right') ? horizontal - width : horizontal - width / 2,
    y: value.startsWith('top') ? vertical : value.startsWith('bottom') ? vertical - height : vertical - height / 2,
  }
}

function watermarkMetrics(source, canvas, scale = 1) {
  const factor = Number.isFinite(Number(scale)) ? Math.max(0.25, Math.min(4, Number(scale))) : 1
  if (typeof source === 'string') {
    const fontSize = Math.max(12, Math.min(96, Math.round(Math.min(canvas.width, canvas.height) * 0.045 * factor)))
    return { kind: 'text', text: source, width: fontSize, height: fontSize, fontSize }
  }
  if (source && Number(source.naturalWidth || source.width) > 0 && Number(source.naturalHeight || source.height) > 0) {
    const sourceWidth = Number(source.naturalWidth || source.width)
    const sourceHeight = Number(source.naturalHeight || source.height)
    const width = Math.min(canvas.width * 0.24, canvas.height * 0.36) * factor
    const height = width * sourceHeight / sourceWidth
    const maxHeight = canvas.height * 0.22
    const fit = Math.min(1, maxHeight / height)
    return { kind: 'image', image: source, width: width * fit, height: height * fit }
  }
  return null
}

function drawWatermark(context, canvas, watermark = {}) {
  if (!watermark || typeof watermark !== 'object') return
  const content = watermark.kind === 'logo' ? watermark.image : String(watermark.text ?? '').trim()
  const metrics = watermarkMetrics(content, canvas, watermark.scale)
  if (!metrics || (metrics.kind === 'text' && !metrics.text)) return

  const opacity = clampOpacity(watermark.opacity)
  if (!opacity) return
  const padding = clampPadding(watermark.padding, canvas.width, canvas.height)
  context.save()
  context.globalAlpha = opacity
  if (metrics.kind === 'text') {
    context.font = `700 ${metrics.fontSize}px system-ui, sans-serif`
    context.textBaseline = 'top'
    metrics.width = context.measureText(metrics.text).width
    metrics.height = metrics.fontSize * 1.15
    context.fillStyle = watermark.color || '#ffffff'
    context.shadowColor = watermark.shadow || 'rgba(0,0,0,.55)'
    context.shadowBlur = Math.max(2, metrics.fontSize * 0.12)
  }

  if (watermark.tiled) {
    const stepX = Math.max(metrics.width * 2.6, canvas.width / 5)
    const stepY = Math.max(metrics.height * 2.6, canvas.height / 5)
    if (metrics.kind === 'text') {
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.translate(canvas.width / 2, canvas.height / 2)
      context.rotate(-Math.PI / 6)
      for (let y = -canvas.height; y <= canvas.height; y += stepY) {
        for (let x = -canvas.width; x <= canvas.width; x += stepX) context.fillText(metrics.text, x, y)
      }
    } else {
      for (let y = padding; y + metrics.height <= canvas.height; y += stepY) {
        for (let x = padding; x + metrics.width <= canvas.width; x += stepX) {
          context.drawImage(metrics.image, x, y, metrics.width, metrics.height)
        }
      }
    }
    context.restore()
    return
  }

  const point = placementPoint(
    watermark.placement,
    padding,
    padding,
    canvas.width - padding,
    canvas.height - padding,
    metrics.width,
    metrics.height,
  )
  if (metrics.kind === 'text') context.fillText(metrics.text, point.x, point.y)
  else context.drawImage(metrics.image, point.x, point.y, metrics.width, metrics.height)
  context.restore()
}

export function renderArtwork(image, options = {}) {
  const sourceWidth = Number(image?.naturalWidth || image?.width)
  const sourceHeight = Number(image?.naturalHeight || image?.height)
  if (!(sourceWidth > 0 && sourceHeight > 0)) throw new Error('Choose a readable image before creating an export.')

  const dimensions = fitDimensions(sourceWidth, sourceHeight, options.maxWidth, options.maxHeight)
  const canvas = document.createElement('canvas')
  canvas.width = dimensions.width
  canvas.height = dimensions.height
  const context = canvas.getContext('2d', { alpha: true })
  if (!context) throw new Error('This browser cannot render image previews.')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'

  const format = options.format === 'image/png' ? 'image/png' : 'image/jpeg'
  if (format === 'image/jpeg') {
    context.fillStyle = options.backgroundColor || '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  drawWatermark(context, canvas, options.watermark)
  return canvas
}

export function canvasToBlob(canvas, format = 'image/jpeg', quality = 0.9) {
  const type = format === 'image/png' ? 'image/png' : 'image/jpeg'
  const normalizedQuality = Number.isFinite(Number(quality)) ? Math.max(0.1, Math.min(1, Number(quality))) : 0.9
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('This browser could not encode the image.'))
    }, type, normalizedQuality)
  })
}

export async function exportArtwork(image, options = {}) {
  const canvas = renderArtwork(image, options)
  const type = options.format === 'image/png' ? 'image/png' : 'image/jpeg'
  const blob = await canvasToBlob(canvas, type, options.quality)
  return { canvas, blob, width: canvas.width, height: canvas.height, type: blob.type || type }
}

export function disposeArtworkImage(image) {
  image?.close?.()
}
