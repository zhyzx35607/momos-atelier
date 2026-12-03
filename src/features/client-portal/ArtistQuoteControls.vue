<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { tr } from '../../i18n.js'

const props = defineProps({
  brief: { type: Object, required: true },
  portal: { type: Object, default: null },
})

const emit = defineEmits(['send-quote', 'save-milestones'])

function briefDeadline(brief) {
  const labels = {
    standard: tr('常规排期', 'Flexible schedule', '通常納期'),
    rush: tr('加急', 'Rush', '特急'),
  }
  return labels[brief.deadline] || brief.deadline || ''
}

function estimateAmount(estimate) {
  if (typeof estimate === 'number' || typeof estimate === 'string') return estimate
  return estimate?.total ?? estimate?.amount ?? ''
}

function makeQuote(brief, savedQuote) {
  const estimate = brief.estimate
  return {
    title: savedQuote?.title || (brief.clientName
      ? `${brief.clientName} ${tr('委托报价', 'commission quote', 'のご依頼見積もり')}`
      : tr('委托报价', 'Commission quote', 'コミッション見積もり')),
    scope: savedQuote?.scope ?? brief.idea ?? '',
    estimate: savedQuote?.estimate ?? estimateAmount(estimate),
    currency: savedQuote?.currency ?? estimate?.currency ?? 'USD',
    deadline: savedQuote?.deadline ?? briefDeadline(brief),
    revisions: savedQuote?.revisions ?? brief.revisions ?? '',
  }
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `milestone-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function normalizeMilestone(milestone = {}) {
  return {
    id: String(milestone.id || makeId()),
    name: String(milestone.name ?? ''),
    amount: milestone.amount ?? '',
    currency: String(milestone.currency || props.portal?.quote?.currency || 'USD'),
    dueDate: String(milestone.dueDate ?? ''),
    status: String(milestone.status || 'pending'),
    clientNote: String(milestone.clientNote ?? ''),
  }
}

const quote = reactive(makeQuote(props.brief, props.portal?.quote))
const milestones = ref((props.portal?.milestones || []).map(normalizeMilestone))
const linkInput = ref(null)
const linkMessage = ref('')
const milestonesMessage = ref('')
const shareLink = computed(() => `${window.location.origin}${window.location.pathname}#/client-portal/${encodeURIComponent(props.brief.id)}`)
const quoteStatus = computed(() => props.portal?.quote?.status || 'draft')

watch(() => props.brief.id, () => {
  Object.assign(quote, makeQuote(props.brief, props.portal?.quote))
  milestones.value = (props.portal?.milestones || []).map(normalizeMilestone)
  milestonesMessage.value = ''
}, { flush: 'post' })

watch(() => props.portal?.quote?.sentAt, () => {
  if (props.portal?.quote) Object.assign(quote, makeQuote(props.brief, props.portal.quote))
})

watch(() => props.portal?.milestones, (savedMilestones) => {
  if (savedMilestones) milestones.value = savedMilestones.map(normalizeMilestone)
}, { deep: true })

function submitQuote() {
  emit('send-quote', {
    title: quote.title.trim(),
    scope: quote.scope.trim(),
    estimate: Number(quote.estimate),
    currency: quote.currency.trim().toUpperCase(),
    deadline: quote.deadline.trim(),
    revisions: Number(quote.revisions),
  })
}

function addMilestone() {
  milestones.value.push(normalizeMilestone({ currency: quote.currency }))
}

function removeMilestone(index) {
  milestones.value.splice(index, 1)
}

function saveMilestoneUpdates() {
  emit('save-milestones', milestones.value.map((milestone) => ({
    ...milestone,
    name: milestone.name.trim(),
    amount: Number(milestone.amount || 0),
    currency: milestone.currency.trim().toUpperCase(),
    clientNote: milestone.clientNote.trim(),
  })))
  milestonesMessage.value = tr('付款节点已保存。', 'Milestones saved.', 'マイルストーンを保存しました。')
}

async function copyLink() {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(shareLink.value)
    linkMessage.value = tr('链接已复制。', 'Link copied.', 'リンクをコピーしました。')
  } catch {
    linkInput.value?.select()
    linkMessage.value = tr('请复制上方链接并发送给客户。', 'Select and copy the link above to share it with your client.', '上のリンクをコピーしてクライアントに共有してください。')
  }
}
</script>

