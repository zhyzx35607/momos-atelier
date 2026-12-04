<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../../i18n.js'
import { briefs } from '../commission-builder/store.js'
import {
  addRequest,
  createBoard,
  exportBundle,
  exportReviewSheet,
  importBundle,
  loadBoard,
  saveBoard,
  updateRequest,
} from './board.js'

const board = ref(createBoard())
const imageInput = ref(null)
const bundleInput = ref(null)
const imageElement = ref(null)
const stage = ref(null)
const notice = ref('')
const selectedId = ref('')
const zoom = ref(1)
const stageSize = ref({ width: 0, height: 0 })
let resizeObserver

const requests = computed(() => board.value.requests || [])
const openCount = computed(() => requests.value.filter((request) => request.status === 'open').length)
const addressedCount = computed(() => requests.value.length - openCount.value)
const selectedRequest = computed(() => requests.value.find((request) => request.id === selectedId.value))
const fitSize = computed(() => {
  const image = imageElement.value
  const { width, height } = stageSize.value
  if (!image?.naturalWidth || !width || !height) return { width: 0, height: 0 }
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  return { width: image.naturalWidth * scale, height: image.naturalHeight * scale }
})
const frameStyle = computed(() => ({
  width: `${fitSize.value.width}px`,
  height: `${fitSize.value.height}px`,
  transform: `translate(-50%, -50%) scale(${zoom.value})`,
}))

function commit(next) {
  board.value = next
  try {
    saveBoard(next)
    notice.value = ''
  } catch {
    notice.value = tr('无法保存到此浏览器。请导出审阅包以保留更大的图片。', 'This board could not be saved in this browser. Export a review bundle to keep the image.', 'このブラウザーに保存できません。大きな画像はレビュー用バンドルを書き出してください。')
  }
}

function linkBrief(event) {
  commit({ ...board.value, briefId: event.target.value })
}

function syncStageSize() {
  const rect = stage.value?.getBoundingClientRect()
  if (rect) stageSize.value = { width: rect.width, height: rect.height }
}

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('Could not read image'))
    reader.readAsDataURL(blob)
  })
}

async function useImage(file) {
  if (!file?.type.startsWith('image/')) {
    notice.value = tr('请选择图片文件。', 'Choose an image file.', '画像ファイルを選んでください。')
    return
  }
  try {
    const dataUrl = await readAsDataUrl(file)
    commit({ ...board.value, image: { name: file.name, type: file.type, dataUrl } })
    selectedId.value = ''
    zoom.value = 1
    requestAnimationFrame(syncStageSize)
  } catch {
    notice.value = tr('无法读取这张图片。', 'This image could not be read.', 'この画像を読み込めませんでした。')
  }
}

function onImageSelected(event) {
  useImage(event.target.files?.[0])
  event.target.value = ''
}

