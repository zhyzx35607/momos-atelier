<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  getProofGalleryByProject,
  getProofGalleryFeedback,
  PROOF_GALLERIES_KEY,
  PROOF_GALLERY_FEEDBACK_KEY,
} from './store.js'
import { fetchSharedProofGalleryFeedback, sharedProofGalleriesEnabled } from './api.js'

const props = defineProps({
  projectId: { type: String, required: true },
})

const gallery = ref(null)
const feedback = ref([])
const syncError = ref('')
const statusLabels = {
  liked: '已喜欢',
  'changes-requested': '需修改',
  selected: '最终选中',
  none: '待反馈',
}
let refreshTimer
let pendingToken = ''
let requestId = 0

const artworks = computed(() => {
  const feedbackByArtwork = new Map(feedback.value.map(item => [item.artworkId, item]))
  return (gallery.value?.files || []).map(file => {
    const latest = feedbackByArtwork.get(file.id)
    const status = Object.hasOwn(statusLabels, latest?.status) ? latest.status : 'none'
    return { ...file, status, submittedAt: latest?.submittedAt || '' }
  })
})
const counts = computed(() => {
  const totals = { liked: 0, 'changes-requested': 0, selected: 0, none: 0 }
  for (const file of artworks.value) totals[file.status] += 1
  return totals
})

async function refreshFeedback(event) {
  if (event?.type === 'storage' && event.key && ![PROOF_GALLERIES_KEY, PROOF_GALLERY_FEEDBACK_KEY].includes(event.key)) return

  const current = getProofGalleryByProject(props.projectId)
  if (current?.token !== gallery.value?.token) {
    requestId += 1
    pendingToken = ''
    feedback.value = []
    syncError.value = ''
  }
  gallery.value = current
  if (!current) return

  if (!current.editorKey) {
    feedback.value = getProofGalleryFeedback(current.token)
    syncError.value = ''
    return
  }
  if (!sharedProofGalleriesEnabled) {
    syncError.value = '反馈同步失败。共享委托服务尚未配置。'
    return
  }
  if (pendingToken === current.token) return

  pendingToken = current.token
  const currentRequest = ++requestId
  try {
    const latest = await fetchSharedProofGalleryFeedback(current.token)
    if (currentRequest !== requestId) return
    feedback.value = latest
    syncError.value = ''
  } catch (error) {
    if (currentRequest !== requestId) return
    syncError.value = `反馈同步失败。${error.message || '请检查共享服务后重试。'}`
  } finally {
    if (currentRequest === requestId) pendingToken = ''
  }
}

function dateTimeLabel(value) {
  return new Date(value).toLocaleString('zh-CN')
}

watch(() => props.projectId, () => refreshFeedback())
onMounted(() => {
  refreshFeedback()
  window.addEventListener('storage', refreshFeedback)
  window.addEventListener('focus', refreshFeedback)
  refreshTimer = window.setInterval(refreshFeedback, 3000)
})
onBeforeUnmount(() => {
  requestId += 1
  window.clearInterval(refreshTimer)
  window.removeEventListener('storage', refreshFeedback)
  window.removeEventListener('focus', refreshFeedback)
})
</script>

<template>
  <section class="proof-summary" :data-testid="`proof-feedback-summary-${projectId}`" aria-label="校稿画廊反馈">
    <header class="proof-summary-heading">
      <h4>校稿画廊</h4>
      <RouterLink
        class="proof-manage-link"
        :to="`/proof-gallery-editor/${encodeURIComponent(projectId)}`"
        :data-testid="`proof-gallery-create-${projectId}`"
      >
        {{ gallery ? '管理校稿画廊' : '创建校稿画廊' }} →
      </RouterLink>
    </header>

    <template v-if="gallery">
      <p v-if="gallery.title" class="proof-gallery-title">{{ gallery.title }}</p>
      <dl class="proof-counts">
        <div v-for="(label, status) in statusLabels" :key="status">
          <dt>{{ label }}</dt>
          <dd>{{ counts[status] }}</dd>
        </div>
      </dl>
      <ul class="proof-artworks">
        <li v-for="file in artworks" :key="file.id">
          <span class="proof-artwork-name">{{ file.name }}</span>
          <span class="proof-artwork-status" :class="`is-${file.status}`" :data-testid="`proof-feedback-status-${file.id}`">{{ statusLabels[file.status] }}</span>
          <time v-if="file.submittedAt" :datetime="file.submittedAt">{{ dateTimeLabel(file.submittedAt) }}</time>
        </li>
      </ul>
    </template>
    <p v-else class="proof-empty">从委托作品附件中选择候选图，生成客户校稿页面。</p>
    <p v-if="syncError" class="proof-sync-error" role="alert">{{ syncError }}</p>
  </section>
</template>

<style scoped>
.proof-summary { display: grid; gap: .8rem; margin-top: 1rem; padding: 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.proof-summary-heading { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.proof-summary-heading h4 { margin: 0; font-size: 1rem; }
.proof-manage-link { display: inline-flex; align-items: center; justify-content: center; min-height: 36px; padding: .4rem .75rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font-size: .76rem; font-weight: 850; text-decoration: none; }
.proof-manage-link:hover { border-color: var(--c-primary); color: var(--c-primary-deep); }
.proof-gallery-title, .proof-empty { margin: 0; color: var(--c-muted); font-size: .82rem; overflow-wrap: anywhere; }
.proof-counts { display: grid; grid-template-columns: repeat(4, 1fr); gap: .5rem; margin: 0; }
.proof-counts > div { padding: .6rem; border-radius: 10px; background: var(--c-card); }
.proof-counts dt { color: var(--c-muted); font-size: .72rem; }
.proof-counts dd { margin: .15rem 0 0; font-weight: 900; }
.proof-artworks { display: grid; gap: .4rem; margin: 0; padding: 0; list-style: none; }
.proof-artworks li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .3rem .65rem; padding: .6rem .7rem; border-radius: 10px; background: var(--c-card); }
.proof-artwork-name { min-width: 0; font-size: .82rem; font-weight: 800; overflow-wrap: anywhere; }
.proof-artwork-status { padding: .25rem .5rem; border-radius: 999px; background: var(--c-bg-soft); color: var(--c-muted); font-size: .73rem; font-weight: 850; white-space: nowrap; }
.proof-artwork-status.is-liked, .proof-artwork-status.is-selected { background: color-mix(in srgb, var(--c-mint) 55%, var(--c-card)); color: var(--c-text); }
.proof-artwork-status.is-changes-requested { background: color-mix(in srgb, var(--c-primary) 15%, var(--c-card)); color: var(--c-primary-deep); }
.proof-artworks time { grid-column: 1 / -1; color: var(--c-muted); font-size: .7rem; }
.proof-sync-error { margin: 0; color: var(--c-primary-deep); font-size: .8rem; font-weight: 800; }
@media (max-width: 540px) {
  .proof-summary-heading { align-items: flex-start; flex-direction: column; }
  .proof-counts { grid-template-columns: repeat(2, 1fr); }
}
</style>
