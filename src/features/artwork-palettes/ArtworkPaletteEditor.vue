<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { tr } from '../../i18n.js'
import {
  createPaletteId,
  deleteProjectPalette,
  extractImagePalette,
  hexToRgb,
  loadPaletteProjects,
  makePaletteCss,
  makePaletteJson,
  moveSwatch,
  paletteCardBlob,
  saveProjectPalette,
} from './palette.js'

const props = defineProps({
  projectId: { type: String, default: 'artwork' },
  projectName: { type: String, default: '' },
  sourceElement: { type: Object, default: null },
  initialPaletteId: { type: String, default: '' },
})
const emit = defineEmits(['close'])
const dialog = ref(null)
const imageCanvas = ref(null)
const projectPalettes = ref([])
const selectedPaletteId = ref('')
const openPaletteId = ref('')
const paletteName = ref('')
const draft = ref({ id: '', name: '', projectName: '', swatches: [] })
const notice = ref('')
const error = ref('')
const hasImage = ref(false)
const paletteOptions = computed(() => projectPalettes.value)
// Artwork loading happens asynchronously. Keep a small interaction counter so a
// late source image cannot replace a palette that the artist has opened or an
// image they selected from their device.
let draftInteraction = 0

function refreshSaved() {
  projectPalettes.value = loadPaletteProjects()[props.projectId] ?? []
}

function makeSwatches(colors) {
  return colors.map((hex, index) => ({
    id: createPaletteId(),
    name: `Color ${index + 1}`,
    hex,
  }))
}

function beginDraft(swatches = []) {
  selectedPaletteId.value = ''
  openPaletteId.value = ''
  paletteName.value = tr('未命名调色盘', 'Untitled palette', '名前のないパレット')
  draft.value = { id: '', name: paletteName.value, projectName: props.projectName, swatches }
  notice.value = ''
  error.value = ''
}

function replaceDraftColors() {
  const context = imageCanvas.value?.getContext('2d', { willReadFrequently: true })
  if (!context || !imageCanvas.value.width || !imageCanvas.value.height) return
  const pixels = context.getImageData(0, 0, imageCanvas.value.width, imageCanvas.value.height).data
  beginDraft(makeSwatches(extractImagePalette(pixels)))
}

function paintImage(image) {
  const canvas = imageCanvas.value
  const context = canvas?.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error(tr('无法打开颜色采样画布。', 'The color sampling canvas is unavailable.', '色のサンプリング用キャンバスを開けません。'))
  const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  hasImage.value = true
  replaceDraftColors()
}

function loadImageUrl(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(tr('无法载入这张图片。', 'This image could not be loaded.', 'この画像を読み込めませんでした。')))
    image.src = url
  })
}

async function loadArtworkSource() {
  const source = props.sourceElement
  const svg = source?.querySelector?.('svg') ?? (source?.tagName?.toLowerCase() === 'svg' ? source : null)
  if (!svg) return
  const interactionAtStart = draftInteraction
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await loadImageUrl(url)
    if (interactionAtStart !== draftInteraction) return
    paintImage(image)
  } catch (caught) {
    error.value = caught.message
  } finally {
    URL.revokeObjectURL(url)
  }
}

function openPalette(id) {
  const saved = projectPalettes.value.find((palette) => palette.id === id)
  if (!saved) return
  draftInteraction += 1
  selectedPaletteId.value = saved.id
  openPaletteId.value = saved.id
  paletteName.value = saved.name
  draft.value = {
    ...saved,
    swatches: saved.swatches.map((swatch) => ({ ...swatch })),
  }
  notice.value = ''
  error.value = ''
}

function savePalette() {
  const name = paletteName.value.trim() || tr('未命名调色盘', 'Untitled palette', '名前のないパレット')
  const saved = saveProjectPalette(props.projectId, {
    ...draft.value,
    id: selectedPaletteId.value || createPaletteId(),
    name,
    projectName: props.projectName,
    swatches: draft.value.swatches,
  }, props.projectName)
  selectedPaletteId.value = saved.id
  openPaletteId.value = saved.id
  paletteName.value = saved.name
  draft.value = { ...saved, swatches: saved.swatches.map((swatch) => ({ ...swatch })) }
  refreshSaved()
  window.dispatchEvent(new Event('momo-artwork-palettes-changed'))
  notice.value = tr('调色盘已保存。', 'Palette saved.', 'パレットを保存しました。')
  error.value = ''
}

