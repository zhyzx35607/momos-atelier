<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getProofGalleryByToken, getProofGalleryFeedback, saveProofGalleryFeedback } from './store.js'
import { fetchSharedProofGallery, sharedProofGalleriesEnabled, submitSharedProofGalleryFeedback } from './api.js'
import RevisionCompare from '../revision-compare/RevisionCompare.vue'

const route = useRoute()
const gallery = ref(null)
const feedback = ref([])
const loading = ref(true)
const pendingArtwork = ref('')
const error = ref('')
const notice = ref('')
const shared = ref(false)
const compareOpen = ref(false)
const comparisonSourceId = ref('')
const comparisonSection = ref(null)
const choices = [
  { status: 'liked', label: '喜欢' },
  { status: 'changes-requested', label: '需修改' },
  { status: 'selected', label: '最终选中' },
  { status: 'none', label: '清除标记' },
]
const feedbackByArtwork = computed(() => new Map(feedback.value.map(item => [item.artworkId, item])))
const selectedCount = computed(() => feedback.value.filter(item => item.status === 'selected').length)
const compareVersions = computed(() => (gallery.value?.files || [])
  .filter(file => file.type?.startsWith('image/') && file.dataUrl)
  .map(file => ({ id: file.id, label: file.versionLabel || file.name, image: file, createdAt: file.createdAt })))
const comparePair = computed(() => {
  const selectedIndex = compareVersions.value.findIndex(version => version.id === comparisonSourceId.value)
  const afterIndex = Math.max(1, selectedIndex)
  return {
    beforeId: compareVersions.value[afterIndex - 1]?.id || '',
    afterId: compareVersions.value[afterIndex]?.id || '',
  }
})

