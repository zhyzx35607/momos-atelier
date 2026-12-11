<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../../i18n.js'
import { addProjectAsset, createBoard, loadBoard, saveBoard, setAssetDeliverySelection } from '../artwork-revisions/board.js'
import { canvasToBlob, disposeArtworkImage, exportArtwork, EXPORT_PRESETS, loadArtworkImage, renderArtwork } from './image.js'

const project = ref(createBoard())
const sourceImage = shallowRef(null)
const watermarkLogo = shallowRef(null)
const logoName = ref('')
const previewCanvas = ref(null)
const estimatedBytes = ref(0)
const lastResult = ref(null)
const notice = ref('')
const error = ref('')
const busy = ref(false)
const revision = ref(0)
let renderTimer

const settings = reactive({
  preset: EXPORT_PRESETS[0].id,
  maxWidth: EXPORT_PRESETS[0].maxWidth,
  maxHeight: EXPORT_PRESETS[0].maxHeight,
  format: 'image/jpeg',
  quality: EXPORT_PRESETS[0].quality,
  watermarkKind: 'text',
  watermarkText: 'Momo’s Atelier',
  opacity: 0.4,
  placement: 'bottom-right',
  padding: 36,
  tiled: false,
})

const sourceName = computed(() => project.value.image?.name || '')
const projectAssets = computed(() => project.value.assets || [])
const imageUrl = computed(() => project.value.image?.dataUrl || '')
const selectedWatermark = computed(() => settings.watermarkKind === 'logo'
  ? { kind: 'logo', image: watermarkLogo.value, opacity: settings.opacity, placement: settings.placement, padding: settings.padding, tiled: settings.tiled }
  : { kind: 'text', text: settings.watermarkText, opacity: settings.opacity, placement: settings.placement, padding: settings.padding, tiled: settings.tiled })
