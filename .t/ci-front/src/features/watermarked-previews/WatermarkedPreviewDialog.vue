<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { exportPreviewZip, renderPreview } from './batch.js'

const props = defineProps({ items: { type: Array, required: true } })
const emit = defineEmits(['close'])
const dialog = ref(null)
const previewCanvas = ref(null)
const representativeId = ref(props.items[0]?.id || '')
const representative = computed(() => props.items.find(item => item.id === representativeId.value) || props.items[0])
const settings = reactive({
  text: '饿饿 · 作品预览',
  placement: 'bottom-right',
  opacity: 0.55,
  maxEdge: 1600,
  format: 'image/png',
})
const ready = ref(false)
const rendering = ref(false)
const busy = ref(false)
const error = ref('')
const status = ref('')
const dimensions = ref('')
let revision = 0
let timer
let downloadUrl = ''
let revokeTimer
let returnFocus

const validation = computed(() => {
  if (!settings.text.trim()) return '请填写署名水印。'
  if (settings.text.length > 80) return '署名最多填写 80 个字符，请缩短后再导出。'
  if (!Number.isInteger(Number(settings.maxEdge)) || Number(settings.maxEdge) < 64 || Number(settings.maxEdge) > 4096) return '最长边请填写 64～4096 之间的整数。'
  if (!props.items.length) return '请先勾选至少一张作品。'
  return ''
})

function queuePreview() {
  revision++
  window.clearTimeout(timer)
  ready.value = false
  error.value = ''
  status.value = ''
  rendering.value = !validation.value
  if (!validation.value) timer = window.setTimeout(refreshPreview, 100)
}

async function refreshPreview() {
  const run = revision
  if (validation.value || !representative.value) return
  try {
    const result = await renderPreview(representative.value.dataUrl, { ...settings })
    if (run !== revision || !previewCanvas.value) return
    const canvas = previewCanvas.value
    canvas.width = result.width
    canvas.height = result.height
    canvas.getContext('2d').drawImage(result.canvas, 0, 0)
    dimensions.value = `${result.width} × ${result.height} 像素`
    ready.value = true
  } catch (caught) {
    if (run === revision) error.value = caught.message || '无法生成预览，请换一张图片重试。'
  } finally {
    if (run === revision) rendering.value = false
  }
}

function releaseDownload() {
  window.clearTimeout(revokeTimer)
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = ''
}