<template>
  <section class="artist-quote-controls clay-card" :aria-labelledby="`quote-controls-${brief.id}`">
    <div class="controls-heading">
      <div>
        <span class="controls-kicker">{{ tr('报价与付款', 'QUOTE & PAYMENT', '見積もりと支払い') }}</span>
        <h4 :id="`quote-controls-${brief.id}`">{{ tr('客户报价门户', 'Client quote portal', 'クライアント見積もりポータル') }}</h4>
      </div>
      <span class="quote-status" :data-status="quoteStatus">{{ quoteStatus.replaceAll('-', ' ') }}</span>
    </div>

    <form class="quote-form" @submit.prevent="submitQuote">
      <label class="control-field">
        {{ tr('报价标题', 'Quote title', '見積もりタイトル') }}
        <input v-model="quote.title" data-testid="quote-title" maxlength="120" required />
      </label>
      <label class="control-field">
        {{ tr('约定范围', 'Scope of work', '制作範囲') }}
        <textarea v-model="quote.scope" data-testid="quote-scope" rows="3" maxlength="3000" required></textarea>
      </label>
      <div class="quote-fields">
        <label class="control-field">
          {{ tr('正式报价', 'Quote amount', '正式見積もり') }}
          <input v-model.number="quote.estimate" data-testid="quote-estimate" type="number" min="0" step="0.01" required />
        </label>
        <label class="control-field">
          {{ tr('货币', 'Currency', '通貨') }}
          <input v-model="quote.currency" data-testid="quote-currency" maxlength="3" minlength="3" required />
        </label>
        <label class="control-field">
          {{ tr('交付日期或排期', 'Deadline or schedule', '納期またはスケジュール') }}
          <input v-model="quote.deadline" data-testid="quote-deadline" maxlength="120" required />
        </label>
        <label class="control-field">
          {{ tr('包含的修改次数', 'Included revisions', '含まれる修正回数') }}
          <input v-model.number="quote.revisions" data-testid="quote-revisions" type="number" min="0" step="1" required />
        </label>
      </div>
      <button class="btn-pill quote-send" type="submit" data-testid="quote-send">
        {{ props.portal?.quote?.status ? tr('发送报价更新', 'Send quote update', '見積もりを更新して送信') : tr('发送报价', 'Send quote', '見積もりを送信') }} →
      </button>
    </form>

    <div class="share-controls">
      <label class="control-field" :for="`share-link-${brief.id}`">{{ tr('客户分享链接', 'Client share link', 'クライアント共有リンク') }}
        <input :id="`share-link-${brief.id}`" ref="linkInput" :value="shareLink" data-testid="share-link" readonly @focus="$event.target.select()" />
      </label>
      <button class="secondary-button" type="button" data-testid="share-link-copy" @click="copyLink">{{ tr('复制链接', 'Copy link', 'リンクをコピー') }}</button>
      <p v-if="linkMessage" class="inline-message" role="status">{{ linkMessage }}</p>
    </div>

    <section class="milestones" :aria-labelledby="`milestones-${brief.id}`">
      <div class="milestones-heading">
        <div>
          <h5 :id="`milestones-${brief.id}`">{{ tr('付款与交付节点', 'Payment & delivery milestones', '支払いと納品のマイルストーン') }}</h5>
          <p>{{ tr('节点和备注会显示在客户门户中。', 'Milestones and notes appear in the client portal.', 'マイルストーンとメモはクライアントポータルに表示されます。') }}</p>
        </div>
        <button class="secondary-button" type="button" data-testid="milestone-add" @click="addMilestone">＋ {{ tr('添加节点', 'Add milestone', '追加') }}</button>
      </div>

      <article v-for="(milestone, index) in milestones" :key="milestone.id" class="milestone-editor">
        <div class="milestone-fields">
          <label class="control-field">
            {{ tr('节点名称', 'Milestone name', 'マイルストーン名') }}
            <input v-model="milestone.name" :data-testid="`milestone-name-${index}`" maxlength="100" :required="milestones.length > 0" />
          </label>
          <label class="control-field">
            {{ tr('金额', 'Amount', '金額') }}
            <input v-model.number="milestone.amount" :data-testid="`milestone-amount-${index}`" type="number" min="0" step="0.01" />
          </label>
          <label class="control-field">
            {{ tr('到期日期', 'Due date', '期限') }}
            <input v-model="milestone.dueDate" :data-testid="`milestone-date-${index}`" type="date" />
          </label>
          <label class="control-field">
            {{ tr('状态', 'Status', 'ステータス') }}
            <select v-model="milestone.status" :data-testid="`milestone-status-${index}`">
              <option value="pending">{{ tr('待处理', 'Pending', '未対応') }}</option>
              <option value="in-progress">{{ tr('进行中', 'In progress', '進行中') }}</option>
              <option value="paid">{{ tr('已付款', 'Paid', '支払い済み') }}</option>
              <option value="complete">{{ tr('已完成', 'Complete', '完了') }}</option>
            </select>
          </label>
        </div>
        <label class="control-field">
          {{ tr('客户可见备注', 'Client-visible note', 'クライアント向けメモ') }}
          <textarea v-model="milestone.clientNote" :data-testid="`milestone-note-${index}`" maxlength="1000" rows="2"></textarea>
        </label>
        <button class="remove-button" type="button" :data-testid="`milestone-remove-${index}`" @click="removeMilestone(index)">{{ tr('移除节点', 'Remove milestone', '削除') }}</button>
      </article>
      <p v-if="!milestones.length" class="milestone-empty">{{ tr('还没有付款或交付节点。', 'No payment or delivery milestones yet.', '支払いや納品のマイルストーンはまだありません。') }}</p>
      <div class="milestone-save-row">
        <button class="secondary-button save-milestones" type="button" data-testid="milestone-update" @click="saveMilestoneUpdates">{{ tr('保存节点更新', 'Save milestone updates', 'マイルストーンを保存') }}</button>
        <span v-if="milestonesMessage" class="inline-message" role="status">{{ milestonesMessage }}</span>
      </div>
    </section>
  </section>
