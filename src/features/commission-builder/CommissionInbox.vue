<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../../i18n.js'
import ArtistQuoteControls from '../client-portal/ArtistQuoteControls.vue'
import CommissionApprovalManager from '../commission-approvals/CommissionApprovalManager.vue'
import { getPortal } from '../client-portal/store.js'
import { getQuoteVersions } from '../commission-quotes/model.js'
import ClientShortlistPanel from '../client-shortlists/ClientShortlistPanel.vue'
import RevisionPinBoard from '../image-pin-feedback-ui/RevisionPinBoard.vue'
import { getDeliveryFeedback, DELIVERY_FEEDBACK_KEY } from '../client-delivery-gallery/store.js'
import { fetchSharedDeliveryFeedback, sharedDeliveryGalleryEnabled } from '../client-delivery-gallery/api.js'
import { getDelivery, DELIVERIES_KEY } from '../delivery-gallery/store.js'

const props = defineProps({
  briefs: { type: Array, default: () => [] },
  pricing: { type: Object, default: null },
})
const emit = defineEmits(['status-change', 'send-quote', 'save-milestones'])
const portalRefresh = ref(0)
const feedbackRefresh = ref(0)
const remoteDeliveryFeedback = ref(new Map())
let feedbackRequestId = 0
let feedbackTimer

const filters = [
  { id: 'new', label: ['新请求', 'New', '新規'] },
  { id: 'discussing', label: ['沟通中', 'Discussing', '相談中'] },
  { id: 'accepted', label: ['已接受', 'Accepted', '受注済み'] },
]
const activeFilter = ref('new')
const visibleBriefs = computed(() => props.briefs.filter(brief => (brief.status || 'new') === activeFilter.value))
const latestQuotes = computed(() => new Map(props.briefs.map(brief => [brief.id, getQuoteVersions(brief.id).at(-1) || null])))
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

onMounted(() => {
  window.addEventListener('storage', refreshDeliveryFeedback)
  window.addEventListener('focus', refreshDeliveryFeedback)
  void refreshDeliveryFeedback()
  feedbackTimer = window.setInterval(() => void refreshDeliveryFeedback(), 5000)
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', refreshDeliveryFeedback)
  window.removeEventListener('focus', refreshDeliveryFeedback)
  window.clearInterval(feedbackTimer)
})

