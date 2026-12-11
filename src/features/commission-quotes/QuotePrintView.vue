<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { getQuoteVersion } from './model.js'

const route = useRoute()
const projectId = computed(() => String(route.params.id || ''))
const versionId = computed(() => String(route.params.versionId || ''))
const brief = computed(() => briefs.find(item => item.id === projectId.value))
const version = computed(() => getQuoteVersion(projectId.value, versionId.value))
const quote = computed(() => version.value?.draft || {})
const calculation = computed(() => version.value?.calculation || {})
const currency = computed(() => quote.value.currency || calculation.value.currency || 'CNY')
const quoteStatusLabel = computed(() => ({
  confirmed: '客户已确认',
  replaced: '已被新报价替代',
  pending: '等待客户确认',
})[version.value?.status] || '报价草稿')

const lines = computed(() => {
  const items = Array.isArray(quote.value.items) ? quote.value.items : []
  return items.map((item, index) => ({
    ...item,
    amountCents: calculation.value.lines?.[index]?.amountCents ?? Math.round(Number(item.unitPriceCents || 0) * Number(item.quantity || 0)),
  }))
})
const subtotalCents = computed(() => calculation.value.subtotalCents ?? lines.value.reduce((sum, line) => sum + line.amountCents, 0))
const discountCents = computed(() => calculation.value.discountCents ?? Number(quote.value.discountCents || 0))
const totalCents = computed(() => calculation.value.totalCents ?? Math.max(0, subtotalCents.value - discountCents.value))
const depositCents = computed(() => calculation.value.depositCents ?? Number(quote.value.depositCents || 0))
const balanceCents = computed(() => calculation.value.balanceCents ?? Math.max(0, totalCents.value - depositCents.value))

function money(cents) {
  const amount = Number(cents || 0) / 100
  try {
    return new Intl.NumberFormat('zh-CN', { style: 'currency', currency: currency.value }).format(amount)
  } catch {
    return `${currency.value} ${amount.toFixed(2)}`
  }
}

function dateLabel(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long' }).format(date)
}

function artworkLabel(value) {
  return ({ portrait: '肖像插画', character: '角色插画', scene: '完整场景插画' })[value] || value || '插画委托'
}

function printQuote() {
  window.print()
}
</script>