async function openCompare(fileId) {
  comparisonSourceId.value = fileId
  compareOpen.value = true
  await nextTick()
  comparisonSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function closeCompare() {
  compareOpen.value = false
  await nextTick()
  document.getElementById(`proof-artwork-${comparisonSourceId.value}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function scrollToRequestedArtwork() {
  if (!route.hash) return
  await nextTick()
  document.getElementById(decodeURIComponent(route.hash.slice(1)))?.scrollIntoView({ block: 'start' })
}

watch(() => route.hash, scrollToRequestedArtwork)

watch(() => route.params.token, async value => {
  const token = String(value || '')
  loading.value = true
  gallery.value = null
  compareOpen.value = false
  comparisonSourceId.value = ''
  feedback.value = []
  error.value = ''
  notice.value = ''
  try {
    const local = getProofGalleryByToken(token)
    shared.value = !local || Boolean(local.editorKey)
    if (shared.value) {
      if (!sharedProofGalleriesEnabled) throw new Error('共享委托服务尚未配置，请联系创作者。')
      gallery.value = await fetchSharedProofGallery(token)
      feedback.value = gallery.value.feedback || []
    } else {
      gallery.value = local
      feedback.value = getProofGalleryFeedback(token)
    }
  } catch (cause) {
    error.value = `画廊无法打开：${cause.message}`
  } finally {
    loading.value = false
    if (gallery.value) scrollToRequestedArtwork()
  }
}, { immediate: true })

function statusOf(artworkId) {
  return feedbackByArtwork.value.get(artworkId)?.status || 'none'
}

async function markArtwork(artworkId, status) {
  if (pendingArtwork.value || !gallery.value) return
  pendingArtwork.value = artworkId
  error.value = ''
  notice.value = ''
  try {
    if (shared.value) {
      const saved = await submitSharedProofGalleryFeedback(gallery.value.token, artworkId, status)
      gallery.value = saved
      feedback.value = saved.feedback || []
    } else {
      saveProofGalleryFeedback(gallery.value.token, artworkId, status)
      feedback.value = getProofGalleryFeedback(gallery.value.token)
    }
    notice.value = status === 'none' ? '已清除这张作品的标记。' : '反馈已保存，创作者可以在委托详情中查看。'
  } catch (cause) {
    error.value = `反馈保存失败：${cause.message}`
  } finally {
    pendingArtwork.value = ''
  }
}
</script>

<template>
  <main class="client-proof container" data-testid="client-proof-gallery">
    <p v-if="loading" class="proof-loading" role="status">正在加载校稿画廊…</p>
    <template v-else-if="gallery">
      <header class="client-proof-heading">
        <span class="proof-kicker">作品校稿</span>
        <h1>{{ gallery.title || '校稿画廊' }}</h1>
        <p>逐张查看作品，标记喜欢、需修改或最终选中。您随时可以更改选择。</p>
        <p class="proof-progress">共 {{ gallery.files.length }} 张作品 · 已最终选中 {{ selectedCount }} 张</p>
        <p v-if="!shared" class="proof-local-note">此画廊和反馈保存在当前浏览器。</p>
      </header>

      <section v-if="compareOpen" ref="comparisonSection" class="proof-comparison" data-testid="proof-version-comparison">
        <button class="proof-compare-button" data-testid="proof-version-compare-close" type="button" @click="closeCompare">
          返回校稿
        </button>
        <RevisionCompare
          :versions="compareVersions"
          :initial-before-id="comparePair.beforeId"
          :initial-after-id="comparePair.afterId"
        />
      </section>

      <div class="client-proof-artworks">
        <article
          v-for="file in gallery.files"
          :id="`proof-artwork-${file.id}`"
          :key="file.id"
          class="client-proof-artwork clay-card"
          tabindex="-1"
        >
          <img :src="file.dataUrl" :alt="file.name" :data-testid="`proof-image-${file.id}`" />
          <div class="proof-artwork-heading">
            <h2>{{ file.name }}</h2>
            <span class="proof-current-status" :class="`is-${statusOf(file.id)}`">
              {{ statusOf(file.id) === 'none' ? '待反馈' : choices.find(choice => choice.status === statusOf(file.id))?.label }}
            </span>
          </div>
          <div class="proof-status-controls" :aria-label="`${file.name} 的选稿反馈`" :aria-busy="pendingArtwork === file.id">
            <button
              v-if="compareVersions.length > 1 && compareVersions.some(version => version.id === file.id)"
              type="button"
              data-testid="proof-version-compare-open"
              @click="openCompare(file.id)"
            >
              比较版本
            </button>
            <button
              v-for="choice in choices"
              :key="choice.status"
              type="button"
              :data-testid="`proof-status-${file.id}-${choice.status}`"
              :aria-pressed="statusOf(file.id) === choice.status"
              :disabled="Boolean(pendingArtwork) || (choice.status === 'none' && statusOf(file.id) === 'none')"
              @click="markArtwork(file.id, choice.status)"
            >
              {{ choice.label }}
            </button>
          </div>
        </article>
      </div>
      <p v-if="notice" class="proof-notice" role="status">{{ notice }}</p>
    </template>
    <p v-if="error" class="proof-error" role="alert">{{ error }}</p>
  </main>
</template>

<style scoped>
.client-proof { display: grid; gap: 1.5rem; max-width: 1000px; padding-block: 3rem 4rem; }
.client-proof-heading { text-align: center; }
.proof-kicker { color: var(--c-primary-deep); font-size: .75rem; font-weight: 900; letter-spacing: .1em; }
.client-proof-heading h1 { margin: .5rem 0; font-size: clamp(1.7rem, 5vw, 2.8rem); overflow-wrap: anywhere; }
.client-proof-heading p { color: var(--c-muted); font-size: .9rem; }
.client-proof-heading .proof-progress { color: var(--c-text); font-weight: 850; }
.proof-local-note { font-size: .78rem; }
.client-proof-artworks { display: grid; gap: 1.5rem; }
.proof-comparison { display: grid; gap: .75rem; scroll-margin-top: 1.5rem; }
.proof-compare-button { justify-self: start; min-height: 44px; padding: .6rem 1rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font: inherit; font-weight: 800; cursor: pointer; }
.client-proof-artwork { display: grid; gap: 1rem; scroll-margin-top: 1.5rem; }
.client-proof-artwork > img { display: block; width: 100%; max-height: 70vh; object-fit: contain; border-radius: 12px; background: var(--c-bg-soft); }
.proof-artwork-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.proof-artwork-heading h2 { margin: 0; min-width: 0; font-size: 1rem; overflow-wrap: anywhere; }
.proof-current-status { flex: 0 0 auto; padding: .3rem .6rem; border-radius: 999px; background: var(--c-bg-soft); color: var(--c-muted); font-size: .8rem; font-weight: 850; }
.proof-current-status.is-selected, .proof-current-status.is-liked { background: color-mix(in srgb, var(--c-mint) 60%, var(--c-card)); color: var(--c-text); }
.proof-current-status.is-changes-requested { background: color-mix(in srgb, var(--c-primary) 15%, var(--c-card)); color: var(--c-primary-deep); }
.proof-status-controls { display: flex; flex-wrap: wrap; gap: .55rem; }
.proof-status-controls button { min-height: 44px; padding: .6rem 1rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font-weight: 800; cursor: pointer; }
.proof-status-controls button[aria-pressed="true"]:not(:last-child) { border-color: var(--c-primary); background: var(--c-primary); color: #fff; }
.proof-status-controls button:disabled { opacity: .6; cursor: default; }
.proof-loading, .proof-error { padding: 1rem; text-align: center; }
.proof-error { color: var(--c-primary-deep); font-weight: 800; }
.proof-notice { position: sticky; bottom: 1rem; justify-self: center; max-width: 100%; margin: 0; padding: .8rem 1rem; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-card); box-shadow: var(--shadow-card); font-size: .85rem; font-weight: 800; }
@media (max-width: 540px) {
  .proof-artwork-heading { align-items: flex-start; flex-direction: column; gap: .5rem; }
  .proof-status-controls { display: grid; grid-template-columns: repeat(2, 1fr); }
}
</style>
