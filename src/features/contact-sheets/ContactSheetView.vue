<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import WorkArt from '../../components/WorkArt.vue'
import { works } from '../../data/works.js'
import { briefs } from '../commission-builder/store.js'
import { loadBoard } from '../artwork-revisions/board.js'
import { disposeArtworkImage, loadArtworkImage } from '../artwork-export/image.js'
import { paginateContactSheetItems, reorderContactSheetItems } from './contactSheet.js'

const route = useRoute()
const router = useRouter()
const draftKeyPrefix = 'momo-contact-sheet-draft-v1'
const board = ref(null)
const importedFiles = ref([])
const layoutSize = ref(4)
const imageFit = ref('contain')
const sheetTitle = ref('作品选图册')
const projectId = ref('')
const projectName = ref('')
const creatorCredit = ref('')
const selected = ref([])
const draggedId = ref('')
const notice = ref('')
const pendingUploads = ref(0)
const failedUploads = ref(0)
const imageStates = ref(new Map())
let sourceScope = 0

const staticSources = works.map((work) => ({
  id: work.id,
  title: work.title,
  workId: work.id,
  palette: work.palette,
  description: work.desc,
  kind: 'portfolio',
}))

const originalSampleSource = {
  id: 'sample-moonlit-garden',
  title: '月下游园（原创示例）',
  imageUrl: `${import.meta.env.BASE_URL}contact-sheet-example.svg`,
  kind: 'sample',
}

const projectSources = computed(() => {
  // A commission review board belongs to one project. Portfolio entry must
  // never expose that board, and a different project must not inherit it.
  if (!projectId.value || board.value?.briefId !== projectId.value) return []
  const result = []
  const image = board.value?.image
  if (image?.dataUrl) {
    result.push({
      id: 'project-image',
      title: image.name?.replace(/\.[^.]+$/, '') || '委托初稿',
      imageUrl: image.dataUrl,
      kind: 'project',
    })
  }
  for (const asset of board.value?.assets || []) {
    if (!asset.dataUrl) continue
    result.push({
      id: `asset:${asset.id}`,
      title: asset.name?.replace(/\.[^.]+$/, '') || '项目作品',
      imageUrl: asset.dataUrl,
      kind: 'project',
    })
  }
  return result
})

const allSources = computed(() => [
  ...staticSources,
  originalSampleSource,
  ...projectSources.value,
  ...importedFiles.value,
])
const selectedIds = computed(() => new Set(selected.value.map((item) => item.id)))
const pages = computed(() => paginateContactSheetItems(selected.value, layoutSize.value))
const currentBrief = computed(() => briefs.find((brief) => brief.id === projectId.value))
const projectLabel = computed(() => projectName.value || currentBrief.value?.clientName || currentBrief.value?.name || '')
const failedImages = computed(() => selected.value.filter((item) => item.imageUrl && imageStates.value.get(item.imageUrl) === 'error'))
const loadingImages = computed(() => selected.value.some((item) => item.imageUrl && !imageStates.value.has(item.imageUrl)))
const canPrint = computed(() => selected.value.length > 0 && !pendingUploads.value && !loadingImages.value && !failedImages.value.length)

function queryText(value) {
  return Array.isArray(value) ? String(value[0] || '') : String(value || '')
}

function draftKey() {
  return `${draftKeyPrefix}:${projectId.value || 'portfolio'}`
}

function readSavedDraft() {
  try { return JSON.parse(sessionStorage.getItem(draftKey()) || 'null') } catch { return null }
}

function sourceFor(id) {
  return allSources.value.find((source) => source.id === id)
}

function restoreEntry(source, saved = {}) {
  return {
    ...source,
    title: String(saved.title ?? source.title ?? '未命名作品'),
    note: String(saved.note ?? ''),
  }
}

