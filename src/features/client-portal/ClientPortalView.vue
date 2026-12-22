<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { loadBoard } from '../artwork-revisions/board.js'
import { getDelivery } from '../delivery-gallery/store.js'
import CommissionDeliverablesList from '../commission-deliverables/CommissionDeliverablesList.vue'
import CommissionStages from '../commission-milestones/CommissionStages.vue'
import RevisionPinBoard from '../image-pin-feedback-ui/RevisionPinBoard.vue'
import { decideQuote, exportReceipt, getPortal } from './store.js'
import { fetchSharedClientPortal, sharedClientPortalsEnabled } from './api.js'
import { tr } from '../../i18n.js'

const route = useRoute()
const portal = ref(null)
const delivery = ref(null)
const board = ref({ briefId: '', image: { name: '' }, requests: [], assets: [] })
const changeNote = ref('')
const notice = ref('')
const sharedPortalLoading = ref(false)
const sharedPortalError = ref(false)
let sharedPortalRequestId = 0
let sharedPortalRefreshTimer

const brief = computed(() => portal.value?.brief ?? briefs.find((item) => item.id === route.params.id) ?? null)
const quote = computed(() => portal.value?.quote ?? null)
const deliveryAssets = computed(() => (board.value.assets || []).filter((asset) => asset.selectedForDelivery))

async function refreshSharedPortal(briefId) {
  const requestId = ++sharedPortalRequestId
  if (!sharedClientPortalsEnabled) return

  sharedPortalLoading.value = true
  sharedPortalError.value = false
  try {
    const sharedPortal = await fetchSharedClientPortal(briefId)
    if (requestId !== sharedPortalRequestId || !sharedPortal) return
    portal.value = { ...(getPortal(briefId) || {}), ...sharedPortal }
  } catch {
    if (requestId === sharedPortalRequestId) sharedPortalError.value = true
  } finally {
    if (requestId === sharedPortalRequestId) sharedPortalLoading.value = false
  }
}

function refresh() {
  const briefId = String(route.params.id ?? '')
  portal.value = getPortal(briefId)
  delivery.value = getDelivery(briefId)
  const linkedBoard = loadBoard()
  board.value = linkedBoard.briefId === briefId
    ? linkedBoard
    : { briefId, image: { name: '' }, requests: [], assets: [] }
  void refreshSharedPortal(briefId)
}

watch(() => route.params.id, refresh, { immediate: true })

onMounted(() => {
  sharedPortalRefreshTimer = window.setInterval(() => {
    void refreshSharedPortal(String(route.params.id ?? ''))
  }, 5000)
})

onBeforeUnmount(() => {
  window.clearInterval(sharedPortalRefreshTimer)
})

function money(value, currency = quote.value?.currency || 'USD') {
  const amount = typeof value === 'object' && value !== null
    ? Number(value.total ?? value.amount ?? 0)
    : Number(value ?? 0)
  const code = typeof value === 'object' && value !== null ? value.currency || currency : currency
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).format(amount)
  } catch {
    return `${code} ${amount.toLocaleString()}`
  }
}

