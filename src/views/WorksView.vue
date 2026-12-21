<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import PolaroidCard from '../components/PolaroidCard.vue'
import WorkComparison from '../components/WorkComparison.vue'
import WorkLightbox from '../components/WorkLightbox.vue'
import WatermarkedPreviewDialog from '../features/watermarked-previews/WatermarkedPreviewDialog.vue'
import { createArtworkPortfolioHtml } from '../features/artwork-portfolio/portfolioHtml.js'
import { createSelectedArtworkZip } from '../features/selected-artworks/zip.js'
import { resolveWorkReference } from '../features/commission-builder/workReference.js'
import { createWorkCopy, getEditableWork, loadOriginalWorks, loadWorkCopies, restoreWorkBackup, serializeWorkBackup } from '../features/work-duplication/api.js'
import { workCategories, localizedWork } from '../data/works.js'
import { filterWorks, workOrientations } from '../lib/gallery.js'
import { isFavorite, toggleFavorite } from '../lib/favorites.js'
import { readLocalArtwork } from '../lib/localArtwork.js'
import { tr, locale as activeLocale } from '../i18n.js'

const route = useRoute()
const router = useRouter()
const filters = Object.keys(workCategories)
const active = ref('all')
const orientation = ref('all')
const originalWorks = ref(loadOriginalWorks())
const workCopies = ref(loadWorkCopies())
const copyingWorkId = ref(null)
const workCopyError = ref('')
const workBackupSuccess = ref('')
const workBackupError = ref('')
const workBackupId = ref(null)
const workOfflineFeedback = ref('')
const workOfflineError = ref('')
const workOfflineId = ref(null)
const workBackupFile = ref(null)
const workBackupImportBusy = ref(false)
const workBackupImportError = ref('')
const localWorks = ref([])
const localUploadCategory = ref('daily')
const localUploadBusy = ref(false)
const localUploadFeedback = ref('')
const localUploadError = ref('')
const selectedId = ref(null)
const comparisonIds = ref([])
const comparisonOpen = ref(false)
const comparisonTrigger = ref(null)
const contactSheetIds = ref([])
const previewSelection = ref([])
const selectedOriginalArtworks = ref([])
const selectedArtworkFeedback = ref('')
const selectedArtworkError = ref('')
const previewDialogOpen = ref(false)
const locale = computed(() => activeLocale.value)
const allWorks = computed(() => [...originalWorks.value, ...workCopies.value, ...localWorks.value])
const filtered = computed(() => filterWorks(allWorks.value, active.value, orientation.value))
const selected = computed(() => allWorks.value.find((work) => work.id === selectedId.value) ?? null)
const selectedReference = computed(() => resolveWorkReference(selected.value?.id))
const comparisonWorks = computed(() => comparisonIds.value
  .map((id) => allWorks.value.find((work) => work.id === id))
  .filter(Boolean))
const navigationWorks = computed(() => filtered.value.some((work) => work.id === selectedId.value) ? filtered.value : allWorks.value)
const selectedIndex = computed(() => navigationWorks.value.findIndex((work) => work.id === selectedId.value))
const TAPES = ['#ffd1dc', '#c8b6e2', '#b8e6c8', '#a8d8ea', '#fdbcb4']
const rotation = (i) => [-3, 2.5, -1.5, 3.5, -2.5, 2][i % 6]
let localWorkSequence = 0
let disposed = false

