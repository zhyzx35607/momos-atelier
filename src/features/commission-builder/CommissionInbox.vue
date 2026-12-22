<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { tr } from '../../i18n.js'
import ArtistQuoteControls from '../client-portal/ArtistQuoteControls.vue'
import CommissionApprovalManager from '../commission-approvals/CommissionApprovalManager.vue'
import { COMMISSION_APPROVALS_KEY, getApprovalsByBrief } from '../commission-approvals/store.js'
import CommissionStages from '../commission-milestones/CommissionStages.vue'
import ProofGallerySummary from '../client-proof-gallery/ProofGallerySummary.vue'
import { getPortal } from '../client-portal/store.js'
import { calculateQuote, getConfirmedQuote, getQuoteVersions, loadQuoteDraft, quoteStorageKey } from '../commission-quotes/model.js'
import { getInvoice } from '../commission-invoice/model.js'
import ClientShortlistPanel from '../client-shortlists/ClientShortlistPanel.vue'
import RevisionPinBoard from '../image-pin-feedback-ui/RevisionPinBoard.vue'
import { getDeliveryFeedback, DELIVERY_FEEDBACK_KEY } from '../client-delivery-gallery/store.js'
import { fetchSharedDeliveryFeedback, sharedDeliveryGalleryEnabled } from '../client-delivery-gallery/api.js'
import { getDelivery, DELIVERIES_KEY } from '../delivery-gallery/store.js'
import IntakeTemplateEditor from '../commission-intake/IntakeTemplateEditor.vue'
import { createIntake, getIntake, isIntakeApiConfigured, saveIntakeNotes } from '../commission-intake/api.js'
import { getIntakeRecord, getQuestionTemplate, saveIntakeRecord } from '../commission-intake/store.js'
import { getDaysUntilDelivery, getDeliveryStatus } from '../commission-deadlines/model.js'
import CommissionDeliveryPanel from '../commission-delivery/CommissionDeliveryPanel.vue'
import ClientFeedbackPanel from '../client-feedback/ClientFeedbackPanel.vue'
import { CLIENT_FEEDBACK_KEY, countOpenClientFeedback } from '../client-feedback/store.js'

