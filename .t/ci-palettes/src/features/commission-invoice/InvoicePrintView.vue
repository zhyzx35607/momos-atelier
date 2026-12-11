<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { getInvoice } from './model.js'

const route = useRoute()
const projectId = computed(() => String(route.params.id || ''))
const invoice = computed(() => getInvoice(projectId.value))

function money(cents, currency = 'CNY') {
  const amount = Number(cents || 0) / 100
  try {
    return new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

function dateLabel(value) {
  if (!value) return '—'
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long' }).format(date)
}

function stageStatus(stage) {
  return stage.status === 'complete' ? '已完成' : '进行中'
}

function printInvoice() {
  window.print()
}
</script>

<template>
  <main v-if="invoice" class="invoice-print-page">
    <nav class="print-actions" aria-label="收款单操作">
      <RouterLink :to="`/commission-invoices/${encodeURIComponent(projectId)}`" data-testid="invoice-print-edit">返回编辑</RouterLink>
      <button type="button" data-testid="invoice-print-button" @click="printInvoice">打印 / 另存为 PDF</button>
    </nav>
    <article class="invoice-print-paper" data-testid="invoice-print-document">
      <header class="print-header">
        <div><p>原创插画委托</p><h1>收款单</h1><span>委托收款凭据 · 非税务发票</span></div>
        <div class="print-meta"><span>收款单编号</span><strong>{{ invoice.invoiceNumber }}</strong><time>{{ dateLabel(invoice.issueDate) }}</time></div>
      </header>
      <section class="print-client" aria-label="客户与项目信息">
        <div><span>客户</span><strong>{{ invoice.clientName || '未填写姓名' }}</strong></div>
        <div><span>委托项目</span><strong>{{ invoice.projectName }}</strong></div>
        <div v-if="invoice.clientEmail"><span>联系邮箱</span><strong>{{ invoice.clientEmail }}</strong></div>
      </section>
      <section class="print-description"><h2>项目说明</h2><p>{{ invoice.projectDescription || '—' }}</p></section>
      <section v-if="invoice.stages.length" class="print-stages">
        <h2>项目阶段</h2>
        <ol>
          <li v-for="stage in invoice.stages" :key="stage.id">
            <div><strong>{{ stage.name || '项目阶段' }}</strong><span>{{ stageStatus(stage) }}<template v-if="stage.date"> · {{ dateLabel(stage.date) }}</template></span></div>
            <p v-if="stage.description">{{ stage.description }}</p>
          </li>
        </ol>
      </section>
      <section class="print-total"><span>应收金额</span><strong>{{ money(invoice.amountCents, invoice.currency) }}</strong></section>
      <section class="print-note"><h2>付款备注</h2><p>{{ invoice.paymentNote || '—' }}</p></section>
      <footer>感谢您的委托与支持。</footer>
    </article>
  </main>
  <main v-else class="invoice-print-missing">
    <p>尚未生成此项目的收款单。</p>
    <RouterLink :to="`/commission-invoices/${encodeURIComponent(projectId)}`">生成收款单</RouterLink>
  </main>
</template>

<style scoped>
.invoice-print-page { min-height: 100vh; padding: 1.5rem 1rem 4rem; background: #f3f0ed; }
.print-actions { display: flex; justify-content: space-between; gap: 1rem; max-width: 820px; margin: 0 auto 1rem; }
.print-actions a, .print-actions button { padding: .7rem 1rem; border: 0; border-radius: 999px; background: #fff; color: #332b27; font: inherit; font-weight: 800; text-decoration: none; cursor: pointer; }
.print-actions button { background: #604c43; color: #fff; }
.invoice-print-paper { box-sizing: border-box; width: min(100%, 820px); min-height: 1050px; margin: 0 auto; padding: clamp(2rem, 7vw, 4rem); background: #fff; color: #292522; box-shadow: 0 14px 36px #291d1612; }
.print-header { display: flex; justify-content: space-between; gap: 1rem; padding-bottom: 1.5rem; border-bottom: 1px solid #ded8d2; }
.print-header p, .print-meta > span, .print-client span { margin: 0; color: #827b75; font-size: .75rem; font-weight: 800; letter-spacing: .07em; }
.print-header h1 { margin: .35rem 0 .55rem; font-family: 'Noto Serif SC', 'Songti SC', serif; font-size: 2.1rem; }
.print-header > div:first-child > span { color: #827b75; font-size: .78rem; }
.print-meta { display: grid; justify-items: end; align-content: start; gap: .3rem; text-align: right; }
.print-meta strong { overflow-wrap: anywhere; }
.print-meta time { margin-top: .15rem; color: #827b75; font-size: .85rem; }
.print-client { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; padding: 1.5rem 0; }
.print-client > div { display: grid; gap: .3rem; }
.print-client strong { overflow-wrap: anywhere; }
.print-description, .print-stages, .print-note { padding: 1rem 0; border-top: 1px solid #eee9e4; }
.print-description h2, .print-stages h2, .print-note h2 { margin: 0 0 .55rem; font-size: .95rem; }
.print-description p, .print-note p, .print-stages li p { margin: 0; color: #59534e; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.print-stages ol { display: grid; gap: .8rem; margin: 0; padding-left: 1.3rem; }
.print-stages li { padding-left: .2rem; }
.print-stages li > div { display: flex; justify-content: space-between; gap: .7rem; }
.print-stages li span { color: #827b75; font-size: .82rem; }
.print-stages li p { margin-top: .25rem; font-size: .88rem; }
.print-total { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin: 1.4rem 0; padding: 1.2rem 0; border-top: 2px solid #292522; border-bottom: 1px solid #ded8d2; }
.print-total span { font-weight: 850; }
.print-total strong { font-size: 2rem; }
.invoice-print-paper footer { margin-top: 2.5rem; color: #827b75; font-size: .85rem; text-align: center; }
.invoice-print-missing { padding: 4rem 1.5rem; text-align: center; }
@page { size: A4; margin: 16mm; }
@media print {
  .invoice-print-page { min-height: auto; padding: 0; background: #fff; }
  .print-actions { display: none; }
  .invoice-print-paper { width: 100%; min-height: auto; margin: 0; padding: 0; box-shadow: none; }
  .invoice-print-paper footer { margin-top: 1.5rem; }
}
</style>