function dateLabel(value) {
  if (!value) return tr('尚未安排', 'Not scheduled', '未定')
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function statusLabel(status) {
  return ({
    sent: tr('等待确认', 'Awaiting decision', '確認待ち'),
    approved: tr('已批准', 'Approved', '承認済み'),
    'change-requested': tr('需要修改', 'Changes requested', '変更依頼あり'),
    pending: tr('待处理', 'Pending', '未着手'),
    'in-progress': tr('进行中', 'In progress', '進行中'),
    paid: tr('已付款', 'Paid', '支払い済み'),
    complete: tr('已完成', 'Complete', '完了'),
  })[status] || status || tr('待处理', 'Pending', '未着手')
}

function activityLabel(event) {
  if (event.type === 'quote-sent') return tr('报价已发送', 'Quote sent', '見積もりを送信')
  if (event.type === 'quote-approved' || event.type === 'approved') return tr('客户已批准报价', 'Quote approved by client', '見積もりが承認されました')
  if (event.type === 'quote-change-requested' || event.type === 'change-requested') return tr('客户请求修改报价', 'Client requested a quote change', '見積もりの変更依頼')
  if (event.type === 'milestone-updated' || event.type === 'milestone-removed') return event.summary || tr('付款或交付里程碑已更新', 'Payment or delivery milestone updated', '支払い・納品マイルストーンを更新')
  if (event.type === 'project-stage-updated' || event.type === 'project-stage-removed') return event.summary || tr('委托阶段已更新', 'Project stage updated', 'プロジェクト段階を更新')
  return event.summary || event.title || event.label || tr('工作流更新', 'Workflow update', '進行状況を更新')
}

const activity = computed(() => {
  const portalItems = (portal.value?.activity || []).map((event, index) => ({
    ...event,
    id: event.id || `activity-${index}`,
    label: activityLabel(event),
    detail: event.detail || event.note || event.clientNote || '',
    date: event.at || event.createdAt || event.updatedAt || '',
  }))
  return [...portalItems].sort((left, right) => {
    const leftTime = Date.parse(left.date) || 0
    const rightTime = Date.parse(right.date) || 0
    return leftTime - rightTime
  })
})

function decide(decision, note = '') {
  if (!brief.value || !decideQuote(brief.value.id, decision, note)) return
  changeNote.value = ''
  notice.value = decision === 'approved'
    ? tr('已记录你的批准。', 'Your approval has been recorded.', '承認を記録しました。')
    : tr('已将修改请求发送给艺术家。', 'Your change request has been sent to the artist.', '変更依頼をアーティストに送りました。')
  refresh()
}

function requestChange() {
  if (!changeNote.value.trim()) return
  decide('change-requested', changeNote.value.trim())
}

function downloadReceipt() {
  if (!brief.value) return
  const data = exportReceipt(brief.value.id)
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `commission-receipt-${brief.value.id}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadDeliveryAsset(asset) {
  if (!/^data:image\/[\w.+-]+;base64,[a-z\d+/]+=*$/i.test(asset.dataUrl)) return
  const link = document.createElement('a')
  link.href = asset.dataUrl
  link.download = asset.name || 'artwork-preview'
  link.click()
}
</script>

<template>
  <section class="client-portal container" data-testid="client-portal">
    <template v-if="brief">
      <p v-if="sharedPortalError" class="portal-sync-message" role="status">{{ tr('暂时无法读取共享委托的最新阶段，当前显示此浏览器中已保存的内容。', 'The latest shared project stages could not be loaded. Showing content saved in this browser.', '共有依頼の最新の進行状況を読み込めません。こちらのブラウザーに保存された内容を表示しています。') }}</p>
      <header class="portal-heading">
        <span class="portal-kicker">{{ tr('客户委托页面', 'CLIENT COMMISSION PORTAL', '依頼者用ポータル') }}</span>
        <h1>{{ tr('委托进度与报价', 'Your commission', 'ご依頼の内容') }}</h1>
        <p>{{ tr('需求简报、正式报价和后续进度都在这里。', 'Your brief, quote, and project milestones are together here.', 'ブリーフ、見積もり、進行状況をこちらで確認できます。') }}</p>
      </header>

      <section class="portal-card brief-card" aria-labelledby="brief-title">
        <div class="card-heading">
          <div>
            <span class="eyebrow">{{ tr('已提交的需求', 'YOUR BRIEF', '依頼ブリーフ') }}</span>
            <h2 id="brief-title">{{ brief.clientName }}</h2>
          </div>
          <span class="status-pill">{{ tr('需求已关联', 'Brief linked', 'ブリーフと連携済み') }}</span>
        </div>
        <p class="brief-idea">{{ brief.idea }}</p>
        <dl class="brief-meta">
          <div><dt>{{ tr('作品类型', 'Artwork', '作品タイプ') }}</dt><dd>{{ brief.artworkType || '—' }}</dd></div>
          <div><dt>{{ tr('尺寸', 'Size', 'サイズ') }}</dt><dd>{{ brief.size || '—' }}</dd></div>
          <div><dt>{{ tr('用途', 'Usage', '用途') }}</dt><dd>{{ brief.usage || '—' }}</dd></div>
        </dl>
      </section>

      <section v-if="quote" class="portal-card quote-card" aria-labelledby="quote-title">
        <div class="card-heading">
          <div>
            <span class="eyebrow">{{ tr('正式报价', 'QUOTE', '正式見積もり') }}</span>
            <h2 id="quote-title">{{ quote.title || tr('创作报价', 'Commission quote', '制作見積もり') }}</h2>
          </div>
          <span class="status-pill" :class="`quote-${quote.status}`">{{ statusLabel(quote.status) }}</span>
        </div>
        <p class="quote-scope">{{ quote.scope }}</p>
        <dl class="quote-meta">
          <div><dt>{{ tr('报价金额', 'Quote amount', '見積もり金額') }}</dt><dd class="quote-amount">{{ money(quote.estimate) }}</dd></div>
          <div><dt>{{ tr('预计完成', 'Estimated deadline', '予定納期') }}</dt><dd>{{ dateLabel(quote.deadline) }}</dd></div>
          <div><dt>{{ tr('包含修改次数', 'Included revision rounds', '修正回数') }}</dt><dd>{{ quote.revisions ?? 0 }}</dd></div>
        </dl>

        <p v-if="quote.changeRequest" class="change-summary"><strong>{{ tr('最近的修改请求', 'Latest change request', '最新の変更依頼') }}</strong><br />{{ quote.changeRequest }}</p>

        <div v-if="quote.status === 'sent'" class="decision-area">
          <button class="btn-pill" type="button" data-testid="client-approve" @click="decide('approved')">{{ tr('批准报价', 'Approve quote', '見積もりを承認') }}</button>
          <form class="change-form" @submit.prevent="requestChange">
            <label for="client-change-note">{{ tr('想要调整什么？', 'What would you like changed?', '変更したい内容') }}</label>
            <textarea id="client-change-note" v-model="changeNote" data-testid="client-change-note" rows="3" maxlength="1000" required :placeholder="tr('说明报价或范围需要怎样调整…', 'Describe what you would like adjusted in the quote or scope…', '見積もりや範囲の調整内容を記入…')"></textarea>
            <button class="secondary-button" type="submit" data-testid="client-request-change">{{ tr('请求修改', 'Request a change', '変更を依頼') }}</button>
          </form>
        </div>
        <p v-else-if="quote.status === 'approved'" class="portal-notice">{{ tr('你已批准这份报价。', 'You approved this quote.', 'この見積もりを承認しました。') }}</p>
        <p v-else-if="quote.status === 'change-requested'" class="portal-notice">{{ tr('修改请求已发送。艺术家更新报价后，你可以再次审核。', 'Your change request was sent. You can review the quote again after the artist updates it.', '変更依頼を送信しました。アーティストが見積もりを更新したら再度確認できます。') }}</p>
        <p v-else class="portal-notice">{{ tr('报价正在准备中。', 'The quote is being prepared.', '見積もりを準備中です。') }}</p>
        <p v-if="notice" class="portal-notice" role="status">{{ notice }}</p>
      </section>
      <section v-else class="portal-card empty-card" aria-labelledby="quote-title">
        <span class="eyebrow">{{ tr('下一步', 'NEXT STEP', '次のステップ') }}</span>
        <h2 id="quote-title">{{ tr('报价尚未发送', 'Quote not sent yet', '見積もりはまだ届いていません') }}</h2>
        <p>{{ tr('艺术家确认需求并发送报价后，详细范围和批准选项会显示在这里。', 'The artist will add the scope and send a quote here for your review.', 'アーティストが内容を確認して見積もりを送ると、こちらに表示されます。') }}</p>
      </section>

      <CommissionStages
        v-if="portal && (portal.projectStages?.length || portal.currentStage || portal.progressDescription || portal.nextStep)"
        :stages="portal.projectStages || []"
        :current-stage="portal.currentStage || ''"
        :progress-description="portal.progressDescription || ''"
        :next-step="portal.nextStep || ''"
      />

      <section v-if="portal?.milestones?.length" class="portal-card" aria-labelledby="milestones-title">
        <div class="section-title">
          <div><span class="eyebrow">{{ tr('付款与交付', 'PAYMENT & DELIVERY', '支払いと納品') }}</span><h2 id="milestones-title">{{ tr('项目里程碑', 'Milestones', 'マイルストーン') }}</h2></div>
        </div>
        <ol class="milestone-list">
          <li v-for="milestone in portal.milestones" :key="milestone.id" class="milestone-row">
            <div class="milestone-copy">
              <h3>{{ milestone.name }}</h3>
              <p v-if="milestone.clientNote">{{ milestone.clientNote }}</p>
              <time v-if="milestone.dueDate" :datetime="milestone.dueDate">{{ tr('截止', 'Due', '期限') }} · {{ dateLabel(milestone.dueDate) }}</time>
            </div>
            <div class="milestone-state"><strong>{{ money(milestone.amount, milestone.currency) }}</strong><span class="status-pill">{{ statusLabel(milestone.status) }}</span></div>
          </li>
        </ol>
      </section>

      <CommissionDeliverablesList :project-id="brief.id" :delivery="delivery" />

      <section class="portal-card" data-testid="delivery-gallery" aria-labelledby="delivery-gallery-title">
        <div class="section-title">
          <div><span class="eyebrow">{{ tr('项目文件', 'PROJECT FILES', 'プロジェクトファイル') }}</span><h2 id="delivery-gallery-title">{{ tr('交付作品', 'Delivery gallery', '納品ギャラリー') }}</h2></div>
        </div>
        <div v-if="deliveryAssets.length" class="delivery-grid">
          <article v-for="asset in deliveryAssets" :key="asset.id" class="delivery-asset" data-testid="delivery-asset">
            <img :src="asset.dataUrl" :alt="asset.name || tr('交付作品预览', 'Delivery artwork preview', '納品作品のプレビュー')" loading="lazy" />
            <div class="delivery-asset-copy">
              <div><strong>{{ asset.name }}</strong><span>{{ asset.width }} × {{ asset.height }} px<span v-if="asset.sizeBytes"> · {{ (asset.sizeBytes / 1024).toFixed(1) }} KB</span></span></div>
              <button class="secondary-button" type="button" @click="downloadDeliveryAsset(asset)">{{ tr('下载', 'Download', 'ダウンロード') }}</button>
            </div>
          </article>
        </div>
        <p v-else class="muted-copy">{{ tr('艺术家选择用于交付的文件后，会显示在这里。', 'Artwork previews selected for delivery will appear here.', '納品用に選択した作品プレビューがここに表示されます。') }}</p>
      </section>

      <section class="portal-card" data-testid="client-revision-history" aria-labelledby="revision-title">
        <div class="section-title">
          <div><span class="eyebrow">{{ tr('项目作品审阅', 'PROJECT ARTWORK REVIEW', 'プロジェクト作品レビュー') }}</span><h2 id="revision-title">{{ tr('作品修改请求', 'Artwork revisions', '作品修正リクエスト') }}</h2></div>
        </div>
        <RevisionPinBoard :brief-id="brief.id" :author="brief.clientName" :project-label="brief.clientName" />
      </section>

      <section class="portal-card" data-testid="client-activity" aria-labelledby="activity-title">
        <div class="section-title">
          <div><span class="eyebrow">{{ tr('记录', 'RECORD', '記録') }}</span><h2 id="activity-title">{{ tr('活动时间线', 'Activity timeline', 'アクティビティ') }}</h2></div>
          <button class="secondary-button receipt-button" type="button" data-testid="receipt-download" @click="downloadReceipt">{{ tr('下载收据数据', 'Download receipt data', '記録データをダウンロード') }}</button>
        </div>
        <ol v-if="activity.length" class="activity-list">
          <li v-for="event in activity" :key="event.id">
            <span class="activity-dot" aria-hidden="true"></span>
            <div><strong>{{ event.label }}</strong><p v-if="event.detail">{{ event.detail }}</p><time v-if="event.date" :datetime="event.date">{{ dateLabel(event.date) }}</time></div>
          </li>
        </ol>
        <p v-else class="muted-copy">{{ tr('报价、客户决定和里程碑更新会记录在这里。', 'Quote decisions and milestone updates will be recorded here.', '見積もりの決定やマイルストーンの更新がここに記録されます。') }}</p>
      </section>
    </template>
    <section v-else-if="sharedPortalLoading" class="portal-card empty-card" role="status">
      <p>{{ tr('正在读取委托详情…', 'Loading commission details…', '依頼内容を読み込み中…') }}</p>
    </section>
    <section v-else class="portal-card empty-card" role="status">
      <span class="eyebrow">{{ tr('页面不可用', 'PORTAL UNAVAILABLE', 'ページを表示できません') }}</span>
      <h1>{{ tr('找不到这份委托需求', 'Commission brief not found', '依頼ブリーフが見つかりません') }}</h1>
      <p>{{ tr('请检查分享链接，或联系画室获取最新链接。', 'Check the shared link or ask the studio for an updated one.', '共有リンクを確認するか、アトリエに新しいリンクをお問い合わせください。') }}</p>
    </section>
  </section>
</template>

<style scoped>
.client-portal { display: grid; gap: 1.15rem; max-width: 920px; padding: clamp(2rem, 5vw, 4rem) 0 5rem; }
.portal-heading { max-width: 720px; margin: 0 auto .5rem; text-align: center; }
.portal-kicker, .eyebrow { color: var(--c-primary-deep); font-size: .7rem; font-weight: 900; letter-spacing: .15em; }
.portal-heading h1 { margin: .45rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.portal-heading p, .muted-copy { color: var(--c-muted); }
.portal-card { min-width: 0; padding: clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 22px; background: var(--c-card); box-shadow: var(--shadow-soft, 0 10px 28px rgba(70, 46, 67, .06)); }
.portal-sync-message { padding: .75rem 1rem; border: 1px solid var(--c-line); border-radius: 14px; color: var(--c-muted); font-size: .88rem; }
.card-heading, .section-title { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.card-heading h2, .section-title h2, .empty-card h2 { margin-top: .2rem; font-size: clamp(1.25rem, 3vw, 1.65rem); }
.status-pill { display: inline-flex; align-items: center; padding: .32rem .72rem; border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .76rem; font-weight: 900; white-space: nowrap; }
.quote-approved { background: color-mix(in srgb, var(--c-mint, #c8eed8) 60%, var(--c-card)); }
.quote-change-requested { background: color-mix(in srgb, var(--c-peach, #ffe0c6) 60%, var(--c-card)); }
.brief-idea, .quote-scope { margin: 1rem 0; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.brief-meta, .quote-meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .65rem; margin-top: 1rem; }
.brief-meta div, .quote-meta div { min-width: 0; padding: .75rem; border-radius: 14px; background: var(--c-bg-soft); }
.brief-meta dt, .quote-meta dt { color: var(--c-muted); font-size: .72rem; font-weight: 800; }
.brief-meta dd, .quote-meta dd { margin-top: .2rem; font-weight: 850; overflow-wrap: anywhere; }
.delivery-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: .9rem; margin-top: 1rem; }
.delivery-asset { min-width: 0; overflow: hidden; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.delivery-asset > img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background-color: #f4f2f5; background-image: linear-gradient(45deg, #e8e4eb 25%, transparent 25%), linear-gradient(-45deg, #e8e4eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e8e4eb 75%), linear-gradient(-45deg, transparent 75%, #e8e4eb 75%); background-position: 0 0, 0 8px, 8px -8px, -8px 0; background-size: 16px 16px; }
.delivery-asset-copy { display: flex; justify-content: space-between; align-items: center; gap: .7rem; padding: .8rem; }
.delivery-asset-copy > div { display: grid; min-width: 0; gap: .2rem; }
.delivery-asset-copy strong { overflow-wrap: anywhere; font-size: .86rem; }
.delivery-asset-copy span { color: var(--c-muted); font-size: .72rem; }
.delivery-asset-copy .secondary-button { flex: 0 0 auto; }
.quote-amount { color: var(--c-primary-deep); font-family: var(--font-heading); font-size: 1.25rem; }
.change-summary { padding: .8rem 1rem; border-left: 3px solid var(--c-primary); border-radius: 0 12px 12px 0; background: var(--c-bg-soft); white-space: pre-wrap; }
.decision-area { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 1rem; margin-top: 1.2rem; }
.decision-area > .btn-pill { min-height: 45px; }
.change-form { display: grid; justify-items: start; gap: .45rem; }
.change-form label { font-size: .82rem; font-weight: 850; }
.change-form textarea { width: 100%; min-height: 76px; padding: .65rem .75rem; resize: vertical; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; }
.secondary-button { min-height: 40px; padding: .55rem .85rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); font: inherit; font-size: .82rem; font-weight: 850; cursor: pointer; }
.portal-notice { margin-top: .8rem; color: var(--c-primary-deep); font-weight: 800; }
.empty-card { padding: clamp(1.3rem, 4vw, 2rem); }
.empty-card p { max-width: 42rem; margin-top: .5rem; color: var(--c-muted); line-height: 1.6; }
.section-title { margin-bottom: .9rem; }
.milestone-list, .revision-list, .activity-list { display: grid; gap: .65rem; list-style: none; padding: 0; }
.milestone-row { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: .9rem; border-radius: 15px; background: var(--c-bg-soft); }
.milestone-copy { min-width: 0; }
.milestone-copy h3 { font-size: 1rem; }
.milestone-copy p { margin-top: .25rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.milestone-copy time, .revision-list time, .activity-list time { display: block; margin-top: .25rem; color: var(--c-muted); font-size: .76rem; }
.milestone-state { display: grid; justify-items: end; gap: .35rem; flex: 0 0 auto; }
.revision-list li, .activity-list li { display: flex; align-items: flex-start; gap: .75rem; padding: .75rem .25rem; }
.revision-number, .activity-dot { display: grid; place-items: center; flex: 0 0 1.8rem; width: 1.8rem; height: 1.8rem; border-radius: 50%; background: var(--c-primary-soft); color: var(--c-primary-deep); font-size: .8rem; font-weight: 900; }
.revision-list li > div, .activity-list li > div { min-width: 0; }
.revision-list p, .activity-list p { margin-top: .18rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.activity-list { position: relative; }
.activity-dot { width: .7rem; height: .7rem; flex-basis: .7rem; margin: .35rem .55rem 0; background: var(--c-primary); }
.receipt-button { flex: 0 0 auto; }
@media (max-width: 640px) {
  .brief-meta, .quote-meta { grid-template-columns: 1fr; }
  .decision-area { grid-template-columns: 1fr; }
  .change-form { width: 100%; }
  .section-title { align-items: flex-start; flex-direction: column; }
  .milestone-row { align-items: flex-start; flex-direction: column; }
  .milestone-state { justify-items: start; }
}
</style>