const props = defineProps({
  briefs: { type: Array, default: () => [] },
  pricing: { type: Object, default: null },
  stageSaveStates: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['status-change', 'send-quote', 'save-milestones', 'save-project-stages', 'save-delivery-date'])
const route = useRoute()
const router = useRouter()
const portalRefresh = ref(0)
const quoteRefresh = ref(0)
const feedbackRefresh = ref(0)
const clientFeedbackRefresh = ref(0)
const remoteDeliveryFeedback = ref(new Map())
const intakeRefresh = ref(0)
const intakeByBrief = ref(new Map())
const intakeNotesDrafts = ref(new Map())
const intakeBusy = ref(new Set())
const intakeNotesBusy = ref(new Set())
const intakeMessages = ref(new Map())
const intakeCopyMessages = ref(new Map())
const intakeSettingsOpen = ref(false)
const intakeType = ref(props.pricing?.artworkTypes?.[0]?.id || '')
const deliveryDateDrafts = ref(new Map())
let feedbackRequestId = 0
let feedbackTimer
let intakeRequestId = 0
let intakeTimer

const statuses = [
  { id: 'new', label: ['新请求', 'New', '新規'] },
  { id: 'discussing', label: ['沟通中', 'Discussing', '相談中'] },
  { id: 'accepted', label: ['已接受', 'Accepted', '受注済み'] },
  { id: 'completed', label: ['已完成', 'Completed', '完了'] },
]
const phases = [
  { id: 'pending-confirmation', label: ['待确认', 'Pending confirmation', '確認待ち'] },
  { id: 'in-progress', label: ['制作中', 'In progress', '制作中'] },
  { id: 'awaiting-acceptance', label: ['待验收', 'Awaiting acceptance', '納品確認待ち'] },
  { id: 'completed', label: ['已完成', 'Completed', '完了'] },
]
const phaseIds = new Set(phases.map(phase => phase.id))
const activeFilter = computed({
  get() {
    const requested = Array.isArray(route.query.phase) ? route.query.phase[0] : route.query.phase
    return phaseIds.has(requested) ? requested : phases[0].id
  },
  set(phase) {
    if (!phaseIds.has(phase) || route.query.phase === phase) return
    void router.replace({ query: { ...route.query, phase } })
  },
})
const activeDeliveryFilter = ref('all')
const deliverySort = ref('asc')
function phaseForBrief(brief) {
  const status = brief.status || 'new'
  if (status === 'completed' || deliveryFeedbackByBrief.value.get(brief.id)?.status === 'approved') return 'completed'
  if (status === 'accepted') return commissionDelivery(brief.id)?.published ? 'awaiting-acceptance' : 'in-progress'
  return 'pending-confirmation'
}

const phaseCounts = computed(() => {
  const counts = new Map(phases.map(phase => [phase.id, 0]))
  for (const brief of props.briefs) {
    const phase = phaseForBrief(brief)
    counts.set(phase, (counts.get(phase) || 0) + 1)
  }
  return counts
})
const statusFilteredBriefs = computed(() => props.briefs.filter(brief => phaseForBrief(brief) === activeFilter.value))
const visibleBriefs = computed(() => {
  const filtered = statusFilteredBriefs.value.filter(brief => activeDeliveryFilter.value === 'all' || deliveryStatus(brief) === activeDeliveryFilter.value)
  return filtered.sort((left, right) => {
    const leftDays = getDaysUntilDelivery(left.deliveryDate)
    const rightDays = getDaysUntilDelivery(right.deliveryDate)
    if (leftDays === null) return rightDays === null ? 0 : 1
    if (rightDays === null) return -1
    return deliverySort.value === 'asc' ? leftDays - rightDays : rightDays - leftDays
  })
})
const latestQuotes = computed(() => {
  quoteRefresh.value
  return new Map(props.briefs.map(brief => [brief.id, getQuoteVersions(brief.id).at(-1) || null]))
})
const draftQuotes = computed(() => {
  quoteRefresh.value
  return new Map(props.briefs.map(brief => {
    const draft = loadQuoteDraft(brief.id)
    if (!draft.items.some(item => item.name.trim() || item.unitPriceCents)) return [brief.id, null]
    try {
      return [brief.id, calculateQuote(draft)]
    } catch {
      return [brief.id, null]
    }
  }))
})
const confirmedQuotes = computed(() => new Map(props.briefs.map(brief => {
  quoteRefresh.value
  const confirmed = getConfirmedQuote(brief.id)
  if (confirmed) return [brief.id, { quoteVersion: confirmed }]
  const approved = getApprovalsByBrief(brief.id)
    .filter(approval => approval.status === 'approved')
    .sort((left, right) => new Date(right.decisionAt).getTime() - new Date(left.decisionAt).getTime())[0] || null
  return [brief.id, approved]
})))
function quoteStatusLabel(briefId) {
  const latest = latestQuotes.value.get(briefId)
  if (!latest) return ''
  if (latest.status === 'confirmed') return tr(`第 ${latest.version} 版已确认`, `Quote v${latest.version} confirmed`, `第${latest.version}版を確認済み`)
  if (latest.status === 'replaced') return tr(`第 ${latest.version} 版已被替换`, `Quote v${latest.version} replaced`, `第${latest.version}版は差し替え済み`)
  return tr(`第 ${latest.version} 版待客户确认`, `Quote v${latest.version} awaiting client`, `第${latest.version}版は確認待ち`)
}
const deliveryFeedbackByBrief = computed(() => {
  feedbackRefresh.value
  return new Map(props.briefs.map(brief => [
    brief.id,
    remoteDeliveryFeedback.value.has(brief.id)
      ? remoteDeliveryFeedback.value.get(brief.id)
      : getDeliveryFeedback(brief.id),
  ]))
})

async function refreshDeliveryFeedback(event) {
  if (event && event.type !== 'focus' && event.key !== DELIVERY_FEEDBACK_KEY && event.key !== DELIVERIES_KEY && event.key !== null) return
  feedbackRefresh.value += 1
  const requestId = ++feedbackRequestId
  if (!sharedDeliveryGalleryEnabled) return

  const deliveries = props.briefs
    .map(brief => ({ briefId: brief.id, shareToken: getDelivery(brief.id)?.shareToken }))
    .filter(delivery => delivery.shareToken)
  const latest = new Map()
  await Promise.all(deliveries.map(async ({ briefId, shareToken }) => {
    try {
      const feedback = await fetchSharedDeliveryFeedback(shareToken)
      latest.set(briefId, feedback ? { projectId: briefId, ...feedback } : null)
    } catch {
      // Keep displaying the last successful remote result while the API is unavailable.
    }
  }))
  if (requestId !== feedbackRequestId) return
  remoteDeliveryFeedback.value = new Map([...remoteDeliveryFeedback.value, ...latest])
  feedbackRefresh.value += 1
}

function refreshClientFeedback(event) {
  if (event?.type === 'storage' && event.key && event.key !== CLIENT_FEEDBACK_KEY) return
  clientFeedbackRefresh.value += 1
}

function refreshQuotes(event) {
  if (event?.type === 'storage' && event.key && event.key !== quoteStorageKey && event.key !== COMMISSION_APPROVALS_KEY) return
  quoteRefresh.value += 1
}

function openClientFeedbackCount(briefId) {
  clientFeedbackRefresh.value
  return countOpenClientFeedback(briefId)
}

onMounted(() => {
  window.addEventListener('storage', refreshDeliveryFeedback)
  window.addEventListener('focus', refreshDeliveryFeedback)
  window.addEventListener('storage', refreshClientFeedback)
  window.addEventListener('focus', refreshClientFeedback)
  window.addEventListener('storage', refreshQuotes)
  window.addEventListener('focus', refreshQuotes)
  void refreshDeliveryFeedback()
  feedbackTimer = window.setInterval(() => void refreshDeliveryFeedback(), 5000)
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', refreshDeliveryFeedback)
  window.removeEventListener('focus', refreshDeliveryFeedback)
  window.removeEventListener('storage', refreshClientFeedback)
  window.removeEventListener('focus', refreshClientFeedback)
  window.removeEventListener('storage', refreshQuotes)
  window.removeEventListener('focus', refreshQuotes)
  window.clearInterval(feedbackTimer)
})

function statusLabel(status) {
  const match = statuses.find(filter => filter.id === status)
  return match ? tr(...match.label) : tr('新请求', 'New', '新規')
}

function deliveryStatus(brief) {
  const completed = brief.status === 'completed' || deliveryFeedbackByBrief.value.get(brief.id)?.status === 'approved'
  return getDeliveryStatus(brief.deliveryDate, completed)
}

function commissionDelivery(briefId) {
  feedbackRefresh.value
  return getDelivery(briefId)
}

function deliveryStatusLabel(brief) {
  const labels = {
    unscheduled: ['未设置日期', 'Unscheduled', '日付未設定'],
    scheduled: ['按期进行', 'Scheduled', '予定どおり'],
    upcoming: ['临近交付', 'Due soon', '納期が近い'],
    overdue: ['已逾期', 'Overdue', '期限超過'],
    completed: ['已完成', 'Completed', '完了'],
  }
  return tr(...labels[deliveryStatus(brief)])
}

function deliveryRemaining(brief) {
  if (brief.status === 'completed') return tr('项目已交付完成', 'Project delivery completed', 'プロジェクトの納品が完了しました')
  if (deliveryStatus(brief) === 'completed') return tr('客户已确认成品', 'The client approved the delivery', 'クライアントが納品を確認しました')
  const days = getDaysUntilDelivery(brief.deliveryDate)
  if (days === null) return tr('尚未设置约定交付日期', 'No agreed delivery date yet', '納期が設定されていません')
  if (days < 0) return tr(`已逾期 ${Math.abs(days)} 天`, `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`, `${Math.abs(days)}日超過`)
  if (days === 0) return tr('今天交付', 'Due today', '本日が納期')
  return tr(`剩余 ${days} 天`, `${days} day${days === 1 ? '' : 's'} remaining`, `残り${days}日`)
}

function deliveryDateDraft(brief) {
  return deliveryDateDrafts.value.has(brief.id)
    ? deliveryDateDrafts.value.get(brief.id)
    : brief.deliveryDate || ''
}

function updateDeliveryDateDraft(briefId, value) {
  const next = new Map(deliveryDateDrafts.value)
  next.set(briefId, value)
  deliveryDateDrafts.value = next
}

function saveDeliveryDate(brief) {
  emit('save-delivery-date', {
    briefId: brief.id,
    deliveryDate: deliveryDateDraft(brief),
  })
}

function estimateTotal(estimate) {
  if (typeof estimate === 'number') return { amount: estimate, currency: 'USD' }
  if (typeof estimate === 'string') return { amount: Number(estimate), currency: 'USD' }
  return {
    amount: Number(estimate?.total ?? estimate?.amount ?? 0),
    currency: estimate?.currency || 'USD',
  }
}

function formatMoney(amount, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount)
  } catch {
    return `${currency} ${amount.toLocaleString()}`
  }
}