function initializeFromRoute() {
  const nextProjectId = queryText(route.query.projectId)
  sourceScope += 1
  pendingUploads.value = 0
  failedUploads.value = 0
  notice.value = ''
  if (nextProjectId !== projectId.value) {
    importedFiles.value = []
    imageStates.value = new Map()
  }
  board.value = loadBoard()
  projectId.value = nextProjectId
  projectName.value = queryText(route.query.projectName) || queryText(route.query.project)
  const queryProject = projectId.value || projectName.value
  const queryTitle = queryText(route.query.title)
  const draft = readSavedDraft()
  sheetTitle.value = queryTitle || draft?.sheetTitle || (queryProject ? `${projectName.value || currentBrief.value?.clientName || currentBrief.value?.name || '委托项目'}选图册` : '作品选图册')
  creatorCredit.value = queryText(route.query.credit) || draft?.creatorCredit || ''
  if (Number(draft?.layoutSize) === 9) layoutSize.value = 9
  else layoutSize.value = 4
  imageFit.value = draft?.imageFit === 'cover' ? 'cover' : 'contain'

  const routeIds = queryText(route.query.ids).split(',').filter(Boolean)
  const savedRows = new Map((Array.isArray(draft?.items) ? draft.items : []).map((item) => [item.id, item]))
  if ('ids' in route.query) {
    selected.value = routeIds.map((id) => sourceFor(id)).filter(Boolean).map((source) => restoreEntry(source, savedRows.get(source.id)))
    saveDraft()
    const query = { ...route.query }
    delete query.ids
    void router.replace({ query })
  } else if (Array.isArray(draft?.items)) {
    selected.value = draft.items.map((item) => {
      const source = sourceFor(String(item.id))
      return source ? restoreEntry(source, item) : null
    }).filter(Boolean)
  } else if (queryProject && projectSources.value.length) {
    selected.value = projectSources.value.filter((source) => {
      const asset = board.value?.assets?.find((entry) => `asset:${entry.id}` === source.id)
      return source.id === 'project-image' || asset?.selectedForDelivery
    }).map((source) => restoreEntry(source, savedRows.get(source.id)))
  } else selected.value = []
}

initializeFromRoute()
watch(() => route.query, initializeFromRoute, { deep: true })
onBeforeUnmount(() => { sourceScope += 1 })

function saveDraft() {
  try {
    sessionStorage.setItem(draftKey(), JSON.stringify({
      sheetTitle: sheetTitle.value,
      creatorCredit: creatorCredit.value,
      layoutSize: Number(layoutSize.value),
      imageFit: imageFit.value,
      items: selected.value.map(({ id, title, note }) => ({ id, title, note })),
    }))
  } catch { /* the current page remains usable when storage is unavailable */ }
}

watch([selected, sheetTitle, creatorCredit, layoutSize, imageFit], saveDraft, { deep: true })

function toggleSource(source, checked) {
  if (checked) {
    if (selectedIds.value.has(source.id)) return
    if (!selected.value.some((item) => item.imageUrl === source.imageUrl)) imageStates.value.delete(source.imageUrl)
    selected.value.push(restoreEntry(source))
  } else selected.value = selected.value.filter((item) => item.id !== source.id)
}

function moveItem(index, offset) {
  const target = index + offset
  if (target < 0 || target >= selected.value.length) return
  selected.value = reorderContactSheetItems(selected.value, index, target)
}