</template>

<style scoped>
.artist-quote-controls { display: grid; gap: 1rem; margin-top: 1rem; padding: clamp(.9rem, 2.5vw, 1.25rem); }
.controls-heading, .milestones-heading, .milestone-save-row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.controls-kicker { color: var(--c-primary-deep); font-size: .66rem; font-weight: 900; letter-spacing: .13em; }
.controls-heading h4 { margin-top: .2rem; font-size: 1.05rem; }
.quote-status { padding: .3rem .65rem; border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; text-transform: capitalize; }
.quote-form { display: grid; gap: .7rem; }
.quote-fields, .milestone-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
.control-field { display: grid; gap: .28rem; min-width: 0; color: var(--c-muted); font-size: .76rem; font-weight: 800; }
.control-field input, .control-field textarea, .control-field select { width: 100%; min-width: 0; padding: .55rem .65rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-bg); color: var(--c-text); font: inherit; font-weight: 600; }
.control-field textarea { resize: vertical; line-height: 1.45; }
.quote-send { justify-self: start; }
.share-controls { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: .5rem; padding-top: .8rem; border-top: 1px solid var(--c-line); }
.secondary-button, .remove-button { min-height: 2.45rem; padding: .5rem .75rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font: inherit; font-size: .76rem; font-weight: 800; cursor: pointer; }
.secondary-button:hover, .remove-button:hover { border-color: var(--c-primary); }
.inline-message { color: var(--c-primary-deep); font-size: .75rem; font-weight: 800; }
.share-controls .inline-message { grid-column: 1 / -1; }
.milestones { display: grid; gap: .75rem; padding-top: .85rem; border-top: 1px solid var(--c-line); }
.milestones-heading h5 { font-size: .96rem; }
.milestones-heading p, .milestone-empty { margin-top: .18rem; color: var(--c-muted); font-size: .75rem; }
.milestone-editor { display: grid; gap: .65rem; padding: .75rem; border: 1px solid var(--c-line); border-radius: 14px; background: color-mix(in srgb, var(--c-bg) 75%, transparent); }
.remove-button { justify-self: start; min-height: 2rem; padding: .35rem .7rem; color: var(--c-muted); }
.save-milestones { background: var(--c-primary-soft); border-color: transparent; color: var(--c-primary-deep); }
@media (max-width: 560px) {
  .controls-heading, .milestones-heading, .milestone-save-row { align-items: flex-start; flex-direction: column; }
  .quote-fields, .milestone-fields { grid-template-columns: minmax(0, 1fr); }
  .share-controls { grid-template-columns: minmax(0, 1fr); }
  .share-controls .secondary-button { justify-self: start; }
}
</style>