function removeSavedPalette() {
  if (!selectedPaletteId.value) return
  deleteProjectPalette(props.projectId, selectedPaletteId.value)
  refreshSaved()
  beginDraft(draft.value.swatches.map((swatch) => ({ ...swatch })))
  notice.value = tr('已删除保存的调色盘。', 'Saved palette deleted.', '保存したパレットを削除しました。')
  window.dispatchEvent(new Event('momo-artwork-palettes-changed'))
}

function addSwatch(hex = '#ff8fab', name = '') {
  draft.value.swatches.push({ id: createPaletteId(), name: name || `Color ${draft.value.swatches.length + 1}`, hex })
}

function changeHex(index, value) {
  const hex = String(value).trim().toLowerCase()
  if (!hexToRgb(hex)) {
    error.value = tr('请输入六位 HEX 颜色值。', 'Enter a six-digit HEX color.', '6桁のHEXカラーを入力してください。')
    return
  }
  draft.value.swatches[index].hex = hex
  error.value = ''
  notice.value = ''
}

function move(index, direction) {
  draft.value.swatches = moveSwatch(draft.value.swatches, index, direction)
}

function sampleImage(event) {
  const canvas = imageCanvas.value
  const bounds = canvas?.getBoundingClientRect()
  if (!canvas || !bounds?.width || !bounds.height) return
  const scale = Math.min(bounds.width / canvas.width, bounds.height / canvas.height)
  const displayWidth = canvas.width * scale
  const displayHeight = canvas.height * scale
  const offsetX = (bounds.width - displayWidth) / 2
  const offsetY = (bounds.height - displayHeight) / 2
  const x = Math.min(canvas.width - 1, Math.max(0, Math.floor((event.clientX - bounds.left - offsetX) / scale)))
  const y = Math.min(canvas.height - 1, Math.max(0, Math.floor((event.clientY - bounds.top - offsetY) / scale)))
  const rgba = canvas.getContext('2d', { willReadFrequently: true })?.getImageData(x, y, 1, 1).data
  if (!rgba || rgba[3] === 0) {
    notice.value = tr('该位置是透明的，请选择有颜色的像素。', 'That pixel is transparent. Choose a colored pixel.', 'そのピクセルは透明です。色のある場所を選んでください。')
    return
  }
  const hex = `#${[rgba[0], rgba[1], rgba[2]].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
  addSwatch(hex, `Sample ${draft.value.swatches.length + 1}`)
  notice.value = tr(`已取样 ${hex.toUpperCase()}。`, `Sampled ${hex.toUpperCase()}.`, `${hex.toUpperCase()} を採取しました。`)
  error.value = ''
}

function sampleCenter() {
  const bounds = imageCanvas.value?.getBoundingClientRect()
  if (bounds) sampleImage({ clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2 })
}

async function chooseImage(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  draftInteraction += 1
  try {
    const url = URL.createObjectURL(file)
    try {
      paintImage(await loadImageUrl(url))
    } finally {
      URL.revokeObjectURL(url)
    }
    notice.value = tr('图片颜色已提取。点击图片可继续取样。', 'Image colors extracted. Click the image to sample more.', '画像から色を抽出しました。クリックして追加で採取できます。')
    error.value = ''
  } catch (caught) {
    error.value = caught.message || tr('无法读取图片。', 'The image could not be read.', '画像を読み取れませんでした。')
  }
}

function triggerDownload(blob, extension, mimeType) {
  const url = URL.createObjectURL(new Blob([blob], { type: mimeType }))
  const link = document.createElement('a')
  const base = (paletteName.value || 'palette').trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'palette'
  link.href = url
  link.download = `${base}.${extension}`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function currentPalette() {
  return { ...draft.value, name: paletteName.value.trim() || 'Untitled palette', projectName: props.projectName }
}

async function exportPng() {
  try {
    triggerDownload(await paletteCardBlob(currentPalette()), 'png', 'image/png')
    error.value = ''
  } catch (caught) {
    error.value = caught.message
  }
}

function exportCss() {
  triggerDownload(makePaletteCss(currentPalette()), 'css', 'text/css')
}

function exportJson() {
  triggerDownload(makePaletteJson(currentPalette()), 'json', 'application/json')
}

async function copyColor(hex) {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(hex.toUpperCase())
    else {
      const input = document.createElement('textarea')
      input.value = hex.toUpperCase()
      input.style.position = 'fixed'
      input.style.opacity = '0'
      document.body.append(input)
      input.select()
      document.execCommand('copy')
      input.remove()
    }
    notice.value = tr(`已复制 ${hex.toUpperCase()}。`, `Copied ${hex.toUpperCase()}.`, `${hex.toUpperCase()} をコピーしました。`)
  } catch {
    notice.value = tr(`请手动复制 ${hex.toUpperCase()}。`, `Copy ${hex.toUpperCase()} manually.`, `${hex.toUpperCase()} を手動でコピーしてください。`)
  }
}

function close() {
  emit('close')
}

function onStorageChange(event) {
  if (event.key === 'momo-artwork-palettes') refreshSaved()
}

onMounted(async () => {
  refreshSaved()
  if (props.sourceElement) await loadArtworkSource()
  else beginDraft()
  if (props.initialPaletteId) openPalette(props.initialPaletteId)
  if (dialog.value?.showModal) dialog.value.showModal()
  window.addEventListener('storage', onStorageChange)
})

onBeforeUnmount(() => {
  dialog.value?.close()
  window.removeEventListener('storage', onStorageChange)
})
</script>

<template>
  <dialog ref="dialog" class="palette-dialog" data-testid="palette-editor" aria-label="Artwork colors" @cancel.prevent="close" @click.self="close">
    <div class="palette-editor">
      <header class="palette-header">
        <div>
          <p class="palette-kicker">{{ projectName }}</p>
          <h2>{{ tr('作品调色盘', 'Artwork colors', '作品のカラー') }}</h2>
        </div>
        <button type="button" class="close-button" :aria-label="tr('关闭调色盘', 'Close palette editor', 'パレットを閉じる')" @click="close">×</button>
      </header>

      <div class="palette-layout">
        <section class="source-column" :aria-label="tr('从图片取样', 'Sample from image', '画像から採取')">
          <label class="upload-label" for="palette-image-file">{{ tr('选择图片', 'Choose image', '画像を選ぶ') }}</label>
          <input id="palette-image-file" class="image-file" data-testid="palette-image-file" type="file" accept="image/*" @change="chooseImage" />
          <div class="image-sampling">
            <canvas v-show="hasImage" ref="imageCanvas" data-testid="palette-image" role="button" tabindex="0"
                    :aria-label="tr('点击图片取样颜色', 'Click the artwork to sample a color', '画像をクリックして色を採取')" @click="sampleImage"
                    @keydown.enter.prevent="sampleCenter" @keydown.space.prevent="sampleCenter"
            ></canvas>
            <p v-if="hasImage">{{ tr('点击图片上的颜色即可添加色样。', 'Click a color in the image to add a swatch.', '画像の色をクリックしてスウォッチを追加します。') }}</p>
          </div>
          <p v-if="!hasImage" class="empty-image">{{ tr('此处会显示当前作品。也可以选择一张图片开始取样。', 'The current artwork appears here. You can also choose an image to sample.', 'ここに現在の作品が表示されます。画像を選んで採取することもできます。') }}</p>
          <label class="palette-label" for="palette-name">{{ tr('调色盘名称', 'Palette name', 'パレット名') }}</label>
          <input id="palette-name" v-model="paletteName" data-testid="palette-name" type="text" maxlength="80" />
          <div class="palette-save-row">
            <button type="button" data-testid="palette-save" @click="savePalette">{{ tr('保存调色盘', 'Save palette', 'パレットを保存') }}</button>
            <button v-if="selectedPaletteId" type="button" class="quiet-button" data-testid="palette-delete" @click="removeSavedPalette">{{ tr('删除保存项', 'Delete saved', '保存を削除') }}</button>
          </div>
          <label class="palette-label" for="saved-palette">{{ tr('已保存的调色盘', 'Saved palettes', '保存済みパレット') }}</label>
          <div class="saved-palette-row">
            <select id="saved-palette" v-model="openPaletteId" data-testid="palette-open" @change="openPalette(openPaletteId)">
              <option value="">{{ tr('选择调色盘', 'Choose a palette', 'パレットを選択') }}</option>
              <option v-for="saved in paletteOptions" :key="saved.id" :value="saved.id">{{ saved.name }}</option>
            </select>
            <button type="button" class="quiet-button" data-testid="palette-new" @click="beginDraft">{{ tr('新建', 'New', '新規') }}</button>
          </div>
        </section>

        <section class="swatch-column" :aria-label="tr('可编辑的色样', 'Editable swatches', '編集可能なスウォッチ')">
          <div class="swatch-heading">
            <h3>{{ tr('颜色', 'Colors', '色') }}</h3>
            <button type="button" data-testid="palette-add" @click="addSwatch">＋ {{ tr('添加颜色', 'Add color', '色を追加') }}</button>
          </div>
          <ol v-if="draft.swatches.length" class="swatch-list">
            <li v-for="(swatch, index) in draft.swatches" :key="swatch.id" :data-testid="`palette-swatch-${index}`" class="swatch-row">
              <input :data-testid="`palette-color-${index}`" type="color" :value="swatch.hex" :aria-label="`${tr('颜色', 'Color', '色')} ${index + 1}`" @input="changeHex(index, $event.target.value)" />
              <div class="swatch-fields">
                <label class="sr-only" :for="`swatch-name-${index}`">{{ tr('颜色名称', 'Color name', '色の名前') }} {{ index + 1 }}</label>
                <input :id="`swatch-name-${index}`" v-model="swatch.name" :data-testid="`palette-name-${index}`" class="swatch-name" type="text" maxlength="48" />
                <label class="sr-only" :for="`swatch-hex-${index}`">HEX {{ index + 1 }}</label>
                <input :id="`swatch-hex-${index}`" :data-testid="`palette-hex-input-${index}`" class="swatch-hex" type="text" :value="swatch.hex" @change="changeHex(index, $event.target.value)" />
                <output :data-testid="`palette-rgb-${index}`">RGB {{ (hexToRgb(swatch.hex) || [0, 0, 0]).join(', ') }}</output>
              </div>
              <div class="swatch-actions">
                <button type="button" :data-testid="`palette-copy-${index}`" :aria-label="`${tr('复制', 'Copy', 'コピー')} ${swatch.hex}`" @click="copyColor(swatch.hex)">{{ tr('复制', 'Copy', 'コピー') }}</button>
                <button type="button" :data-testid="`palette-move-up-${index}`" :aria-label="`${tr('上移', 'Move up', '上へ移動')} ${swatch.name}`" :disabled="index === 0" @click="move(index, -1)">↑</button>
                <button type="button" :data-testid="`palette-move-down-${index}`" :aria-label="`${tr('下移', 'Move down', '下へ移動')} ${swatch.name}`" :disabled="index === draft.swatches.length - 1" @click="move(index, 1)">↓</button>
                <button type="button" :data-testid="`palette-remove-${index}`" :aria-label="`${tr('移除', 'Remove', '削除')} ${swatch.name}`" @click="draft.swatches.splice(index, 1)">×</button>
              </div>
            </li>
          </ol>
          <p v-else class="empty-swatches">{{ tr('添加颜色，或从左侧图片取样。', 'Add a color or sample from the image.', '色を追加するか、左の画像から採取してください。') }}</p>

          <div class="export-actions">
            <button type="button" data-testid="palette-export-png" @click="exportPng">{{ tr('下载 PNG 色卡', 'Download PNG card', 'PNGカードをダウンロード') }}</button>
            <button type="button" data-testid="palette-export-css" @click="exportCss">{{ tr('导出 CSS 变量', 'Export CSS variables', 'CSS変数を書き出す') }}</button>
            <button type="button" data-testid="palette-export-json" @click="exportJson">{{ tr('导出 JSON', 'Export JSON', 'JSONを書き出す') }}</button>
          </div>
        </section>
      </div>
      <p class="notice" role="status">{{ notice }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </div>
  </dialog>
</template>

<style scoped>
.palette-dialog { margin: auto; max-height: min(92dvh, 900px); width: min(calc(100% - 24px), 1080px); overflow: auto; border: 0; border-radius: 24px; padding: 0; color: var(--c-text); background: var(--c-card); box-shadow: var(--shadow-clay-hover); }
.palette-dialog::backdrop { background: #2b2440c9; backdrop-filter: blur(5px); }
.palette-editor { padding: clamp(14px, 3vw, 30px); }
.palette-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 18px; }
.palette-kicker { min-height: 1.3em; color: var(--c-muted); font-size: .84rem; }
.palette-header h2 { font-size: clamp(1.35rem, 4vw, 1.8rem); }
.close-button { flex: none; width: 42px; height: 42px; border-radius: 50%; background: var(--c-bg-soft); font-size: 1.5rem; }
.palette-layout { display: grid; grid-template-columns: minmax(220px, .8fr) minmax(0, 1.6fr); gap: 22px; }
.source-column, .swatch-column { min-width: 0; }
.upload-label, .palette-label { display: block; margin: 14px 0 5px; font-weight: 700; font-size: .9rem; }
.upload-label { width: fit-content; border-radius: 999px; padding: 8px 14px; color: #fff; background: var(--c-primary-deep); cursor: pointer; }
.image-file { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.image-sampling { margin: 8px 0 14px; }
.image-sampling canvas { display: block; width: 100%; max-height: 380px; object-fit: contain; border-radius: 14px; background: var(--c-bg-soft); cursor: crosshair; touch-action: manipulation; }
.image-sampling p { margin-top: 5px; color: var(--c-muted); font-size: .82rem; }
.empty-image, .empty-swatches { padding: 20px; border-radius: 14px; color: var(--c-muted); background: var(--c-bg-soft); font-size: .88rem; }
.palette-label + input, .saved-palette-row select { width: 100%; min-width: 0; border: 1px solid var(--c-line); border-radius: 10px; padding: 9px 11px; color: var(--c-text); background: var(--c-card); font: inherit; }
.palette-save-row, .saved-palette-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 9px; }
.palette-save-row button, .swatch-heading button, .export-actions button { border-radius: 999px; padding: 9px 14px; color: #fff; background: var(--c-primary-deep); font-weight: 700; font-size: .86rem; }
.palette-save-row .quiet-button, .saved-palette-row .quiet-button { color: var(--c-text); background: var(--c-bg-soft); }
.saved-palette-row select { flex: 1; }
.swatch-heading { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 9px; }
.swatch-heading h3 { font-size: 1.2rem; }
.swatch-list { display: grid; gap: 9px; max-height: min(48dvh, 440px); overflow-y: auto; list-style: none; }
.swatch-row { display: grid; grid-template-columns: 42px minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 9px; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-card); }
.swatch-row > input[type='color'] { width: 42px; height: 42px; border: 0; border-radius: 9px; padding: 0; background: none; }
.swatch-fields { display: grid; grid-template-columns: minmax(90px, 1fr) minmax(88px, 112px); align-items: center; gap: 4px 8px; min-width: 0; }
.swatch-fields input { min-width: 0; border: 1px solid var(--c-line); border-radius: 7px; padding: 4px 6px; color: var(--c-text); background: var(--c-bg); font: inherit; font-size: .82rem; }
.swatch-fields output { color: var(--c-muted); font: .72rem/1.4 ui-monospace, monospace; }
.swatch-actions { display: flex; align-items: center; gap: 3px; }
.swatch-actions button { min-width: 30px; height: 32px; padding: 0 6px; border-radius: 8px; background: var(--c-bg-soft); font-size: .8rem; }
.swatch-actions button:disabled { opacity: .4; cursor: default; }
.export-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.export-actions button { color: var(--c-text); background: var(--c-secondary-soft); }
.notice, .error { min-height: 1.5em; margin-top: 8px; font-size: .85rem; }
.notice { color: var(--c-muted); }
.error { color: #b02a55; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (max-width: 700px) {
  .palette-layout { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .image-sampling canvas { max-height: 42dvh; }
  .swatch-list { max-height: none; }
}
@media (max-width: 460px) {
  .swatch-row { grid-template-columns: 38px minmax(0, 1fr); }
  .swatch-row > input[type='color'] { width: 38px; height: 38px; }
  .swatch-actions { grid-column: 2; justify-content: flex-end; }
  .swatch-fields { grid-template-columns: minmax(80px, 1fr) minmax(80px, 105px); }
  .export-actions button { flex: 1 1 auto; }
}
</style>