function onDragStart(event, id) {
  draggedId.value = id
  event.dataTransfer?.setData('text/plain', id)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDrop(event, targetId) {
  event.preventDefault()
  const sourceId = draggedId.value || event.dataTransfer?.getData('text/plain')
  const from = selected.value.findIndex((item) => item.id === sourceId)
  const to = selected.value.findIndex((item) => item.id === targetId)
  draggedId.value = ''
  if (from < 0 || to < 0 || from === to) return
  selected.value = reorderContactSheetItems(selected.value, from, to)
}

function removeItem(id) {
  selected.value = selected.value.filter((item) => item.id !== id)
}

function updateItem(id, field, value) {
  const item = selected.value.find((entry) => entry.id === id)
  if (item) item[field] = value
}

async function onFilesChosen(event) {
  const files = Array.from(event.target.files || []).filter((file) => file.type.startsWith('image/'))
  event.target.value = ''
  if (!files.length) return
  const requestScope = sourceScope
  if (!pendingUploads.value) {
    notice.value = ''
    failedUploads.value = 0
  }
  pendingUploads.value += files.length
  const sources = await Promise.all(files.map((file) => new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = async () => {
      const imageUrl = String(reader.result || '')
      try {
        const image = await loadArtworkImage(imageUrl)
        disposeArtworkImage(image)
        resolve({
          id: `upload:${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`}`,
          title: file.name.replace(/\.[^.]+$/, '') || '本地作品',
          imageUrl,
          kind: 'upload',
        })
      } catch { resolve(null) }
    }
    reader.onerror = () => resolve(null)
    reader.onabort = () => resolve(null)
    try { reader.readAsDataURL(file) } catch { resolve(null) }
  })))
  if (requestScope !== sourceScope) return
  pendingUploads.value -= files.length
  const valid = sources.filter(Boolean)
  failedUploads.value += files.length - valid.length
  importedFiles.value.push(...valid)
  selected.value.push(...valid.map((source) => restoreEntry(source)))
  if (valid.length) notice.value = `已添加 ${valid.length} 张图片。`
}

function printSheet() {
  if (!canPrint.value) return
  window.print()
}
</script>

<template>
  <main class="contact-sheet-page">
    <div class="contact-sheet-toolbar">
      <RouterLink class="contact-sheet-back" :to="projectId ? '/commission-inbox' : '/works'">
        {{ projectId ? '返回委托工作台' : '返回作品列表' }}
      </RouterLink>
      <div class="contact-sheet-actions">
        <span class="selected-count">已选 {{ selected.length }} 张</span>
        <button type="button" class="print-button" data-testid="print-contact-sheet" :disabled="!canPrint" @click="printSheet">
          打印 / 另存为 PDF
        </button>
      </div>
    </div>

    <section class="contact-sheet-editor" aria-label="选图册设置">
      <div class="editor-heading">
        <p class="eyebrow">给客户一份清楚的选图清单</p>
        <h1>制作选图册</h1>
        <p v-if="projectLabel" class="project-context">委托项目：{{ projectLabel }}</p>
        <p v-else class="project-context">选择作品、调整顺序，再打印给客户挑选。</p>
      </div>

      <div class="sheet-settings">
        <label class="sheet-setting sheet-title-setting">
          <span>选图册标题</span>
          <input v-model="sheetTitle" data-testid="contact-sheet-title" type="text" maxlength="80" placeholder="例如：春日角色方案"/>
        </label>
        <label class="sheet-setting">
          <span>每页作品数</span>
          <select v-model.number="layoutSize" data-testid="page-size">
            <option :value="4">每页四张</option>
            <option :value="9">每页九张</option>
          </select>
        </label>
        <label class="sheet-setting">
          <span>图片显示</span>
          <select v-model="imageFit" data-testid="image-fit">
            <option value="contain">完整显示</option>
            <option value="cover">裁切铺满</option>
          </select>
        </label>
        <label class="sheet-setting">
          <span>创作者署名（可选）</span>
          <input v-model="creatorCredit" data-testid="creator-credit" type="text" maxlength="80" placeholder="例如：饿饿 · 插画师"/>
        </label>
      </div>

      <div class="source-heading">
        <div>
          <h2>选择作品</h2>
          <p>勾选作品加入选图册。委托项目图片与本地图片都会以副本预览，不会改动原文件。</p>
        </div>
        <label class="upload-button">
          添加本地图片
          <input type="file" accept="image/*" multiple aria-label="添加本地图片" @change="onFilesChosen"/>
        </label>
      </div>
      <p v-if="notice" class="sheet-notice" role="status">{{ notice }}</p>
      <p v-if="failedUploads" class="sheet-error" data-testid="contact-sheet-upload-error" role="alert">{{ failedUploads }} 张图片无法读取，已跳过。请选择有效图片重试。</p>

      <div class="source-list" aria-label="可选作品">
        <label v-for="source in allSources" :key="source.id" class="source-option" :class="{ 'is-selected': selectedIds.has(source.id) }">
          <input type="checkbox" :checked="selectedIds.has(source.id)" :aria-label="`选择${source.title}`" @change="toggleSource(source, $event.target.checked)"/>
          <span class="source-thumb">
            <img v-if="source.imageUrl" :src="source.imageUrl" :alt="source.title"/>
            <WorkArt v-else :palette="source.palette" :work-id="source.workId" />
          </span>
          <span class="source-copy"><strong>{{ source.title }}</strong><small>{{ source.kind === 'project' ? '委托项目' : source.kind === 'upload' ? '本地图片' : source.kind === 'sample' ? '原创示例' : '作品集' }}</small></span>
        </label>
      </div>
    </section>

    <section class="contact-sheet-preview" data-testid="sheet-preview" aria-label="可打印预览">
      <div class="preview-heading">
        <div>
          <p class="eyebrow">打印预览</p>
          <h2>{{ sheetTitle || '作品选图册' }}</h2>
          <p v-if="projectLabel">{{ projectLabel }}</p>
        </div>
        <span>{{ selected.length }} 张 · 每页 {{ layoutSize }} 张</span>
      </div>
      <p v-if="selected.length" class="preview-edit-hint">可拖动卡片或使用箭头调整顺序，直接编辑单图标题和备注。标题最多 80 字，备注最多 160 字；打印时文字会自动换行。</p>
      <p v-if="pendingUploads || loadingImages" class="sheet-notice preview-status" data-testid="contact-sheet-loading" role="status">{{ pendingUploads ? '正在读取本地图片，请稍候。' : '图片正在加载，完成后可打印。' }}</p>
      <p v-if="failedImages.length" class="sheet-error preview-status" data-testid="contact-sheet-image-error" role="alert">有 {{ failedImages.length }} 张图片加载失败，请移除后重新添加。</p>

      <div v-if="!selected.length" class="empty-sheet">
        <span aria-hidden="true">✦</span>
        <strong>先选择要给客户看的作品</strong>
        <p>编号会按排列顺序连续生成，并自动分到后续页面。</p>
      </div>

      <article v-for="(page, pageIndex) in pages" :key="`page-${pageIndex}`" class="sheet-page" :class="[`layout-${layoutSize}`, `fit-${imageFit}`]" :data-testid="`sheet-page-${pageIndex + 1}`" :data-page="pageIndex + 1">
        <header class="print-page-heading">
          <div>
            <p class="print-page-eyebrow">作品选图册</p>
            <h1>{{ sheetTitle || '作品选图册' }}</h1>
            <p v-if="projectLabel" class="print-project">{{ projectLabel }}</p>
          </div>
          <div class="print-page-meta">
            <strong v-if="creatorCredit">{{ creatorCredit }}</strong>
            <span>第 {{ pageIndex + 1 }} / {{ pages.length }} 页</span>
          </div>
        </header>
        <div class="sheet-grid">
          <article
            v-for="item in page"
            :key="item.id"
            class="sheet-item"
            data-testid="sheet-item"
            draggable="true"
            @dragstart="onDragStart($event, item.id)"
            @dragover.prevent
            @drop="onDrop($event, item.id)"
          >
            <div class="item-art">
              <img v-if="item.imageSrc" :key="`${projectId}:${item.imageSrc}`" :src="item.imageSrc" :alt="item.title" :style="{ objectFit: imageFit }" @load="imageStates.set(item.imageSrc, 'ready')" @error="imageStates.set(item.imageSrc, 'error')"/>
              <WorkArt v-else :palette="item.palette" :work-id="item.workId" :preserve-aspect-ratio="imageFit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'" />
              <span class="item-number" data-testid="sheet-item-number">{{ String(item.number).padStart(2, '0') }}</span>
            </div>
            <div class="item-details">
              <div class="item-title-row">
                <label class="item-title-label">
                  <span class="visually-hidden">作品标题</span>
                  <input :value="item.title" data-testid="sheet-item-title" type="text" maxlength="80" aria-label="作品标题" @input="updateItem(item.id, 'title', $event.target.value)"/>
                </label>
                <div class="item-order-controls" aria-label="调整排列顺序">
                  <button type="button" :disabled="selected.findIndex((entry) => entry.id === item.id) === 0" :aria-label="`将 ${item.title} 上移`" @click="moveItem(selected.findIndex((entry) => entry.id === item.id), -1)">↑</button>
                  <button type="button" :disabled="selected.findIndex((entry) => entry.id === item.id) === selected.length - 1" :aria-label="`将 ${item.title} 下移`" @click="moveItem(selected.findIndex((entry) => entry.id === item.id), 1)">↓</button>
                  <button type="button" class="remove-item" :aria-label="`移除 ${item.title}`" @click="removeItem(item.id)">×</button>
                </div>
              </div>
              <textarea :value="item.note" data-testid="sheet-item-note" aria-label="作品备注" rows="2" maxlength="160" placeholder="添加给客户看的备注（可选）" @input="updateItem(item.id, 'note', $event.target.value)" ></textarea>
              <div class="item-print-copy">
                <strong class="item-print-title">{{ item.title || '未命名作品' }}</strong>
                <p v-if="item.note" class="item-print-note">{{ item.note }}</p>
              </div>
            </div>
          </article>
        </div>
        <footer class="print-page-footer">
          <span>{{ creatorCredit || '请告诉创作者你想选择的编号' }}</span>
          <span>{{ pageIndex + 1 }} / {{ pages.length }}</span>
        </footer>
      </article>
    </section>
  </main>
</template>

<style scoped>
.contact-sheet-page { padding: 1.4rem 1rem 4rem; color: #30282d; }
.contact-sheet-toolbar, .contact-sheet-editor, .contact-sheet-preview { width: min(100%, 1100px); margin-inline: auto; }
.contact-sheet-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1rem; }
.contact-sheet-back { color: var(--c-primary-deep); font-weight: 800; }
.contact-sheet-actions { display: flex; align-items: center; gap: 1rem; }
.selected-count { color: #76646d; font-size: .9rem; font-weight: 800; }
.print-button, .upload-button { display: inline-flex; justify-content: center; align-items: center; border: 0; border-radius: 999px; padding: .75rem 1.15rem; color: #fff; background: var(--c-primary); font: inherit; font-weight: 900; cursor: pointer; }
.print-button:disabled { opacity: .48; cursor: not-allowed; }
.contact-sheet-editor { box-sizing: border-box; padding: clamp(1.25rem, 4vw, 2.5rem); border: 1px solid #eedde5; border-radius: 24px; background: #fffdfd; box-shadow: 0 14px 40px #59334712; }
.editor-heading { margin-bottom: 1.5rem; }
.eyebrow { margin: 0 0 .35rem; color: #a33d68; font-size: .75rem; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; }
.editor-heading h1, .preview-heading h2 { margin: 0; font-family: var(--font-heading-cn); }
.editor-heading h1 { font-size: clamp(1.7rem, 4vw, 2.3rem); }
.project-context { margin: .4rem 0 0; color: #776872; }
.sheet-settings { display: grid; grid-template-columns: minmax(14rem, 2fr) repeat(3, minmax(9rem, 1fr)); gap: .8rem; margin-bottom: 2rem; }
.sheet-setting { display: grid; align-content: start; gap: .4rem; min-width: 0; color: #725e68; font-size: .78rem; font-weight: 850; }
.sheet-setting input, .sheet-setting select { box-sizing: border-box; width: 100%; min-height: 2.75rem; padding: .55rem .7rem; border: 1px solid #e6d5dc; border-radius: 10px; color: #342a30; background: #fff; font: inherit; font-size: .92rem; }
.source-heading { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: .8rem; }
.source-heading h2 { margin: 0; font-size: 1.1rem; }
.source-heading p { margin: .25rem 0 0; color: #85747d; font-size: .82rem; line-height: 1.5; }
.upload-button { position: relative; flex: 0 0 auto; padding: .6rem 1rem; color: #7f3656; background: #fff0f5; font-size: .85rem; }
.upload-button input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
.source-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: .6rem; max-height: 310px; overflow: auto; padding: .2rem .2rem .5rem; }
.source-option { display: flex; align-items: center; gap: .6rem; min-width: 0; padding: .5rem; border: 1px solid #eee2e7; border-radius: 13px; background: #fff; cursor: pointer; }
.source-option.is-selected { border-color: #d77b9c; background: #fff6f9; box-shadow: inset 0 0 0 1px #d77b9c; }
.source-option input { flex: 0 0 auto; accent-color: #bb5078; }
.source-thumb { display: block; flex: 0 0 54px; width: 54px; height: 44px; overflow: hidden; border-radius: 8px; background: #f6eff3; }
.source-thumb img, .source-thumb :deep(svg) { display: block; width: 100%; height: 100%; object-fit: cover; }
.source-copy { display: grid; gap: .15rem; min-width: 0; }
.source-copy strong { overflow: hidden; color: #3f343b; font-size: .8rem; text-overflow: ellipsis; white-space: nowrap; }
.source-copy small { color: #998892; font-size: .68rem; }
.sheet-notice { margin: .8rem 0 0; color: #4a7953; font-size: .85rem; }
.sheet-error { margin: .8rem 0 0; color: #a33d68; font-size: .85rem; }
.preview-status { margin: 0 0 .9rem; }
.contact-sheet-preview { margin-top: 2rem; }
.preview-heading { display: flex; justify-content: space-between; align-items: end; gap: 1rem; margin: 0 0 .9rem; }
.preview-heading h2 { font-size: 1.6rem; }
.preview-heading p:not(.eyebrow) { margin: .2rem 0 0; color: #776872; }
.preview-heading > span { color: #8b7881; font-size: .8rem; font-weight: 800; }
.preview-edit-hint { margin: 0 0 .9rem; color: #85747d; font-size: .78rem; }
.empty-sheet { display: grid; justify-items: center; gap: .45rem; padding: 3.5rem 1.5rem; border: 1px dashed #d9c3cd; border-radius: 18px; background: #fffafb; text-align: center; }
.empty-sheet > span { color: #d17698; font-size: 1.8rem; }
.empty-sheet strong { color: #5d4853; }
.empty-sheet p { margin: 0; color: #8b7881; font-size: .88rem; }
.sheet-page { box-sizing: border-box; display: flex; flex-direction: column; width: min(100%, 210mm); min-height: 0; aspect-ratio: 210 / 297; margin: 0 auto 1.5rem; padding: 1.15rem; border: 1px solid #eadfe4; border-radius: 12px; background: #fff; box-shadow: 0 10px 28px #4c23350c; }
.print-page-heading { display: flex; justify-content: space-between; align-items: start; gap: 1rem; padding-bottom: .7rem; border-bottom: 1px solid #ead5de; }
.print-page-eyebrow { margin: 0 0 .2rem; color: #a33d68; font-size: .6rem; font-weight: 900; letter-spacing: .14em; }
.print-page-heading h1 { margin: 0; color: #30272c; font-size: 1.2rem; }
.print-project { margin: .15rem 0 0; color: #76646d; font-size: .7rem; }
.print-page-meta { display: grid; gap: .3rem; justify-items: end; color: #776872; font-size: .68rem; text-align: right; }
.print-page-meta strong { color: #40343a; font-size: .75rem; }
.sheet-grid { display: grid; flex: 1 1 auto; min-height: 0; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: .7rem; padding-top: .7rem; }
.layout-9 .sheet-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: repeat(3, minmax(0, 1fr)); gap: .55rem; }
.sheet-item { box-sizing: border-box; display: flex; flex-direction: column; min-width: 0; overflow: hidden; border: 1px solid #e8dce1; border-radius: 9px; background: #fff; }
.item-art { position: relative; display: grid; flex: 1 1 auto; place-items: center; width: 100%; min-height: 0; height: auto; overflow: hidden; background: #f9f4f6; }
.layout-9 .item-art { height: auto; }
.item-art > img, .item-art > :deep(svg) { display: block; width: 100%; height: 100%; }
.item-art > :deep(svg) { object-fit: contain; }
.item-number { position: absolute; top: .45rem; left: .45rem; display: grid; place-items: center; width: 1.8rem; height: 1.8rem; border: 1px solid #fff; border-radius: 50%; color: #fff; background: #392b31dc; font-size: .72rem; font-weight: 950; box-shadow: 0 1px 4px #25151f45; }
.item-details { display: grid; gap: .35rem; padding: .5rem .55rem .55rem; }
.item-title-row { display: flex; align-items: center; justify-content: space-between; gap: .4rem; }
.item-title-label { min-width: 0; flex: 1 1 auto; }
.item-title-label input { box-sizing: border-box; width: 100%; min-width: 0; padding: .2rem .25rem; border: 0; border-bottom: 1px solid transparent; border-radius: 3px; color: #352a30; background: transparent; font: inherit; font-size: .78rem; font-weight: 850; }
.item-title-label input:focus { border-bottom-color: #ca7794; outline: 0; }
.item-order-controls { display: flex; flex: 0 0 auto; gap: .12rem; }
.item-order-controls button { display: grid; place-items: center; width: 1.45rem; height: 1.45rem; padding: 0; border: 0; border-radius: 5px; color: #795665; background: #fff1f5; font: inherit; font-size: .76rem; font-weight: 900; cursor: pointer; }
.item-order-controls button:disabled { opacity: .35; cursor: default; }
.item-order-controls .remove-item { color: #9d526d; background: transparent; font-size: 1rem; }
.item-details textarea { box-sizing: border-box; width: 100%; min-height: 2.2rem; resize: vertical; padding: .25rem .35rem; border: 1px solid #eee4e8; border-radius: 5px; color: #66565e; background: #fffdfd; font: inherit; font-size: .67rem; line-height: 1.35; }
.item-print-copy { display: none; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
.print-page-footer { display: flex; justify-content: space-between; gap: 1rem; padding-top: .55rem; color: #86747e; font-size: .6rem; }

@page { size: A4 portrait; margin: 10mm; }
@media print {
  :global(html), :global(body), :global(#app), :global(.app-shell), :global(.page-main) { min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; color: #222 !important; }
  :global(.nav-wrap), :global(.footer), :global(.skip-link), :global(.sakura-fall), :global(.cursor-sparkles), :global(.contact-sheet-toolbar), :global(.contact-sheet-editor), :global(.preview-heading), :global(.preview-edit-hint), :global(.empty-sheet) { display: none !important; }
  :global(.page-main) { display: block !important; }
  .contact-sheet-page { padding: 0 !important; }
  .contact-sheet-preview { width: auto; margin: 0; }
  .preview-status { display: none; }
  .sheet-page { display: flex; flex-direction: column; width: 100%; height: 277mm; min-height: 0; margin: 0; padding: 0; overflow: hidden; border: 0; border-radius: 0; box-shadow: none; break-after: page; page-break-after: always; }
  .sheet-page:last-of-type { break-after: auto; page-break-after: auto; }
  .print-page-heading { flex: 0 0 auto; padding-bottom: 4mm; }
  .print-page-heading > div:first-child, .print-page-meta { min-width: 0; }
  .print-page-heading h1 { font-size: 18pt; }
  .print-page-heading h1, .print-project, .print-page-meta strong, .print-page-footer span { overflow-wrap: anywhere; }
  .print-page-eyebrow { font-size: 8pt; }
  .print-project { font-size: 9pt; }
  .print-page-meta { font-size: 8pt; }
  .print-page-meta strong { font-size: 9pt; }
  .sheet-grid { flex: 1 1 auto; min-height: 0; grid-auto-rows: minmax(0, 1fr); gap: 4mm; padding-top: 4mm; }
  .layout-9 .sheet-grid { gap: 3mm; }
  .sheet-item { min-height: 0; border-color: #ddd; border-radius: 2mm; break-inside: avoid; page-break-inside: avoid; }
  .item-art { flex: 1 1 auto; height: auto; min-height: 0; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .layout-9 .item-art { height: auto; }
  .item-details { flex: 0 0 auto; gap: 1mm; padding: 1.5mm 2mm 2mm; }
  .item-title-row, .item-details textarea { display: none; }
  .item-print-copy { display: grid; gap: 1mm; }
  .item-print-title, .item-print-note { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .item-print-title { color: #222; font-size: 9pt; line-height: 1.3; }
  .item-print-note { color: #444; font-size: 7.5pt; line-height: 1.35; }
  .item-number { top: 2mm; left: 2mm; width: 8mm; height: 8mm; font-size: 9pt; }
  .print-page-footer { flex: 0 0 auto; padding-top: 3mm; font-size: 8pt; }
  .print-page-footer span { min-width: 0; }
  .contact-sheet-preview .sheet-page { display: flex !important; }
}

@media (max-width: 800px) {
  .sheet-settings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sheet-title-setting { grid-column: span 2; }
}
@media (max-width: 560px) {
  .contact-sheet-page { padding-inline: .65rem; }
  .contact-sheet-toolbar { align-items: flex-start; }
  .contact-sheet-actions { gap: .5rem; }
  .selected-count { display: none; }
  .print-button { padding: .65rem .8rem; font-size: .8rem; }
  .source-heading { align-items: flex-start; flex-direction: column; }
  .source-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sheet-page { padding: .7rem; }
  .item-order-controls button { width: 1.25rem; height: 1.25rem; }
}
</style>