function dateLabel(value) {
  if (!value) return ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function dateTimeLabel(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function deliveryFeedbackHistory(briefId) {
  const feedback = deliveryFeedbackByBrief.value.get(briefId)
  if (!feedback) return []
  if (feedback.submissions.length) return feedback.submissions
  return [{
    decision: feedback.status,
    feedback: feedback.feedback,
    submittedAt: feedback.submittedAt,
  }]
}

function deliveryFeedbackDecisionLabel(decision) {
  return decision === 'approved'
    ? tr('已确认成品', 'Delivery approved', '納品確認済み')
    : tr('提出修改', 'Changes requested', '修正依頼あり')
}

function optionLabel(group, value) {
  const options = props.pricing?.[group]
  const option = Array.isArray(options) ? options.find(item => item.id === value) : null
  if (option) return option.label
  const labels = {
    portrait: ['肖像', 'Portrait', 'ポートレート'],
    character: ['角色插画', 'Character illustration', 'キャラクターイラスト'],
    scene: ['完整场景', 'Full scene', 'フルシーン'],
    small: ['小尺寸', 'Small', '小サイズ'],
    medium: ['中尺寸', 'Medium', '中サイズ'],
    large: ['大尺寸', 'Large', '大サイズ'],
    personal: ['个人用途', 'Personal use', '個人利用'],
    commercial: ['商业用途', 'Commercial use', '商用利用'],
    standard: ['常规排期', 'Flexible schedule', '通常納期'],
    rush: ['加急', 'Rush', '特急'],
  }[value]
  return labels ? tr(...labels) : value || '—'
}

function updateStatus(brief, status) {
  if (brief.status !== status) emit('status-change', { id: brief.id, status })
}

function portalFor(briefId) {
  portalRefresh.value
  return getPortal(briefId)
}

function sendQuote(brief, quote) {
  emit('send-quote', { brief, quote })
  portalRefresh.value += 1
}

function saveMilestones(briefId, milestones) {
  emit('save-milestones', { briefId, milestones })
  portalRefresh.value += 1
}

function saveProjectStages(briefId, payload) {
  const progress = Array.isArray(payload) ? {} : (payload || {})
  const stages = Array.isArray(payload) ? payload : (progress.stages || [])
  emit('save-project-stages', {
    briefId,
    stages,
    currentStage: String(progress.currentStage ?? ''),
    progressDescription: String(progress.progressDescription ?? ''),
    nextStep: String(progress.nextStep ?? ''),
  })
  portalRefresh.value += 1
}

function intakeFor(briefId) {
  intakeRefresh.value
  return intakeByBrief.value.get(briefId) || getIntakeRecord(briefId)
}

function intakeSubmitted(briefId) {
  const record = intakeFor(briefId)
  return record?.status === 'submitted' || Boolean(record?.submittedAt)
}

function persistIntakeRecord(record) {
  try {
    return saveIntakeRecord(record)
  } catch {
    return false
  }
}

function updateIntakeMessage(briefId, message) {
  const next = new Map(intakeMessages.value)
  if (message) next.set(briefId, message)
  else next.delete(briefId)
  intakeMessages.value = next
}

function updateIntakeDraft(briefId, notes) {
  const next = new Map(intakeNotesDrafts.value)
  next.set(briefId, String(notes || ''))
  intakeNotesDrafts.value = next
}

function markIntakeBusy(briefId, busy) {
  const next = new Set(intakeBusy.value)
  if (busy) next.add(briefId)
  else next.delete(briefId)
  intakeBusy.value = next
}

function markIntakeNotesBusy(briefId, busy) {
  const next = new Set(intakeNotesBusy.value)
  if (busy) next.add(briefId)
  else next.delete(briefId)
  intakeNotesBusy.value = next
}

function intakeShareUrl(token) {
  const base = new URL(import.meta.env.BASE_URL, window.location.origin)
  return `${base.href}#/commission-intake/${encodeURIComponent(token)}`
}

async function copyIntakeLink(briefId, event) {
  const field = event.currentTarget.closest('.intake-share-actions')?.querySelector('input')
  if (!field) return

  let copied = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(field.value)
      copied = true
    }
  } catch {
    // Fall back to selecting the link when clipboard access is unavailable.
  }

  if (!copied) {
    field.focus()
    field.select()
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
  }

  const next = new Map(intakeCopyMessages.value)
  next.set(briefId, copied ? 'copied' : 'selected')
  intakeCopyMessages.value = next
}

async function createBriefIntake(brief) {
  if (intakeBusy.value.has(brief.id)) return
  if (intakeFor(brief.id)) return
  markIntakeBusy(brief.id, true)
  updateIntakeMessage(brief.id, '')
  try {
    const questions = getQuestionTemplate(brief.artworkType)
    const created = await createIntake({
      briefId: String(brief.id),
      clientName: brief.clientName || brief.name || '',
      artworkType: brief.artworkType || '',
      questions,
    })
    const record = {
      briefId: String(brief.id),
      token: created.token,
      editorKey: created.editorKey,
      questions,
      answers: {},
      notes: '',
    }
    const next = new Map(intakeByBrief.value)
    next.set(brief.id, record)
    intakeByBrief.value = next
    updateIntakeDraft(brief.id, '')
    intakeRefresh.value += 1
    const savedLocally = persistIntakeRecord(record)
    if (!savedLocally) updateIntakeMessage(brief.id, '需求表已创建，但浏览器无法保存管理密钥。当前页面仍可查看和补充备注，请先复制链接并避免刷新。')
    void refreshIntakes()
  } catch (error) {
    updateIntakeMessage(brief.id, error?.message || '需求收集页面创建失败，请稍后重试。')
  } finally {
    markIntakeBusy(brief.id, false)
  }
}

async function saveBriefIntakeNotes(briefId) {
  if (intakeNotesBusy.value.has(briefId)) return
  const record = intakeFor(briefId)
  if (!record) return
  markIntakeNotesBusy(briefId, true)
  updateIntakeMessage(briefId, '')
  try {
    const notes = intakeNotesDrafts.value.get(briefId) ?? record.notes ?? ''
    const updated = await saveIntakeNotes(record.token, record.editorKey, notes)
    const nextRecord = { ...record, ...updated, briefId: String(briefId), token: record.token, editorKey: record.editorKey }
    const next = new Map(intakeByBrief.value)
    next.set(briefId, nextRecord)
    intakeByBrief.value = next
    updateIntakeDraft(briefId, nextRecord.notes)
    updateIntakeMessage(briefId, persistIntakeRecord(nextRecord)
      ? '内部备注已保存。'
      : '内部备注已保存，但浏览器无法保存管理密钥。请避免刷新页面。')
  } catch (error) {
    updateIntakeMessage(briefId, error?.message || '内部备注保存失败，请稍后重试。')
  } finally {
    markIntakeNotesBusy(briefId, false)
  }
}

async function refreshIntakes(event) {
  if (event && event.type !== 'focus' && event.key !== null) return
  const requestId = ++intakeRequestId
  const records = props.briefs.map(brief => ({ brief, record: intakeFor(brief.id) })).filter(item => item.record)
  const latest = new Map()
  await Promise.all(records.map(async ({ brief, record }) => {
    try {
      const intake = await getIntake(record.token, { owner: true, editorKey: record.editorKey })
      if (!intake) return
      const updated = { ...record, ...intake, briefId: String(brief.id), token: record.token, editorKey: record.editorKey }
      persistIntakeRecord(updated)
      latest.set(brief.id, updated)
      if (!intakeNotesDrafts.value.has(brief.id)) updateIntakeDraft(brief.id, updated.notes)
    } catch {
      // Keep the last saved answers visible while the shared service is unavailable.
    }
  }))
  if (requestId !== intakeRequestId || !latest.size) return
  intakeByBrief.value = new Map([...intakeByBrief.value, ...latest])
  intakeRefresh.value += 1
}

function intakeNotes(briefId, record) {
  intakeRefresh.value
  return intakeNotesDrafts.value.has(briefId) ? intakeNotesDrafts.value.get(briefId) : record?.notes || ''
}

function answerValue(record, question) {
  const answer = record?.answers?.[question.id]
  return typeof answer === 'string' && answer.trim() ? answer : '未填写'
}

watch(() => props.pricing?.artworkTypes?.map(option => option.id).join('|'), () => {
  if (!props.pricing?.artworkTypes?.some(option => option.id === intakeType.value)) {
    intakeType.value = props.pricing?.artworkTypes?.[0]?.id || ''
  }
})

onMounted(() => {
  window.addEventListener('focus', refreshIntakes)
  void refreshIntakes()
  intakeTimer = window.setInterval(() => void refreshIntakes(), 5000)
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshIntakes)
  window.clearInterval(intakeTimer)
})
</script>

