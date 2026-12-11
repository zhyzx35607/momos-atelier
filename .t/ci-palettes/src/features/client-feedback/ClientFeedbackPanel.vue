<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { addClientFeedback, CLIENT_FEEDBACK_KEY, listClientFeedback, updateClientFeedbackStatus } from './store.js'
import { getProofGalleryByProject } from '../client-proof-gallery/store.js'

const props = defineProps({
  projectId: { type: String, required: true },
})
const emit = defineEmits(['changed'])

const refresh = ref(0)
const draft = reactive({ content: '', artworkId: '' })
const gallery = computed(() => {
  refresh.value
  return getProofGalleryByProject(props.projectId)
})
const feedback = computed(() => {
  refresh.value
  return listClientFeedback(props.projectId)
})
const openCount = computed(() => feedback.value.filter(item => item.status !== 'completed').length)

function refreshFromStorage(event) {
  if (event?.type === 'storage' && event.key && event.key !== CLIENT_FEEDBACK_KEY) return
  refresh.value += 1
}

onMounted(() => {
  window.addEventListener('storage', refreshFromStorage)
  window.addEventListener('focus', refreshFromStorage)
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', refreshFromStorage)
  window.removeEventListener('focus', refreshFromStorage)
})

function addFeedback() {
  const content = draft.content.trim()
  if (!content) return
  const saved = addClientFeedback(props.projectId, content, draft.artworkId)
  if (!saved) return
  draft.content = ''
  draft.artworkId = ''
  refresh.value += 1
  emit('changed')
}

function setStatus(item, status) {
  if (!updateClientFeedbackStatus(props.projectId, item.id, status)) return
  refresh.value += 1
  emit('changed')
}

function linkedGallery(item) {
  const currentGallery = gallery.value
  return currentGallery?.files.some(file => file.id === item.artworkId) ? currentGallery : null
}

function statusLabel(status) {
  return ({
    pending: '待处理',
    'in-progress': '处理中',
    completed: '已完成',
  })[status] || '待处理'
}
</script>

<template>
  <section class="client-feedback" :data-testid="`client-feedback-${projectId}`" :aria-labelledby="`client-feedback-title-${projectId}`">
    <header class="feedback-heading">
      <div>
        <h4 :id="`client-feedback-title-${projectId}`">客户修改意见</h4>
        <p>集中记录客户提出的修改，并逐条跟进。</p>
      </div>
      <span class="open-count" :data-testid="`client-feedback-open-count-${projectId}`">未完成 {{ openCount }} 条</span>
    </header>

    <form class="feedback-form" :data-testid="`client-feedback-form-${projectId}`" @submit.prevent="addFeedback">
      <label class="feedback-content-label" :for="`client-feedback-content-${projectId}`">修改内容</label>
      <textarea
        :id="`client-feedback-content-${projectId}`"
        v-model="draft.content"
        :data-testid="`client-feedback-content-${projectId}`"
        maxlength="2000"
        rows="3"
        placeholder="记录客户希望调整的内容。"
        required
      ></textarea>
      <div class="feedback-form-actions">
        <label class="feedback-artwork-label" :for="`client-feedback-artwork-${projectId}`">关联校稿作品</label>
        <select
          :id="`client-feedback-artwork-${projectId}`"
          v-model="draft.artworkId"
          :data-testid="`client-feedback-artwork-${projectId}`"
          :disabled="!gallery?.files.length"
        >
          <option value="">不关联作品</option>
          <option v-for="file in gallery?.files || []" :key="file.id" :value="file.id">{{ file.name }}</option>
        </select>
        <button class="feedback-add" :data-testid="`client-feedback-add-${projectId}`" type="submit" :disabled="!draft.content.trim()">添加意见</button>
      </div>
      <p v-if="!gallery?.files.length" class="feedback-hint">
        尚无可关联的校稿作品。可先在校稿画廊中添加委托作品。
      </p>
    </form>

    <ul v-if="feedback.length" class="feedback-list" :data-testid="`client-feedback-list-${projectId}`">
      <li v-for="item in feedback" :key="item.id" class="feedback-item" :data-testid="`client-feedback-item-${item.id}`">
        <div class="feedback-item-heading">
          <span class="feedback-status" :class="`is-${item.status}`">{{ statusLabel(item.status) }}</span>
          <select
            :value="item.status"
            :aria-label="`修改“${item.content.slice(0, 24)}”的处理状态`"
            :data-testid="`client-feedback-status-${item.id}`"
            @change="setStatus(item, $event.target.value)"
          >
            <option value="pending">待处理</option>
            <option value="in-progress">处理中</option>
            <option value="completed">已完成</option>
          </select>
        </div>
        <p class="feedback-item-content" :data-testid="`client-feedback-text-${item.id}`">{{ item.content }}</p>
        <RouterLink
          v-if="item.artworkId && linkedGallery(item)"
          class="feedback-artwork-link"
          :to="{
            name: 'client-proof-gallery',
            params: { token: linkedGallery(item).token },
            hash: `#proof-artwork-${encodeURIComponent(item.artworkId)}`,
          }"
          :data-testid="`client-feedback-open-artwork-${item.id}`"
        >
          打开校稿：{{ item.artworkName }} →
        </RouterLink>
        <span v-else-if="item.artworkId" class="feedback-removed-artwork" :data-testid="`client-feedback-removed-artwork-${item.id}`">
          关联校稿：{{ item.artworkName || '作品' }}（已移除）
        </span>
        <span v-else class="feedback-unlinked">未关联校稿作品</span>
      </li>
    </ul>
    <p v-else class="feedback-empty" :data-testid="`client-feedback-empty-${projectId}`">还没有记录修改意见。</p>
  </section>
