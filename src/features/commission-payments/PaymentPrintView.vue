<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { getQuoteVersions } from '../commission-quotes/model.js'
import { calculatePaymentSummary, getPaymentData } from './model.js'

const route = useRoute()
const generatedAt = new Date().toISOString()
const projectId = computed(() => String(route.params.id || ''))
const brief = computed(() => briefs.find(item => item.id === projectId.value))
const paymentData = computed(() => getPaymentData(projectId.value))
const versions = computed(() => getQuoteVersions(projectId.value))
const version = computed(() => versions.value.find(item => item.id === paymentData.value.quoteVersionId) || versions.value.at(-1) || null)
const hasAgreedTotal = computed(() => paymentData.value.totalCents !== null)
const quoteCurrency = computed(() => version.value?.calculation?.currency || version.value?.draft?.currency || 'CNY')
const currency = computed(() => hasAgreedTotal.value ? paymentData.value.currency : quoteCurrency.value)
const summary = computed(() => calculatePaymentSummary(paymentData.value.totalCents ?? version.value, paymentData.value.records))
const records = computed(() => [...paymentData.value.records].sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id)))
const lines = computed(() => {
  const versionItems = version.value?.draft?.items || []
  return (version.value?.calculation?.lines || []).map((line, index) => ({
    ...line,
    name: versionItems[index]?.name || line.name || '报价项目',
  }))
})

const typeLabels = {
  deposit: '定金',
  milestone: '阶段款',
  final: '尾款',
  refund: '退款',
}

const methodLabels = {
  'bank-transfer': '银行转账',
  alipay: '支付宝',
  wechat: '微信支付',
  cash: '现金',
  other: '其他',
}