<template>
  <section class="commission-inbox" aria-labelledby="commission-inbox-title">
    <div class="inbox-heading">
      <div>
        <span class="inbox-kicker">{{ tr('画室工作台', 'STUDIO DESK', 'アトリエデスク') }}</span>
        <h2 id="commission-inbox-title">{{ tr('委托收件箱', 'Commission inbox', '依頼 inbox') }}</h2>
      </div>
      <p>{{ tr('在这里整理收到的创作想法。', 'Review incoming ideas and keep each request moving.', '届いたアイデアを確認して進めましょう。') }}</p>
    </div>

    <section class="intake-settings clay-card" data-testid="intake-settings-panel">
      <div class="intake-settings-heading">
        <div>
          <h3>{{ tr('客户需求收集', 'Client intake forms', '依頼内容の聞き取り') }}</h3>
          <p>{{ tr('按委托类型保存问题，生成链接后即可请客户补充需求。', 'Save questions by commission type, then share a form with each client.', '依頼タイプごとに質問を保存し、専用フォームを共有できます。') }}</p>
        </div>
        <button class="delivery-link" type="button" data-testid="intake-settings" :aria-expanded="intakeSettingsOpen" @click="intakeSettingsOpen = !intakeSettingsOpen">
          {{ intakeSettingsOpen ? tr('收起问题设置', 'Hide questions', '質問設定を閉じる') : tr('设置需求问题', 'Set intake questions', '質問を設定') }}
        </button>
      </div>
      <div v-if="intakeSettingsOpen" class="intake-settings-body">
        <label class="intake-type-control">
          <span>{{ tr('委托类型', 'Commission type', '依頼タイプ') }}</span>
          <select v-model="intakeType" data-testid="intake-type">
            <option v-for="option in pricing?.artworkTypes || []" :key="option.id" :value="option.id">{{ option.label }}</option>
          </select>
        </label>
        <IntakeTemplateEditor v-if="intakeType" :key="intakeType" :artwork-type="intakeType" />
        <p v-if="!isIntakeApiConfigured()" class="intake-config-hint" role="status">
          {{ tr('共享服务尚未配置。配置 VITE_COMMISSION_APPROVALS_API_URL 后即可生成客户页面。', 'The shared service is not configured. Set VITE_COMMISSION_APPROVALS_API_URL to create client pages.', '共有サービスが未設定です。VITE_COMMISSION_APPROVALS_API_URL を設定するとフォームを作成できます。') }}
        </p>
      </div>
    </section>

    <div class="inbox-tabs" role="tablist" :aria-label="tr('按制作阶段筛选', 'Filter by production phase', '制作段階で絞り込む')">
      <button
        v-for="filter in phases"
        :key="filter.id"
        class="inbox-tab"
        :class="{ active: activeFilter === filter.id }"
        type="button"
        role="tab"
        :aria-selected="activeFilter === filter.id"
        :data-testid="`inbox-filter-${filter.id}`"
        @click="activeFilter = filter.id"
      >
        {{ tr(...filter.label) }}
        <span class="tab-count">{{ phaseCounts.get(filter.id) }}</span>
      </button>
    </div>

    <div class="delivery-controls">
      <div class="inbox-tabs delivery-tabs" role="tablist" :aria-label="tr('按交付状态筛选', 'Filter by delivery status', '納期ステータスで絞り込む')">
        <button
          v-for="filter in [
            { id: 'all', label: ['全部交付状态', 'All delivery statuses', 'すべての納期'] },
            { id: 'upcoming', label: ['临近交付', 'Due soon', '納期が近い'] },
            { id: 'overdue', label: ['已逾期', 'Overdue', '期限超過'] },
            { id: 'completed', label: ['已完成', 'Completed', '完了'] },
          ]"
          :key="filter.id"
          class="inbox-tab"
          :class="{ active: activeDeliveryFilter === filter.id }"
          type="button"
          role="tab"
          :aria-selected="activeDeliveryFilter === filter.id"
          :data-testid="filter.id === 'all' ? 'delivery-filter-all' : `delivery-filter-${filter.id}`"
          @click="activeDeliveryFilter = filter.id"
        >
          {{ tr(...filter.label) }}
          <span class="tab-count">{{ statusFilteredBriefs.filter(brief => filter.id === 'all' || deliveryStatus(brief) === filter.id).length }}</span>
        </button>
      </div>
      <label class="delivery-sort-control">
        <span>{{ tr('交付日期排序', 'Sort by delivery date', '納期順') }}</span>
        <select v-model="deliverySort" data-testid="delivery-sort">
          <option value="asc">{{ tr('由近到远', 'Soonest first', '近い順') }}</option>
          <option value="desc">{{ tr('由远到近', 'Latest first', '遠い順') }}</option>
        </select>
      </label>
    </div>

    <p class="inbox-result-count" data-testid="commission-inbox-result-count" :data-count="visibleBriefs.length">
      {{ tr(`当前显示 ${visibleBriefs.length} 条委托`, `Showing ${visibleBriefs.length} commission${visibleBriefs.length === 1 ? '' : 's'}`, `表示中の依頼: ${visibleBriefs.length} 件`) }}
    </p>

    <div v-if="visibleBriefs.length" class="brief-list">
      <article v-for="brief in visibleBriefs" :key="brief.id" class="brief-card clay-card" data-testid="commission-inbox-item">
        <div class="brief-topline">
          <div class="brief-client">
            <span class="brief-avatar" aria-hidden="true">{{ (brief.clientName || brief.name || '?').trim().slice(0, 1).toUpperCase() }}</span>
            <div>
              <h3>{{ brief.clientName || brief.name || tr('未填写姓名', 'Unnamed client', '名前なし') }}</h3>
              <a v-if="brief.email" class="brief-email" :href="`mailto:${brief.email}`">{{ brief.email }}</a>
            </div>
          </div>
          <div class="brief-topline-badges">
            <span class="client-feedback-count" :data-testid="`client-feedback-card-count-${brief.id}`">未完成修改 {{ openClientFeedbackCount(brief.id) }} 条</span>
            <span class="status-pill" :class="`status-${brief.status || 'new'}`">{{ statusLabel(brief.status || 'new') }}</span>
          </div>
        </div>

        <p class="brief-idea">{{ brief.idea }}</p>

        <dl class="brief-details">
          <div>
            <dt>{{ tr('作品类型', 'Artwork', '作品タイプ') }}</dt>
            <dd>{{ optionLabel('artworkTypes', brief.artworkType) }}</dd>
          </div>
          <div>
            <dt>{{ tr('尺寸', 'Size', 'サイズ') }}</dt>
            <dd>{{ optionLabel('sizes', brief.size) }}</dd>
          </div>
          <div>
            <dt>{{ tr('用途', 'Usage', '用途') }}</dt>
            <dd>{{ optionLabel('usages', brief.usage) }}</dd>
          </div>
          <div>
            <dt>{{ tr('期望交付', 'Wanted by', '希望納期') }}</dt>
            <dd>{{ optionLabel('deadlines', brief.deadline) }}</dd>
          </div>
        </dl>

        <section class="delivery-deadline-panel" :data-testid="`delivery-deadline-${brief.id}`">
          <div class="delivery-deadline-summary">
            <div>
              <strong>{{ tr('约定交付日期', 'Agreed delivery date', '合意した納期') }}</strong>
              <time v-if="brief.deliveryDate" :datetime="brief.deliveryDate">{{ dateLabel(brief.deliveryDate) }}</time>
              <span v-else>{{ tr('尚未设置', 'Not set', '未設定') }}</span>
            </div>
            <span class="delivery-status-pill" :class="`delivery-status-${deliveryStatus(brief)}`" :data-testid="`delivery-status-${brief.id}`">
              {{ deliveryStatusLabel(brief) }}
            </span>
          </div>
          <p class="delivery-remaining" :data-testid="`delivery-remaining-${brief.id}`">{{ deliveryRemaining(brief) }}</p>
          <CommissionDeliveryPanel
            :project-id="brief.id"
            :delivery="commissionDelivery(brief.id)"
            :completed="brief.status === 'completed'"
            @complete="updateStatus(brief, 'completed')"
          />
          <div class="delivery-date-editor">
            <label :for="`delivery-date-${brief.id}`">{{ tr('设置或修改交付日期', 'Set or change the delivery date', '納期を設定または変更') }}</label>
            <input
              :id="`delivery-date-${brief.id}`"
              :value="deliveryDateDraft(brief)"
              :data-testid="`delivery-date-input-${brief.id}`"
              type="date"
              @input="updateDeliveryDateDraft(brief.id, $event.target.value)"
            />
            <button
              class="delivery-date-save"
              type="button"
              :data-testid="`save-delivery-date-${brief.id}`"
              @click="saveDeliveryDate(brief)"
            >
              {{ tr('保存日期', 'Save date', '納期を保存') }}
            </button>
          </div>
        </section>

        <div v-if="brief.workReference" class="brief-work-reference" data-testid="commission-inbox-work-reference">
          <strong>{{ tr('参考作品', 'Artwork reference', '参考作品') }}</strong>
          <a :href="brief.workReference.url" target="_blank" rel="noopener noreferrer" data-testid="commission-inbox-work-reference-link">
            <span>{{ brief.workReference.title }} ↗</span>
            <small>{{ brief.workReference.url }}</small>
          </a>
        </div>

        <ul v-if="brief.references?.length" class="brief-references" :aria-label="tr('参考链接', 'Reference links', '参考リンク')">
          <li v-for="(reference, index) in brief.references" :key="`${reference}-${index}`">
            <a :href="reference" target="_blank" rel="noopener noreferrer">{{ tr('参考链接', 'Reference', '参考') }} {{ index + 1 }} ↗</a>
          </li>
        </ul>

        <div class="brief-bottomline">
          <div class="brief-estimate">
            <span>{{ tr('参考估价', 'Indicative estimate', '参考見積もり') }}</span>
            <strong>{{ formatMoney(estimateTotal(brief.estimate).amount, estimateTotal(brief.estimate).currency) }}</strong>
            <small>{{ tr('待沟通确认，不是正式报价', 'To discuss and confirm; not an accepted quote', '相談後に確定する目安です') }}</small>
            <ul v-if="brief.estimate?.lineItems?.length" class="estimate-lines">
              <li v-for="line in brief.estimate.lineItems" :key="line.key">
                <span>{{ line.label }}</span><span>{{ formatMoney(line.amount, brief.estimate.currency || 'USD') }}</span>
              </li>
            </ul>
          </div>
          <div v-if="confirmedQuotes.get(brief.id)" class="brief-confirmed-quote" :data-testid="`confirmed-quote-${brief.id}`">
            <span>{{ tr('客户已确认报价', 'Client-approved quote', '依頼者が確認した見積もり') }}</span>
            <strong>{{ formatMoney(confirmedQuotes.get(brief.id).quoteVersion.calculation.totalCents / 100, confirmedQuotes.get(brief.id).quoteVersion.calculation.currency) }}</strong>
          </div>
          <div v-if="draftQuotes.get(brief.id) && !confirmedQuotes.get(brief.id)" class="brief-draft-quote" :data-testid="`quote-draft-total-${brief.id}`">
            <span>{{ tr('当前报价草稿', 'Current quote draft', '見積もりの下書き') }}</span>
            <strong>{{ formatMoney(draftQuotes.get(brief.id).totalCents / 100, draftQuotes.get(brief.id).currency) }}</strong>
            <small>{{ tr('仅创作者可见，生成报价单后可发给客户确认', 'Only you can see this draft; generate a quote to share it with the client.', '下書きは依頼者に表示されません。見積書を作成して共有してください。') }}</small>
          </div>
          <p v-if="latestQuotes.get(brief.id)" class="brief-quote-status" :data-testid="`quote-status-${brief.id}`">
            {{ quoteStatusLabel(brief.id) }}
          </p>
          <label class="status-control">
            <span>{{ tr('更新进度', 'Update status', 'ステータスを更新') }}</span>
            <select :value="brief.status || 'new'" :aria-label="`${tr('更新', 'Update status for', 'ステータスを更新')}: ${brief.clientName || brief.name || brief.id}`" :data-testid="`inbox-status-${brief.id}`" @change="updateStatus(brief, $event.target.value)">
              <option v-for="filter in statuses" :key="filter.id" :value="filter.id">{{ tr(...filter.label) }}</option>
            </select>
          </label>
          <RouterLink class="delivery-link quote-link" :to="`/commission-progress/${encodeURIComponent(brief.id)}`" :data-testid="`commission-progress-${brief.id}`">
            {{ tr('查看客户进度页', 'Open client progress page', '依頼者向け進捗ページを開く') }} →
          </RouterLink>
          <RouterLink class="delivery-link quote-link" :to="`/commission-quotes/${encodeURIComponent(brief.id)}`" :data-testid="`quote-editor-${brief.id}`">
            {{ draftQuotes.get(brief.id) ? tr('继续编辑报价草稿', 'Continue editing quote draft', '見積もりの下書きを編集') : tr('编辑分项报价', 'Edit itemized quote', '見積もりを作成') }} →
          </RouterLink>
          <RouterLink
            v-if="latestQuotes.get(brief.id)"
            class="delivery-link quote-print-link"
            :to="`/commission-quotes/${encodeURIComponent(brief.id)}/print/${encodeURIComponent(latestQuotes.get(brief.id).id)}`"
            :data-testid="`quote-print-latest-${brief.id}`"
          >
            {{ tr(`查看 / 复制第 ${latestQuotes.get(brief.id).version} 版报价单`, `View / copy quote v${latestQuotes.get(brief.id).version}`, `第${latestQuotes.get(brief.id).version}版見積書を表示 / コピー`) }} →
          </RouterLink>
          <RouterLink class="delivery-link quote-link" :to="`/commission-payments/${encodeURIComponent(brief.id)}`" data-testid="commission-payments-link">
            {{ tr('收款记录', 'Payment records', '入金記録') }} →
          </RouterLink>
          <RouterLink class="delivery-link quote-link" :to="`/commission-invoices/${encodeURIComponent(brief.id)}`" :data-testid="`commission-invoice-link-${brief.id}`">
            {{ getInvoice(brief.id) ? tr('编辑收款单', 'Edit invoice', '請求書を編集') : tr('生成收款单', 'Create invoice', '請求書を作成') }} →
          </RouterLink>
          <RouterLink
            class="delivery-link contact-sheet-link"
            :to="{ path: '/contact-sheet', query: { projectId: brief.id, projectName: brief.clientName || brief.name || brief.id } }"
            :data-testid="`contact-sheet-${brief.id}`"
          >
            制作选图册 →
          </RouterLink>
        </div>
        <section class="intake-commission" :data-testid="`intake-commission-${brief.id}`">
          <template v-if="intakeFor(brief.id)">
            <div class="intake-commission-heading">
              <div>
                <strong>{{ tr('委托需求收集', 'Client intake', '依頼内容の聞き取り') }}</strong>
                <span>{{ tr('客户可通过此链接补充需求', 'Share this link with the client', 'このリンクを依頼者に共有') }}</span>
              </div>
              <a class="delivery-link" :href="intakeShareUrl(intakeFor(brief.id).token)" target="_blank" rel="noopener noreferrer" :data-testid="`intake-open-${brief.id}`">
                {{ tr('打开填写页面', 'Open form', 'フォームを開く') }} →
              </a>
            </div>
            <p class="intake-submission-status" :data-testid="`intake-status-${brief.id}`">
              <span class="status-pill" :class="intakeSubmitted(brief.id) ? 'intake-status-submitted' : 'intake-status-pending'">
                {{ intakeSubmitted(brief.id) ? tr('客户已提交', 'Client submitted', '依頼者が送信済み') : tr('等待客户填写', 'Waiting for client', '依頼者の入力待ち') }}
              </span>
              <time
                v-if="intakeSubmitted(brief.id) && intakeFor(brief.id).submittedAt"
                :datetime="intakeFor(brief.id).submittedAt"
                :data-testid="`intake-submitted-at-${brief.id}`"
              >{{ dateTimeLabel(intakeFor(brief.id).submittedAt) }}</time>
            </p>
            <div class="intake-share-actions">
              <label class="intake-share-field">
                <span>{{ tr('分享链接', 'Share link', '共有リンク') }}</span>
                <input :value="intakeShareUrl(intakeFor(brief.id).token)" readonly data-testid="intake-share-url" @focus="$event.target.select()" />
              </label>
              <button class="delivery-link" type="button" :data-testid="`intake-copy-link-${brief.id}`" @click="copyIntakeLink(brief.id, $event)">
                {{ tr('复制链接', 'Copy link', 'リンクをコピー') }}
              </button>
              <p v-if="intakeCopyMessages.get(brief.id)" class="intake-copy-message" role="status">
                {{ intakeCopyMessages.get(brief.id) === 'copied'
                  ? tr('已复制链接。', 'Link copied.', 'リンクをコピーしました。')
                  : tr('链接已选中，请复制。', 'Link selected. Copy it to share.', 'リンクを選択しました。コピーして共有してください。') }}
              </p>
            </div>
            <dl v-if="intakeFor(brief.id).questions?.length" class="intake-answer-list">
              <div v-for="question in intakeFor(brief.id).questions" :key="question.id">
                <dt>{{ question.label }}</dt>
                <dd :data-testid="`intake-answer-value-${question.id}`">{{ answerValue(intakeFor(brief.id), question) }}</dd>
              </div>
            </dl>
            <label class="intake-notes-field">
              <span>{{ tr('创作者内部备注', 'Internal notes for the artist', 'アーティスト用メモ') }}</span>
              <textarea
                :value="intakeNotes(brief.id, intakeFor(brief.id))"
                data-testid="intake-internal-notes"
                maxlength="4000"
                rows="3"
                :placeholder="tr('记录只供自己查看的沟通重点。', 'Keep private notes for your own reference.', '自分だけが見るメモを記録します。')"
                @input="updateIntakeDraft(brief.id, $event.target.value)"
              ></textarea>
            </label>
            <div class="intake-notes-actions">
              <button class="delivery-link" type="button" data-testid="intake-notes-save" :disabled="intakeNotesBusy.has(brief.id)" @click="saveBriefIntakeNotes(brief.id)">
                {{ intakeNotesBusy.has(brief.id) ? tr('正在保存…', 'Saving…', '保存中…') : tr('保存内部备注', 'Save internal notes', 'メモを保存') }}
              </button>
              <p v-if="intakeMessages.get(brief.id)" class="intake-message" role="status">{{ intakeMessages.get(brief.id) }}</p>
            </div>
          </template>
          <div v-else class="intake-create-row">
            <p>{{ tr('创建专属需求页面，让客户补充创作方向和交付要求。', 'Create a private form for the client to clarify their creative direction and delivery needs.', '専用フォームを作成し、制作の希望や納品条件を確認します。') }}</p>
            <button class="delivery-link" type="button" data-testid="intake-create" :disabled="intakeBusy.has(brief.id)" @click="createBriefIntake(brief)">
              {{ intakeBusy.has(brief.id) ? tr('正在创建…', 'Creating…', '作成中…') : tr('生成需求收集页面', 'Create intake form', '聞き取りフォームを作成') }} →
            </button>
            <p v-if="intakeMessages.get(brief.id)" class="intake-message" role="alert">{{ intakeMessages.get(brief.id) }}</p>
          </div>
        </section>
        <time v-if="brief.createdAt" class="brief-date" :datetime="brief.createdAt">{{ tr('收到', 'Received', '受信') }} · {{ dateLabel(brief.createdAt) }}</time>
        <section
          v-if="deliveryFeedbackByBrief.get(brief.id)"
          class="delivery-feedback-summary"
          :data-testid="`delivery-feedback-summary-${brief.id}`"
          :aria-label="tr('客户最近交付反馈', 'Latest client delivery feedback', 'クライアントからの最新納品フィードバック')"
        >
          <div class="delivery-feedback-summary-heading">
            <strong :data-testid="`delivery-feedback-status-${brief.id}`">
              {{ tr('最近反馈', 'Latest feedback', '最新のフィードバック') }} ·
              {{ deliveryFeedbackByBrief.get(brief.id).status === 'approved' ? tr('已确认成品', 'Delivery approved', '納品確認済み') : tr('需要修改', 'Changes requested', '修正依頼あり') }}
            </strong>
            <time
              :datetime="deliveryFeedbackByBrief.get(brief.id).submittedAt"
              :data-testid="`delivery-feedback-submitted-at-${brief.id}`"
            >{{ dateTimeLabel(deliveryFeedbackByBrief.get(brief.id).submittedAt) }}</time>
          </div>
          <p :data-testid="`delivery-feedback-content-${brief.id}`">
            {{ deliveryFeedbackByBrief.get(brief.id).feedback || tr('客户已确认成品。', 'The client approved the finished artwork.', 'クライアントが完成作品を確認しました。') }}
          </p>
          <details v-if="deliveryFeedbackHistory(brief.id).length" class="delivery-feedback-history">
            <summary>{{ tr('查看反馈历史', 'View feedback history', 'フィードバック履歴を見る') }} ({{ deliveryFeedbackHistory(brief.id).length }})</summary>
            <ol :data-testid="`delivery-feedback-history-${brief.id}`">
              <li
                v-for="(submission, index) in deliveryFeedbackHistory(brief.id)"
                :key="`${submission.submittedAt}-${index}`"
                :data-testid="`delivery-feedback-history-entry-${brief.id}-${index}`"
              >
                <div class="delivery-feedback-history-heading">
                  <strong :data-testid="`delivery-feedback-history-status-${brief.id}-${index}`">{{ deliveryFeedbackDecisionLabel(submission.decision) }}</strong>
                  <time v-if="submission.submittedAt" :datetime="submission.submittedAt">{{ dateTimeLabel(submission.submittedAt) }}</time>
                </div>
                <p :data-testid="`delivery-feedback-history-content-${brief.id}-${index}`">
                  {{ submission.feedback || tr('客户已确认成品。', 'The client approved the finished artwork.', 'クライアントが完成作品を確認しました。') }}
                </p>
              </li>
            </ol>
          </details>
        </section>
        <ProofGallerySummary :project-id="brief.id" />
        <ClientFeedbackPanel :project-id="brief.id" @changed="clientFeedbackRefresh += 1" />
        <ArtistQuoteControls
          :brief="brief"
          :portal="portalFor(brief.id)"
          @send-quote="sendQuote(brief, $event)"
          @save-milestones="saveMilestones(brief.id, $event)"
        />
        <CommissionStages
          :stages="portalFor(brief.id)?.projectStages || []"
          :current-stage="portalFor(brief.id)?.currentStage || ''"
          :progress-description="portalFor(brief.id)?.progressDescription || ''"
          :next-step="portalFor(brief.id)?.nextStep || ''"
          editable
          :save-state="props.stageSaveStates[brief.id]"
          @save="saveProjectStages(brief.id, $event)"
        />
        <CommissionApprovalManager :brief="brief" />
        <RevisionPinBoard
          :brief-id="brief.id"
          :author="tr('艺术家', 'Artist', 'アーティスト')"
          :project-label="brief.clientName || brief.name || brief.id"
          artist-view
        />
        <ClientShortlistPanel
          :brief-id="brief.id"
          :project-label="brief.clientName || brief.name || brief.id"
        />
      </article>
    </div>
    <div v-else class="inbox-empty clay-card" data-testid="commission-inbox-empty">
      <span aria-hidden="true">✦</span>
      <h3>{{ props.briefs.length
        ? tr('没有符合筛选条件的委托', 'No commissions match these filters', '条件に合う依頼はありません')
        : tr('这里暂时很安静', 'Nothing here yet', 'まだ依頼はありません') }}</h3>
      <p>{{ props.briefs.length
        ? tr('请尝试选择其他进度或交付状态。', 'Try another progress phase or delivery status.', '進捗または納期の条件を変更してください。')
        : tr('新的委托请求会出现在这个列表。', 'New commission requests will appear here.', '新しい依頼がここに表示されます。') }}</p>
    </div>
  </section>
