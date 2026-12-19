<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import WorkArt from './WorkArt.vue'
import ArtworkPaletteEditor from '../features/artwork-palettes/ArtworkPaletteEditor.vue'
import { disposeArtworkImage, loadArtworkImage } from '../features/artwork-export/image.js'
import { createOfflineWorkExport } from '../features/work-offline-preview/offlineHtml.js'
import { works, localizedWork } from '../data/works.js'
import { tr, locale as activeLocale } from '../i18n.js'
import { clampComparison, clampPan, extractPalette, relatedWorks } from '../lib/gallery.js'
import { isFavorite, toggleFavorite } from '../lib/favorites.js'

const props = defineProps({
  work: { type: Object, required: true },
  position: { type: Number, required: true },
  total: { type: Number, required: true },
  canPrevious: { type: Boolean, default: false },
  canNext: { type: Boolean, default: false },
  canCopy: { type: Boolean, default: false },
  canEdit: { type: Boolean, default: false },
  canBackup: { type: Boolean, default: false },
  copyBusy: { type: Boolean, default: false },
  copyError: { type: String, default: '' },
  backupFeedback: { type: String, default: '' },
  backupError: { type: String, default: '' },
  collection: { type: Array, default: () => works },
})
const emit = defineEmits(['close', 'select', 'previous', 'next', 'copy', 'edit', 'backup'])
const dialog = ref(null)
const art = ref(null)
const viewport = ref(null)
const zoom = ref(1)
const comparison = ref(50)
const x = ref(0)
const y = ref(0)
const extracted = ref([])
const copyStatus = ref('')
const paletteOpen = ref(false)
const offlineBusy = ref(false)
const offlineError = ref('')
const offlineFeedback = ref('')
const locale = computed(() => activeLocale.value)
const workText = computed(() => localizedWork(props.work, locale.value))
const related = computed(() => relatedWorks(props.collection, props.work).map((work) => localizedWork(work, locale.value)))
const palette = computed(() => [...new Set([...extracted.value, ...props.work.palette])].slice(0, 5))
const workIsFavorite = computed(() => isFavorite(props.work.id))
const transform = computed(() => `translate(${x.value}px, ${y.value}px) scale(${zoom.value})`)
let gesture
let extraction = 0
let offlineExport = 0
let previousOverflow = ''