function syncWorks() {
  originalWorks.value = loadOriginalWorks()
  workCopies.value = loadWorkCopies()
  syncFromRoute()
}
async function copyWork(work) {
  if (copyingWorkId.value || work.imageUrl) return
  copyingWorkId.value = work.id
  workCopyError.value = ''
  try {
    const copy = createWorkCopy(work)
    workCopies.value = loadWorkCopies()
    await router.push({ name: 'work-editor', params: { id: copy.id } })
  } catch {
    workCopyError.value = tr('无法复制并打开作品，请确认浏览器本地存储可用后重试。', 'Could not copy and open this artwork. Check that browser storage is available and try again.', '作品をコピーして開けませんでした。ブラウザーの保存機能を確認して、もう一度お試しください。')
  } finally {
    copyingWorkId.value = null
  }
}
function editWork(work) {
  router.push({ name: 'work-editor', params: { id: work.id } })
}
function commissionWork(work) {
  const reference = resolveWorkReference(work.id)
  if (!reference) return
  const returnToken = Array.isArray(route.query.commissionReturn)
    ? route.query.commissionReturn[0]
    : route.query.commissionReturn
  router.push({
    name: 'commission',
    query: { work: reference.id, ...(returnToken ? { return: returnToken } : {}) },
  })
}
function downloadWorkBackup(work) {
  workBackupSuccess.value = ''
  workBackupError.value = ''
  workBackupId.value = work.id
  try {
    if (work.imageUrl) throw new Error('临时图片无法备份。')
    const savedWork = getEditableWork(work.id)
    if (!savedWork) throw new Error('未找到已保存的作品。')
    const json = serializeWorkBackup(savedWork)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const downloadUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = `${savedWork.id.replace(/[^a-zA-Z0-9_-]/g, '-')}-backup.json`
    try {
      document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    }
    workBackupSuccess.value = tr('已开始下载这件作品的 JSON 备份。', 'The JSON backup download has started for this artwork.', 'この作品の JSON バックアップのダウンロードを開始しました。')
  } catch {
    workBackupError.value = tr('无法下载作品备份，请确认作品仍可读取、浏览器允许下载后重试。', 'Could not download the artwork backup. Check that the artwork is available and the browser allows downloads, then try again.', '作品のバックアップをダウンロードできません。作品を読み込めることとブラウザーのダウンロード設定を確認し、もう一度お試しください。')
  }
}
function downloadWorkOfflinePage(work, svg) {
  workOfflineFeedback.value = ''
  workOfflineError.value = ''
  workOfflineId.value = work.id
  try {
    if (work.imageUrl || typeof svg !== 'string' || !svg.trim()) throw new Error('当前作品没有可读取的成稿 SVG。')
    const localized = localizedWork(work, locale.value)
    const html = createArtworkPortfolioHtml([{ title: localized.title, description: localized.desc, svg }], localized.title)
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const downloadUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = `${work.id.replace(/[^a-zA-Z0-9_-]/g, '-')}-offline.html`
    try {
      document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    }
    workOfflineFeedback.value = '已开始下载当前作品的离线网页，可在断网后打开查看。'
  } catch {
    workOfflineError.value = '无法下载离线网页，请确认当前作品的成稿可读取、浏览器允许下载后重试。'
  }
}
async function importWorkBackup(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || workBackupImportBusy.value) return
  workBackupImportBusy.value = true
  workBackupImportError.value = ''
  try {
    const text = await file.text()
    if (disposed) return
    const restoredWork = restoreWorkBackup(text)
    syncWorks()
    try {
      await router.push({ name: 'work-editor', params: { id: restoredWork.id } })
    } catch {
      workBackupImportError.value = '作品已恢复，但暂时无法打开编辑器，请在作品列表中选择“继续编辑”。'
    }
  } catch {
    workBackupImportError.value = '无法恢复作品备份，请选择有效的单件作品 JSON 备份文件，并确认浏览器本地存储可用后重试。'
  } finally {
    workBackupImportBusy.value = false
  }
}

async function importLocalArtworks(event) {
  const files = Array.from(event.target.files ?? [])
  event.target.value = ''
  if (!files.length) return
  localUploadBusy.value = true
  localUploadError.value = ''
  localUploadFeedback.value = '正在读取图片真实尺寸…'
  const category = localUploadCategory.value
  const results = await Promise.allSettled(files.map((file) =>
    readLocalArtwork(file, category, `local-artwork-${++localWorkSequence}`)))
  const imported = results.filter((result) => result.status === 'fulfilled').map((result) => result.value)
  if (disposed) {
    imported.forEach((work) => URL.revokeObjectURL(work.imageUrl))
    return
  }
  localWorks.value = [...localWorks.value, ...imported]
  localUploadBusy.value = false
  localUploadFeedback.value = imported.length ? `已添加 ${imported.length} 幅本地图片，尺寸来自图片的实际宽高。` : ''
  localUploadError.value = results.filter((result) => result.status === 'rejected').map((result) => result.reason.message).join(' ')
}

function resetFilters() {
  active.value = 'all'
  orientation.value = 'all'
}

function syncFromRoute() {
  const id = typeof route.query.work === 'string' ? route.query.work : null
  selectedId.value = allWorks.value.some((work) => work.id === id) ? id : null
}
function openWork(id) {
  router.replace({ query: { ...route.query, work: id } })
}
function closeWork() {
  const query = { ...route.query }
  delete query.work
  router.replace({ query })
}
function selectRelated(id) {
  selectedId.value = id
  router.replace({ query: { ...route.query, work: id } })
}
function browseWork(direction) {
  const nextIndex = selectedIndex.value + direction
  if (nextIndex < 0 || nextIndex >= navigationWorks.value.length) return
  selectRelated(navigationWorks.value[nextIndex].id)
}
function toggleComparisonWork(id) {
  if (comparisonIds.value.includes(id)) {
    comparisonIds.value = comparisonIds.value.filter((selectedWorkId) => selectedWorkId !== id)
    return
  }
  if (comparisonIds.value.length < 2) comparisonIds.value = [...comparisonIds.value, id]
}
function openComparison() {
  if (comparisonWorks.value.length !== 2) return
  comparisonTrigger.value?.focus({ preventScroll: true })
  comparisonOpen.value = true
}
async function openComparisonWork(id) {
  comparisonOpen.value = false
  await nextTick()
  if (!disposed) openWork(id)
}
function toggleContactSheetWork(id) {
  contactSheetIds.value = contactSheetIds.value.includes(id)
    ? contactSheetIds.value.filter((selectedWorkId) => selectedWorkId !== id)
    : [...contactSheetIds.value, id]
}
function openContactSheet() {
  router.push({ path: '/contact-sheet', query: { ids: contactSheetIds.value.join(',') } })
}