async function loadExample() {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}artwork-review-example.svg`)
    if (!response.ok) throw new Error('Example illustration is unavailable')
    const blob = await response.blob()
    const dataUrl = await readAsDataUrl(blob)
    commit({ ...board.value, image: { name: 'cloud-garden-study.svg', type: 'image/svg+xml', dataUrl } })
    selectedId.value = ''
    zoom.value = 1
    requestAnimationFrame(syncStageSize)
  } catch {
    notice.value = tr('无法加载示例插画。', 'The example illustration could not be loaded.', 'サンプルイラストを読み込めませんでした。')
  }
}

function placePin(event) {
  if (!board.value.image?.dataUrl) return
  const rect = event.currentTarget.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
  const next = addRequest(board.value, x, y)
  const added = next.requests[next.requests.length - 1]
  selectedId.value = added.id
  commit(next)
}

function editNote(request, event) {
  commit(updateRequest(board.value, request.id, { note: event.target.value }))
}

function toggleAddressed(request) {
  const status = request.status === 'addressed' ? 'open' : 'addressed'
  commit(updateRequest(board.value, request.id, { status }))
}

function removeRequest(request) {
  const next = { ...board.value, requests: requests.value.filter((item) => item.id !== request.id) }
  if (selectedId.value === request.id) selectedId.value = ''
  commit(next)
}

function download(name, content, type) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadBundle() {
  if (!board.value.image?.dataUrl) return
  download('artwork-review.json', exportBundle(board.value), 'application/json')
}

function downloadSheet() {
  if (!board.value.image?.dataUrl) return
  download('artwork-review-sheet.html', exportReviewSheet(board.value), 'text/html')
}

function printSheet() {
  window.print()
}

async function onBundleSelected(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const text = await file.text()
    const next = importBundle(text)
    selectedId.value = ''
    zoom.value = 1
    commit(next)
    requestAnimationFrame(syncStageSize)
    notice.value = tr('审阅包已导入。', 'Review bundle imported.', 'レビュー用バンドルを読み込みました。')
  } catch (error) {
    notice.value = error.message || tr('无法导入这个审阅包。', 'This review bundle could not be imported.', 'このレビュー用バンドルを読み込めませんでした。')
  }
}

onMounted(() => {
  try { board.value = loadBoard() } catch { board.value = createBoard() }
  if (requests.value.length) selectedId.value = requests.value[0].id
  syncStageSize()
  if (typeof ResizeObserver !== 'undefined' && stage.value) {
    resizeObserver = new ResizeObserver(syncStageSize)
    resizeObserver.observe(stage.value)
  } else window.addEventListener('resize', syncStageSize)
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  window.removeEventListener('resize', syncStageSize)
})
</script>

<template>
  <div class="container artwork-review">
    <header class="section-head review-heading">
      <span class="jp">{{ tr('作品反馈', 'ARTWORK FEEDBACK', '作品フィードバック') }}</span>
      <h1>{{ tr('插画审阅板', 'Artwork Review', '作品レビュー') }}</h1>
      <svg class="squiggle" viewBox="0 0 120 12" aria-hidden="true"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      <p>{{ tr('上传一张进行中的作品，在需要修改的位置留下编号和说明。', 'Upload a work in progress and leave numbered notes on the exact areas to revise.', '制作中の作品をアップロードし、修正箇所に番号付きのメモを残します。') }}</p>
    </header>

    <section class="review-toolbar clay-card" :aria-label="tr('审阅板工具', 'Review board tools', 'レビューボードのツール')">
      <label class="file-control">
        <span>{{ tr('上传作品', 'Upload artwork', '作品をアップロード') }}</span>
        <input ref="imageInput" data-testid="artwork-upload-input" type="file" accept="image/*" @change="onImageSelected" />
      </label>
      <RouterLink class="tool-button create-preview-link" data-testid="create-preview" to="/artwork-export">{{ tr('创建水印预览', 'Create preview', 'プレビューを作成') }}</RouterLink>
      <button type="button" class="tool-button" data-testid="load-example" @click="loadExample">{{ tr('加载示例', 'Load example', 'サンプルを読み込む') }}</button>
      <label class="brief-link-control">
        <span>{{ tr('关联委托', 'Link to brief', '依頼にリンク') }}</span>
        <select data-testid="review-brief-link" :value="board.briefId" @change="linkBrief">
          <option value="">{{ tr('未关联', 'No brief', '未設定') }}</option>
          <option v-for="brief in briefs" :key="brief.id" :value="brief.id">{{ brief.clientName }} · {{ brief.id.slice(-8) }}</option>
        </select>
      </label>
      <label class="zoom-control" :aria-label="tr('缩放', 'Zoom', 'ズーム')">
        <span>{{ tr('缩放', 'Zoom', 'ズーム') }}</span>
        <input v-model.number="zoom" data-testid="artwork-zoom" type="range" min="1" max="3" step="0.1" :disabled="!board.image?.dataUrl" />
        <output>{{ zoom.toFixed(1) }}×</output>
      </label>
      <button type="button" class="tool-button" data-testid="export-bundle" :disabled="!board.image?.dataUrl" @click="downloadBundle">{{ tr('导出审阅包', 'Export review bundle', 'レビュー用バンドルを書き出す') }}</button>
      <label class="file-control secondary-file">
        <span>{{ tr('导入审阅包', 'Import review bundle', 'レビュー用バンドルを読み込む') }}</span>
        <input ref="bundleInput" data-testid="import-bundle-input" type="file" accept="application/json,.json" @change="onBundleSelected" />
      </label>
      <button type="button" class="tool-button" data-testid="export-sheet" :disabled="!board.image?.dataUrl" @click="downloadSheet">{{ tr('导出打印审阅单', 'Export printable review sheet', '印刷用レビューシートを書き出す') }}</button>
      <button type="button" class="tool-button print-button" :disabled="!board.image?.dataUrl" @click="printSheet">{{ tr('打印', 'Print', '印刷') }}</button>
    </section>

    <p v-if="notice" class="review-notice" role="status">{{ notice }}</p>
    <p class="sharing-note">{{ tr('审阅包和打印审阅单由你自行分享。本工具只保存在此浏览器，不会创建托管的公开链接。', 'Share the review bundle or printable sheet manually. This board stays in this browser and does not create a hosted public link.', 'レビュー用バンドルや印刷用シートはご自身で共有してください。このボードはこのブラウザーに保存され、公開リンクは作成されません。') }}</p>

    <div class="review-layout">
      <section class="viewer-panel clay-card" :aria-label="tr('作品画面', 'Artwork viewer', '作品ビューアー')">
        <div ref="stage" class="artwork-stage" :class="{ empty: !board.image?.dataUrl }">
          <template v-if="board.image?.dataUrl">
            <div class="image-layer" :style="frameStyle">
              <img
                ref="imageElement"
                :src="board.image.dataUrl"
                :alt="board.image.name || tr('待审阅的作品', 'Artwork under review', 'レビュー中の作品')"
                data-testid="artwork-image"
                draggable="false"
                @load="syncStageSize"
                @click="placePin"
              />
              <button
                v-for="(request, index) in requests"
                :key="request.id"
                type="button"
                class="artwork-pin"
                data-testid="artwork-pin"
                :class="[{ selected: selectedId === request.id, addressed: request.status === 'addressed' }]"
                :style="{ left: `${request.x * 100}%`, top: `${request.y * 100}%` }"
                :aria-label="tr('反馈点', 'Request', 'リクエスト') + ' ' + (index + 1)"
                :aria-pressed="selectedId === request.id"
                @click.stop="selectedId = request.id"
              >
                {{ index + 1 }}
              </button>
            </div>
            <p class="stage-hint" data-testid="add-pin-hint">{{ tr('点击作品，添加一个反馈编号', 'Click the artwork to add a numbered request', '作品をクリックして番号付きリクエストを追加') }}</p>
          </template>
          <div v-else class="empty-prompt">
            <span class="empty-icon" aria-hidden="true">✿</span>
            <h2>{{ tr('先放入一张作品', 'Start with an artwork image', 'まず作品を追加') }}</h2>
            <p>{{ tr('选择本机图片，或加载原创示例插画开始审阅。', 'Choose an image from this device or load the original example illustration to start a review.', 'この端末から画像を選ぶか、オリジナルのサンプルイラストを読み込んでレビューを始めましょう。') }}</p>
            <button type="button" class="btn-pill" @click="loadExample">{{ tr('加载示例插画', 'Load example illustration', 'サンプルイラストを読み込む') }}</button>
          </div>
        </div>
        <div v-if="board.image?.dataUrl" class="image-caption">
          <span>{{ board.image.name }}</span>
          <span>{{ tr('开放', 'Open', '未対応') }} {{ openCount }} · {{ tr('已处理', 'Addressed', '対応済み') }} {{ addressedCount }}</span>
        </div>
      </section>

      <section class="requests-panel clay-card" aria-labelledby="requests-title">
        <div class="requests-heading">
          <div>
            <span class="eyebrow">{{ tr('审阅清单', 'REVIEW NOTES', 'レビュー一覧') }}</span>
            <h2 id="requests-title">{{ tr('修改请求', 'Revision requests', '修正リクエスト') }}</h2>
          </div>
          <span class="request-total">{{ requests.length }}</span>
        </div>
        <p v-if="!requests.length" class="empty-requests">{{ tr('点击作品上的任意位置添加反馈。每个编号会固定在对应区域。', 'Click anywhere on the artwork to add feedback. Each pin stays attached to its spot.', '作品をクリックしてフィードバックを追加します。番号はその場所に固定されます。') }}</p>
        <ol v-else class="request-list">
          <li v-for="(request, index) in requests" :key="request.id" class="request-card" :class="{ selected: selectedId === request.id, resolved: request.status === 'addressed' }">
            <button type="button" class="request-select" :aria-label="tr('选择反馈点', 'Select pin', 'ピンを選択') + ' ' + (index + 1)" @click="selectedId = request.id">
              <span class="request-number">{{ index + 1 }}</span>
              <span class="request-coordinate">{{ Math.round(request.x * 100) }}%, {{ Math.round(request.y * 100) }}%</span>
              <span class="request-status" data-testid="request-status">{{ request.status === 'addressed' ? tr('已处理', 'Addressed', '対応済み') : tr('待处理', 'Open', '未対応') }}</span>
            </button>
            <label class="note-label">
              <span>{{ tr('修改说明', 'Revision note', '修正メモ') }}</span>
              <textarea
                :value="request.note"
                data-testid="request-note"
                rows="3"
                maxlength="1000"
                :aria-label="tr('修改请求', 'Revision request', '修正リクエスト') + ' ' + (index + 1)"
                :placeholder="tr('描述这里需要怎样调整…', 'Describe what should change here…', 'ここをどのように修正するか説明…')"
                @input="editNote(request, $event)"
              ></textarea>
            </label>
            <div class="request-actions">
              <button
                type="button"
                class="status-toggle"
                data-testid="mark-addressed"
                :aria-pressed="request.status === 'addressed'"
                @click="toggleAddressed(request)"
              >
                {{ request.status === 'addressed' ? tr('重新打开', 'Reopen request', '再度開く') : tr('标记为已处理', 'Mark addressed', '対応済みにする') }}
              </button>
              <button type="button" class="remove-request" :aria-label="tr('删除请求', 'Delete request', 'リクエストを削除') + ' ' + (index + 1)" @click="removeRequest(request)">{{ tr('删除', 'Remove', '削除') }}</button>
            </div>
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>

<style scoped>
.artwork-review { padding: 46px 0 76px; }
.review-heading { margin-bottom: 26px; }
.review-heading h1 { font-size: clamp(2rem, 5vw, 3.1rem); }
.review-heading p { max-width: 680px; margin: 10px auto 0; }
.review-toolbar { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; padding: 13px; margin-bottom: 13px; }
.file-control, .tool-button { display: inline-flex; align-items: center; justify-content: center; min-height: 42px; gap: 7px; border-radius: 999px; padding: 8px 14px; color: var(--c-text); background: var(--c-bg-soft); font: inherit; font-size: .88rem; font-weight: 800; cursor: pointer; transition: background .2s ease, transform .2s ease; }
.create-preview-link { text-decoration: none; }
.file-control:focus-within { outline: 3px solid var(--c-primary); outline-offset: 3px; }
.file-control:hover, .tool-button:not(:disabled):hover { background: var(--c-primary-soft); transform: translateY(-1px); }
.file-control input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.brief-link-control { display: inline-flex; align-items: center; gap: 7px; min-height: 42px; padding: 0 8px; color: var(--c-text); font-size: .84rem; font-weight: 800; }
.brief-link-control select { max-width: 220px; min-height: 36px; padding: 5px 9px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg); color: var(--c-text); font: inherit; }
.tool-button:disabled { opacity: .45; cursor: not-allowed; }
.zoom-control { display: flex; align-items: center; gap: 8px; padding: 0 8px; font-size: .86rem; font-weight: 800; }
.zoom-control input { width: 90px; accent-color: var(--c-primary-deep); }
.zoom-control output { min-width: 34px; color: var(--c-muted); font-variant-numeric: tabular-nums; }
.sharing-note { padding: 0 4px; margin-bottom: 16px; color: var(--c-muted); font-size: .9rem; }
.review-notice { margin: 12px 4px; padding: 10px 14px; border-radius: 14px; background: var(--c-primary-soft); }
.review-layout { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, .85fr); gap: 20px; align-items: start; }
.viewer-panel, .requests-panel { padding: 16px; min-width: 0; }
.artwork-stage { position: relative; width: 100%; height: min(68vh, 680px); min-height: 360px; overflow: hidden; border-radius: 18px; background-color: var(--c-bg-soft); background-image: linear-gradient(45deg, color-mix(in srgb, var(--c-muted) 10%, transparent) 25%, transparent 25%, transparent 75%, color-mix(in srgb, var(--c-muted) 10%, transparent) 75%), linear-gradient(45deg, color-mix(in srgb, var(--c-muted) 10%, transparent) 25%, transparent 25%, transparent 75%, color-mix(in srgb, var(--c-muted) 10%, transparent) 75%); background-position: 0 0, 9px 9px; background-size: 18px 18px; }
.image-layer { position: absolute; top: 50%; left: 50%; transform-origin: center; transition: transform .14s ease; }
.image-layer img { display: block; width: 100%; height: 100%; object-fit: contain; cursor: crosshair; user-select: none; }
.artwork-pin { position: absolute; z-index: 1; display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 3px solid #fff; border-radius: 50%; background: var(--c-primary-deep); color: #fff; font-size: .86rem; font-weight: 900; line-height: 1; box-shadow: 0 3px 12px #342c4d66; transform: translate(-50%, -50%); cursor: pointer; }
.artwork-pin.selected { outline: 3px solid var(--c-secondary); outline-offset: 2px; }
.artwork-pin.addressed { background: #489b73; }
.stage-hint { position: absolute; right: 10px; bottom: 9px; padding: 4px 9px; border-radius: 999px; color: var(--c-text); background: color-mix(in srgb, var(--c-card) 90%, transparent); font-size: .78rem; pointer-events: none; }
.image-caption { display: flex; justify-content: space-between; gap: 10px; margin: 10px 3px 0; color: var(--c-muted); font-size: .84rem; }
.image-caption span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.empty-prompt { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 28px; text-align: center; }
.empty-prompt p { max-width: 430px; color: var(--c-muted); }
.empty-icon { color: var(--c-primary); font-size: 2.7rem; }
.empty-prompt .btn-pill { margin-top: 6px; }
.requests-heading { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 3px 13px; border-bottom: 1px solid var(--c-line); }
.eyebrow { color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; letter-spacing: .15em; }
.requests-heading h2 { margin-top: 3px; font-size: 1.45rem; }
.request-total { display: grid; place-items: center; min-width: 38px; height: 38px; border-radius: 50%; background: var(--c-primary-soft); color: var(--c-primary-deep); font-weight: 900; }
.empty-requests { padding: 24px 8px; color: var(--c-muted); font-size: .93rem; }
.request-list { display: grid; gap: 11px; max-height: 680px; overflow: auto; padding: 12px 4px 4px 0; list-style: none; }
.request-card { padding: 11px; border-radius: 16px; background: var(--c-bg-soft); border: 2px solid transparent; }
.request-card.selected { border-color: var(--c-primary); }
.request-card.resolved { opacity: .78; }
.request-select { display: flex; align-items: center; gap: 9px; width: 100%; text-align: left; }
.request-number { display: grid; place-items: center; flex: 0 0 28px; height: 28px; border-radius: 50%; background: var(--c-primary); color: #fff; font-size: .85rem; font-weight: 900; }
.request-coordinate { color: var(--c-muted); font-size: .75rem; font-variant-numeric: tabular-nums; }
.request-status { margin-left: auto; padding: 3px 8px; border-radius: 999px; background: var(--c-card); color: var(--c-muted); font-size: .72rem; font-weight: 800; }
.resolved .request-status { color: #31805a; }
.note-label { display: grid; gap: 5px; margin: 9px 0; font-size: .78rem; font-weight: 800; }
.note-label textarea { width: 100%; resize: vertical; min-height: 72px; padding: 9px 10px; border: 1px solid var(--c-line); border-radius: 11px; color: var(--c-text); background: var(--c-card); font: inherit; font-size: .9rem; line-height: 1.5; }
.request-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.status-toggle, .remove-request { padding: 6px 10px; border-radius: 999px; background: var(--c-card); color: var(--c-primary-deep); font-size: .79rem; font-weight: 900; }
.status-toggle:hover { background: var(--c-mint); color: #255c40; }
.remove-request { color: var(--c-muted); }
.remove-request:hover { color: #b84b67; background: #ffe1e8; }
.print-button { margin-left: auto; }
@media (max-width: 850px) { .review-layout { grid-template-columns: 1fr; } .requests-panel { order: 2; } .request-list { max-height: none; } }
@media (max-width: 540px) { .artwork-review { padding-top: 30px; } .review-toolbar { gap: 7px; } .file-control, .tool-button { min-height: 38px; padding: 7px 10px; font-size: .78rem; } .zoom-control { flex: 1 1 100%; order: 4; } .zoom-control input { flex: 1; } .print-button { margin-left: 0; } .viewer-panel, .requests-panel { padding: 10px; } .artwork-stage { height: 54vh; min-height: 310px; } .image-caption { align-items: flex-start; flex-direction: column; gap: 2px; } }
@media print { :global(body) { background: #fff; color: #222; } :global(.nav-wrap), :global(.site-footer), :global(.app-shell > canvas), .review-heading, .review-toolbar, .sharing-note, .stage-hint, .request-actions { display: none !important; } .artwork-review { width: 100%; padding: 0; } .review-layout { grid-template-columns: 1.2fr .8fr; gap: 12px; } .viewer-panel, .requests-panel { box-shadow: none; border: 1px solid #ddd; break-inside: avoid; } .artwork-stage { height: 65vh; min-height: 0; } .request-list { max-height: none; } .note-label textarea { border: 0; padding: 0; resize: none; } }
</style>