function money(cents, currencyCode = currency.value) {
  const amount = Number(cents || 0) / 100
  try {
    return new Intl.NumberFormat('zh-CN', { style: 'currency', currency: currencyCode, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${currencyCode} ${amount.toFixed(2)}`
  }
}

function artworkLabel(value) {
  return ({ portrait: '肖像插画', character: '角色插画', scene: '完整场景插画' })[value] || value || '插画委托'
}

function dateLabel(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' }).format(date)
}

function printRecord() {
  window.print()
}
</script>

<template>
  <main v-if="brief && (hasAgreedTotal || version)" class="payment-print-page">
    <div class="payment-print-actions" aria-label="收款记录操作">
      <RouterLink class="payment-print-back" :to="`/commission-payments/${encodeURIComponent(projectId)}`">返回收款记录</RouterLink>
      <button class="payment-print-button" type="button" @click="printRecord">打印 / 另存为 PDF</button>
    </div>

    <article class="payment-paper" data-testid="payment-print-document">
      <header class="payment-header">
        <div>
          <p class="payment-eyebrow">原创插画委托</p>
          <h1>收款记录</h1>
        </div>
        <div class="payment-number">
          <span>{{ hasAgreedTotal ? '总额依据' : '报价版本' }}</span>
          <strong v-if="hasAgreedTotal">委托约定总额</strong>
          <strong v-else>第 {{ version.version }} 版</strong>
          <time :datetime="generatedAt">{{ dateLabel(generatedAt) }}</time>
        </div>
      </header>

      <section class="payment-client" aria-label="委托与客户信息">
        <div><span>客户</span><strong>{{ brief.clientName || '未填写姓名' }}</strong></div>
        <div v-if="brief.email"><span>联系邮箱</span><strong>{{ brief.email }}</strong></div>
        <div><span>委托项目</span><strong>{{ artworkLabel(brief.artworkType) }}</strong></div>
      </section>
      <p class="payment-brief"><span>委托名称</span>{{ brief.idea || '未填写委托名称' }}</p>

      <section v-if="version" class="payment-quote" aria-labelledby="payment-quote-title">
        <h2 id="payment-quote-title">报价明细 · 第 {{ version.version }} 版</h2>
        <table class="payment-lines">
          <thead><tr><th scope="col">报价项目</th><th scope="col">数量</th><th scope="col">单价</th><th scope="col">金额</th></tr></thead>
          <tbody>
            <tr v-for="line in lines" :key="line.id">
              <th scope="row">{{ line.name }}</th><td>{{ line.quantity }}</td><td>{{ money(line.unitPriceCents, quoteCurrency) }}</td><td>{{ money(line.amountCents, quoteCurrency) }}</td>
            </tr>
            <tr v-if="!lines.length"><td colspan="4" class="payment-empty-line">暂无报价项目</td></tr>
          </tbody>
        </table>
      </section>

      <section class="payment-records" aria-labelledby="payment-records-title">
        <h2 id="payment-records-title">收退款明细</h2>
        <div v-if="records.length" class="payment-print-rows">
          <div v-for="entry in records" :key="entry.id" class="payment-print-row" data-testid="payment-print-row">
            <time>{{ entry.date || '—' }}</time>
            <strong>{{ typeLabels[entry.type] || '收款' }}</strong>
            <span>{{ methodLabels[entry.method] || entry.method || '其他' }}</span>
            <strong>{{ money(entry.amountCents) }}</strong>
            <span>{{ entry.note ? `备注：${entry.note}` : '无备注' }}</span>
          </div>
        </div>
        <p v-else class="payment-no-records">暂无收退款记录。</p>
      </section>

      <section class="payment-totals" aria-label="收款汇总">
        <div v-if="version"><span>报价小计</span><strong>{{ money(version.calculation.subtotalCents, quoteCurrency) }}</strong></div>
        <div v-if="version"><span>折扣</span><strong>−{{ money(version.calculation.discountCents, quoteCurrency) }}</strong></div>
        <div><span>应收总额</span><strong>{{ money(summary.totalCents) }}</strong></div>
        <div><span>累计收款</span><strong>{{ money(summary.receivedCents) }}</strong></div>
        <div><span>累计退款</span><strong>{{ money(summary.refundedCents) }}</strong></div>
        <div class="payment-net"><span>净实收</span><strong>{{ money(summary.netReceivedCents) }}</strong></div>
        <div class="payment-remaining"><span>{{ summary.overpaidCents > 0 ? '超收金额' : '剩余款项' }}</span><strong>{{ summary.overpaidCents > 0 ? `超收 ${money(summary.overpaidCents)}` : money(summary.remainingCents) }}</strong></div>
      </section>

      <footer class="payment-footer">
        <p>请核对以上委托和收退款记录，如有疑问请与画师联系。</p>
        <strong>本收款记录仅供双方核对，不是税务发票。</strong>
      </footer>
    </article>
  </main>
  <main v-else class="payment-print-missing">
    <section><h1>找不到收款记录</h1><p>请回到委托工作台查看现有项目并填写约定总额。</p><RouterLink to="/commission-inbox">返回委托工作台</RouterLink></section>
  </main>
</template>

<style scoped>
.payment-print-page { padding: 1.5rem 1rem 4rem; }
.payment-print-actions { display: flex; justify-content: space-between; align-items: center; gap: .75rem; max-width: 860px; margin: 0 auto 1rem; }
.payment-print-back { color: var(--c-primary-deep); font-weight: 800; }
.payment-print-button { border: 0; border-radius: 999px; padding: .75rem 1.15rem; color: #fff; background: var(--c-primary); font: inherit; font-weight: 900; cursor: pointer; }
.payment-paper { box-sizing: border-box; width: min(100%, 860px); margin: 0 auto; padding: clamp(2rem, 6vw, 4.25rem); color: #27252a; background: #fff; border: 1px solid #eadfe5; border-radius: 20px; box-shadow: 0 20px 60px #4c23351c; }
.payment-header { display: flex; justify-content: space-between; align-items: start; gap: 2rem; padding-bottom: 1.8rem; border-bottom: 2px solid #e9c9d6; }
.payment-eyebrow { margin: 0 0 .6rem; color: #a33d68; font-size: .8rem; font-weight: 900; letter-spacing: .16em; }
.payment-header h1 { margin: 0; font-size: clamp(2rem, 5vw, 3rem); letter-spacing: .06em; }
.payment-number { display: grid; gap: .2rem; min-width: 8rem; text-align: right; color: #70636a; font-size: .85rem; }
.payment-number strong { color: #30272c; font-size: 1.1rem; }
.payment-client { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.25rem; padding: 1.5rem 0; }
.payment-client div { display: grid; gap: .3rem; min-width: 0; }
.payment-client span, .payment-brief span { color: #887982; font-size: .8rem; font-weight: 800; }
.payment-client strong { overflow-wrap: anywhere; }
.payment-brief { display: grid; gap: .45rem; margin: 0 0 1.5rem; line-height: 1.7; white-space: pre-wrap; }
.payment-quote h2, .payment-records h2 { margin: 1.6rem 0 .8rem; font-size: 1rem; }
.payment-lines { width: 100%; border-collapse: collapse; font-size: .9rem; }
.payment-lines th, .payment-lines td { padding: .75rem .6rem; border-bottom: 1px solid #eadfe5; text-align: right; }
.payment-lines thead th { color: #775c69; background: #fff7fa; font-size: .8rem; }
.payment-lines th:first-child, .payment-lines td:first-child { text-align: left; }
.payment-lines tbody th { font-weight: 700; }
.payment-empty-line { color: #887982; text-align: center !important; }
.payment-print-rows { display: grid; gap: .5rem; }
.payment-print-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: .35rem .8rem; padding: .7rem .75rem; border: 1px solid #eadfe5; border-radius: 10px; font-size: .84rem; }
.payment-print-row time, .payment-print-row > span { color: #70636a; }
.payment-print-row > strong:nth-of-type(2) { color: #a33d68; white-space: nowrap; }
.payment-no-records { padding: 1rem; color: #887982; text-align: center; }
.payment-totals { display: grid; gap: .65rem; max-width: 360px; margin: 1.5rem 0 0 auto; }
.payment-totals div { display: flex; justify-content: space-between; gap: 1rem; }
.payment-totals span { color: #70636a; }
.payment-net { padding-top: .8rem; border-top: 1px solid #d8c3cc; font-size: 1.1rem; font-weight: 900; }
.payment-net strong { color: #a33d68; }
.payment-remaining { padding: .85rem 1rem; border-radius: 12px; background: #fff3f7; font-weight: 900; }
.payment-footer { display: grid; gap: .45rem; margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid #eadfe5; text-align: center; }
.payment-footer p { margin: 0; }
.payment-footer strong { font-size: .85rem; }
.payment-print-missing { max-width: 50rem; margin: 4rem auto; padding: 0 1rem; }
.payment-print-missing section { padding: 2rem; border: 1px solid var(--c-line); border-radius: 20px; background: var(--c-card); }
.payment-print-missing h1 { margin-top: 0; }
@page { size: A4; margin: 16mm; }
@media print {
  :global(html), :global(body), :global(#app), :global(.app-shell), :global(.page-main) { min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; color: #222 !important; }
  :global(.nav-wrap), :global(.footer), :global(.skip-link), :global(.sakura-fall), :global(.cursor-sparkles), :global(.payment-print-actions) { display: none !important; }
  .payment-print-page { margin: 0; padding: 0; }
  .payment-paper { width: 100%; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; color: #222; }
  .payment-client, .payment-totals, .payment-footer, .payment-print-row { break-inside: avoid; }
  .payment-lines { break-inside: auto; }
  .payment-lines tr { break-inside: avoid; }
  .payment-totals div, .payment-lines thead { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  * { box-shadow: none !important; }
}
@media (max-width: 620px) { .payment-client { grid-template-columns: 1fr; gap: .75rem; } .payment-header { gap: .8rem; } }
</style>