function togglePreviewWork(work, event) {
  if (!event.target.checked) {
    previewSelection.value = previewSelection.value.filter((item) => item.id !== work.id)
    return
  }
  if (work.imageUrl) {
    previewSelection.value = [...previewSelection.value.filter((item) => item.id !== work.id), {
      id: work.id, name: work.fileName, dataUrl: work.imageUrl,
    }]
    return
  }
  const svg = document.querySelector(`[data-testid="work-card-${work.id}"] svg`)
  if (!svg) return
  const original = new XMLSerializer().serializeToString(svg.cloneNode(true))
  previewSelection.value = [
    ...previewSelection.value.filter((item) => item.id !== work.id),
    { id: work.id, name: `${work.title}.svg`, dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(original)}` },
  ]
}
function toggleOriginalArtwork(work, event) {
  selectedArtworkFeedback.value = ''
  selectedArtworkError.value = ''
  if (!event.target.checked) {
    selectedOriginalArtworks.value = selectedOriginalArtworks.value.filter((item) => item.id !== work.id)
    return
  }

  const svg = event.currentTarget.closest('.wall-item')?.querySelector('svg.work-art')
  if (!svg) {
    event.target.checked = false
    selectedArtworkError.value = `无法读取“${localizedWork(work, locale.value).title}”的原始 SVG，请重新尝试。`
    return
  }

  try {
    const serializedSvg = new XMLSerializer().serializeToString(svg)
    if (!serializedSvg.trim()) throw new Error('Empty SVG')
    selectedOriginalArtworks.value = [
      ...selectedOriginalArtworks.value.filter((item) => item.id !== work.id),
      { id: work.id, name: `${localizedWork(work, locale.value).title}.svg`, svg: serializedSvg },
    ]
  } catch {
    event.target.checked = false
    selectedArtworkError.value = `无法读取“${localizedWork(work, locale.value).title}”的原始 SVG，请重新尝试。`
  }
}
function clearOriginalArtworkSelection() {
  selectedOriginalArtworks.value = []
  selectedArtworkFeedback.value = ''
  selectedArtworkError.value = ''
}
async function downloadSelectedOriginalArtworks() {
  selectedArtworkError.value = ''
  if (!selectedOriginalArtworks.value.length) {
    selectedArtworkFeedback.value = '请先勾选至少一幅作品，再下载原图 ZIP。'
    return
  }

  selectedArtworkFeedback.value = '正在准备所选作品的原始 SVG ZIP…'
  try {
    const { blob, files } = await createSelectedArtworkZip(selectedOriginalArtworks.value)
    const downloadUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = '选中作品原图.zip'
    try {
      document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    }
    selectedArtworkFeedback.value = `已开始下载 ${files.length} 个 SVG 原图。`
  } catch (error) {
    selectedArtworkFeedback.value = ''
    selectedArtworkError.value = error instanceof Error ? error.message : '所选文件不可读或无法打包，请重新勾选作品后重试。'
  }
}
function downloadSelectedArtworkPortfolio() {
  selectedArtworkError.value = ''
  if (!selectedOriginalArtworks.value.length) {
    selectedArtworkFeedback.value = '请先勾选至少一幅作品，再导出作品集网页。'
    return
  }

  selectedArtworkFeedback.value = '正在准备所选作品集网页…'
  try {
    const items = selectedOriginalArtworks.value.map((item) => {
      const work = allWorks.value.find((candidate) => candidate.id === item.id)
      if (!work) throw new Error('所选作品已无法找到，请重新勾选后重试。')
      const localized = localizedWork(work, locale.value)
      return { title: localized.title, description: localized.desc, svg: item.svg }
    })
    const html = createArtworkPortfolioHtml(items, '选中作品集')
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const downloadUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = '选中作品集.html'
    try {
      document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    }
    selectedArtworkFeedback.value = `已开始下载所选作品集网页（${items.length} 幅作品）。`
  } catch (error) {
    selectedArtworkFeedback.value = ''
    selectedArtworkError.value = error instanceof Error && error.message
      ? error.message
      : '无法生成作品集网页，请重新勾选作品后重试。'
  }
}

watch(() => route.query.work, syncFromRoute, { immediate: true })
window.addEventListener('storage', syncWorks)
onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('storage', syncWorks)
  localWorks.value.forEach((work) => URL.revokeObjectURL(work.imageUrl))
})
</script>

<template>
  <div class="works-page container">
    <div class="section-head" v-reveal>
      <span class="jp">さくひん</span>
      <h2>{{ tr('作品集', 'Illustrated stories', '作品集') }}</h2>
      <svg class="squiggle" viewBox="0 0 120 12"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      <p class="lead">{{ tr('每一张都是某个下午、某杯汽水、某场梦留下来的证据。', 'Each piece is a little proof of an afternoon, a soda, or a dream.', '一枚ずつが、午後やソーダや夢のかけら。') }}</p>
    </div>

    <div class="works-actions">
      <div class="filter-bar" v-reveal :aria-label="tr('作品分类', 'Work categories', '作品カテゴリー')" role="group">
        <button v-for="filter in filters" :key="filter" class="filter-chip"
                :class="{ active: active === filter }" :aria-pressed="active === filter"
                @click="active = filter"
        >
          {{ workCategories[filter][({ 'en-US': 1, 'ja-JP': 2 }[locale] ?? 0)] }}
        </button>
      </div>
      <div class="filter-bar orientation-filters" :aria-label="tr('作品方向', 'Artwork orientation', '作品の向き')" role="group">
        <button v-for="(labels, key) in workOrientations" :key="key" type="button" class="filter-chip"
                :class="{ active: orientation === key }" :aria-pressed="orientation === key"
                :data-testid="`orientation-${key}`" @click="orientation = key"
        >
          {{ labels[({ 'en-US': 1, 'ja-JP': 2 }[locale] ?? 0)] }}
        </button>
      </div>
      <div class="local-artwork-import">
        <label>
          <span>{{ tr('本地图片分类', 'Local image category', 'ローカル画像のカテゴリー') }}</span>
          <select v-model="localUploadCategory" data-testid="gallery-local-category" :disabled="localUploadBusy">
            <option v-for="category in filters.filter((filter) => filter !== 'all')" :key="category" :value="category">
              {{ workCategories[category][({ 'en-US': 1, 'ja-JP': 2 }[locale] ?? 0)] }}
            </option>
          </select>
        </label>
        <label class="local-file-label">
          <span>{{ tr('添加本地图片', 'Add local images', 'ローカル画像を追加') }}</span>
          <input type="file" accept="image/*" multiple data-testid="gallery-local-files" :disabled="localUploadBusy" @change="importLocalArtworks" />
        </label>
        <p>{{ tr('读取图片真实尺寸，仅在当前页面本地预览；不会上传或修改原图，离开页面后清除。', 'Reads actual image dimensions for this page only. Nothing is uploaded or changed; previews are cleared when you leave.', '画像の実寸を読み取り、このページだけで表示します。送信・元画像の変更はせず、ページを離れると消去されます。') }}</p>
        <p v-if="localUploadFeedback" role="status">{{ localUploadFeedback }}</p>
        <p v-if="localUploadError" class="local-artwork-error" role="alert">{{ localUploadError }}</p>
      </div>
      <div class="preview-actions">
        <span>{{ previewSelection.length ? `已勾选 ${previewSelection.length} 幅作品` : '在作品卡片勾选要分享的预览图' }}</span>
        <button class="preview-export-button" type="button" data-testid="works-preview-export" :disabled="!previewSelection.length" @click="previewDialogOpen = true">导出预览图 ZIP</button>
        <RouterLink class="project-files-link" data-testid="works-project-files" to="/commission-inbox">从现有项目选择作品 →</RouterLink>
      </div>
      <div class="original-artwork-actions" role="group" aria-label="下载作品原图">
        <span>已选 {{ selectedOriginalArtworks.length }} 幅原图</span>
        <button class="preview-export-button" type="button" data-testid="selected-artworks-zip-download" aria-label="下载所选作品的原始 SVG ZIP" @click="downloadSelectedOriginalArtworks">
          下载所选原图 ZIP
        </button>
        <button class="preview-export-button" type="button" data-testid="portfolio-export" aria-label="下载所选作品集网页" @click="downloadSelectedArtworkPortfolio">
          导出作品集网页
        </button>
        <button v-if="selectedOriginalArtworks.length" class="clear-selection" type="button" aria-label="清除原图选择" @click="clearOriginalArtworkSelection">
          清除选择
        </button>
      </div>
      <p class="original-artwork-feedback" role="status" aria-live="polite">
        {{ selectedArtworkFeedback || (selectedOriginalArtworks.length ? `已选择 ${selectedOriginalArtworks.length} 幅作品，可下载原始 SVG ZIP 或导出作品集网页。` : '尚未选择作品，请勾选卡片上的“原图”选项。') }}
      </p>
      <p v-if="selectedArtworkError" class="original-artwork-error" role="alert">{{ selectedArtworkError }}</p>
    </div>

    <section class="work-backup-entry" aria-labelledby="work-backup-heading" :aria-busy="workBackupImportBusy">
      <div>
        <h3 id="work-backup-heading">恢复作品备份</h3>
        <p id="work-backup-import-hint">选择单件作品的 JSON 备份，校验通过后恢复并打开编辑器；不会导入账号或应用配置。</p>
        <p v-if="workBackupImportError" class="work-copy-error" data-testid="work-backup-import-error" role="alert">{{ workBackupImportError }}</p>
      </div>
      <button class="btn-pill" type="button" data-testid="work-backup-import" aria-describedby="work-backup-import-hint" :disabled="workBackupImportBusy" @click="workBackupFile?.click()">
        {{ workBackupImportBusy ? '正在恢复…' : '从文件恢复' }}
      </button>
      <input ref="workBackupFile" type="file" accept=".json,application/json" data-testid="work-backup-file" aria-label="选择作品 JSON 备份文件" :disabled="workBackupImportBusy" hidden @change="importWorkBackup" />
    </section>

    <section class="contact-sheet-entry" aria-label="选图册">
      <div>
        <strong>制作客户选图册</strong>
        <p>在作品卡片左上角勾选“选图”，已选 {{ contactSheetIds.length }} 幅作品</p>
      </div>
      <div class="contact-sheet-actions">
        <button class="btn-pill" type="button" data-testid="create-contact-sheet" :disabled="!contactSheetIds.length" @click="openContactSheet">
          制作选图册
        </button>
        <button v-if="contactSheetIds.length" class="clear-selection" type="button" @click="contactSheetIds = []">
          清除选择
        </button>
      </div>
    </section>

    <section class="comparison-entry" data-testid="gallery-compare-controls" aria-labelledby="gallery-compare-heading">
      <div>
        <h3 id="gallery-compare-heading">{{ tr('并排比较作品', 'Compare artworks side by side', '作品を並べて比較') }}</h3>
        <p id="gallery-compare-hint" data-testid="gallery-compare-count" aria-live="polite">
          {{ tr(`已选 ${comparisonIds.length} / 2 幅作品。在卡片下方勾选，最多两幅；切换筛选不会清除选择。`, `${comparisonIds.length} / 2 artworks selected. Choose up to two below the cards; selections stay when filters change.`, `${comparisonIds.length} / 2 作品を選択中。カード下で2作品まで選べます。絞り込みを変えても選択は保持されます。`) }}
        </p>
        <ul v-if="comparisonWorks.length" class="comparison-selection" :aria-label="tr('已选比较作品', 'Artworks selected for comparison', '比較に選択した作品')">
          <li v-for="work in comparisonWorks" :key="work.id">
            <button type="button" :data-testid="`gallery-compare-remove-${work.id}`"
                    :aria-label="tr(`取消比较${localizedWork(work, locale).title}`, `Remove ${localizedWork(work, locale).title} from comparison`, `「${localizedWork(work, locale).title}」の比較選択を解除`)"
                    @click="toggleComparisonWork(work.id)"
            >
              {{ localizedWork(work, locale).title }} <span aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
      </div>
      <div class="comparison-actions">
        <button ref="comparisonTrigger" class="btn-pill" type="button" data-testid="gallery-compare-open" :disabled="comparisonWorks.length !== 2" @click="openComparison">
          {{ tr('比较所选作品', 'Compare selected', '選択した作品を比較') }}
        </button>
        <button v-if="comparisonIds.length" class="clear-selection" type="button" data-testid="gallery-compare-clear" @click="comparisonIds = []">
          {{ tr('清空比较选择', 'Clear comparison', '比較の選択をクリア') }}
        </button>
      </div>
    </section>

    <p v-if="workCopyError" class="work-copy-error" data-testid="work-copy-error" role="alert">{{ workCopyError }}</p>
    <p id="work-backup-hint" class="work-backup-notice" data-testid="work-backup-notice">{{ tr('JSON 备份只包含当前单件作品已保存的数据，不含未保存草稿、账号和应用配置。外部图片不会打包，临时图片无法备份。', 'A JSON backup contains only one artwork’s saved data, not unsaved drafts, accounts, or app settings. External images are not bundled, and temporary images cannot be backed up.', 'JSON バックアップには1件の作品の保存済みデータのみ含まれます。未保存の下書き、アカウント、アプリ設定は含まれません。外部画像は同梱されず、一時画像はバックアップできません。') }}</p>
    <p v-if="workBackupSuccess && !selected" class="work-backup-feedback" data-testid="work-backup-success" role="status">{{ workBackupSuccess }}</p>
    <p v-if="workBackupError && !selected" class="work-copy-error" data-testid="work-backup-error" role="alert">{{ workBackupError }}</p>

    <div v-if="!filtered.length" class="empty-state" data-testid="gallery-empty-state" role="status">
      <p>{{ tr('没有符合当前分类和方向的作品，请调整筛选条件。', 'No artwork matches this category and orientation. Try changing the filters.', 'このカテゴリーと向きに一致する作品はありません。条件を変更してください。') }}</p>
      <button type="button" class="filter-chip" @click="resetFilters">{{ tr('重置筛选', 'Reset filters', '条件をリセット') }}</button>
    </div>

    <TransitionGroup name="wall" tag="div" class="wall">
      <div v-for="(work, index) in filtered" :key="work.id" :data-testid="'work-card-' + work.id" class="wall-item" v-reveal="(index % 3) * 100">
        <label v-if="!work.imageUrl" class="work-select" :class="{ selected: contactSheetIds.includes(work.id) }">
          <input type="checkbox" :checked="contactSheetIds.includes(work.id)" :aria-label="`将 ${localizedWork(work, locale).title} 加入选图册`" @change="toggleContactSheetWork(work.id)" />
          <span>选图</span>
        </label>
        <label class="preview-select">
          <input data-testid="preview-work-select" type="checkbox" :checked="previewSelection.some(item => item.id === work.id)" :aria-label="`勾选${work.title}导出预览图`" @change="togglePreviewWork(work, $event)" />
          <span>预览</span>
        </label>
        <label v-if="!work.imageUrl" class="original-work-select" :class="{ selected: selectedOriginalArtworks.some(item => item.id === work.id) }">
          <input data-testid="original-work-select" type="checkbox" :checked="selectedOriginalArtworks.some(item => item.id === work.id)" :aria-label="`勾选${localizedWork(work, locale).title}下载原始 SVG 或导出作品集网页`" @change="toggleOriginalArtwork(work, $event)" />
          <span>原图</span>
        </label>
        <button
          v-if="!work.imageUrl"
          class="favorite-toggle"
          type="button"
          data-testid="favorite-toggle"
          :aria-pressed="isFavorite(work.id)"
          :aria-label="isFavorite(work.id) ? tr(`取消收藏${localizedWork(work, locale).title}`, `Remove ${localizedWork(work, locale).title} from favorites`, `「${localizedWork(work, locale).title}」のお気に入りを解除`) : tr(`收藏${localizedWork(work, locale).title}`, `Add ${localizedWork(work, locale).title} to favorites`, `「${localizedWork(work, locale).title}」をお気に入りに追加`)"
          @click="toggleFavorite(work.id)"
        >
          {{ isFavorite(work.id) ? tr('♥ 已收藏', '♥ Saved', '♥ お気に入り') : tr('♡ 收藏', '♡ Save', '♡ お気に入り') }}
        </button>
        <PolaroidCard :work="localizedWork(work, locale)" :rotate="rotation(index)"
                      :tape-color="TAPES[index % TAPES.length]" @select="openWork"
        />
        <div v-if="!work.imageUrl" class="work-copy-actions">
          <button type="button" class="work-copy-button" data-testid="work-copy" :disabled="copyingWorkId !== null"
                  :aria-label="tr(`复制作品：${localizedWork(work, locale).title}`, `Copy artwork: ${localizedWork(work, locale).title}`, `作品をコピー：${localizedWork(work, locale).title}`)"
                  @click="copyWork(work)"
          >
            {{ copyingWorkId === work.id ? tr('正在复制…', 'Copying…', 'コピー中…') : tr('复制作品', 'Copy artwork', '作品をコピー') }}
          </button>
          <button type="button" class="work-edit-button" data-testid="work-edit" :disabled="copyingWorkId !== null" @click="editWork(work)">
            {{ work.sourceId ? tr('继续编辑', 'Continue editing', '編集を続ける') : tr('编辑作品', 'Edit artwork', '作品を編集') }}
          </button>
          <button type="button" data-testid="work-backup-download" aria-describedby="work-backup-hint" @click="downloadWorkBackup(work)">
            {{ tr('下载备份', 'Download backup', 'バックアップをダウンロード') }}
          </button>
        </div>
        <label class="comparison-select" :class="{ selected: comparisonIds.includes(work.id), unavailable: comparisonIds.length === 2 && !comparisonIds.includes(work.id) }">
          <input type="checkbox" :data-testid="`gallery-compare-select-${work.id}`" :checked="comparisonIds.includes(work.id)"
                 :disabled="comparisonIds.length === 2 && !comparisonIds.includes(work.id)" aria-describedby="gallery-compare-hint"
                 :aria-label="tr(`选择${localizedWork(work, locale).title}进行比较`, `Select ${localizedWork(work, locale).title} for comparison`, `「${localizedWork(work, locale).title}」を比較に選択`)"
                 @change="toggleComparisonWork(work.id)"
          />
          <span>{{ comparisonIds.includes(work.id) ? tr('已选比较', 'Selected for comparison', '比較に選択中') : tr('加入比较', 'Add to comparison', '比較に追加') }}</span>
        </label>
      </div>
    </TransitionGroup>

    <p class="tip" v-reveal>{{ tr('点开一幅画，看看它的颜色和小小的创作秘密。', 'Open a piece to explore its palette and little making secrets.', '作品を開いて、色と小さな制作の秘密をのぞいてみてください。') }}</p>
    <WorkComparison v-if="comparisonOpen" :works="comparisonWorks" @close="comparisonOpen = false" @select="openComparisonWork" />
    <WorkLightbox
      v-if="selected"
      :key="selected.id"
      :work="selected"
      :collection="allWorks"
      :position="selectedIndex + 1"
      :total="navigationWorks.length"
      :can-previous="selectedIndex > 0"
      :can-next="selectedIndex < navigationWorks.length - 1"
      :can-copy="!selected.imageUrl"
      :can-edit="!selected.imageUrl"
      :can-backup="!selected.imageUrl"
      :can-offline-export="!selected.imageUrl"
      :can-commission="!!selectedReference"
      :copy-busy="copyingWorkId !== null"
      :copy-error="workCopyError"
      :backup-feedback="workBackupId === selected.id ? workBackupSuccess : ''"
      :backup-error="workBackupId === selected.id ? workBackupError : ''"
      :offline-feedback="workOfflineId === selected.id ? workOfflineFeedback : ''"
      :offline-error="workOfflineId === selected.id ? workOfflineError : ''"
      @close="closeWork"
      @select="selectRelated"
      @previous="browseWork(-1)"
      @next="browseWork(1)"
      @copy="copyWork(selected)"
      @edit="editWork(selected)"
      @backup="downloadWorkBackup(selected)"
      @offline-export="downloadWorkOfflinePage(selected, $event)"
      @commission="commissionWork(selected)"
    />
    <WatermarkedPreviewDialog v-if="previewDialogOpen" :items="previewSelection" @close="previewDialogOpen = false" />
  </div>
</template>

<style scoped>
.works-page { padding-top: 56px; }
.lead { margin-top: 14px; color: var(--c-muted); }
.works-actions { display: grid; gap: 12px; margin-bottom: 24px; }
.filter-bar { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; margin-bottom: 44px; }
.works-actions .filter-bar { margin-bottom: 0; }
.orientation-filters { padding-top: 6px; }
.local-artwork-import { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 10px 18px; margin: 8px 0; padding: 14px; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-card); color: var(--c-muted); font-size: .84rem; }
.local-artwork-import label { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; max-width: 100%; }
.local-artwork-import select, .local-artwork-import input { max-width: 100%; font: inherit; color: var(--c-text); }
.local-artwork-import p { flex-basis: 100%; margin: 0; text-align: center; }
.local-artwork-error { color: var(--c-primary-deep); }
.empty-state { padding: 40px 20px; text-align: center; color: var(--c-muted); border: 1px dashed var(--c-line); border-radius: 18px; }
.empty-state p { margin: 0 0 20px; }
.preview-actions { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 10px; color: var(--c-muted); font-size: .84rem; }
.original-artwork-actions { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 10px; color: var(--c-muted); font-size: .84rem; }
.original-artwork-feedback, .original-artwork-error { margin: 0; text-align: center; font-size: .84rem; }
.original-artwork-feedback { color: var(--c-muted); }
.original-artwork-error { color: var(--c-primary-deep); }
.work-copy-error { color: var(--c-primary-deep); text-align: center; }
.work-backup-notice { margin: 0 0 18px; color: var(--c-muted); font-size: .88rem; text-align: center; }
.work-backup-feedback { margin-bottom: 14px; color: var(--c-primary-deep); text-align: center; }
.work-backup-entry { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px; margin: 0 auto 30px; padding: 18px 20px; border: 1px solid var(--c-line); border-radius: 18px; background: var(--c-card); box-shadow: var(--shadow-flat); }
.work-backup-entry h3 { margin: 0; font-size: 1rem; }
.work-backup-entry p { margin: 6px 0 0; color: var(--c-muted); font-size: .86rem; }
.work-backup-entry .work-copy-error { color: var(--c-primary-deep); text-align: left; }
.work-backup-entry button:disabled { opacity: .55; cursor: wait; }
.work-copy-actions { position: relative; z-index: 4; display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; margin: 22px 0 0; }
.work-copy-actions button { min-height: 40px; padding: 8px 14px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-primary-deep); font: inherit; font-size: .84rem; font-weight: 800; cursor: pointer; }
.work-copy-actions .work-edit-button { background: var(--c-primary); color: #fff; }
.work-copy-actions button:disabled { opacity: .55; cursor: wait; }
.work-copy-actions button:focus-visible { outline: 3px solid var(--c-primary-deep); outline-offset: 4px; }
.work-copy-actions + .comparison-select { margin-top: 10px; }
.preview-export-button, .project-files-link { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 8px 16px; border: 0; border-radius: 999px; background: var(--c-primary); color: #fff; font: inherit; font-weight: 800; text-decoration: none; }
.preview-export-button { cursor: pointer; }
.preview-export-button:disabled { cursor: not-allowed; opacity: .52; }
.project-files-link { background: var(--c-bg-soft); color: var(--c-primary-deep); }
.preview-select { position: absolute; z-index: 4; top: 12px; right: 10px; display: flex; align-items: center; gap: 5px; padding: 6px 9px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); box-shadow: var(--shadow-flat); font-size: .76rem; font-weight: 800; cursor: pointer; }
.original-work-select { position: absolute; z-index: 4; top: 56px; right: 10px; display: flex; align-items: center; gap: 5px; padding: 6px 9px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); box-shadow: var(--shadow-flat); font-size: .76rem; font-weight: 800; cursor: pointer; }
.original-work-select.selected { background: var(--c-primary); color: #fff; }
.original-work-select input { width: 16px; height: 16px; margin: 0; accent-color: var(--c-primary-deep); }
.favorite-toggle { position: absolute; z-index: 4; top: 64px; left: 22px; min-height: 34px; padding: 6px 10px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-primary-deep); box-shadow: 0 2px 8px #44303b55; font: inherit; font-size: .76rem; font-weight: 800; cursor: pointer; }
.favorite-toggle[aria-pressed="true"] { background: var(--c-primary); color: #fff; }
.preview-select input { width: 16px; height: 16px; margin: 0; accent-color: var(--c-primary-deep); }
.filter-chip { padding: 8px 20px; border-radius: 999px; font-weight: 700; font-size: .9rem; background: var(--c-card); color: var(--c-muted); box-shadow: var(--shadow-flat); cursor: pointer; transition: all .25s var(--spring); }
.filter-chip:hover { transform: translateY(-2px); color: var(--c-primary-deep); }
.filter-chip.active { background: var(--c-primary); color: #fff; transform: scale(1.06); box-shadow: 0 8px 18px #e5628c59; }
.contact-sheet-entry { display: flex; align-items: center; justify-content: space-between; gap: 18px; max-width: 920px; margin: -18px auto 30px; padding: 16px 20px; border: 1px solid #e9cfda; border-radius: 18px; background: #fffafc; box-shadow: var(--shadow-flat); }
.contact-sheet-entry strong { color: var(--c-text); }
.contact-sheet-entry p { margin: 4px 0 0; color: var(--c-muted); font-size: .9rem; }
.contact-sheet-actions { display: flex; align-items: center; gap: 12px; }
.contact-sheet-actions button:disabled { opacity: .48; cursor: not-allowed; transform: none; }
.clear-selection { color: var(--c-muted); font-size: .88rem; text-decoration: underline; cursor: pointer; }
.comparison-entry { display: flex; justify-content: space-between; align-items: center; gap: 18px; margin: 0 auto 32px; padding: 18px 20px; border: 1px solid var(--c-line); border-radius: 18px; background: var(--c-card); box-shadow: var(--shadow-flat); }
.comparison-entry h3 { margin: 0; font-size: 1rem; }
.comparison-entry p { margin: 6px 0 0; color: var(--c-muted); font-size: .86rem; }
.comparison-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; flex: none; }
.comparison-actions .btn-pill:disabled { opacity: .48; cursor: not-allowed; transform: none; }
.comparison-selection { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 0; padding: 0; list-style: none; }
.comparison-selection button { display: flex; align-items: center; gap: 10px; padding: 5px 10px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg-soft); color: var(--c-primary-deep); font: inherit; font-size: .82rem; cursor: pointer; }
.comparison-select { position: relative; z-index: 4; display: flex; align-items: center; justify-content: center; gap: 8px; width: fit-content; min-height: 40px; margin: 24px auto 0; padding: 8px 14px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-muted); box-shadow: var(--shadow-flat); font-size: .84rem; font-weight: 700; cursor: pointer; }
.comparison-select.selected { background: var(--c-bg-soft); color: var(--c-primary-deep); border-color: var(--c-primary); }
.comparison-select.unavailable { opacity: .55; cursor: not-allowed; }
.comparison-select input { width: 18px; height: 18px; margin: 0; accent-color: var(--c-primary-deep); cursor: inherit; }
.comparison-select:focus-within, .comparison-selection button:focus-visible, .comparison-actions button:focus-visible { outline: 3px solid var(--c-primary-deep); outline-offset: 4px; }
.wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)); gap: 40px 32px; padding-top: 12px; }
.wall-item { position: relative; }
.work-select { position: absolute; z-index: 4; top: 22px; left: 22px; display: flex; align-items: center; gap: 5px; padding: 6px 9px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); box-shadow: 0 2px 8px #44303b55; font-size: .76rem; font-weight: 800; cursor: pointer; }
.work-select.selected { background: var(--c-primary); }
.work-select input { width: 16px; height: 16px; margin: 0; accent-color: var(--c-primary); cursor: pointer; }
.wall-item:nth-child(even) { transform: translateY(18px); }
.tip { text-align: center; margin-top: 48px; font-size: .9rem; color: var(--c-muted); }
.wall-enter-active { transition: all .45s var(--spring); }
.wall-leave-active { transition: all .2s ease; position: absolute; }
.wall-enter-from { opacity: 0; transform: translateY(30px) scale(.9); }
.wall-leave-to { opacity: 0; transform: scale(.9); }
.wall-move { transition: transform .45s var(--spring); }
@media (max-width: 640px) {
  .comparison-entry { align-items: flex-start; flex-direction: column; padding: 14px 16px; }
  .contact-sheet-entry { align-items: flex-start; flex-direction: column; margin: -22px auto 24px; padding: 14px 16px; }
  .contact-sheet-actions { flex-wrap: wrap; }
  .work-select { top: 20px; left: 20px; }
  .favorite-toggle { left: 20px; }
  .original-work-select { top: 56px; right: 8px; }
  .wall-item:nth-child(even) { transform: none; }
  .wall { gap: 30px 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .filter-chip, .wall-enter-active, .wall-leave-active, .wall-move { transition-duration: .01ms; }
}
</style>