const renderOptions = computed(() => ({
  maxWidth: settings.maxWidth,
  maxHeight: settings.maxHeight,
  format: settings.format,
  quality: settings.quality,
  watermark: selectedWatermark.value,
}))
const sizeLabel = computed(() => {
  const bytes = lastResult.value?.bytes ?? estimatedBytes.value
  if (!bytes) return tr('准备预览后显示', 'Shown when the preview is ready', 'プレビュー準備後に表示')
  const label = bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${label} · ${lastResult.value ? tr('实际', 'actual', '実測') : tr('预计', 'estimated', '予測')}`
})

function readDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error || new Error('Could not read this file.'))
    reader.readAsDataURL(blob)
  })
}

function saveProject(next) {
  project.value = saveBoard(next)
}

function currentOptions() {
  return { ...renderOptions.value }
}

function queuePreview() {
  lastResult.value = null
  if (renderTimer) window.clearTimeout(renderTimer)
  renderTimer = window.setTimeout(refreshPreview, 90)
}

async function refreshPreview() {
  const run = ++revision.value
  const image = sourceImage.value
  const canvasElement = previewCanvas.value
  if (!image || !canvasElement) {
    estimatedBytes.value = 0
    return
  }
  try {
    error.value = ''
    const result = renderArtwork(image, currentOptions())
    canvasElement.width = result.width
    canvasElement.height = result.height
    canvasElement.getContext('2d').drawImage(result, 0, 0)
    const blob = await canvasToBlob(result, settings.format, settings.quality)
    if (run !== revision.value) return
    estimatedBytes.value = blob.size
  } catch (caught) {
    if (run === revision.value) error.value = caught.message || tr('无法生成预览。', 'The preview could not be rendered.', 'プレビューを作成できませんでした。')
  }
}

async function setSource(file, persistOriginal = true) {
  if (!file) return
  try {
    const decoded = await loadArtworkImage(file)
    const dataUrl = await readDataUrl(file)
    const previous = sourceImage.value
    if (persistOriginal) {
      const next = { ...project.value, image: { name: file.name, type: file.type, dataUrl } }
      try { saveProject(next) } catch (caught) {
        disposeArtworkImage(decoded)
        throw caught
      }
    }
    sourceImage.value = decoded
    disposeArtworkImage(previous)
    notice.value = ''
    queuePreview()
  } catch (caught) {
    error.value = caught.message || tr('无法打开这张图片。', 'This image could not be opened.', '画像を開けませんでした。')
  }
}

async function onSourceSelected(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file?.type.startsWith('image/')) {
    error.value = tr('请选择图片文件。', 'Choose an image file.', '画像ファイルを選んでください。')
    return
  }
  await setSource(file)
}

async function onLogoSelected(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const decoded = await loadArtworkImage(file)
    disposeArtworkImage(watermarkLogo.value)
    watermarkLogo.value = decoded
    logoName.value = file.name
    settings.watermarkKind = 'logo'
    error.value = ''
    queuePreview()
  } catch (caught) {
    error.value = caught.message || tr('无法打开这个标志。', 'This logo could not be opened.', 'ロゴを開けませんでした。')
  }
}

function selectPreset(event) {
  const preset = EXPORT_PRESETS.find(item => item.id === event.target.value) || EXPORT_PRESETS[0]
  settings.preset = preset.id
  settings.maxWidth = preset.maxWidth
  settings.maxHeight = preset.maxHeight
  settings.format = 'image/jpeg'
  settings.quality = preset.quality
}

function fileName(extension) {
  const base = (sourceName.value || 'artwork').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'artwork'
  return `${base}-${settings.preset}.${extension}`
}

async function makeExport() {
  if (!sourceImage.value) throw new Error(tr('请先选择一张作品。', 'Choose an artwork first.', '先に作品を選んでください。'))
  if (settings.watermarkKind === 'logo' && !watermarkLogo.value) throw new Error(tr('请上传一个标志图片。', 'Upload a logo image first.', 'ロゴ画像をアップロードしてください。'))
  busy.value = true
  try {
    const result = await exportArtwork(sourceImage.value, currentOptions())
    lastResult.value = { blob: result.blob, bytes: result.blob.size }
    estimatedBytes.value = result.blob.size
    return result
  } finally {
    busy.value = false
  }
}

function triggerDownload(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function downloadExport() {
  try {
    error.value = ''
    const result = await makeExport()
    triggerDownload(result.blob, fileName(settings.format === 'image/png' ? 'png' : 'jpg'))
  } catch (caught) {
    error.value = caught.message || tr('无法导出图片。', 'The image could not be exported.', '画像を書き出せませんでした。')
  }
}

async function saveExportAsset() {
  try {
    error.value = ''
    const result = await makeExport()
    const dataUrl = await readDataUrl(result.blob)
    const next = addProjectAsset(project.value, {
      name: fileName(settings.format === 'image/png' ? 'png' : 'jpg'),
      type: result.type,
      dataUrl,
      width: result.width,
      height: result.height,
      sizeBytes: result.blob.size,
    })
    saveProject(next)
    notice.value = tr('已将这张预览添加为单独的项目文件，并选入交付图库。', 'Preview saved as a separate project file and selected for the delivery gallery.', 'プレビューを別のプロジェクトファイルとして保存し、納品ギャラリーに追加しました。')
  } catch (caught) {
    error.value = caught.message || tr('无法保存这个项目文件。', 'The project file could not be saved.', 'プロジェクトファイルを保存できませんでした。')
  }
}

function selectForDelivery(asset, event) {
  try {
    saveProject(setAssetDeliverySelection(project.value, asset.id, event.target.checked))
  } catch (caught) {
    error.value = caught.message || tr('无法更新交付图库。', 'The delivery gallery could not be updated.', '納品ギャラリーを更新できませんでした。')
  }
}

async function loadExample() {
  const response = await fetch(`${import.meta.env.BASE_URL}artwork-review-example.svg`)
  if (!response.ok) {
    error.value = tr('示例插画暂时不可用。', 'The example illustration is unavailable.', 'サンプルイラストを読み込めません。')
    return
  }
  const file = new File([await response.blob()], 'moonlit-koi-study.svg', { type: 'image/svg+xml' })
  await setSource(file)
}

async function loadProjectArtwork() {
  try {
    project.value = loadBoard()
    if (!project.value.image?.dataUrl) return
    const decoded = await loadArtworkImage(project.value.image.dataUrl)
    sourceImage.value = decoded
    queuePreview()
  } catch (caught) {
    error.value = caught.message || tr('无法读取项目中的作品。', 'The project artwork could not be loaded.', 'プロジェクトの作品を読み込めませんでした。')
  }
}

watch(settings, queuePreview)
watch(sourceImage, queuePreview)
watch(watermarkLogo, queuePreview)

onMounted(async () => {
  await loadProjectArtwork()
  await refreshPreview()
})
onBeforeUnmount(() => {
  if (renderTimer) window.clearTimeout(renderTimer)
  revision.value++
  disposeArtworkImage(sourceImage.value)
  disposeArtworkImage(watermarkLogo.value)
})
</script>

<template>
  <main class="container artwork-export">
    <header class="export-heading">
      <RouterLink class="return-link" to="/artwork-review">← {{ tr('返回项目作品', 'Back to project artwork', 'プロジェクト作品へ戻る') }}</RouterLink>
      <span class="eyebrow">{{ tr('项目文件 · 图像导出', 'PROJECT FILES · IMAGE EXPORT', 'プロジェクトファイル · 画像書き出し') }}</span>
      <h1>{{ tr('安全地分享你的作品', 'Prepare an artwork preview', '作品プレビューを準備') }}</h1>
      <p>{{ tr('保留原稿，将加水印预览或适合网页的图片作为单独文件保存。', 'Keep the original untouched and save a watermarked or web-sized image as a separate project file.', '原稿を保ったまま、透かし付きプレビューやWeb用画像を別ファイルとして保存します。') }}</p>
    </header>

    <section class="walkthrough" aria-labelledby="walkthrough-title">
      <div>
        <span class="eyebrow">{{ tr('快速体验', 'QUICK WALKTHROUGH', 'クイックガイド') }}</span>
        <h2 id="walkthrough-title">{{ tr('先看原稿，再看分享版', 'Compare the original and the preview', '原稿とプレビューを見比べる') }}</h2>
        <p>{{ tr('载入画室的锦鲤花园示例。调整水印和尺寸，观察右侧画布，再下载或加入交付图库。', 'Load the studio’s koi garden example, adjust the watermark and size, then compare the live canvas before downloading or adding it to the delivery gallery.', 'アトリエの錦鯉の庭のサンプルを読み込みます。透かしやサイズを調整し、右のプレビューを確認してからダウンロードまたは納品ギャラリーに追加します。') }}</p>
      </div>
      <button type="button" class="secondary-button" data-testid="load-export-example" @click="loadExample">{{ tr('加载锦鲤示例', 'Load koi example', '錦鯉のサンプルを読み込む') }}</button>
    </section>

    <p v-if="notice" class="export-notice" role="status">{{ notice }}</p>
    <p v-if="error" class="export-error" role="alert">{{ error }}</p>

    <section class="export-workspace" aria-label="Artwork export workspace">
      <aside class="controls-card clay-card">
        <div class="panel-title"><span class="eyebrow">{{ tr('项目原稿', 'PROJECT ORIGINAL', 'プロジェクト原稿') }}</span><h2>{{ sourceName || tr('还没有作品', 'No artwork loaded', '作品がありません') }}</h2></div>
        <label class="file-control">
          <span>{{ tr('上传或替换原稿', 'Upload or replace original', '原稿をアップロード／置き換え') }}</span>
          <input data-testid="artwork-source-input" type="file" accept="image/*" @change="onSourceSelected" />
        </label>

        <fieldset class="control-group">
          <legend>{{ tr('网页导出预设', 'Web export preset', 'Web書き出しプリセット') }}</legend>
          <label>{{ tr('预设', 'Preset', 'プリセット') }}
            <select v-model="settings.preset" data-testid="export-preset" @change="selectPreset">
              <option value="client-preview">{{ tr('客户预览 · 1600 px', 'Client preview · 1600 px', 'クライアントプレビュー · 1600 px') }}</option>
              <option value="portfolio-web">{{ tr('作品集网页 · 2400 px', 'Portfolio web · 2400 px', 'ポートフォリオWeb · 2400 px') }}</option>
            </select>
          </label>
          <div class="dimension-fields">
            <label>{{ tr('最大宽度', 'Max width', '最大幅') }}<input v-model.number="settings.maxWidth" data-testid="export-width" type="number" min="1" max="12000" step="1" /></label>
            <label>{{ tr('最大高度', 'Max height', '最大高さ') }}<input v-model.number="settings.maxHeight" data-testid="export-height" type="number" min="1" max="12000" step="1" /></label>
          </div>
          <p v-if="previewCanvas?.width" class="output-dimensions" data-testid="export-dimensions">{{ tr('实际输出', 'Output', '出力') }} · {{ previewCanvas.width }} × {{ previewCanvas.height }} px</p>
          <label>{{ tr('格式', 'Format', '形式') }}
            <select v-model="settings.format" data-testid="export-format">
              <option value="image/jpeg">JPEG</option><option value="image/png">PNG</option>
            </select>
          </label>
          <label class="range-control">{{ tr('JPEG 质量', 'JPEG quality', 'JPEG画質') }} · {{ Math.round(settings.quality * 100) }}%
            <input v-model.number="settings.quality" data-testid="export-quality" type="range" min="0.4" max="1" step="0.02" :disabled="settings.format === 'image/png'" />
          </label>
          <p class="size-estimate" data-testid="export-file-size">{{ tr('文件大小', 'File size', 'ファイルサイズ') }} · {{ sizeLabel }}</p>
        </fieldset>

        <fieldset class="control-group">
          <legend>{{ tr('水印', 'Watermark', '透かし') }}</legend>
          <label>{{ tr('水印类型', 'Watermark type', '透かしの種類') }}
            <select v-model="settings.watermarkKind" data-testid="watermark-kind"><option value="text">{{ tr('文字', 'Text', '文字') }}</option><option value="logo">{{ tr('上传标志', 'Uploaded logo', 'アップロードしたロゴ') }}</option></select>
          </label>
          <label v-if="settings.watermarkKind === 'text'">{{ tr('水印文字', 'Watermark text', '透かし文字') }}
            <input v-model="settings.watermarkText" data-testid="watermark-text" type="text" maxlength="80" :placeholder="tr('例如：Momo’s Atelier', 'For example: Momo’s Atelier', '例：Momo’s Atelier')" />
          </label>
          <label v-else class="file-control logo-control">
            <span>{{ logoName || tr('上传透明 PNG 或其他标志图片', 'Upload a transparent PNG or logo image', '透過PNGまたはロゴ画像をアップロード') }}</span>
            <input data-testid="watermark-logo-input" type="file" accept="image/*" @change="onLogoSelected" />
          </label>
          <label class="range-control">{{ tr('不透明度', 'Opacity', '不透明度') }} · {{ Math.round(settings.opacity * 100) }}%
            <input v-model.number="settings.opacity" data-testid="watermark-opacity" type="range" min="0" max="1" step="0.05" />
          </label>
          <label>{{ tr('位置', 'Placement', '位置') }}
            <select v-model="settings.placement" data-testid="watermark-placement">
              <option value="top-left">{{ tr('左上', 'Top left', '左上') }}</option><option value="top-center">{{ tr('顶部中央', 'Top center', '上中央') }}</option><option value="top-right">{{ tr('右上', 'Top right', '右上') }}</option>
              <option value="center-left">{{ tr('左侧中央', 'Middle left', '左中央') }}</option><option value="center">{{ tr('正中央', 'Center', '中央') }}</option><option value="center-right">{{ tr('右侧中央', 'Middle right', '右中央') }}</option>
              <option value="bottom-left">{{ tr('左下', 'Bottom left', '左下') }}</option><option value="bottom-center">{{ tr('底部中央', 'Bottom center', '下中央') }}</option><option value="bottom-right">{{ tr('右下', 'Bottom right', '右下') }}</option>
            </select>
          </label>
          <label>{{ tr('边缘留白', 'Edge padding', '余白') }}
            <input v-model.number="settings.padding" data-testid="watermark-padding" type="number" min="0" max="500" step="1" />
          </label>
          <label class="check-control"><input v-model="settings.tiled" data-testid="watermark-tiled" type="checkbox" />{{ tr('平铺重复水印', 'Tile the watermark', '透かしをタイル状に並べる') }}</label>
        </fieldset>

        <div class="export-actions">
          <button type="button" class="primary-button" data-testid="export-download" :disabled="!sourceImage || busy" @click="downloadExport">{{ tr('下载图片', 'Download image', '画像をダウンロード') }}</button>
          <button type="button" class="secondary-button" data-testid="export-save-asset" :disabled="!sourceImage || busy" @click="saveExportAsset">{{ tr('保存为项目文件', 'Save as project asset', 'プロジェクトファイルとして保存') }}</button>
        </div>
      </aside>

      <div class="preview-column">
        <section class="preview-card clay-card" aria-labelledby="preview-title">
          <div class="panel-title"><span class="eyebrow">{{ tr('实时预览', 'LIVE PREVIEW', 'ライブプレビュー') }}</span><h2 id="preview-title">{{ tr('原稿与分享版', 'Original and shareable version', '原稿と共有用画像') }}</h2></div>
          <div class="compare-grid">
            <figure class="image-preview">
              <figcaption>{{ tr('原稿 · 完整尺寸', 'Original · full size', '原稿 · 原寸') }}</figcaption>
              <div class="preview-frame checkerboard">
                <img v-if="imageUrl" :src="imageUrl" data-testid="artwork-original" :alt="sourceName" />
                <p v-else>{{ tr('上传一张作品，或载入示例。', 'Upload artwork or load the example.', '作品をアップロードするか、サンプルを読み込みます。') }}</p>
              </div>
            </figure>
            <figure class="image-preview">
              <figcaption>{{ tr('水印预览', 'Watermarked preview', '透かしプレビュー') }} · {{ sourceImage ? previewCanvas?.width || 0 : 0 }} × {{ sourceImage ? previewCanvas?.height || 0 : 0 }} px</figcaption>
              <div class="preview-frame checkerboard output-frame">
                <canvas v-if="sourceImage" ref="previewCanvas" data-testid="artwork-export-preview" :aria-label="tr('导出预览', 'Export preview', '書き出しプレビュー')"></canvas>
                <p v-if="!sourceImage">{{ tr('预览会显示在这里。', 'Your preview will appear here.', 'プレビューがここに表示されます。') }}</p>
              </div>
            </figure>
          </div>
          <p class="preview-caption">{{ settings.format === 'image/png' ? tr('PNG 保留透明像素；棋盘格表示透明区域。', 'PNG keeps transparent pixels; the checkerboard shows transparency.', 'PNGは透明部分を保ちます。市松模様は透明部分です。') : tr('JPEG 不支持透明度，透明区域会铺白底。', 'JPEG has no transparency, so transparent areas use a white background.', 'JPEGは透明度に対応していないため、透明部分は白で塗られます。') }}</p>
        </section>

        <section class="assets-card clay-card" aria-labelledby="assets-title">
          <div class="panel-title"><span class="eyebrow">{{ tr('项目文件', 'PROJECT FILES', 'プロジェクトファイル') }}</span><h2 id="assets-title">{{ tr('交付图库选择', 'Delivery gallery selection', '納品ギャラリーの選択') }}</h2></div>
          <p>{{ tr('原稿保持不变。勾选的派生图会显示在该项目的客户交付图库中。', 'The original stays unchanged. Selected derivatives appear in this project’s client delivery gallery.', '原稿はそのままです。選択した派生画像はプロジェクトの納品ギャラリーに表示されます。') }}</p>
          <div v-if="projectAssets.length" class="asset-list" data-testid="delivery-gallery">
            <article v-for="asset in projectAssets" :key="asset.id" class="asset-row" data-testid="delivery-asset">
              <img :src="asset.dataUrl" :alt="asset.name" />
              <div class="asset-copy"><strong>{{ asset.name }}</strong><span>{{ asset.width }} × {{ asset.height }} px · {{ asset.sizeBytes }} B</span></div>
              <label class="check-control asset-selection"><input :checked="asset.selectedForDelivery" data-testid="delivery-select-asset" type="checkbox" @change="selectForDelivery(asset, $event)" />{{ tr('加入图库', 'In gallery', 'ギャラリーへ') }}</label>
            </article>
          </div>
          <p v-else class="empty-assets" data-testid="delivery-gallery-empty">{{ tr('保存预览后，它会作为单独项目文件列在这里。', 'Save a preview to list it here as a separate project asset.', 'プレビューを保存すると、別のプロジェクトファイルとしてここに表示されます。') }}</p>
        </section>
      </div>
    </section>
  </main>
</template>

<style scoped>
.artwork-export { max-width: 1180px; padding: clamp(1.6rem, 4vw, 3.5rem) 0 5rem; }
.export-heading { max-width: 720px; margin: 0 auto 1.5rem; text-align: center; }
.return-link { display: inline-block; margin-bottom: 1rem; color: var(--c-primary-deep); font-weight: 800; text-decoration: none; }
.eyebrow { color: var(--c-primary-deep); font-size: .7rem; font-weight: 900; letter-spacing: .14em; }
.export-heading h1 { margin: .35rem 0; font-size: clamp(2rem, 5vw, 3.2rem); }
.export-heading p, .walkthrough p, .assets-card > p { color: var(--c-muted); line-height: 1.6; }
.walkthrough { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin: 1.2rem 0; padding: 1rem clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 20px; background: var(--c-card); }
.walkthrough h2, .panel-title h2 { margin: .2rem 0 .35rem; font-size: clamp(1.1rem, 2.6vw, 1.5rem); }
.walkthrough p { max-width: 760px; margin: 0; }
.secondary-button, .primary-button, .file-control { display: inline-flex; align-items: center; justify-content: center; min-height: 42px; padding: .65rem .9rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg-soft); color: var(--c-text); font: inherit; font-size: .84rem; font-weight: 850; text-align: center; cursor: pointer; }
.primary-button { border-color: var(--c-primary-deep); background: var(--c-primary-deep); color: white; }
button:disabled { cursor: not-allowed; opacity: .55; }
.export-notice, .export-error { padding: .75rem 1rem; border-radius: 12px; background: var(--c-secondary-soft); }
.export-error { background: color-mix(in srgb, #ef697f 18%, var(--c-card)); }
.export-workspace { display: grid; grid-template-columns: minmax(285px, 360px) minmax(0, 1fr); align-items: start; gap: 1rem; }
.controls-card, .preview-card, .assets-card { min-width: 0; padding: clamp(.9rem, 2vw, 1.25rem); border-radius: 20px; }
.controls-card { display: grid; gap: 1rem; }
.panel-title { min-width: 0; }
.panel-title h2 { overflow-wrap: anywhere; }
.file-control { position: relative; width: 100%; overflow: hidden; }
.file-control input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.control-group { display: grid; gap: .75rem; min-width: 0; margin: 0; padding: .85rem; border: 1px solid var(--c-line); border-radius: 15px; }
.control-group legend { padding: 0 .35rem; font-size: .83rem; font-weight: 900; }
.control-group label { display: grid; gap: .32rem; font-size: .77rem; font-weight: 800; }
.control-group select, .control-group input[type="number"], .control-group input[type="text"] { width: 100%; min-width: 0; min-height: 39px; padding: .48rem .6rem; border: 1px solid var(--c-line); border-radius: 9px; background: var(--c-bg); color: var(--c-text); font: inherit; }
.range-control input { width: 100%; accent-color: var(--c-primary-deep); }
.dimension-fields { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; }
.output-dimensions, .size-estimate { margin: 0; color: var(--c-muted); font-size: .77rem; font-weight: 800; }
.check-control { display: flex !important; grid-template-columns: none !important; align-items: center; justify-content: flex-start; gap: .5rem !important; }
.check-control input { width: 18px; height: 18px; accent-color: var(--c-primary-deep); }
.export-actions { display: grid; gap: .5rem; }
.preview-column { display: grid; gap: 1rem; min-width: 0; }
.compare-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
.image-preview { min-width: 0; margin: 0; }
.image-preview figcaption { min-height: 2.5rem; padding: .3rem 0; font-size: .78rem; font-weight: 850; }
.preview-frame { display: grid; place-items: center; min-height: 220px; max-height: 560px; overflow: hidden; border-radius: 14px; }
.checkerboard { background-color: #f8f7fa; background-image: linear-gradient(45deg, #ddd8e5 25%, transparent 25%), linear-gradient(-45deg, #ddd8e5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ddd8e5 75%), linear-gradient(-45deg, transparent 75%, #ddd8e5 75%); background-size: 20px 20px; background-position: 0 0, 0 10px, 10px -10px, -10px 0; }
.preview-frame img, .preview-frame canvas { display: block; max-width: 100%; max-height: min(60vh, 560px); width: auto; height: auto; object-fit: contain; }
.preview-frame canvas { image-rendering: auto; }
.preview-frame p { padding: 1rem; color: var(--c-muted); text-align: center; }
.preview-caption { margin: .7rem 0 0; color: var(--c-muted); font-size: .78rem; line-height: 1.5; }
.assets-card > p { margin: .4rem 0 .8rem; font-size: .86rem; }
.asset-list { display: grid; gap: .55rem; }
.asset-row { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; align-items: center; gap: .7rem; padding: .5rem; border: 1px solid var(--c-line); border-radius: 12px; }
.asset-row > img { width: 64px; height: 52px; object-fit: contain; border-radius: 8px; background-color: #f8f7fa; }
.asset-copy { display: grid; min-width: 0; gap: .2rem; }
.asset-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .82rem; }
.asset-copy span { color: var(--c-muted); font-size: .7rem; }
.asset-selection { white-space: nowrap; font-size: .72rem !important; }
.empty-assets { padding: 1rem; border-radius: 12px; background: var(--c-bg-soft); color: var(--c-muted); }
@media (max-width: 860px) { .export-workspace { grid-template-columns: minmax(0, 1fr); } .controls-card { order: 2; } .preview-column { order: 1; } }
@media (max-width: 540px) { .walkthrough { align-items: stretch; flex-direction: column; } .walkthrough .secondary-button { width: 100%; } .compare-grid { grid-template-columns: 1fr; } .preview-frame { min-height: 180px; max-height: 440px; } .asset-row { grid-template-columns: 52px minmax(0, 1fr); } .asset-row > img { width: 52px; height: 44px; } .asset-selection { grid-column: 2; } }
</style>