</template>

<style scoped>
.client-feedback { display: grid; gap: .85rem; margin-top: 1rem; padding: 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.feedback-heading, .feedback-form-actions, .feedback-item-heading { display: flex; align-items: center; justify-content: space-between; gap: .7rem; }
.feedback-heading h4 { margin: 0; font-size: 1rem; }
.feedback-heading p, .feedback-empty, .feedback-hint { margin: .25rem 0 0; color: var(--c-muted); font-size: .8rem; }
.open-count { flex: 0 0 auto; padding: .35rem .6rem; border-radius: 999px; background: color-mix(in srgb, var(--c-primary) 14%, var(--c-card)); color: var(--c-primary-deep); font-size: .78rem; font-weight: 900; }
.feedback-form { display: grid; gap: .45rem; padding: .85rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-card); }
.feedback-content-label, .feedback-artwork-label { color: var(--c-text); font-size: .8rem; font-weight: 850; }
.feedback-form textarea, .feedback-form select, .feedback-item-heading select { min-width: 0; padding: .55rem .65rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-bg); color: var(--c-text); font: inherit; font-size: .82rem; }
.feedback-form textarea { width: 100%; resize: vertical; }
.feedback-form-actions { justify-content: flex-start; flex-wrap: wrap; }
.feedback-add { margin-left: auto; padding: .55rem .85rem; border: 0; border-radius: 999px; background: var(--c-primary); color: var(--c-card); font: inherit; font-size: .8rem; font-weight: 900; cursor: pointer; }
.feedback-add:disabled { opacity: .5; cursor: not-allowed; }
.feedback-hint { margin: 0; }
.feedback-list { display: grid; gap: .55rem; margin: 0; padding: 0; list-style: none; }
.feedback-item { display: grid; gap: .55rem; padding: .8rem; border-radius: 12px; background: var(--c-card); }
.feedback-item-heading { justify-content: flex-start; }
.feedback-status { padding: .25rem .55rem; border-radius: 999px; background: var(--c-bg-soft); color: var(--c-muted); font-size: .72rem; font-weight: 900; white-space: nowrap; }
.feedback-status.is-in-progress { background: color-mix(in srgb, var(--c-mint) 50%, var(--c-card)); color: var(--c-text); }
.feedback-status.is-completed { background: color-mix(in srgb, var(--c-primary) 15%, var(--c-card)); color: var(--c-primary-deep); }
.feedback-item-heading select { padding: .35rem .5rem; font-size: .75rem; }
.feedback-item-content { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .88rem; line-height: 1.55; }
.feedback-artwork-link, .feedback-removed-artwork, .feedback-unlinked { width: fit-content; color: var(--c-primary-deep); font-size: .78rem; font-weight: 850; overflow-wrap: anywhere; }
.feedback-removed-artwork, .feedback-unlinked { color: var(--c-muted); }
@media (max-width: 560px) { .feedback-heading { align-items: flex-start; flex-direction: column; } .feedback-form-actions { align-items: stretch; } .feedback-form-actions select { flex: 1; } .feedback-add { margin-left: 0; } }
</style>
