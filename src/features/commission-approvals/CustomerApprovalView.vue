<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { fetchSharedApproval, sharedApprovalsEnabled, submitSharedApproval } from './api.js'
import { getApprovalByToken, saveApproval, submitApproval } from './store.js'

const route = useRoute()
const approval = ref(null)
const changeRequest = ref('')
const message = ref('')
const submitting = ref(false)

watch(() => route.params.token, async token => {
  approval.value = null
  changeRequest.value = ''
  message.value = ''
  try {
    const record = sharedApprovalsEnabled ? await fetchSharedApproval(token) : getApprovalByToken(token)
    approval.value = record
    if (record && sharedApprovalsEnabled) saveApproval(record)
  } catch {
    message.value = '暂时无法连接共享服务，请稍后刷新页面。'
  }
}, { immediate: true })

const calculation = computed(() => approval.value?.quoteVersion?.calculation || {})

function money(cents, currency = 'CNY') {
  try {
    return new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(Number(cents || 0) / 100)
  } catch {
    return `${currency} ${(Number(cents || 0) / 100).toFixed(2)}`
  }
}

function dateLabel(value) {
  if (!value) return '未注明'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(date)
}

async function decide(decision) {
  if (submitting.value) return
  submitting.value = true
  try {
    const updated = sharedApprovalsEnabled
      ? await submitSharedApproval(route.params.token, decision, changeRequest.value)
      : submitApproval(route.params.token, decision, changeRequest.value)
    if (!updated) {
      message.value = decision === 'change-requested' ? '请先填写希望调整的内容。' : '此确认链接已失效，请联系画师获取最新链接。'
      return
    }
    approval.value = updated
    if (sharedApprovalsEnabled) saveApproval(updated)
  } catch (error) {
    message.value = error.message || '提交失败，请稍后重试。'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main class="customer-approval container" data-testid="customer-approval">
    <template v-if="approval">
      <header class="approval-intro">
        <span class="approval-kicker">委托方案确认</span>
        <h1>{{ approval.solution.title }}</h1>
        <p>你好，{{ approval.brief.clientName || '客户' }}。请查看画师为你准备的方案与对应报价版本。</p>
      </header>

      <section class="approval-card" aria-labelledby="solution-heading">
        <div class="card-heading">
          <div><span class="section-kicker">创作方案</span><h2 id="solution-heading">{{ approval.solution.title }}</h2></div>
          <span class="status-pill" :class="`status-${approval.status}`">
            {{ approval.status === 'approved' ? '已确认' : approval.status === 'change-requested' ? '已提交修改意见' : '等待确认' }}
          </span>
        </div>
        <p class="solution-description">{{ approval.solution.description }}</p>
        <dl class="brief-facts">
          <div><dt>客户需求</dt><dd>{{ approval.brief.idea || '—' }}</dd></div>
          <div><dt>类型 / 尺寸</dt><dd>{{ approval.brief.artworkType || '—' }} · {{ approval.brief.size || '—' }}</dd></div>
          <div><dt>用途</dt><dd>{{ approval.brief.usage || '—' }}</dd></div>
        </dl>
      </section>

      <section class="approval-card" aria-labelledby="quote-heading">
        <div class="card-heading">
          <div><span class="section-kicker">对应报价版本</span><h2 id="quote-heading">第 {{ approval.quoteVersion.version }} 版报价</h2></div>
          <span class="quote-created">{{ dateLabel(approval.quoteVersion.createdAt) }}</span>
        </div>
        <p v-if="approval.quoteVersion.draft?.note" class="quote-note">{{ approval.quoteVersion.draft.note }}</p>
        <div class="quote-lines" role="table" aria-label="报价明细">
          <div class="quote-line quote-line-head" role="row"><span role="columnheader">项目</span><span role="columnheader">数量</span><span role="columnheader">金额</span></div>
          <div v-for="line in calculation.lines || []" :key="line.id" class="quote-line" role="row">
            <span role="cell">{{ line.name }}</span><span role="cell">{{ line.quantity }}</span><span role="cell">{{ money(line.amountCents, calculation.currency) }}</span>
          </div>
        </div>
        <dl class="quote-totals">
          <div><dt>项目小计</dt><dd>{{ money(calculation.subtotalCents, calculation.currency) }}</dd></div>
          <div v-if="calculation.discountCents"><dt>折扣</dt><dd>−{{ money(calculation.discountCents, calculation.currency) }}</dd></div>
          <div class="quote-total"><dt>报价总额</dt><dd data-testid="approval-quote-total">{{ money(calculation.totalCents, calculation.currency) }}</dd></div>
          <div v-if="calculation.depositCents"><dt>定金</dt><dd>{{ money(calculation.depositCents, calculation.currency) }}</dd></div>
        </dl>
      </section>

      <section v-if="approval.status === 'pending'" class="approval-card decision-card" aria-labelledby="decision-heading">
        <div><span class="section-kicker">请确认</span><h2 id="decision-heading">这份方案符合你的想法吗？</h2><p>确认后，画师会按此方案和报价继续沟通；如需调整，请留下具体意见。</p></div>
        <label>修改意见<textarea v-model="changeRequest" data-testid="approval-change-request" maxlength="1200" rows="4" placeholder="例如：希望将背景改为室内场景，并把交付日期调整到 8 月底。"></textarea></label>
        <div class="decision-actions">
          <button type="button" class="change-button" data-testid="approval-submit-change" :disabled="submitting" @click="decide('change-requested')">提交修改意见</button>
          <button type="button" class="approve-button" data-testid="approval-confirm" :disabled="submitting" @click="decide('approved')">确认方案与报价</button>
        </div>
        <p v-if="message" class="approval-message" role="status">{{ message }}</p>
      </section>

      <section v-else class="approval-card decision-result" role="status" data-testid="approval-result">
        <span class="section-kicker">已收到你的回复</span>
        <h2>{{ approval.status === 'approved' ? '你已确认这份方案' : approval.status === 'change-requested' ? '修改意见已发送给画师' : '这份链接已被新方案替换' }}</h2>
        <p v-if="approval.status === 'change-requested'">{{ approval.changeRequest }}</p>
        <time :datetime="approval.decisionAt">{{ dateLabel(approval.decisionAt) }}</time>
      </section>
    </template>

    <section v-else class="approval-card unavailable" role="status">
      <span class="section-kicker">页面不可用</span>
      <h1>找不到这份方案确认页面</h1>
      <p>{{ message || '请检查分享链接，或联系画师获取最新链接。' }}</p>
    </section>
  </main>
</template>

<style scoped>
.customer-approval { display: grid; gap: 1rem; max-width: 860px; padding: clamp(2rem, 5vw, 4rem) 0 5rem; }
.approval-intro { max-width: 680px; margin: 0 auto .35rem; text-align: center; }
.approval-kicker, .section-kicker { color: var(--c-primary-deep); font-size: .7rem; font-weight: 900; letter-spacing: .14em; }
.approval-intro h1 { margin: .45rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.approval-intro p, .decision-card p, .unavailable p { color: var(--c-muted); line-height: 1.6; }
.approval-card { min-width: 0; padding: clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 22px; background: var(--c-card); box-shadow: var(--shadow-soft, 0 10px 28px rgba(70, 46, 67, .06)); }
.card-heading { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.card-heading h2, .decision-card h2, .decision-result h2, .unavailable h1 { margin: .25rem 0 0; font-size: clamp(1.25rem, 3vw, 1.7rem); }
.status-pill { flex: 0 0 auto; padding: .36rem .72rem; border-radius: 999px; background: var(--c-secondary-soft); font-size: .76rem; font-weight: 900; }
.status-approved { background: #d9f1df; color: #236b43; }
.status-change-requested { background: #ffead9; color: #925221; }
.solution-description { margin: 1rem 0; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.brief-facts { display: grid; grid-template-columns: 1fr 1fr; gap: .65rem; margin: 0; }
.brief-facts div { min-width: 0; padding: .8rem; border-radius: 14px; background: var(--c-bg-soft); }
.brief-facts div:first-child { grid-column: 1 / -1; }
.brief-facts dt, .quote-totals dt { color: var(--c-muted); font-size: .72rem; font-weight: 800; }
.brief-facts dd, .quote-totals dd { margin: .2rem 0 0; font-weight: 850; overflow-wrap: anywhere; }
.quote-created { color: var(--c-muted); font-size: .78rem; }
.quote-note { margin: 1rem 0; color: var(--c-muted); line-height: 1.55; white-space: pre-wrap; }
.quote-lines { margin-top: 1rem; }
.quote-line { display: grid; grid-template-columns: minmax(0, 1fr) 5rem minmax(7rem, .5fr); gap: .7rem; padding: .7rem .4rem; border-top: 1px solid var(--c-line); }
.quote-line span:last-child { text-align: right; font-variant-numeric: tabular-nums; }
.quote-line-head { color: var(--c-muted); font-size: .73rem; font-weight: 800; }
.quote-totals { display: grid; gap: .5rem; width: min(100%, 21rem); margin: .9rem 0 0 auto; }
.quote-totals div { display: flex; justify-content: space-between; gap: 1rem; }
.quote-totals dd { margin: 0; font-variant-numeric: tabular-nums; }
.quote-totals .quote-total { padding-top: .6rem; border-top: 1px solid var(--c-line); font-size: 1.05rem; }
.decision-card { display: grid; gap: .8rem; }
.decision-card > label { display: grid; gap: .4rem; font-size: .83rem; font-weight: 850; }
.decision-card textarea { box-sizing: border-box; width: 100%; padding: .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; line-height: 1.55; resize: vertical; }
.decision-actions { display: flex; justify-content: end; flex-wrap: wrap; gap: .6rem; }
.decision-actions button { border: 0; border-radius: 999px; padding: .75rem 1rem; font: inherit; font-size: .84rem; font-weight: 900; cursor: pointer; }
.change-button { background: var(--c-secondary-soft); color: var(--c-primary-deep); }
.approve-button { background: var(--c-primary); color: #fff; }
.approval-message { margin: 0; color: var(--c-primary-deep); font-weight: 800; }
.decision-result time { display: block; margin-top: .6rem; color: var(--c-muted); font-size: .8rem; }
.unavailable { align-self: center; text-align: center; }
@media (max-width: 520px) { .card-heading { align-items: start; flex-direction: column; } .brief-facts { grid-template-columns: 1fr; } .brief-facts div:first-child { grid-column: auto; } }
</style>
