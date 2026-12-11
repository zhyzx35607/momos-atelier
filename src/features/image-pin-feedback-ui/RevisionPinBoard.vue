<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { tr } from '../../i18n.js'
import RevisionCompare from '../revision-compare/RevisionCompare.vue'
import {
  addArtworkVersion,
  addRevisionComment,
  addRevisionRequest,
  exportRevisionChecklist,
  getRevisionReview,
  openRevisionCount,
  saveRevisionReview,
  setRevisionStatus,
} from '../image-pin-feedback/store.js'

const props = defineProps({
  briefId: { type: String, required: true },
  author: { type: String, required: true },
  artistView: { type: Boolean, default: false },
  projectLabel: { type: String, default: '' },
})

const review = ref({ versions: [], requests: [] })
const selectedVersionId = ref('')
const compareOpen = ref(false)
const selectedRequestId = ref('')
const requestFilter = ref('open')
const pendingPosition = ref(null)
const commentText = ref('')
const notice = ref('')
const imageInput = ref(null)
const stage = ref(null)
const imageElement = ref(null)
const commentInput = ref(null)
const stageSize = ref({ width: 0, height: 0 })
let resizeObserver

const versions = computed(() => review.value.versions || [])
const selectedVersion = computed(() => versions.value.find((version) => version.id === selectedVersionId.value) || null)
const comparePair = computed(() => {
  const selectedIndex = versions.value.findIndex((version) => version.id === selectedVersionId.value)
  const afterIndex = Math.max(1, selectedIndex)
  return {
    beforeId: versions.value[afterIndex - 1]?.id || '',
    afterId: versions.value[afterIndex]?.id || '',
  }
})
const requests = computed(() => (review.value.requests || []).filter((request) => request.versionId === selectedVersionId.value))
const visibleRequests = computed(() => props.artistView
  ? requests.value.filter((request) => requestFilter.value === 'all' || request.status === requestFilter.value)
  : requests.value)
const selectedRequest = computed(() => visibleRequests.value.find((request) => request.id === selectedRequestId.value) || null)
const openCount = computed(() => openRevisionCount(review.value))
const fitSize = computed(() => {
  const image = imageElement.value
  const width = stageSize.value.width
  if (!image?.naturalWidth || !image.naturalHeight || !width) return { width: 0, height: 0 }
  const maxHeight = Math.min(window.innerHeight * 0.58, 560)
  const scale = Math.min(width / image.naturalWidth, maxHeight / image.naturalHeight)
  return { width: image.naturalWidth * scale, height: image.naturalHeight * scale }
})

function refresh() {
  review.value = getRevisionReview(props.briefId)
  if (!versions.value.some((version) => version.id === selectedVersionId.value)) {
    selectedVersionId.value = versions.value.at(-1)?.id || ''
  }
  if (!visibleRequests.value.some((request) => request.id === selectedRequestId.value)) {
    selectedRequestId.value = visibleRequests.value[0]?.id || ''
  }
}

function commit(next) {
  review.value = saveRevisionReview(props.briefId, next)
  notice.value = ''
  if (!versions.value.some((version) => version.id === selectedVersionId.value)) {
    selectedVersionId.value = versions.value.at(-1)?.id || ''
  }
  if (!visibleRequests.value.some((request) => request.id === selectedRequestId.value)) {
    selectedRequestId.value = visibleRequests.value[0]?.id || ''
  }
}

function syncStageSize() {
  if (!stage.value) return
  const style = window.getComputedStyle(stage.value)
  const horizontalPadding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
  stageSize.value = { width: Math.max(0, stage.value.clientWidth - horizontalPadding), height: stage.value.clientHeight }
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('Could not read image'))
    reader.readAsDataURL(file)
  })
}

async function uploadVersion(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) {
    notice.value = tr('请选择图片文件。', 'Choose an image file.', '画像ファイルを選んでください。')
    return
  }
  try {
    const dataUrl = await readImage(file)
    const next = addArtworkVersion(props.briefId, {
      label: `${tr('版本', 'Version', 'バージョン')} ${versions.value.length + 1}`,
      image: { name: file.name, type: file.type, dataUrl },
      createdAt: new Date().toISOString(),
    })
    commit(next)
    selectedVersionId.value = versions.value.at(-1)?.id || ''
    selectedRequestId.value = ''
    pendingPosition.value = null
    requestAnimationFrame(syncStageSize)
  } catch {
    notice.value = tr('无法保存这个作品版本。', 'This artwork version could not be saved in this browser.', 'この作品バージョンを保存できませんでした。')
  }
}