<template>
  <main v-if="brief && version" class="quote-print-page">
    <div class="quote-print-actions" aria-label="报价单操作">
      <RouterLink class="quote-back" :to="`/commission-quotes/${encodeURIComponent(projectId)}`">返回报价编辑</RouterLink>
      <button type="button" class="quote-print-button" @click="printQuote">打印 / 另存为 PDF</button>
    </div>

    <article class="quote-paper" data-testid="quote-print-document">
      <header class="quote-header">
        <div>
          <p class="quote-eyebrow">原创插画委托</p>
          <h1>委托报价单</h1>
        </div>
        <div class="quote-number">
          <span>报价版本</span>
          <strong>第 {{ version.version }} 版</strong>
          <time :datetime="version.createdAt">{{ dateLabel(version.createdAt) }}</time>
          <span class="quote-status" :class="`quote-status-${version.status || 'pending'}`" data-testid="quote-status">{{ quoteStatusLabel }}</span>
          <time v-if="version.confirmedAt" class="quote-confirmed-at" :datetime="version.confirmedAt">确认于 {{ dateLabel(version.confirmedAt) }}</time>
        </div>
      </header>

      <p v-if="version.status === 'replaced'" class="quote-replaced-notice" role="status">这份报价已被后续版本替代，请以最新报价及双方确认的版本为准。</p>

      <section class="quote-client" aria-label="委托与客户信息">
        <div><span>创作者</span><strong>饿饿的云端画室</strong></div>
        <div><span>客户</span><strong>{{ brief.clientName || brief.name || '未填写姓名' }}</strong></div>
        <div v-if="brief.email"><span>联系邮箱</span><strong>{{ brief.email }}</strong></div>
        <div><span>委托项目</span><strong>{{ artworkLabel(brief.artworkType) }}</strong></div>
      </section>
      <p v-if="brief.idea" class="quote-brief"><span>需求概述</span>{{ brief.idea }}</p>

      <table class="quote-lines">
        <thead>
          <tr><th scope="col">报价项目</th><th scope="col">数量</th><th scope="col">单价</th><th scope="col">金额</th></tr>
        </thead>
        <tbody>
          <tr v-for="(line, index) in lines" :key="line.id || index">
            <th scope="row">{{ line.name || '报价项目' }}</th>
            <td>{{ line.quantity }}</td>
            <td>{{ money(line.unitPriceCents) }}</td>
            <td>{{ money(line.amountCents) }}</td>
          </tr>
          <tr v-if="!lines.length"><td colspan="4" class="quote-empty-line">暂无报价项目</td></tr>
        </tbody>
      </table>

      <section class="quote-totals" aria-label="报价汇总">
        <div><span>项目小计</span><strong>{{ money(subtotalCents) }}</strong></div>
        <div><span>折扣</span><strong>−{{ money(discountCents) }}</strong></div>
        <div class="quote-grand-total"><span>报价总额</span><strong>{{ money(totalCents) }}</strong></div>
        <div><span>定金</span><strong>{{ money(depositCents) }}</strong></div>
        <div class="quote-balance"><span>尾款</span><strong>{{ money(balanceCents) }}</strong></div>
      </section>

      <section v-if="quote.note" class="quote-note">
        <h2>备注</h2>
        <p>{{ quote.note }}</p>
      </section>
      <footer class="quote-footer">
        <p>感谢委托，期待一起完成这幅作品。</p>
        <span>本报价单为第 {{ version.version }} 版，请以双方确认的版本为准。</span>
      </footer>
    </article>
  </main>
  <main v-else class="quote-missing container">
    <section class="quote-missing-card clay-card">
      <span aria-hidden="true">✦</span>
      <h1>找不到这份报价单</h1>
      <p>该委托或报价版本可能已被移除，请回到工作台查看现有项目。</p>
      <RouterLink class="btn-pill" to="/commission-inbox">返回委托工作台</RouterLink>
    </section>
  </main>
</template>

