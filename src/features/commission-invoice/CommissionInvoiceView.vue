<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { getQuoteVersions } from '../commission-quotes/model.js'
import { getPortal } from '../client-portal/store.js'
import { createInvoiceFromCommission, getInvoice, saveInvoice } from './model.js'

const route = useRoute()
const router = useRouter()
const projectId = computed(() => String(route.params.id || ''))
const brief = computed(() => briefs.find(item => item.id === projectId.value))
const savedInvoice = ref(null)
const message = ref('')
const form = reactive({
  invoiceNumber: '',
  issueDate: '',
  projectDescription: '',
  amount: '',
  paymentNote: '',
})

function centsText(cents) {
  return (Number(cents || 0) / 100).toFixed(2)
}

function toCents(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim())
  if (!match) return null
  const cents = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : null
}

function loadProject() {
  if (!projectId.value || !brief.value) return
  let invoice = getInvoice(projectId.value)
  if (!invoice) {
    const quoteVersions = getQuoteVersions(projectId.value)
    const portal = getPortal(projectId.value)
    invoice = createInvoiceFromCommission(brief.value, {
      quoteVersions,
      portal,
    })
    invoice = saveInvoice(projectId.value, invoice)
  }
  savedInvoice.value = invoice
  form.invoiceNumber = invoice.invoiceNumber
  form.issueDate = invoice.issueDate
  form.projectDescription = invoice.projectDescription
  form.amount = centsText(invoice.amountCents)
  form.paymentNote = invoice.paymentNote
  message.value = ''
}

watch(projectId, loadProject, { immediate: true })

const amountCents = computed(() => toCents(form.amount))
const validationMessage = computed(() => {
  if (!form.invoiceNumber.trim()) return '请填写收款单编号。'
  if (!form.issueDate) return '请选择开单日期。'
  if (amountCents.value === null) return '应收金额请填写有效金额，最多保留两位小数。'
  return ''
})
const preview = computed(() => savedInvoice.value ? {
  ...savedInvoice.value,
  invoiceNumber: form.invoiceNumber.trim(),
  issueDate: form.issueDate,
  projectDescription: form.projectDescription.trim(),
  amountCents: amountCents.value ?? 0,
  paymentNote: form.paymentNote.trim(),
} : null)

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

function save() {
  if (validationMessage.value || !preview.value) {
    message.value = validationMessage.value
    return false
  }
  savedInvoice.value = saveInvoice(projectId.value, preview.value)
  message.value = '收款单已保存在此浏览器。'
  return true
}

function openPrintView() {
  if (!save()) return
  router.push(`/commission-invoices/${encodeURIComponent(projectId.value)}/print`)
}
</script>

<template>
  <main v-if="brief && preview" class="commission-invoice container" aria-labelledby="invoice-title">
    <RouterLink class="invoice-back" to="/commission-inbox">← 返回委托工作台</RouterLink>
    <header class="invoice-heading">
      <div>
        <span class="invoice-kicker">委托项目 · 收款单</span>
        <h1 id="invoice-title">收款单</h1>
        <p>核对项目与应收金额，补充付款说明后可打印或保存为 PDF。</p>
      </div>
      <div class="invoice-actions">
        <button class="invoice-secondary" data-testid="invoice-save" type="button" @click="save">保存收款单</button>
        <button class="invoice-primary" data-testid="invoice-print" type="button" @click="openPrintView">打开打印版</button>
      </div>
    </header>

    <p v-if="message" class="invoice-message" :role="validationMessage ? 'alert' : 'status'">{{ message }}</p>

    <div class="invoice-layout">
      <form class="invoice-form" @submit.prevent="save">
        <label>收款单编号
          <input v-model="form.invoiceNumber" data-testid="invoice-number" maxlength="60" required />
        </label>
        <label>开单日期
          <input v-model="form.issueDate" data-testid="invoice-date" type="date" required />
        </label>
        <label>项目说明
          <textarea v-model="form.projectDescription" data-testid="invoice-description" rows="5" maxlength="1200"></textarea>
        </label>
        <label>应收金额（{{ preview.currency }}）
          <input v-model="form.amount" data-testid="invoice-amount" type="number" min="0" step="0.01" inputmode="decimal" required />
        </label>
        <label>付款备注
          <textarea v-model="form.paymentNote" data-testid="invoice-note" rows="4" maxlength="1000" placeholder="例如：请在收到收款单后 7 日内付款。"></textarea>
        </label>
        <p v-if="validationMessage" class="invoice-validation" role="alert">{{ validationMessage }}</p>
      </form>

      <article class="invoice-paper" aria-label="收款单预览">
        <header class="paper-header">
          <div><span>原创插画委托</span><h2>收款单</h2><small>委托收款凭据 · 非税务发票</small></div>
          <div class="paper-number"><span>收款单编号</span><strong>{{ preview.invoiceNumber || '待填写' }}</strong><time>{{ dateLabel(preview.issueDate) }}</time></div>
        </header>
        <section class="paper-parties" aria-label="客户与项目信息">
          <div><span>客户</span><strong data-testid="invoice-client-name">{{ preview.clientName || '未填写姓名' }}</strong></div>
          <div><span>委托项目</span><strong data-testid="invoice-project-name">{{ preview.projectName }}</strong></div>
          <div v-if="preview.clientEmail"><span>联系邮箱</span><strong>{{ preview.clientEmail }}</strong></div>
        </section>
        <section class="paper-description"><h3>项目说明</h3><p>{{ preview.projectDescription || '—' }}</p></section>
        <section v-if="preview.stages.length" class="paper-stages">
          <h3>项目阶段</h3>
          <ol>
            <li v-for="stage in preview.stages" :key="stage.id">
              <div><strong>{{ stage.name || '项目阶段' }}</strong><span>{{ stageStatus(stage) }}<template v-if="stage.date"> · {{ dateLabel(stage.date) }}</template></span></div>
              <p v-if="stage.description">{{ stage.description }}</p>
            </li>
          </ol>
        </section>
        <section class="paper-total"><span>应收金额</span><strong data-testid="invoice-preview-amount">{{ amountCents === null ? '金额格式无效' : money(amountCents, preview.currency) }}</strong></section>
        <section class="paper-note"><h3>付款备注</h3><p>{{ preview.paymentNote || '—' }}</p></section>
        <footer>感谢您的委托与支持。</footer>
      </article>
    </div>
  </main>
  <main v-else class="invoice-missing container"><h1>未找到委托项目</h1><RouterLink to="/commission-inbox">返回委托工作台</RouterLink></main>