function chooseVersion(event) {
  selectedVersionId.value = event.target.value
  pendingPosition.value = null
  selectedRequestId.value = visibleRequests.value[0]?.id || ''
  requestAnimationFrame(syncStageSize)
}

async function toggleCompare() {
  compareOpen.value = !compareOpen.value
  if (!compareOpen.value) {
    await nextTick()
    stage.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

function placePin(event) {
  if (!selectedVersion.value || !imageElement.value) return
  const rect = imageElement.value.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  pendingPosition.value = {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
  }
  selectedRequestId.value = ''
  commentText.value = ''
  nextTick(() => commentInput.value?.focus())
}

function submitComment() {
  const text = commentText.value.trim()
  if (!text) return
  if (pendingPosition.value) {
    const next = addRevisionRequest(
      props.briefId,
      selectedVersionId.value,
      pendingPosition.value.x,
      pendingPosition.value.y,
      text,
      props.author,
    )
    commit(next)
    selectedRequestId.value = requests.value.at(-1)?.id || ''
    pendingPosition.value = null
  } else if (selectedRequest.value) {
    const next = addRevisionComment(props.briefId, selectedRequest.value.id, text, props.author)
    commit(next)
    selectedRequestId.value = requests.value.find((request) => request.id === selectedRequestId.value)?.id || ''
  }
  commentText.value = ''
}

function toggleStatus() {
  if (!selectedRequest.value || !props.artistView) return
  const nextStatus = selectedRequest.value.status === 'resolved' ? 'open' : 'resolved'
  commit(setRevisionStatus(props.briefId, selectedRequest.value.id, nextStatus))
}

function selectRequest(request) {
  selectedRequestId.value = request.id
  pendingPosition.value = null
}

async function jumpToRequest(request) {
  selectRequest(request)
  await nextTick()
  stage.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  document.getElementById(`revision-pin-button-${request.id}`)?.focus({ preventScroll: true })
}

function requestNumber(request) {
  return requests.value.findIndex((item) => item.id === request.id) + 1
}

function changeRequestFilter(filter) {
  requestFilter.value = filter
  if (!visibleRequests.value.some((request) => request.id === selectedRequestId.value)) {
    selectedRequestId.value = visibleRequests.value[0]?.id || ''
  }
}

function moveSelection(event, request) {
  if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key) || !visibleRequests.value.length) return
  event.preventDefault()
  const index = visibleRequests.value.findIndex((item) => item.id === request.id)
  const direction = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1
  const nextRequest = visibleRequests.value[(index + direction + visibleRequests.value.length) % visibleRequests.value.length]
  const isPin = event.currentTarget.dataset.testid === 'revision-pin'
  selectedRequestId.value = nextRequest.id
  const targetId = isPin ? `revision-pin-button-${nextRequest.id}` : `revision-request-${nextRequest.id}`
  nextTick(() => document.getElementById(targetId)?.focus())
}

function printChecklist() {
  const html = exportRevisionChecklist(review.value, props.projectLabel || props.author)
  const printWindow = window.open('', '_blank')
  if (!printWindow) {
    notice.value = tr('请允许打开打印清单，或使用浏览器打印功能。', 'Allow the printable checklist to open, or use your browser’s print command.', '印刷用チェックリストを開くか、ブラウザーの印刷機能をご利用ください。')
    return
  }
  printWindow.document.write(html)
  printWindow.document.close()
  printWindow.addEventListener('load', () => printWindow.print(), { once: true })
}

watch(() => props.briefId, () => {
  compareOpen.value = false
  refresh()
})
watch(selectedVersionId, () => requestAnimationFrame(syncStageSize))