<style scoped>
.quote-print-page { padding: 1.5rem 1rem 4rem; }
.quote-print-actions { display: flex; justify-content: space-between; align-items: center; gap: .75rem; max-width: 860px; margin: 0 auto 1rem; }
.quote-back { color: var(--c-primary-deep); font-weight: 800; }
.quote-print-button { border: 0; border-radius: 999px; padding: .75rem 1.15rem; color: #fff; background: var(--c-primary); font: inherit; font-weight: 900; cursor: pointer; }
.quote-paper { box-sizing: border-box; width: min(100%, 860px); min-height: 900px; margin: 0 auto; padding: clamp(2rem, 6vw, 4.25rem); color: #27252a; background: #fff; border: 1px solid #eadfe5; border-radius: 20px; box-shadow: 0 20px 60px #4c23351c; }
.quote-header { display: flex; justify-content: space-between; align-items: start; gap: 2rem; padding-bottom: 1.8rem; border-bottom: 2px solid #e9c9d6; }
.quote-eyebrow { margin: 0 0 .6rem; color: #a33d68; font-size: .8rem; font-weight: 900; letter-spacing: .16em; }
.quote-header h1 { margin: 0; font-size: clamp(2rem, 5vw, 3rem); letter-spacing: .06em; }
.quote-number { display: grid; gap: .2rem; min-width: 8rem; text-align: right; color: #70636a; font-size: .85rem; }
.quote-number strong { color: #30272c; font-size: 1.1rem; }
.quote-number .quote-status { justify-self: end; width: fit-content; margin-top: .35rem; padding: .35rem .65rem; border-radius: 999px; background: #fff0d7; color: #805616; font-size: .72rem; font-weight: 900; }
.quote-number .quote-status-confirmed { background: #e1f4e5; color: #25643b; }
.quote-number .quote-status-replaced { background: #f1e8ec; color: #786570; }
.quote-number .quote-confirmed-at { font-size: .72rem; }
.quote-replaced-notice { margin: 1rem 0 0; padding: .8rem 1rem; border-left: 3px solid #a99aa2; background: #f8f5f6; color: #62565d; font-size: .85rem; line-height: 1.55; }
.quote-client { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 1.25rem; padding: 1.5rem 0; }
.quote-client div { display: grid; gap: .3rem; min-width: 0; }
.quote-client span, .quote-brief span { color: #887982; font-size: .8rem; font-weight: 800; }
.quote-client strong { overflow-wrap: anywhere; }
.quote-brief { display: grid; gap: .45rem; margin: 0 0 1.8rem; line-height: 1.7; white-space: pre-wrap; }
.quote-lines { width: 100%; border-collapse: collapse; font-size: .95rem; }
.quote-lines th, .quote-lines td { padding: .9rem .65rem; border-bottom: 1px solid #eadfe5; text-align: right; }
.quote-lines thead th { color: #775c69; background: #fff7fa; font-size: .8rem; }
.quote-lines th:first-child, .quote-lines td:first-child { text-align: left; }
.quote-lines tbody th { font-weight: 700; }
.quote-empty-line { text-align: center !important; color: #887982; }
.quote-totals { display: grid; gap: .7rem; max-width: 360px; margin: 1.5rem 0 0 auto; }
.quote-totals div { display: flex; justify-content: space-between; gap: 1rem; }
.quote-totals span { color: #70636a; }
.quote-grand-total { padding-top: .8rem; border-top: 1px solid #d8c3cc; font-size: 1.2rem; font-weight: 900; }
.quote-grand-total strong { color: #a33d68; font-size: 1.4rem; }
.quote-balance { padding: .85rem 1rem; border-radius: 12px; background: #fff3f7; font-weight: 900; }
.quote-note { margin-top: 2rem; padding: 1rem 1.1rem; border-left: 3px solid #d7799e; background: #fff8fa; }
.quote-note h2 { margin: 0 0 .4rem; font-size: .95rem; }
.quote-note p { margin: 0; line-height: 1.65; white-space: pre-wrap; }
.quote-footer { margin-top: 3.5rem; padding-top: 1rem; border-top: 1px solid #eadfe5; text-align: center; }
.quote-footer p { margin: 0 0 .35rem; font-family: var(--font-heading-cn); font-size: 1.05rem; }
.quote-footer span { color: #887982; font-size: .8rem; }
.quote-missing { padding: 4rem 0; }
.quote-missing-card { display: grid; justify-items: center; gap: .8rem; max-width: 36rem; margin: 0 auto; padding: 2rem; text-align: center; }
.quote-missing-card > span { color: var(--c-primary); font-size: 2rem; }
.quote-missing-card h1, .quote-missing-card p { margin: 0; }
.quote-missing-card p { color: var(--c-muted); }

@page { size: A4; margin: 16mm; }
@media print {
  :global(html), :global(body), :global(#app), :global(.app-shell), :global(.page-main) { min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; color: #222 !important; }
  :global(.nav-wrap), :global(.footer), :global(.skip-link), :global(.sakura-fall), :global(.cursor-sparkles), :global(.quote-print-actions) { display: none !important; }
  .quote-print-page { margin: 0; padding: 0; }
  .quote-paper { width: 100%; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; color: #222; }
  .quote-header, .quote-client, .quote-totals, .quote-note, .quote-footer, .quote-replaced-notice { break-inside: avoid; }
  .quote-lines { break-inside: auto; }
  .quote-lines thead { display: table-header-group; }
  .quote-lines tr { break-inside: avoid; }
  .quote-totals div, .quote-lines thead, .quote-status, .quote-balance { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  * { box-shadow: none !important; }
}
</style>