async function downloadZip() {
  if (!ready.value || busy.value || validation.value) return
  busy.value = true
  error.value = ''
  status.value = `正在生成 0 / ${props.items.length} 张预览图…`
  try {
    const result = await exportPreviewZip(props.items, { ...settings }, (completed, total) => {
      status.value = `正在生成 ${completed} / ${total} 张预览图…`
    })
    releaseDownload()
    downloadUrl = URL.createObjectURL(result.blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = '作品预览图.zip'
    document.body.append(link)
    link.click()
    link.remove()
    revokeTimer = window.setTimeout(releaseDownload, 30_000)
    status.value = `已下载 ${result.files.length} 张预览图，原始作品保留。`
  } catch (caught) {
    status.value = ''
    error.value = caught.message || '预览图包生成失败，请重试。'
  } finally {
    busy.value = false
  }
}

function close() {
  if (!busy.value) emit('close')
}

watch(settings, queuePreview)
watch(representativeId, queuePreview)
watch(() => props.items, queuePreview)
onMounted(() => {
  returnFocus = document.activeElement
  dialog.value.showModal()
  queuePreview()
})
onBeforeUnmount(() => {
  revision++
  window.clearTimeout(timer)
  releaseDownload()
  dialog.value?.close()
  returnFocus?.focus?.()
})
</script>

<template>
  <dialog ref="dialog" class="watermark-dialog" aria-labelledby="watermark-heading" data-testid="watermarked-preview-dialog" @cancel.prevent="close" @click.self="close">
    <header class="dialog-heading">
      <div>
        <p class="eyebrow">勾选作品 · 批量分享</p>
        <h2 id="watermark-heading">导出带署名的预览图</h2>
        <p>共 {{ items.length }} 张作品，原始文件始终保留。</p>
      </div>
      <button class="close-button" type="button" aria-label="关闭预览图导出" data-testid="preview-close" :disabled="busy" @click="close">×</button>
    </header>

    <div class="export-layout">
      <fieldset class="settings" :disabled="busy">
        <legend class="sr-only">预览图设置</legend>
        <label>
          <span>署名水印</span>
          <input v-model="settings.text" data-testid="preview-signature" type="text" maxlength="80" placeholder="例如：饿饿 · 作品预览" autofocus />
        </label>
        <label>
          <span>水印位置</span>
          <select v-model="settings.placement" data-testid="preview-placement">
            <option value="top-left">左上角</option>
            <option value="top-right">右上角</option>
            <option value="bottom-left">左下角</option>
            <option value="bottom-right">右下角</option>
          </select>
        </label>
        <label>
          <span>透明度 <output>{{ Math.round(settings.opacity * 100) }}%</output></span>
          <input data-testid="preview-opacity" type="range" min="1" max="100" :value="Math.round(settings.opacity * 100)" @input="settings.opacity = Number($event.target.value) / 100" />
        </label>
        <label>
          <span>最长边（像素）</span>
          <input v-model.number="settings.maxEdge" data-testid="preview-max-edge" type="number" min="64" max="4096" step="1" inputmode="numeric" />
          <small>按原比例缩小，原图较小时保持原尺寸。</small>
        </label>
        <label>
          <span>图片格式</span>
          <select v-model="settings.format" data-testid="preview-format">
            <option value="image/png">PNG · 保留透明背景</option>
            <option value="image/jpeg">JPEG · 白色背景</option>
          </select>
        </label>
        <p class="help">每张文件名均标注“预览”，统一打包为 ZIP；导出不会更改客户选片。</p>
      </fieldset>

      <section class="preview-panel" aria-label="实时预览">
        <label class="representative-picker">
          <span>代表作品</span>
          <select v-model="representativeId" data-testid="preview-representative" :disabled="busy">
            <option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <div class="canvas-stage" :aria-busy="rendering">
          <canvas ref="previewCanvas" data-testid="watermarked-preview-canvas" :class="{ stale: !ready }" role="img" :aria-label="`${representative?.name || '作品'}的带署名预览`"></canvas>
          <span v-if="rendering" class="rendering">正在更新预览…</span>
        </div>
        <p class="preview-caption">{{ ready ? dimensions : '调整设置后显示实时预览' }} · {{ settings.format === 'image/png' ? '棋盘格表示透明区域' : '透明区域填充白色' }}</p>
      </section>
    </div>

    <p v-if="validation || error" class="error" role="alert">{{ validation || error }}</p>
    <footer class="dialog-footer">
      <p role="status" aria-live="polite" data-testid="preview-export-status">{{ status || '确认署名与尺寸后，一次下载全部预览图。' }}</p>
      <button class="download-button" type="button" data-testid="preview-zip-download" :disabled="!ready || busy || Boolean(validation)" @click="downloadZip">{{ busy ? '正在打包…' : `下载 ${items.length} 张预览图 ZIP` }}</button>
    </footer>
  </dialog>
</template>

<style scoped>
.watermark-dialog { margin: auto; width: min(100% - 24px, 980px); max-height: 92dvh; padding: clamp(18px, 3vw, 30px); border: 1px solid var(--c-line); border-radius: 24px; background: var(--c-card); color: var(--c-text); box-shadow: var(--shadow-clay-hover); }
.watermark-dialog::backdrop { background: #2b2440b8; backdrop-filter: blur(4px); }
.dialog-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.dialog-heading h2 { font-size: clamp(1.4rem, 4vw, 1.9rem); }
.dialog-heading p { color: var(--c-muted); font-size: .86rem; }
.eyebrow { color: var(--c-primary-deep) !important; font-weight: 800; }
.close-button { flex: none; width: 40px; height: 40px; border-radius: 50%; font-size: 1.6rem; background: var(--c-bg-soft); color: var(--c-text); cursor: pointer; }
.export-layout { display: grid; grid-template-columns: minmax(220px, .8fr) minmax(0, 1.4fr); gap: 24px; }
.settings { border: 0; padding: 0; display: grid; align-content: start; gap: 15px; min-width: 0; }
.settings label, .representative-picker { display: grid; gap: 6px; font-size: .86rem; font-weight: 800; min-width: 0; }
.settings label > span { display: flex; justify-content: space-between; }
input:not([type='range']), select { width: 100%; min-width: 0; min-height: 42px; padding: 9px 11px; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-bg); color: var(--c-text); font: inherit; }
input[type='range'] { width: 100%; min-height: 28px; accent-color: var(--c-primary-deep); }
input:focus-visible, select:focus-visible, button:focus-visible { outline: 3px solid var(--c-primary); outline-offset: 3px; }
small, .help, .preview-caption { font-size: .76rem; line-height: 1.6; font-weight: 400; color: var(--c-muted); }
.preview-panel { min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.canvas-stage { position: relative; display: grid; place-items: center; min-height: 190px; border: 1px solid var(--c-line); border-radius: 12px; padding: 12px; overflow: hidden; background: repeating-conic-gradient(#e6e2eb 0% 25%, #fff 0% 50%) 0 0 / 18px 18px; }
canvas { display: block; max-width: 100%; max-height: 48dvh; width: auto; height: auto; object-fit: contain; }
canvas.stale { opacity: .3; }
.rendering { position: absolute; padding: 7px 12px; border-radius: 20px; background: var(--c-card); font-size: .8rem; }
.preview-caption { text-align: center; }
.dialog-footer { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--c-line); }
.dialog-footer p { font-size: .82rem; overflow-wrap: anywhere; }
.download-button { flex: none; padding: 12px 18px; border-radius: 999px; background: var(--c-primary); color: #fff; font: inherit; font-weight: 800; cursor: pointer; }
button:disabled, fieldset:disabled { opacity: .6; }
button:disabled { cursor: not-allowed; }
.error { padding: 10px 12px; margin-top: 16px; border-radius: 10px; background: var(--c-primary-soft); color: var(--c-text); font-size: .86rem; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (max-width: 680px) { .export-layout { grid-template-columns: minmax(0, 1fr); gap: 20px; } .dialog-footer { flex-direction: column; align-items: stretch; } .download-button { width: 100%; } canvas { max-height: 38dvh; } }
</style>