</template>

<style scoped>
.commission-inbox { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; }
.inbox-heading { display: flex; justify-content: space-between; align-items: end; gap: 1rem; }
.inbox-heading h2 { font-size: clamp(1.5rem, 3vw, 2rem); }
.inbox-heading p { max-width: 24rem; color: var(--c-muted); }
.inbox-kicker { color: var(--c-primary-deep); font-size: .7rem; letter-spacing: .16em; font-weight: 900; }
.inbox-tabs { display: flex; gap: .55rem; overflow-x: auto; }
.inbox-result-count { margin: -.45rem 0 -.5rem; color: var(--c-muted); font-size: .82rem; font-weight: 800; }
.delivery-controls { display: flex; align-items: end; justify-content: space-between; gap: 1rem; }
.delivery-tabs { min-width: 0; }
.delivery-sort-control { display: grid; flex: 0 0 auto; gap: .3rem; color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.delivery-sort-control select { min-width: 9rem; padding: .55rem .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-card); color: var(--c-text); font: inherit; font-weight: 800; }
.inbox-tab { display: inline-flex; align-items: center; gap: .5rem; border: 1px solid var(--c-line); border-radius: 999px; padding: .55rem .9rem; color: var(--c-muted); white-space: nowrap; font-weight: 800; }
.inbox-tab.active { background: var(--c-primary); color: #fff; border-color: transparent; }
.tab-count { display: grid; place-items: center; min-width: 1.35rem; height: 1.35rem; border-radius: 50%; background: color-mix(in srgb, var(--c-card) 80%, transparent); color: var(--c-text); font-size: .72rem; }
.brief-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
.brief-card { padding: clamp(1rem, 3vw, 1.5rem); }
.brief-topline, .brief-bottomline, .brief-client { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.brief-topline-badges { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: .5rem; }
.client-feedback-count { padding: .32rem .65rem; border-radius: 999px; background: color-mix(in srgb, var(--c-primary) 14%, var(--c-card)); color: var(--c-primary-deep); font-size: .76rem; font-weight: 850; white-space: nowrap; }
.quote-link { background: var(--c-primary-soft); }
.quote-print-link { background: var(--c-secondary-soft); }
.brief-confirmed-quote, .brief-draft-quote { display: grid; gap: .2rem; min-width: 10rem; padding: .65rem .8rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg-soft); }
.brief-confirmed-quote span, .brief-draft-quote span, .brief-draft-quote small { color: var(--c-muted); font-size: .76rem; }
.brief-confirmed-quote strong, .brief-draft-quote strong { color: var(--c-primary-deep); font-variant-numeric: tabular-nums; }
.brief-draft-quote small { max-width: 19rem; line-height: 1.4; }
.brief-quote-status { margin: 0; padding: .55rem .75rem; border-radius: 12px; background: var(--c-bg-soft); color: var(--c-muted); font-size: .8rem; font-weight: 800; }
.brief-client { justify-content: start; min-width: 0; }
.brief-avatar { display: grid; place-items: center; width: 2.7rem; height: 2.7rem; flex: 0 0 auto; border-radius: 50%; background: var(--c-secondary-soft); color: var(--c-primary-deep); font-family: var(--font-heading); font-size: 1.15rem; }
.brief-client h3 { font-size: 1.1rem; }
.brief-email { color: var(--c-muted); font-size: .88rem; overflow-wrap: anywhere; }
.status-pill { padding: .32rem .75rem; border-radius: 999px; background: var(--c-secondary-soft); font-size: .78rem; font-weight: 900; white-space: nowrap; }
.status-new { background: color-mix(in srgb, var(--c-peach) 45%, var(--c-card)); }
.status-discussing { background: color-mix(in srgb, var(--c-sky) 45%, var(--c-card)); }
.status-accepted { background: color-mix(in srgb, var(--c-mint) 55%, var(--c-card)); }
.status-completed { background: color-mix(in srgb, var(--c-mint) 72%, var(--c-card)); }
.brief-idea { margin: 1rem 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.delivery-feedback-summary { display: grid; gap: .5rem; margin-top: 1rem; padding: .85rem 1rem; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-bg-soft); }
.delivery-feedback-summary-heading { display: flex; align-items: baseline; justify-content: space-between; gap: .8rem; }
.delivery-feedback-summary-heading strong { color: var(--c-primary-deep); font-size: .88rem; }
.delivery-feedback-summary-heading time { color: var(--c-muted); font-size: .76rem; }
.delivery-feedback-summary p { margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.delivery-feedback-history { border-top: 1px solid var(--c-line); padding-top: .65rem; }
.delivery-feedback-history summary { width: fit-content; color: var(--c-primary-deep); cursor: pointer; font-size: .84rem; font-weight: 650; }
.delivery-feedback-history ol { display: grid; gap: .7rem; margin: .75rem 0 0; padding-left: 1.2rem; }
.delivery-feedback-history li { padding-left: .2rem; }
.delivery-feedback-history-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .5rem; }
.delivery-feedback-history-heading strong { font-size: .82rem; }
.delivery-feedback-history-heading time { color: var(--c-muted); font-size: .74rem; }
.delivery-feedback-summary .delivery-feedback-history p { margin-top: .25rem; }
.brief-details { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .65rem; padding: .85rem; border-radius: 16px; background: var(--c-bg-soft); }
.brief-details div { min-width: 0; }
.brief-details dt { color: var(--c-muted); font-size: .72rem; font-weight: 800; }
.brief-details dd { font-weight: 800; overflow-wrap: anywhere; }
.delivery-deadline-panel { display: grid; gap: .7rem; margin-top: .85rem; padding: .9rem 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.delivery-deadline-summary { display: flex; align-items: center; justify-content: space-between; gap: .8rem; }
.delivery-deadline-summary > div { display: grid; gap: .2rem; }
.delivery-deadline-summary > div strong { font-size: .9rem; }
.delivery-deadline-summary time, .delivery-deadline-summary > div > span { color: var(--c-muted); font-size: .82rem; }
.delivery-status-pill { padding: .3rem .7rem; border-radius: 999px; background: var(--c-secondary-soft); font-size: .76rem; font-weight: 900; white-space: nowrap; }
.delivery-status-unscheduled { background: var(--c-secondary-soft); }
.delivery-status-scheduled { background: color-mix(in srgb, var(--c-mint) 40%, var(--c-card)); }
.delivery-status-upcoming { background: color-mix(in srgb, var(--c-peach) 55%, var(--c-card)); }
.delivery-status-overdue { background: color-mix(in srgb, #e89a9a 45%, var(--c-card)); }
.delivery-status-completed { background: color-mix(in srgb, var(--c-mint) 65%, var(--c-card)); }
.delivery-remaining { margin: 0; color: var(--c-primary-deep); font-size: .85rem; font-weight: 800; }
.delivery-date-editor { display: flex; flex-wrap: wrap; align-items: end; gap: .55rem; }
.delivery-date-editor label { flex: 1 1 100%; color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.delivery-date-editor input { min-height: 42px; padding: .5rem .7rem; border: 1px solid var(--c-line); border-radius: 11px; background: var(--c-card); color: var(--c-text); font: inherit; }
.delivery-date-save { min-height: 42px; padding: .5rem .85rem; border: 1px solid var(--c-line); border-radius: 11px; background: var(--c-primary-soft); color: var(--c-primary-deep); font: inherit; font-weight: 900; cursor: pointer; }
.brief-work-reference { display: grid; gap: .35rem; margin-top: .8rem; padding: .75rem .85rem; border-radius: 14px; background: var(--c-secondary-soft); overflow-wrap: anywhere; }
.brief-work-reference > strong { color: var(--c-muted); font-size: .75rem; }
.brief-work-reference a { display: grid; gap: .2rem; color: var(--c-text); font-size: .85rem; font-weight: 800; }
.brief-work-reference small { color: var(--c-muted); font-size: .75rem; font-weight: 500; }
.brief-references { display: flex; flex-wrap: wrap; list-style: none; gap: .5rem; margin-top: .8rem; }
.brief-references a { display: inline-flex; padding: .25rem .65rem; border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .8rem; font-weight: 800; }
.brief-bottomline { align-items: end; margin-top: 1rem; }
.brief-estimate { display: grid; }
.brief-estimate span, .brief-estimate small, .status-control span { color: var(--c-muted); font-size: .78rem; }
.brief-estimate strong { color: var(--c-primary-deep); font-family: var(--font-heading); font-size: 1.35rem; }
.brief-estimate small { max-width: 26rem; }
.estimate-lines { display: grid; gap: .15rem; list-style: none; margin-top: .45rem; max-width: 27rem; }
.estimate-lines li { display: flex; justify-content: space-between; gap: .75rem; color: var(--c-muted); font-size: .78rem; }
.estimate-lines li span:first-child { overflow-wrap: anywhere; }
.status-control { display: grid; gap: .3rem; }
.status-control select { min-width: 10rem; padding: .55rem .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-card); color: var(--c-text); font: inherit; font-weight: 800; }
.delivery-link { display: inline-flex; align-items: center; justify-content: center; min-height: 42px; padding: .55rem .85rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-primary-soft); color: var(--c-primary-deep); font-weight: 900; text-decoration: none; white-space: nowrap; }
.contact-sheet-link { background: var(--c-secondary-soft); }
.delivery-link:hover { filter: brightness(.97); }
.delivery-link:focus-visible { outline: 3px solid var(--c-primary); outline-offset: 3px; }
.intake-settings, .intake-commission { display: grid; gap: .8rem; margin-top: 1rem; padding: 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.intake-settings-heading, .intake-commission-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.intake-settings-heading h3 { margin: 0; font-size: 1rem; }
.intake-settings-heading p, .intake-commission-heading span, .intake-create-row p { margin: .25rem 0 0; color: var(--c-muted); font-size: .84rem; line-height: 1.5; }
.intake-settings-body, .intake-create-row { display: grid; gap: .8rem; }
.intake-type-control, .intake-share-field, .intake-notes-field { display: grid; gap: .35rem; font-size: .82rem; font-weight: 800; }
.intake-type-control select, .intake-share-field input, .intake-notes-field textarea { box-sizing: border-box; width: 100%; padding: .65rem .75rem; border: 1px solid var(--c-line); border-radius: 11px; background: var(--c-card); color: var(--c-text); font: inherit; }
.intake-notes-field textarea { resize: vertical; line-height: 1.5; }
.intake-share-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: .55rem; }
.intake-copy-message { grid-column: 1 / -1; margin: 0; color: var(--c-primary-deep); font-size: .8rem; }
.intake-config-hint, .intake-message { margin: 0; color: var(--c-primary-deep); font-size: .82rem; line-height: 1.5; }
.intake-commission-heading strong { display: block; font-size: .92rem; }
.intake-share-field input { color: var(--c-muted); font-size: .8rem; }
.intake-submission-status { display: flex; align-items: center; gap: .6rem; margin: 0; }
.intake-submission-status time { color: var(--c-muted); font-size: .78rem; }
.intake-status-submitted { background: color-mix(in srgb, var(--c-mint) 65%, var(--c-card)); }
.intake-status-pending { background: var(--c-secondary-soft); }
.intake-answer-list { display: grid; gap: .55rem; margin: 0; }
.intake-answer-list > div { padding: .7rem .8rem; border-radius: 12px; background: var(--c-card); }
.intake-answer-list dt { color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.intake-answer-list dd { margin: .25rem 0 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.intake-notes-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .7rem; }
.intake-create-row .delivery-link { justify-self: start; }
.brief-date { display: block; margin-top: .75rem; color: var(--c-muted); font-size: .75rem; }
.inbox-empty { display: grid; justify-items: center; gap: .4rem; padding: 3rem 1rem; text-align: center; }
.inbox-empty > span { color: var(--c-primary); font-size: 2rem; }
.inbox-empty p { color: var(--c-muted); }
@media (max-width: 680px) {
  .inbox-heading { display: grid; }
  .delivery-controls { align-items: stretch; flex-direction: column; }
  .delivery-sort-control select { width: 100%; }
  .delivery-deadline-summary { align-items: start; flex-direction: column; }
  .brief-details { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .brief-topline { align-items: start; }
  .brief-topline-badges { justify-content: flex-start; }
  .delivery-feedback-summary-heading { align-items: start; flex-direction: column; gap: .25rem; }
  .delivery-feedback-history-heading { align-items: start; flex-direction: column; gap: .15rem; }
  .brief-bottomline { align-items: stretch; flex-direction: column; }
  .status-control select { width: 100%; }
  .intake-settings-heading, .intake-commission-heading { align-items: stretch; flex-direction: column; }
  .intake-commission-heading .delivery-link { align-self: start; }
  .intake-share-actions { grid-template-columns: 1fr; }
  .intake-share-actions > .delivery-link { justify-self: start; }
}
</style>
