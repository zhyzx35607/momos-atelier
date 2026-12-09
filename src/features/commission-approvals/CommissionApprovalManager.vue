<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getQuoteVersions } from '../commission-quotes/model.js'
import { createSharedApproval, fetchSharedApproval, sharedApprovalsEnabled } from './api.js'
import { COMMISSION_APPROVALS_KEY, createApproval, getApprovalsByBrief, removeApproval, saveApproval, syncApprovals } from './store.js'

const props = defineProps({
  brief: { type: Object, required: true },
})

const router = useRouter()
const versions = ref([])
const selectedVersionId = ref('')
const title = ref('委托方案')
const description = ref('')
const message = ref('')
const history = ref([])
const creating = ref(false)

const shareUrl = computed(() => {
  const record = history.value[0]
  if (!record) return ''
  const route = router.resolve({ name: 'commission-approval', params: { token: record.token } })
  return new URL(route.href, window.location.href).href
})

async function refresh() {
  versions.value = getQuoteVersions(props.brief.id)
  if (!versions.value.some(version => version.id === selectedVersionId.value)) {
    selectedVersionId.value = versions.value.at(-1)?.id || ''
  }
  const briefId = props.brief.id
  const current = getApprovalsByBrief(briefId)
  history.value = current
  if (!sharedApprovalsEnabled) return

  await Promise.all(current.filter(record => record.status === 'pending').map(async record => {
    try {
      const latest = await fetchSharedApproval(record.token)
      if (latest) saveApproval(latest)
    } catch {
      // Keep the last locally saved status while the shared service is unavailable.
    }
  }))
  if (props.brief.id === briefId) history.value = getApprovalsByBrief(briefId)
}

function handleStorage(event) {
  if (event.key !== COMMISSION_APPROVALS_KEY && event.key !== null) return
  syncApprovals()
  void refresh()
}

watch(() => props.brief.id, () => {
  description.value = props.brief.idea || ''
  title.value = '委托方案'
  message.value = ''
  selectedVersionId.value = ''
  void refresh()
}, { immediate: true })

let refreshTimer
onMounted(() => {
  window.addEventListener('storage', handleStorage)
  window.addEventListener('focus', refresh)
  refreshTimer = window.setInterval(refresh, 5000)
})
onBeforeUnmount(() => {
  window.removeEventListener('storage', handleStorage)
  window.removeEventListener('focus', refresh)
  window.clearInterval(refreshTimer)
})

function money(cents, currency = 'CNY') {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(Number(cents || 0) / 100)
}

function statusLabel(status) {
  return ({ pending: '等待客户确认', approved: '客户已确认', 'change-requested': '客户提出修改', expired: '链接已替换' })[status] || status
}

async function createShare() {
  if (creating.value) return
  creating.value = true
  const record = createApproval(props.brief, {
    title: title.value,
    description: description.value,
    quoteVersionId: selectedVersionId.value,
  })
  if (!record) {
    message.value = '请填写方案标题和说明，并选择一个有效的报价版本。'
    creating.value = false
    return
  }
  try {
    if (sharedApprovalsEnabled) saveApproval(await createSharedApproval(record))
    await refresh()
    message.value = '方案确认页面已生成，可以复制链接发给客户。'
  } catch (error) {
    removeApproval(record.token)
    await refresh()
    message.value = `共享服务暂时不可用，未生成链接。${error.message}`
  } finally {
    creating.value = false
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    message.value = '分享链接已复制。'
  } catch {
    message.value = '复制失败，请手动复制下方链接。'
  }
}