onMounted(() => {
  previousOverflow = document.body.style.overflow
  dialog.value?.showModal()
  document.body.style.overflow = 'hidden'
})
onBeforeUnmount(() => {
  extraction++
  offlineExport++
  dialog.value?.close()
  document.body.style.overflow = previousOverflow
})
watch(() => props.work.id, async () => {
  const job = ++extraction
  zoom.value = 1
  comparison.value = 50
  x.value = y.value = 0
  copyStatus.value = ''
  offlineExport++
  offlineBusy.value = false
  offlineError.value = ''
  offlineFeedback.value = ''
  paletteOpen.value = false
  extracted.value = []
  await nextTick()
  const svg = art.value?.querySelector('svg')
  const imageUrl = props.work.imageUrl
  if (!imageUrl && !svg) return
  const url = imageUrl || URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' }))
  let image
  try {
    image = await loadArtworkImage(url)
    if (job !== extraction) return
    const canvas = document.createElement('canvas')
    const scale = 120 / Math.max(image.naturalWidth, image.naturalHeight)
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    extracted.value = extractPalette(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
  } catch {
    // The SVG source palette remains available when raster sampling is unsupported.
  } finally {
    disposeArtworkImage(image)
    if (!imageUrl) URL.revokeObjectURL(url)
  }
}, { immediate: true })

function pan(nextX, nextY) {
  if (!viewport.value) return
  x.value = clampPan(nextX, viewport.value.clientWidth, zoom.value)
  y.value = clampPan(nextY, viewport.value.clientHeight, zoom.value)
}
function setZoom(value) {
  zoom.value = Math.max(1, Math.min(4, Number(value)))
  pan(x.value, y.value)
}
function startPan(event) {
  if (zoom.value <= 1 || event.button !== 0 || gesture) return
  event.currentTarget.setPointerCapture(event.pointerId)
  gesture = { id: event.pointerId, offsetX: event.clientX - x.value, offsetY: event.clientY - y.value }
}
function movePan(event) {
  if (event.pointerId === gesture?.id) pan(event.clientX - gesture.offsetX, event.clientY - gesture.offsetY)
}
function endPan(event) {
  if (event.pointerId === gesture?.id) gesture = undefined
}
const keys = { ArrowUp: [0, 20], ArrowDown: [0, -20] }
function keyboardPan(event) {
  const delta = keys[event.key]
  if (!delta || zoom.value <= 1) return
  event.preventDefault()
  pan(x.value + delta[0], y.value + delta[1])
}
function keyboardBrowse(event) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable="true"]')) return
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    if (props.canPrevious) emit('previous')
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    if (props.canNext) emit('next')
  }
}
async function copy(hex) {
  try {
    await navigator.clipboard.writeText(hex)
    copyStatus.value = tr(`已复制 ${hex}`, `Copied ${hex}`, `${hex} をコピーしました`)
  } catch {
    copyStatus.value = tr(`请手动复制 ${hex}`, `Copy manually: ${hex}`, `手動でコピー: ${hex}`)
  }
}
async function downloadOfflineWork() {
  if (offlineBusy.value) return
  const job = ++offlineExport
  offlineBusy.value = true
  offlineError.value = ''
  offlineFeedback.value = ''
  try {
    const svg = art.value?.querySelector('svg')
    const snapshot = {
      title: workText.value.title,
      body: workText.value.desc,
      imageUrl: props.work.imageUrl,
      svg: svg ? new XMLSerializer().serializeToString(svg) : '',
      lang: locale.value,
    }
    const result = await createOfflineWorkExport(snapshot)
    if (job !== offlineExport) return
    const url = URL.createObjectURL(new Blob([result.html], { type: 'text/html;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = result.filename
    try {
      document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
    }
    offlineFeedback.value = tr('已开始下载当前作品的离线展示页。', 'The offline page download has started for this artwork.', 'この作品のオフラインページのダウンロードを開始しました。')
  } catch (error) {
    if (job !== offlineExport) return
    offlineError.value = error instanceof Error ? error.message : tr('无法下载离线展示页，请重试。', 'Could not download the offline page. Try again.', 'オフラインページをダウンロードできませんでした。もう一度お試しください。')
  } finally {
    if (job === offlineExport) offlineBusy.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" class="lightbox" aria-labelledby="lightbox-title" data-testid="work-lightbox" @cancel.prevent="emit('close')" @click.self="emit('close')" @keydown="keyboardBrowse">
    <div class="lightbox-body">
      <header class="lightbox-header">
        <div>
          <p class="lightbox-kicker">{{ tr('作品档案', 'From the archive', '作品アーカイブ') }} · {{ work.date }}</p>
          <h2 id="lightbox-title">{{ workText.title }}</h2>
        </div>
        <div class="lightbox-actions" :aria-label="tr('作品浏览操作', 'Artwork browsing controls', '作品の閲覧操作')">
          <button
            v-if="!work.imageUrl"
            class="favorite-button"
            type="button"
            data-testid="favorite-toggle"
            :aria-pressed="workIsFavorite"
            :aria-label="workIsFavorite ? tr(`取消收藏${workText.title}`, `Remove ${workText.title} from favorites`, `「${workText.title}」のお気に入りを解除`) : tr(`收藏${workText.title}`, `Add ${workText.title} to favorites`, `「${workText.title}」をお気に入りに追加`)"
            @click="toggleFavorite(work.id)"
          >
            {{ workIsFavorite ? tr('♥ 已收藏', '♥ Saved', '♥ お気に入り') : tr('♡ 收藏', '♡ Save', '♡ お気に入り') }}
          </button>
          <button class="browse-button" type="button" data-testid="work-previous" :disabled="!canPrevious" :aria-label="tr('上一张作品', 'Previous artwork', '前の作品')" @click="emit('previous')">←</button>
          <span class="work-position" data-testid="work-position" aria-live="polite">{{ position }} / {{ total }} · {{ tr('← / → 切换', '← / → to browse', '← / → で移動') }}</span>
          <button class="browse-button" type="button" data-testid="work-next" :disabled="!canNext" :aria-label="tr('下一张作品', 'Next artwork', '次の作品')" @click="emit('next')">→</button>
          <button class="close-button" type="button" :aria-label="tr('关闭作品详情并返回作品画廊', 'Close work details and return to gallery', '作品の詳細を閉じてギャラリーに戻る')" autofocus data-testid="work-close" @click="emit('close')">×</button>
        </div>
      </header>

      <div class="lightbox-grid">
        <div class="art-column">
          <div ref="viewport" class="preview" :class="{ 'can-pan': zoom > 1 }" tabindex="0"
               role="group" :aria-label="tr('插画预览，左右方向键切换作品；放大后可拖动或用上下方向键移动', 'Artwork preview. Use left and right arrow keys to browse; zoom in to pan with the up and down keys or drag.', '作品プレビュー。左右キーで作品を切り替え、拡大後は上下キーまたはドラッグで移動できます。')"
               @pointerdown="startPan" @pointermove="movePan" @pointerup="endPan" @pointercancel="endPan" @lostpointercapture="endPan" @keydown="keyboardPan"
          >
            <div class="preview-layer" :style="{ transform }">
              <div ref="art" class="art">
                <img v-if="work.imageUrl" :src="work.imageUrl" :alt="workText.title" :width="work.width" :height="work.height" />
                <WorkArt v-else :work-id="work.sceneId || work.id" :palette="work.palette" />
              </div>
              <div v-if="!work.imageUrl" class="art" :style="{ clipPath: `inset(0 ${100 - comparison}% 0 0)` }"><WorkArt :work-id="work.sceneId || work.id" :palette="work.palette" sketch /></div>
            </div>
            <span v-if="!work.imageUrl" class="divider" :style="{ left: `${comparison}%` }" aria-hidden="true"><span>↔</span></span>
          </div>
          <div v-if="!work.imageUrl" class="control compare-control">
            <label for="compare-art">{{ tr('线稿', 'Sketch', '線画') }}</label>
            <input id="compare-art" type="range" min="0" max="100" :value="comparison" data-testid="compare-slider"
                   :aria-label="tr('线稿与成稿对比', 'Compare sketch and finished art', '線画と完成画を比較')" @input="comparison = clampComparison($event.target.value)"
            />
            <span>{{ tr('成稿', 'Finished', '完成画') }}</span>
          </div>
          <div class="control zoom-control">
            <label for="zoom-art">{{ tr('缩放', 'Zoom', '拡大') }}</label>
            <input id="zoom-art" type="range" min="1" max="4" step=".25" :value="zoom" data-testid="work-zoom" @input="setZoom($event.target.value)" />
            <output for="zoom-art">{{ Math.round(zoom * 100) }}%</output>
          </div>
        </div>

        <div class="lightbox-details">
          <p>{{ workText.desc }}</p>
          <div class="work-copy-actions">
            <p v-if="canCopy || canEdit">{{ tr('创建独立副本，自由修改而不影响原作。', 'Make an independent copy to edit without changing the original.', '独立したコピーを作成して、元の作品を変えずに編集できます。') }}</p>
            <p id="work-detail-backup-hint" data-testid="work-backup-notice">{{ tr('JSON 备份只包含当前单件作品已保存的数据，不含未保存草稿、账号和应用配置。外部图片不会打包，临时图片无法备份。', 'A JSON backup contains only one artwork’s saved data, not unsaved drafts, accounts, or app settings. External images are not bundled, and temporary images cannot be backed up.', 'JSON バックアップには1件の作品の保存済みデータのみ含まれます。未保存の下書き、アカウント、アプリ設定は含まれません。外部画像は同梱されず、一時画像はバックアップできません。') }}</p>
            <div class="work-copy-buttons">
              <button v-if="canCopy" class="btn-pill" type="button" data-testid="work-detail-copy" :disabled="copyBusy" @click="emit('copy')">
                {{ copyBusy ? tr('正在复制…', 'Copying…', 'コピー中…') : tr('复制作品', 'Copy artwork', '作品をコピー') }}
              </button>
              <button v-if="canEdit" class="btn-pill work-edit-button" type="button" data-testid="work-detail-edit" :disabled="copyBusy" @click="emit('edit')">
                {{ work.sourceId ? tr('继续编辑', 'Continue editing', '編集を続ける') : tr('编辑作品', 'Edit artwork', '作品を編集') }}
              </button>
              <button v-if="canBackup" class="btn-pill work-edit-button" type="button" data-testid="work-backup-export" aria-describedby="work-detail-backup-hint" @click="emit('backup')">
                {{ tr('下载备份', 'Download backup', 'バックアップをダウンロード') }}
              </button>
              <button class="btn-pill work-edit-button" type="button" data-testid="work-offline-download" aria-describedby="work-detail-offline-hint" :disabled="offlineBusy" @click="downloadOfflineWork">
                {{ offlineBusy ? tr('正在准备…', 'Preparing…', '準備中…') : tr('下载离线展示页', 'Download offline page', 'オフラインページをダウンロード') }}
              </button>
            </div>
            <p id="work-detail-offline-hint" class="work-offline-notice">{{ tr('离线页包含当前作品的标题、正文和成稿，可断网只读查看。远程图片、含样式或外链的 SVG 及无法读取的图片会阻止下载。', 'The read-only offline page includes this artwork’s title, text, and finished image. Remote images, SVG styles or external references, and unreadable images block the download.', '作品のタイトル、本文、完成画像を含む閲覧用ページです。リモート画像、スタイルや外部参照を含む SVG、読み取れない画像がある場合はダウンロードできません。') }}</p>
            <p v-if="copyError" class="work-copy-error" role="alert">{{ copyError }}</p>
            <p v-if="backupFeedback" data-testid="work-backup-success" role="status">{{ backupFeedback }}</p>
            <p v-if="backupError" class="work-copy-error" data-testid="work-backup-error" role="alert">{{ backupError }}</p>
            <p v-if="offlineFeedback" data-testid="work-offline-success" role="status">{{ offlineFeedback }}</p>
            <p v-if="offlineError" class="work-copy-error" data-testid="work-offline-error" role="alert">{{ offlineError }}</p>
          </div>
          <dl>
            <dt>{{ tr('创作工具', 'Tools', '制作ツール') }}</dt>
            <dd>{{ workText.tools }}</dd>
            <dt>{{ tr('原图尺寸', 'Original dimensions', '元画像のサイズ') }}</dt>
            <dd data-testid="work-detail-dimensions">{{ work.width }} × {{ work.height }} px</dd>
          </dl>
          <h3>{{ tr('作品调色盘', 'Artwork palette', '作品のパレット') }}</h3>
          <div class="swatches">
            <button v-for="color in palette" :key="color" class="swatch" type="button"
                    :aria-label="`${tr('复制', 'Copy', 'コピー')} ${color}`" @click="copy(color)"
            >
              <span :style="{ backgroundColor: color }"></span>{{ color }}
            </button>
          </div>
          <p class="copy-status" role="status">{{ copyStatus }}</p>
          <button v-if="!work.imageUrl" class="btn-pill palette-action" type="button" data-testid="open-artwork-colors" @click="paletteOpen = true">
            {{ tr('颜色', 'Colors', 'カラー') }}
          </button>
        </div>
      </div>

      <ArtworkPaletteEditor
        v-if="paletteOpen && !work.imageUrl"
        :project-id="work.id"
        :project-name="workText.title"
        :source-element="art"
        @close="paletteOpen = false"
      />

      <section class="related">
        <h3>{{ tr('还可以看看', 'You might also like', 'こちらもおすすめ') }}</h3>
        <div class="related-grid">
          <button v-for="item in related" :key="item.id" type="button" @click="emit('select', item.id)">
            <span class="related-art">
              <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.title" :width="item.width" :height="item.height" />
              <WorkArt v-else :work-id="item.sceneId || item.id" :palette="item.palette" />
            </span>
            {{ item.title }}
          </button>
        </div>
      </section>
    </div>
  </dialog>
</template>

<style scoped>
.lightbox {
  position: fixed;
  inset: 0;
  margin: 0;
  width: 100%;
  max-width: none;
  height: 100dvh;
  max-height: none;
  border: 0;
  border-radius: 0;
  padding: 0;
  overflow-y: auto;
  color: var(--c-text);
  background: var(--c-card);
}
.lightbox::backdrop { background: #2b2440bc; backdrop-filter: blur(5px); }
.lightbox-body { width: min(100%, 1500px); min-height: 100%; margin: 0 auto; padding: clamp(14px, 3vw, 34px); }
.lightbox-header { display: flex; justify-content: space-between; align-items: center; gap: 18px; margin-bottom: 14px; }
.lightbox-kicker { color: var(--c-muted); font-size: .82rem; }
.close-button { border-radius: 50%; background: var(--c-bg-soft); width: 44px; height: 44px; font-size: 1.6rem; flex: none; }
.lightbox-actions { display: flex; align-items: center; gap: 8px; flex: none; }
.favorite-button { min-height: 40px; padding: 7px 12px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg-soft); color: var(--c-primary-deep); font: inherit; font-weight: 800; cursor: pointer; }
.favorite-button[aria-pressed="true"] { background: var(--c-primary); color: #fff; }
.browse-button { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: var(--c-bg-soft); color: var(--c-text); font-size: 1.25rem; }
.browse-button:disabled { opacity: .4; cursor: not-allowed; }
.work-position { min-width: 142px; color: var(--c-muted); font-size: .78rem; text-align: center; }
.lightbox-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 20px; }
.preview { position: relative; aspect-ratio: 5 / 4; border-radius: 14px; overflow: hidden; background: var(--c-bg-soft); }
.preview.can-pan { cursor: grab; touch-action: none; }
.preview.can-pan:active { cursor: grabbing; }
.preview-layer, .art { position: absolute; inset: 0; pointer-events: none; }
.art img { display: block; width: 100%; height: 100%; object-fit: contain; }
.divider { position: absolute; inset-block: 0; width: 2px; margin-left: -1px; background: #fff; box-shadow: 0 0 3px #4a4458; pointer-events: none; }
.divider span { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #fff; color: #4a4458; border-radius: 50%; box-shadow: 0 2px 12px #4a445850; padding: 2px 7px; }
.control { display: flex; gap: 9px; align-items: center; min-height: 40px; font-size: .85rem; }
.control input { flex: 1; min-width: 0; width: 100%; accent-color: var(--c-primary-deep); }
.control output { min-width: 40px; text-align: end; }
.lightbox-details dl { padding: 13px 0; }
.lightbox-details dt, .lightbox-details h3 { font-weight: bold; }
.lightbox-details dd { margin: 0; }
.work-copy-actions { margin: 16px 0; padding: 14px; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-bg-soft); }
.work-copy-actions p { margin: 0 0 10px; font-size: .86rem; }
.work-copy-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.work-copy-buttons .btn-pill { padding: 9px 14px; font-size: .86rem; }
.work-copy-buttons .work-edit-button { background: var(--c-card); color: var(--c-primary-deep); }
.work-copy-buttons button:disabled { opacity: .55; cursor: wait; }
.work-copy-actions .work-offline-notice { margin: 10px 0 0; }
.work-copy-actions .work-copy-error { margin: 10px 0 0; color: var(--c-primary-deep); }
.swatches { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 6px; }
.swatch { background: var(--c-bg-soft); border-radius: 10px; padding: 4px; font-size: .72rem; }
.swatch span { display: block; width: 100%; min-width: 51px; height: 27px; border-radius: 7px; border: 1px solid #4a445826; }
.copy-status { min-height: 1.4em; font-size: .8rem; }
.palette-action { margin-top: 10px; padding: 10px 16px; font-size: .88rem; }
.related { margin-top: 10px; }
.related-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 6px; }
.related-grid button { border-radius: 14px; background: var(--c-bg-soft); padding: 5px 5px 8px; font-size: .85rem; overflow-wrap: anywhere; }
.related-art { display: block; overflow: hidden; aspect-ratio: 5 / 4; max-height: 100px; margin-bottom: 4px; border-radius: 10px; }
.related-art :deep(svg) { width: 100%; height: 100%; }
.related-art img { display: block; width: 100%; height: 100%; object-fit: contain; }
@media (max-width: 690px) {
  .lightbox-header { align-items: flex-start; flex-direction: column; }
  .lightbox-actions { width: 100%; justify-content: flex-end; flex-wrap: wrap; }
  .work-position { flex: 1; text-align: end; }
  .lightbox-grid { grid-template-columns: minmax(0, 1fr); gap: 8px; }
}
</style>