function statusLabel(status) {
  const match = filters.find(filter => filter.id === status)
  return match ? tr(...match.label) : tr('新请求', 'New', '新規')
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
  const date = new Date(value)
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

    <div class="inbox-tabs" role="tablist" :aria-label="tr('按进度筛选', 'Filter by status', 'ステータスで絞り込む')">
      <button
        v-for="filter in filters"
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
        <span class="tab-count">{{ briefs.filter(brief => (brief.status || 'new') === filter.id).length }}</span>
      </button>
    </div>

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
          <span class="status-pill" :class="`status-${brief.status || 'new'}`">{{ statusLabel(brief.status || 'new') }}</span>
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
          <label class="status-control">
            <span>{{ tr('更新进度', 'Update status', 'ステータスを更新') }}</span>
            <select :value="brief.status || 'new'" :aria-label="`${tr('更新', 'Update status for', 'ステータスを更新')}: ${brief.clientName || brief.name || brief.id}`" :data-testid="`inbox-status-${brief.id}`" @change="updateStatus(brief, $event.target.value)">
              <option v-for="filter in filters" :key="filter.id" :value="filter.id">{{ tr(...filter.label) }}</option>
            </select>
          </label>
          <RouterLink class="delivery-link" :to="`/delivery-editor/${encodeURIComponent(brief.id)}`" :data-testid="`delivery-editor-${brief.id}`">
            {{ tr('准备交付', 'Prepare delivery', '納品を準備') }} →
          </RouterLink>
          <RouterLink class="delivery-link quote-link" :to="`/commission-quotes/${encodeURIComponent(brief.id)}`" :data-testid="`quote-editor-${brief.id}`">
            {{ tr('编辑分项报价', 'Edit itemized quote', '見積もりを作成') }} →
          </RouterLink>
          <RouterLink
            v-if="latestQuotes.get(brief.id)"
            class="delivery-link quote-print-link"
            :to="`/commission-quotes/${encodeURIComponent(brief.id)}/print/${encodeURIComponent(latestQuotes.get(brief.id).id)}`"
            :data-testid="`quote-print-latest-${brief.id}`"
          >
            {{ tr(`打印第 ${latestQuotes.get(brief.id).version} 版报价单`, `Print quote v${latestQuotes.get(brief.id).version}`, `第${latestQuotes.get(brief.id).version}版見積書を印刷`) }} →
          </RouterLink>
          <RouterLink class="delivery-link quote-link" :to="`/commission-payments/${encodeURIComponent(brief.id)}`" data-testid="commission-payments-link">
            {{ tr('收款记录', 'Payment records', '入金記録') }} →
          </RouterLink>
          <RouterLink
            class="delivery-link contact-sheet-link"
            :to="{ path: '/contact-sheet', query: { projectId: brief.id, projectName: brief.clientName || brief.name || brief.id } }"
            :data-testid="`contact-sheet-${brief.id}`"
          >
            制作选图册 →
          </RouterLink>
        </div>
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
        <ArtistQuoteControls
          :brief="brief"
          :portal="portalFor(brief.id)"
          @send-quote="sendQuote(brief, $event)"
          @save-milestones="saveMilestones(brief.id, $event)"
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
      <h3>{{ tr('这里暂时很安静', 'Nothing here yet', 'まだ依頼はありません') }}</h3>
      <p>{{ tr('新的委托请求会出现在这个列表。', 'New commission requests will appear here.', '新しい依頼がここに表示されます。') }}</p>
    </div>
  </section>
</template>

<style scoped>
.commission-inbox { display: grid; gap: 1.25rem; }
.inbox-heading { display: flex; justify-content: space-between; align-items: end; gap: 1rem; }
.inbox-heading h2 { font-size: clamp(1.5rem, 3vw, 2rem); }
.inbox-heading p { max-width: 24rem; color: var(--c-muted); }
.inbox-kicker { color: var(--c-primary-deep); font-size: .7rem; letter-spacing: .16em; font-weight: 900; }
.inbox-tabs { display: flex; gap: .55rem; overflow-x: auto; }
.inbox-tab { display: inline-flex; align-items: center; gap: .5rem; border: 1px solid var(--c-line); border-radius: 999px; padding: .55rem .9rem; color: var(--c-muted); white-space: nowrap; font-weight: 800; }
.inbox-tab.active { background: var(--c-primary); color: #fff; border-color: transparent; }
.tab-count { display: grid; place-items: center; min-width: 1.35rem; height: 1.35rem; border-radius: 50%; background: color-mix(in srgb, var(--c-card) 80%, transparent); color: var(--c-text); font-size: .72rem; }
.brief-list { display: grid; gap: 1rem; }
.brief-card { padding: clamp(1rem, 3vw, 1.5rem); }
.brief-topline, .brief-bottomline, .brief-client { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.quote-link { background: var(--c-primary-soft); }
.quote-print-link { background: var(--c-secondary-soft); }
.brief-client { justify-content: start; min-width: 0; }
.brief-avatar { display: grid; place-items: center; width: 2.7rem; height: 2.7rem; flex: 0 0 auto; border-radius: 50%; background: var(--c-secondary-soft); color: var(--c-primary-deep); font-family: var(--font-heading); font-size: 1.15rem; }
.brief-client h3 { font-size: 1.1rem; }
.brief-email { color: var(--c-muted); font-size: .88rem; overflow-wrap: anywhere; }
.status-pill { padding: .32rem .75rem; border-radius: 999px; background: var(--c-secondary-soft); font-size: .78rem; font-weight: 900; white-space: nowrap; }
.status-new { background: color-mix(in srgb, var(--c-peach) 45%, var(--c-card)); }
.status-discussing { background: color-mix(in srgb, var(--c-sky) 45%, var(--c-card)); }
.status-accepted { background: color-mix(in srgb, var(--c-mint) 55%, var(--c-card)); }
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
.brief-date { display: block; margin-top: .75rem; color: var(--c-muted); font-size: .75rem; }
.inbox-empty { display: grid; justify-items: center; gap: .4rem; padding: 3rem 1rem; text-align: center; }
.inbox-empty > span { color: var(--c-primary); font-size: 2rem; }
.inbox-empty p { color: var(--c-muted); }
@media (max-width: 680px) {
  .inbox-heading { display: grid; }
  .brief-details { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .brief-topline { align-items: start; }
  .delivery-feedback-summary-heading { align-items: start; flex-direction: column; gap: .25rem; }
  .delivery-feedback-history-heading { align-items: start; flex-direction: column; gap: .15rem; }
  .brief-bottomline { align-items: stretch; flex-direction: column; }
  .status-control select { width: 100%; }
}
</style>