function dateLabel(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function approvalLink(token) {
  const route = router.resolve({ name: 'commission-approval', params: { token } })
  return new URL(route.href, window.location.href).href
}
</script>

<template>
  <section class="approval-manager" :aria-labelledby="`approval-heading-${brief.id}`">
    <div class="approval-manager-heading">
      <div>
        <span class="approval-kicker">客户方案确认</span>
        <h3 :id="`approval-heading-${brief.id}`">分享方案与报价</h3>
        <p>选择一版已生成的报价，并写清本次要客户确认的方案。</p>
      </div>
      <span v-if="history[0]" class="approval-status" :class="`status-${history[0].status}`">{{ statusLabel(history[0].status) }}</span>
    </div>

    <form class="approval-form" @submit.prevent="createShare">
      <label>方案标题
        <input v-model="title" data-testid="approval-solution-title" maxlength="100" placeholder="例如：春日角色插画方案" />
      </label>
      <label>方案说明
        <textarea v-model="description" data-testid="approval-solution-description" rows="3" maxlength="2000" placeholder="说明画面构思、色彩和交付范围。"></textarea>
      </label>
      <label>报价版本
        <select v-model="selectedVersionId" data-testid="approval-quote-version" :disabled="!versions.length">
          <option value="" disabled>请选择报价版本</option>
          <option v-for="version in versions" :key="version.id" :value="version.id">
            第 {{ version.version }} 版 · {{ money(version.calculation?.totalCents, version.calculation?.currency) }}
          </option>
        </select>
      </label>
      <p v-if="!versions.length" class="approval-hint">请先为此委托生成一版报价。</p>
      <button type="submit" data-testid="approval-create-share" :disabled="!versions.length || creating">{{ creating ? '正在生成…' : '生成客户确认页面' }}</button>
    </form>

    <div v-if="shareUrl" class="approval-share-link">
      <label for="approval-share-url">最新分享链接</label>
      <div><input id="approval-share-url" :value="shareUrl" readonly data-testid="approval-share-url" /><button type="button" data-testid="approval-copy-link" @click="copyLink">复制链接</button></div>
    </div>

    <p v-if="message" class="approval-message" role="status">{{ message }}</p>
    <ol v-if="history.length" class="approval-history" aria-label="方案确认记录">
        <li v-for="record in history" :key="record.token" :class="{ 'approval-expired': record.status === 'expired' }">
        <div>
          <strong>{{ record.solution.title }} · 第 {{ record.quoteVersion.version }} 版</strong>
          <span>{{ statusLabel(record.status) }} · {{ dateLabel(record.decisionAt || record.createdAt) }}</span>
          <p v-if="record.changeRequest">客户意见：{{ record.changeRequest }}</p>
        </div>
        <a :href="approvalLink(record.token)" target="_blank" rel="noreferrer">查看页面 ↗</a>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.approval-manager { display: grid; gap: .85rem; margin-top: 1rem; padding: 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.approval-manager-heading { display: flex; justify-content: space-between; align-items: start; gap: 1rem; }
.approval-kicker { color: var(--c-primary-deep); font-size: .68rem; font-weight: 900; letter-spacing: .1em; }
.approval-manager-heading h3 { margin: .2rem 0; font-size: 1.12rem; }
.approval-manager-heading p, .approval-hint { margin: 0; color: var(--c-muted); font-size: .8rem; line-height: 1.5; }
.approval-status { flex: 0 0 auto; padding: .35rem .65rem; border-radius: 999px; background: var(--c-card); color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; }
.status-approved { background: #d9f1df; color: #236b43; }
.status-change-requested { background: #ffead9; color: #925221; }
.approval-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
.approval-form label { display: grid; gap: .3rem; color: var(--c-muted); font-size: .75rem; font-weight: 850; }
.approval-form label:nth-child(2) { grid-row: span 2; }
.approval-form input, .approval-form textarea, .approval-form select, .approval-share-link input { box-sizing: border-box; width: 100%; min-width: 0; padding: .6rem .7rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-card); color: var(--c-text); font: inherit; font-size: .82rem; }
.approval-form textarea { resize: vertical; line-height: 1.5; }
.approval-form button, .approval-share-link button { align-self: end; justify-self: start; border: 0; border-radius: 999px; padding: .65rem .9rem; background: var(--c-primary); color: #fff; font: inherit; font-size: .8rem; font-weight: 900; cursor: pointer; }
.approval-form button:disabled { opacity: .5; cursor: not-allowed; }
.approval-share-link { display: grid; gap: .35rem; color: var(--c-muted); font-size: .75rem; font-weight: 850; }
.approval-share-link > div { display: flex; gap: .5rem; }
.approval-share-link button { flex: 0 0 auto; }
.approval-message { margin: 0; color: var(--c-primary-deep); font-size: .8rem; font-weight: 800; }
.approval-history { display: grid; gap: .5rem; margin: 0; padding: .75rem 0 0; border-top: 1px solid var(--c-line); list-style: none; }
.approval-history li { display: flex; justify-content: space-between; align-items: start; gap: .75rem; font-size: .78rem; }
.approval-history li div { display: grid; gap: .15rem; }
.approval-history li span, .approval-history li p { margin: 0; color: var(--c-muted); }
.approval-history li a { flex: 0 0 auto; color: var(--c-primary-deep); font-weight: 850; }
@media (max-width: 540px) { .approval-form { grid-template-columns: 1fr; } .approval-form label:nth-child(2) { grid-row: auto; } .approval-manager-heading { flex-direction: column; } }
</style>