</template>

<style scoped>
.commission-invoice { max-width: 1180px; padding: clamp(1.5rem, 4vw, 3rem) 0 5rem; }
.invoice-back { display: inline-block; margin-bottom: 1.5rem; color: var(--c-primary-deep); font-weight: 800; text-decoration: none; }
.invoice-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; margin-bottom: 1.5rem; }
.invoice-kicker { color: var(--c-primary-deep); font-size: .75rem; font-weight: 900; letter-spacing: .12em; }
.invoice-heading h1 { margin: .25rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.invoice-heading p { margin: 0; color: var(--c-muted); }
.invoice-actions { display: flex; flex-wrap: wrap; gap: .6rem; }
.invoice-actions button { padding: .75rem 1rem; border: 0; border-radius: 999px; font: inherit; font-weight: 850; cursor: pointer; }
.invoice-primary { background: var(--c-primary-deep); color: #fff; }
.invoice-secondary { background: var(--c-card); color: var(--c-text); box-shadow: inset 0 0 0 1px var(--c-line); }
.invoice-message { margin: 0 0 1rem; color: var(--c-primary-deep); font-weight: 800; }
.invoice-validation { margin: 0; color: #a52d3e; font-weight: 750; }
.invoice-layout { display: grid; grid-template-columns: minmax(250px, .7fr) minmax(0, 1.3fr); align-items: start; gap: 1rem; }
.invoice-form { display: grid; gap: .9rem; padding: 1rem; border: 1px solid var(--c-line); border-radius: 18px; background: var(--c-card); }
.invoice-form label { display: grid; gap: .35rem; color: var(--c-text); font-size: .85rem; font-weight: 850; }
.invoice-form input, .invoice-form textarea { width: 100%; min-width: 0; padding: .7rem .75rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-bg); color: var(--c-text); font: inherit; font-weight: 600; }
.invoice-form textarea { resize: vertical; }
.invoice-paper { min-height: 680px; padding: clamp(1.3rem, 4vw, 2.5rem); border: 1px solid #e6e1dc; border-radius: 5px; background: #fff; color: #292522; box-shadow: 0 14px 36px #291d1612; }
.paper-header { display: flex; align-items: start; justify-content: space-between; gap: 1rem; padding-bottom: 1.4rem; border-bottom: 1px solid #ded8d2; }
.paper-header > div:first-child > span, .paper-number span, .paper-parties span { color: #827b75; font-size: .72rem; font-weight: 800; letter-spacing: .07em; }
.paper-header h2 { margin: .35rem 0 0; font-family: 'Noto Serif SC', 'Songti SC', serif; font-size: 2rem; }
.paper-number { display: grid; justify-items: end; gap: .25rem; text-align: right; }
.paper-number strong { font-size: .9rem; overflow-wrap: anywhere; }
.paper-number time { color: #827b75; font-size: .82rem; }
.paper-parties { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; padding: 1.4rem 0; }
.paper-parties > div { display: grid; gap: .3rem; }
.paper-parties strong { overflow-wrap: anywhere; }
.paper-description, .paper-stages, .paper-note { padding: 1rem 0; border-top: 1px solid #eee9e4; }
.paper-description h3, .paper-stages h3, .paper-note h3 { margin: 0 0 .55rem; font-size: .92rem; }
.paper-description p, .paper-note p, .paper-stages p { margin: 0; color: #59534e; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.paper-stages ol { display: grid; gap: .7rem; margin: 0; padding-left: 1.3rem; }
.paper-stages li { padding-left: .2rem; }
.paper-stages li > div { display: flex; justify-content: space-between; gap: .6rem; }
.paper-stages li span { color: #827b75; font-size: .8rem; }
.paper-stages li p { margin-top: .2rem; font-size: .86rem; }
.paper-total { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin: 1.2rem 0; padding: 1.15rem 0; border-top: 2px solid #292522; border-bottom: 1px solid #ded8d2; }
.paper-total span { font-weight: 850; }
.paper-total strong { font-size: clamp(1.4rem, 4vw, 2rem); }
.paper-header small { color: #827b75; font-size: .78rem; }
.invoice-paper footer { margin-top: 2rem; color: #827b75; font-size: .82rem; text-align: center; }
.invoice-missing { padding: 4rem 0; }
@media (max-width: 780px) { .invoice-heading { align-items: start; flex-direction: column; } .invoice-layout { grid-template-columns: minmax(0, 1fr); } .invoice-paper { min-height: 0; } }
</style>
