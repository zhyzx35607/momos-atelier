import { disposeArtworkImage, loadArtworkImage } from '../features/artwork-export/image.js'

export async function readLocalArtwork(file, category, id) {
  if (!file.type.startsWith('image/')) {
    throw new Error(`“${file.name}”不是可读取的图片，请选择 PNG、JPEG、WebP 或 SVG 图片。`)
  }
  let image
  try {
    image = await loadArtworkImage(file)
  } catch {
    throw new Error(`无法读取“${file.name}”，请确认图片完整且格式受支持。`)
  }
  try {
    const width = image.naturalWidth || image.width
    const height = image.naturalHeight || image.height
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new Error(`无法读取“${file.name}”的真实尺寸，请换一张图片重试。`)
    }
    const title = file.name.replace(/\.[^.]+$/, '') || file.name
    return {
      id,
      title,
      en: title,
      jp: title,
      date: new Date(file.lastModified).toISOString().slice(0, 7).replace('-', '.'),
      category,
      width,
      height,
      imageUrl: URL.createObjectURL(file),
      fileName: file.name,
      palette: [],
      desc: '仅在当前页面本地预览的图片，未上传或修改原文件。',
      enDesc: 'A local preview for this page only. The original file is not uploaded or changed.',
      jpDesc: 'このページだけのローカルプレビューです。元のファイルは送信・変更されません。',
      tools: ['本地图片', 'Local image', 'ローカル画像'],
      tags: ['本地图片'],
    }
  } finally {
    disposeArtworkImage(image)
  }
}