onMounted(() => {
  refresh()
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
  <section class="revision-pin-board" data-testid="revision-pin-board" :aria-label="tr('作品修改审阅', 'Artwork revision review', '作品修正レビュー')">
    <header class="revision-heading">
      <div>
        <h3>{{ tr('作品修改请求', 'Artwork revisions', '作品修正リクエスト') }}</h3>
        <p class="revision-count" data-testid="revision-open-count" aria-live="polite">
          {{ openCount }} {{ tr('项待处理', 'open request(s)', '件の未対応リクエスト') }}
        </p>
      </div>
      <div class="revision-tools">
        <label v-if="versions.length" class="version-control">
          <span>{{ tr('作品版本', 'Artwork version', '作品バージョン') }}</span>
          <select data-testid="revision-version-select" :value="selectedVersionId" @change="chooseVersion">
            <option v-for="version in versions" :key="version.id" :value="version.id">{{ version.label }} · {{ version.image.name }}</option>
          </select>
        </label>
        <label v-if="artistView" class="revision-upload">
          <span>{{ versions.length ? tr('添加版本', 'Add version', 'バージョンを追加') : tr('上传作品', 'Upload artwork', '作品をアップロード') }}</span>
          <input ref="imageInput" data-testid="revision-version-upload" type="file" accept="image/*" @change="uploadVersion" />
        </label>
        <button v-if="versions.length" class="revision-action" data-testid="revision-print" type="button" @click="printChecklist">
          {{ tr('打印修改清单', 'Print revision checklist', '修正リストを印刷') }}
        </button>
        <button v-if="versions.length > 1" class="revision-action" data-testid="version-compare-open" type="button" :aria-expanded="compareOpen" @click="toggleCompare">
          {{ compareOpen ? '返回校稿' : '比较版本' }}
        </button>
      </div>
    </header>

    <p v-if="notice" class="revision-notice" role="status">{{ notice }}</p>
    <RevisionCompare
      v-if="compareOpen && versions.length > 1"
      :versions="versions"
      :requests="review.requests"
      :initial-before-id="comparePair.beforeId"
      :initial-after-id="comparePair.afterId"
    />
    <p v-if="!versions.length" class="revision-empty">
      {{ artistView ? tr('上传作品版本后，客户就可以在画面上留下修改请求。', 'Upload an artwork version so the client can leave feedback directly on it.', '作品をアップロードすると、クライアントが画面上に修正リクエストを残せます。') : tr('艺术家上传作品版本后，你可以直接在画面上标记修改位置。', 'The artist will add an artwork version here for your review.', 'アーティストが作品を追加すると、ここで確認できます。') }}
    </p>

    <template v-else-if="selectedVersion">
      <div class="revision-layout">
        <div class="revision-viewer">
          <div ref="stage" class="revision-artwork-stage pin-placement" data-testid="revision-artwork-stage">
            <div class="revision-image-frame" :style="{ width: `${fitSize.width}px`, height: `${fitSize.height}px` }">
              <img
                ref="imageElement"
                class="revision-artwork-image"
                data-testid="revision-artwork-image"
                :src="selectedVersion.image.dataUrl"
                :alt="selectedVersion.image.name || tr('作品版本', 'Artwork version', '作品バージョン')"
                draggable="false"
                @load="syncStageSize"
                @click="placePin"
              />
              <button
                v-for="request in visibleRequests"
                :id="`revision-pin-button-${request.id}`"
                :key="request.id"
                class="revision-pin"
                data-testid="revision-pin"
                type="button"
                :class="{ selected: selectedRequestId === request.id, resolved: request.status === 'resolved' }"
                :style="{ left: `${request.x * 100}%`, top: `${request.y * 100}%` }"
                :aria-label="`${tr('修改请求', 'Revision request', '修正リクエスト')} ${requestNumber(request)}, ${request.status === 'resolved' ? tr('已处理', 'Resolved', '解決済み') : tr('待处理', 'Open', '未対応')}: ${request.comments?.[0]?.text || tr('没有说明', 'No comment', 'コメントなし')}`"
                :aria-pressed="selectedRequestId === request.id"
                :tabindex="selectedRequestId === request.id ? 0 : -1"
                @click.stop="selectRequest(request)"
                @keydown="moveSelection($event, request)"
              >
                {{ requestNumber(request) }}
              </button>
              <button
                v-if="pendingPosition"
                class="revision-pin pending"
                type="button"
                tabindex="-1"
                :aria-label="tr('新的修改请求', 'New revision request', '新しい修正リクエスト')"
                :style="{ left: `${pendingPosition.x * 100}%`, top: `${pendingPosition.y * 100}%` }"
              >
                +
              </button>
            </div>
          </div>
          <p class="revision-caption">{{ selectedVersion.label }} · {{ selectedVersion.image.name }}</p>
        </div>

        <aside class="revision-requests" :aria-label="tr('这个版本的修改请求', 'Requests for this version', 'このバージョンの修正リクエスト')">
          <div class="revision-request-heading">
            <h4>{{ tr('修改请求', 'Requests', 'リクエスト') }} <span>{{ requests.length }}</span></h4>
            <div v-if="artistView" class="request-filter" role="group" :aria-label="tr('筛选意见', 'Filter requests', 'リクエストを絞り込む')">
              <button
                class="request-filter-button"
                :class="{ active: requestFilter === 'open' }"
                data-testid="revision-filter-open"
                type="button"
                :aria-pressed="requestFilter === 'open'"
                @click="changeRequestFilter('open')"
              >
                {{ tr('待处理', 'Open', '未対応') }}
              </button>
              <button
                class="request-filter-button"
                :class="{ active: requestFilter === 'resolved' }"
                data-testid="revision-filter-resolved"
                type="button"
                :aria-pressed="requestFilter === 'resolved'"
                @click="changeRequestFilter('resolved')"
              >
                {{ tr('已处理', 'Resolved', '解決済み') }}
              </button>
              <button
                class="request-filter-button"
                :class="{ active: requestFilter === 'all' }"
                data-testid="revision-filter-all"
                type="button"
                :aria-pressed="requestFilter === 'all'"
                @click="changeRequestFilter('all')"
              >
                {{ tr('全部', 'All', 'すべて') }}
              </button>
            </div>
          </div>
          <p v-if="!requests.length" class="revision-empty small">{{ tr('这个版本还没有修改请求。', 'No requests on this version yet.', 'このバージョンにはまだリクエストがありません。') }}</p>
          <p v-else-if="!visibleRequests.length" class="revision-empty small">{{ tr('当前筛选下没有意见。', 'No requests match this filter.', 'この条件に一致するリクエストはありません。') }}</p>
          <ol v-else class="revision-request-list">
            <li v-for="request in visibleRequests" :key="request.id">
              <button
                :id="`revision-request-${request.id}`"
                class="revision-list-item"
                data-testid="revision-list-item"
                type="button"
                :class="{ selected: selectedRequestId === request.id, resolved: request.status === 'resolved' }"
                :aria-current="selectedRequestId === request.id ? 'true' : undefined"
                :tabindex="selectedRequestId === request.id ? 0 : -1"
                @click="jumpToRequest(request)"
                @keydown="moveSelection($event, request)"
              >
                <span class="revision-list-number">{{ requestNumber(request) }}</span>
                <span class="revision-list-copy">
                  <strong>{{ request.comments?.[0]?.text || tr('没有说明', 'No comment', 'コメントなし') }}</strong>
                  <small>{{ request.comments?.[0]?.author || tr('未知作者', 'Unknown author', '不明な作成者') }} · {{ request.status === 'resolved' ? tr('已处理', 'Resolved', '解決済み') : tr('待处理', 'Open', '未対応') }}</small>
                </span>
              </button>
            </li>
          </ol>

          <div v-if="selectedRequest || pendingPosition" class="revision-thread" data-testid="revision-thread">
            <h4>{{ pendingPosition ? tr('新请求', 'New request', '新しいリクエスト') : tr('讨论', 'Thread', 'スレッド') }}</h4>
            <ol v-if="selectedRequest?.comments?.length" class="revision-comments">
              <li v-for="comment in selectedRequest.comments" :key="comment.id">
                <strong>{{ comment.author }}</strong>
                <p>{{ comment.text }}</p>
                <time :datetime="comment.createdAt">{{ new Date(comment.createdAt).toLocaleString() }}</time>
              </li>
            </ol>
            <p v-else-if="selectedRequest" class="revision-empty small">{{ tr('还没有评论。', 'No comments yet.', 'まだコメントはありません。') }}</p>
            <form v-if="pendingPosition || selectedRequest?.status === 'open'" class="revision-comment-form" @submit.prevent="submitComment">
              <label :for="`revision-comment-${briefId}`">{{ pendingPosition ? tr('说明需要修改的地方', 'Describe this revision request', '修正したい内容を記入') : tr('回复', 'Add a comment', 'コメントを追加') }}</label>
              <textarea ref="commentInput" :id="`revision-comment-${briefId}`" v-model="commentText" data-testid="revision-comment-input" rows="3" maxlength="1000" required></textarea>
              <button class="revision-action primary" data-testid="revision-comment-submit" type="submit">
                {{ pendingPosition ? tr('发送请求', 'Send request', 'リクエストを送信') : tr('发送回复', 'Send reply', '返信を送信') }}
              </button>
            </form>
            <div v-if="selectedRequest && artistView" class="revision-thread-actions">
              <span class="revision-status" :class="selectedRequest.status">{{ selectedRequest.status === 'resolved' ? tr('已处理', 'Resolved', '解決済み') : tr('待处理', 'Open', '未対応') }}</span>
              <button class="revision-action" data-testid="revision-status-toggle" type="button" @click="toggleStatus">
                {{ selectedRequest.status === 'resolved' ? tr('重新打开', 'Reopen request', 'リクエストを再開') : tr('标记为已处理', 'Resolve request', '解決済みにする') }}
              </button>
            </div>
            <p v-else-if="selectedRequest?.status === 'resolved'" class="revision-status resolved">{{ tr('艺术家已处理此请求。', 'The artist resolved this request.', 'アーティストが解決しました。') }}</p>
          </div>
          <p v-else class="revision-empty small">{{ artistView ? tr('选择一个请求，查看讨论或更新状态。', 'Select a request to read its thread or update its status.', 'リクエストを選択してスレッドや状態を確認できます。') : tr('选择画面上的编号，查看相关讨论。', 'Select a numbered pin to read its thread.', '番号付きピンを選択してスレッドを確認できます。') }}</p>
        </aside>
      </div>
      <p class="stage-hint">{{ tr('点击作品上的位置来添加修改请求。', 'Click a point on the artwork to leave a revision request.', '作品上の場所をクリックして修正リクエストを追加してください。') }}</p>
    </template>
  </section>
</template>

<style scoped>
.revision-pin-board { display: grid; gap: .9rem; min-width: 0; padding: 1rem; border: 1px solid var(--c-line); border-radius: 18px; background: var(--c-bg-soft); color: var(--c-text); }
.revision-heading, .revision-tools { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.revision-heading h3 { margin: 0; font-size: 1.1rem; }
.revision-count { margin-top: .2rem; color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.revision-tools { flex-wrap: wrap; justify-content: flex-end; }
.version-control, .revision-upload { display: grid; gap: .2rem; color: var(--c-muted); font-size: .7rem; font-weight: 800; }
.version-control select { max-width: min(50vw, 17rem); min-height: 38px; padding: .35rem .6rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-card); color: var(--c-text); font: inherit; font-weight: 750; }
.revision-upload { position: relative; display: inline-flex; justify-content: center; min-height: 38px; padding: .5rem .75rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); cursor: pointer; }
.revision-upload input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.revision-action { min-height: 38px; padding: .45rem .75rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font: inherit; font-size: .8rem; font-weight: 800; cursor: pointer; }
.revision-action.primary { background: var(--c-primary); color: #fff; border-color: transparent; }
.revision-layout { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(230px, .9fr); gap: .9rem; align-items: start; }
.revision-viewer, .revision-requests { min-width: 0; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-card); }
.revision-viewer { overflow: hidden; }
.revision-artwork-stage { display: grid; place-items: center; min-height: 270px; padding: .6rem; background: var(--c-bg); }
.revision-artwork-stage.pin-placement { cursor: crosshair; }
.revision-image-frame { position: relative; flex: none; max-width: 100%; }
.revision-artwork-image { display: block; width: 100%; height: 100%; object-fit: fill; user-select: none; }
.revision-pin { position: absolute; z-index: 1; display: grid; place-items: center; width: 2rem; height: 2rem; padding: 0; transform: translate(-50%, -50%); border: 2px solid #fff; border-radius: 50%; background: var(--c-primary); box-shadow: 0 2px 8px #28203375; color: #fff; font: inherit; font-size: .8rem; font-weight: 900; cursor: pointer; }
.revision-pin.selected { outline: 3px solid var(--c-sky, #8bc7ed); outline-offset: 2px; }
.revision-pin.resolved { background: #39775d; }
.revision-pin.pending { background: #242038; pointer-events: none; }
.revision-caption { padding: .5rem .7rem; color: var(--c-muted); font-size: .72rem; overflow-wrap: anywhere; }
.revision-requests { display: grid; gap: .6rem; padding: .75rem; }
.revision-request-heading h4, .revision-thread > h4 { display: flex; align-items: center; gap: .4rem; margin: 0; font-size: .9rem; }
.revision-request-heading h4 span { display: inline-grid; place-items: center; min-width: 1.35rem; height: 1.35rem; padding-inline: .25rem; border-radius: 999px; background: var(--c-primary-soft); color: var(--c-primary-deep); font-size: .7rem; }
.revision-request-list, .revision-comments { display: grid; gap: .4rem; margin: 0; padding: 0; list-style: none; }
.revision-request-heading { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.request-filter { display: inline-flex; align-items: center; gap: .3rem; }
.request-filter-button { min-height: 32px; padding: .25rem .5rem; border: 1px solid var(--c-line); border-radius: 9px; background: var(--c-bg); color: var(--c-muted); font: inherit; font-size: .68rem; font-weight: 800; cursor: pointer; }
.request-filter-button.active { border-color: var(--c-primary); background: var(--c-primary-soft); color: var(--c-primary-deep); }
.revision-list-item { display: flex; align-items: flex-start; gap: .55rem; width: 100%; padding: .55rem; border: 1px solid transparent; border-radius: 10px; background: var(--c-bg-soft); color: var(--c-text); text-align: left; cursor: pointer; }
.revision-list-item.selected { border-color: var(--c-primary); background: color-mix(in srgb, var(--c-primary-soft) 60%, var(--c-card)); }
.revision-pin:focus-visible, .revision-list-item:focus-visible, .revision-action:focus-visible, .version-control select:focus-visible, .request-filter-button:focus-visible { outline: 3px solid var(--c-sky, #8bc7ed); outline-offset: 2px; }
.revision-list-number { display: grid; place-items: center; flex: 0 0 1.55rem; width: 1.55rem; height: 1.55rem; border-radius: 50%; background: var(--c-primary-soft); color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; }
.revision-list-copy { display: grid; min-width: 0; gap: .18rem; }
.revision-list-copy strong { font-size: .76rem; overflow-wrap: anywhere; }
.revision-list-copy small { color: var(--c-muted); font-size: .68rem; font-weight: 800; }
.revision-list-item.resolved .revision-list-number { background: #39775d; color: #fff; }
.revision-thread { display: grid; gap: .6rem; padding-top: .65rem; border-top: 1px solid var(--c-line); }
.revision-comments li { padding: .55rem; border-radius: 10px; background: var(--c-bg-soft); }
.revision-comments strong { font-size: .78rem; }
.revision-comments p { margin-top: .2rem; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .78rem; }
.revision-comments time { display: block; margin-top: .2rem; color: var(--c-muted); font-size: .64rem; }
.revision-comment-form { display: grid; justify-items: start; gap: .4rem; }
.revision-comment-form label { font-size: .74rem; font-weight: 850; }
.revision-comment-form textarea { width: 100%; min-height: 64px; padding: .55rem .65rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-bg); color: var(--c-text); font: inherit; font-size: .8rem; resize: vertical; }
.revision-thread-actions { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.revision-status { color: var(--c-muted); font-size: .75rem; font-weight: 850; }
.revision-status.resolved { color: #39775d; }
.revision-empty, .revision-notice, .stage-hint { margin: 0; color: var(--c-muted); font-size: .8rem; line-height: 1.5; }
.revision-empty.small { font-size: .75rem; }
.revision-notice { color: var(--c-primary-deep); font-weight: 800; }
.stage-hint { text-align: center; }
@media (max-width: 720px) {
  .revision-heading { align-items: flex-start; flex-direction: column; }
  .revision-tools { justify-content: flex-start; }
  .revision-layout { grid-template-columns: 1fr; }
  .revision-artwork-stage { min-height: 210px; }
}
@media (max-width: 430px) {
  .revision-pin-board { padding: .7rem; }
  .revision-tools { width: 100%; }
  .version-control { flex: 1 1 100%; }
  .version-control select { max-width: 100%; width: 100%; }
}
</style>
