<script setup>
import { computed, ref, useId, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { getQuoteVersions } from '../commission-quotes/model.js'
import {
  calculatePaymentSummary,
  deletePaymentEntry,
  getPaymentData,
  parsePaymentAmount,
  resolvePaymentBasis,
  savePaymentEntry,
  savePaymentQuoteVersion,
  savePaymentTotal,
} from './model.js'

const props = defineProps({
  projectId: { type: String, default: '' },
  inline: Boolean,
})
const route = useRoute()
const projectId = computed(() => props.projectId || String(route.params.id || ''))
const idPrefix = props.inline ? `${useId()}-` : ''
const brief = computed(() => briefs.find(item => item.id === projectId.value))
const versions = ref([])
const paymentData = ref({ quoteVersionId: '', totalCents: null, currency: 'CNY', records: [] })
const basis = computed(() => resolvePaymentBasis(paymentData.value, versions.value))
const hasAgreedTotal = computed(() => paymentData.value.totalCents !== null)
const editingId = ref('')
const message = ref('')
const totalMessage = ref('')
const agreedAmount = ref('')
const agreedCurrency = ref('CNY')
const form = ref(emptyForm())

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

function emptyForm() {
  const today = new Date()
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  return {
    type: 'deposit',
    date: localToday,
    amount: '',
    method: 'bank-transfer',
    note: '',
  }
}

function loadProject() {
  if (!projectId.value) return
  versions.value = getQuoteVersions(projectId.value)
  paymentData.value = getPaymentData(projectId.value)
  const version = basis.value.version
  if (version && version.id !== paymentData.value.quoteVersionId) {
    paymentData.value = savePaymentQuoteVersion(projectId.value, version.id)
  }
  agreedAmount.value = paymentData.value.totalCents === null ? '' : (paymentData.value.totalCents / 100).toFixed(2)
  agreedCurrency.value = basis.value.currency
  totalMessage.value = ''
  cancelEdit()
}

watch(projectId, loadProject, { immediate: true })

const summary = computed(() => basis.value.totalCents === null
  ? null
  : calculatePaymentSummary(basis.value.totalCents, paymentData.value.records))
const sortedRecords = computed(() => [...paymentData.value.records].sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id)))
const statusLabel = computed(() => {
  if (!summary.value) return ''
  if (summary.value.remainingCents === 0) return '已收齐'
  if (summary.value.netReceivedCents <= 0) return '未收款'
  return '部分收款'
})

function artworkLabel(value) {
  return ({ portrait: '肖像插画', character: '角色插画', scene: '完整场景插画' })[value] || value || '插画委托'
}

function money(cents, currency = basis.value.currency) {
  const amount = Number(cents || 0) / 100
  try {
    return new Intl.NumberFormat('zh-CN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

function selectVersion(event) {
  paymentData.value = savePaymentQuoteVersion(projectId.value, event.target.value)
  if (!hasAgreedTotal.value) agreedCurrency.value = basis.value.currency
}

function saveAgreedTotal() {
  try {
    const totalCents = parsePaymentAmount(agreedAmount.value)
    paymentData.value = savePaymentTotal(projectId.value, totalCents, agreedCurrency.value)
    totalMessage.value = '委托约定总额已保存。'
  } catch (error) {
    totalMessage.value = error.message === '金额超出安全范围'
      ? '总额超出可记录范围。'
      : '请填写有效总额，最多保留两位小数。'
  }
}

function beginEdit(entry) {
  editingId.value = entry.id
  form.value = {
    type: entry.type,
    date: entry.date,
    amount: (entry.amountCents / 100).toFixed(2),
    method: entry.method || 'other',
    note: entry.note,
  }
  message.value = ''
}

function cancelEdit() {
  editingId.value = ''
  form.value = emptyForm()
  message.value = ''
}

function saveEntry() {
  if (!form.value.date) {
    message.value = '请选择收退款日期。'
    return
  }
  let amountCents
  try {
    amountCents = parsePaymentAmount(form.value.amount)
  } catch (error) {
    message.value = error.message === '金额超出安全范围'
      ? '金额超出可记录范围。'
      : '金额请填写大于 0 且最多保留两位小数的数字。'
    return
  }
  if (amountCents <= 0) {
    message.value = '金额请填写大于 0 且最多保留两位小数的数字。'
    return
  }
  try {
    savePaymentEntry(projectId.value, {
      id: editingId.value || undefined,
      type: form.value.type,
      date: form.value.date,
      amountCents,
      method: form.value.method,
      note: form.value.note.trim(),
    })
    paymentData.value = getPaymentData(projectId.value)
    cancelEdit()
  } catch {
    message.value = '保存失败，请检查金额后重试。'
  }
}

function removeEntry(entry) {
  deletePaymentEntry(projectId.value, entry.id)
  paymentData.value = getPaymentData(projectId.value)
  if (editingId.value === entry.id) cancelEdit()
}
</script>

<template>
  <component :is="inline ? 'section' : 'main'" v-if="brief" :class="inline ? 'payments-inline' : 'payments-page container'">
    <header v-if="!inline" class="payments-heading">
      <div>
        <p class="payments-eyebrow">原创插画委托</p>
        <h1>收款记录</h1>
        <p>{{ artworkLabel(brief.artworkType) }} · {{ brief.clientName || '未填写姓名' }}</p>
      </div>
      <nav class="payments-actions" aria-label="收款记录操作">
        <RouterLink class="payments-link" :to="`/commission-quotes/${encodeURIComponent(projectId)}`">查看报价</RouterLink>
        <RouterLink v-if="summary" class="payments-button" data-testid="payments-print-link" :to="`/commission-payments/${encodeURIComponent(projectId)}/print`">打印收款记录</RouterLink>
        <RouterLink class="payments-link" to="/commission-inbox">返回委托工作台</RouterLink>
      </nav>
    </header>

    <section class="payments-card payments-total" :aria-labelledby="`${idPrefix}payments-total-title`">
      <div>
        <h2 :id="`${idPrefix}payments-total-title`">委托约定总额</h2>
        <p>未填写约定总额时，按所选报价版本计算应收金额。</p>
      </div>
      <form class="total-form" data-testid="payment-total-form" @submit.prevent="saveAgreedTotal">
        <label :for="`${idPrefix}payment-agreed-amount`">总额</label>
        <input
          :id="`${idPrefix}payment-agreed-amount`"
          v-model="agreedAmount"
          :data-testid="inline ? 'payment-total' : 'payment-agreed-amount'"
          type="text"
          inputmode="decimal"
          placeholder="例如 300.00"
          required
        />
        <label :for="`${idPrefix}payment-agreed-currency`">币种</label>
        <select :id="`${idPrefix}payment-agreed-currency`" v-model="agreedCurrency" data-testid="payment-agreed-currency">
          <option value="CNY">人民币（CNY）</option>
          <option value="USD">美元（USD）</option>
          <option value="EUR">欧元（EUR）</option>
          <option value="GBP">英镑（GBP）</option>
          <option value="AUD">澳元（AUD）</option>
          <option value="CAD">加元（CAD）</option>
        </select>
        <button class="payments-button" data-testid="payment-total-save" type="submit">保存总额</button>
      </form>
      <p v-if="totalMessage" class="payment-message" role="status">{{ totalMessage }}</p>
    </section>

    <section class="payments-card payments-overview" aria-label="收款汇总">
      <div v-if="versions.length" class="payments-version">
        <label :for="`${idPrefix}payment-quote-version`">{{ hasAgreedTotal ? '关联报价版本（可选）' : '应收报价版本' }}</label>
        <select :id="`${idPrefix}payment-quote-version`" :value="basis.version?.id || ''" @change="selectVersion">
          <option v-if="hasAgreedTotal" value="">不关联报价</option>
          <option v-for="version in versions" :key="version.id" :value="version.id">第 {{ version.version }} 版 · {{ money(version.calculation.totalCents, version.calculation.currency || 'CNY') }}</option>
        </select>
      </div>
      <dl v-if="summary" class="payments-summary">
        <div><dt>{{ hasAgreedTotal ? '约定总额' : '报价总额' }}</dt><dd data-testid="payments-quote-total">{{ money(summary.totalCents) }}</dd></div>
        <div><dt>已收金额</dt><dd data-testid="payments-received-total">{{ money(summary.receivedCents) }}</dd></div>
        <div><dt>累计退款</dt><dd data-testid="payments-refunded-total">{{ money(summary.refundedCents) }}</dd></div>
        <div><dt>净实收</dt><dd data-testid="payments-net-total">{{ money(summary.netReceivedCents) }}</dd></div>
        <div class="payments-balance"><dt>{{ summary.overpaidCents > 0 ? '超收金额' : '待收余额' }}</dt><dd data-testid="payments-remaining">{{ summary.overpaidCents > 0 ? `超收 ${money(summary.overpaidCents)}` : money(summary.remainingCents) }}</dd></div>
      </dl>
      <p v-else class="payments-empty-quote">请先填写委托约定总额，页面会根据收退款记录显示待收余额。</p>
      <p v-if="summary" class="payments-status" :data-status="summary.status" data-testid="payments-status">{{ statusLabel }}</p>
      <p v-if="hasAgreedTotal && basis.version" class="payments-quote-note">收款状态按委托约定总额和净实收计算。报价版本仅用于关联和打印参考明细。</p>
      <p class="payments-quote-note">这里仅供创作者登记已发生的收退款，不接入在线支付。</p>
    </section>

    <section class="payments-layout">
      <form class="payments-card payment-form" @submit.prevent="saveEntry">
        <h2>{{ editingId ? '编辑收退款记录' : '新增收退款记录' }}</h2>
        <p class="payment-currency-note">金额使用 {{ basis.currency }} 计价。</p>
        <label>款项类型
          <select v-model="form.type" data-testid="payment-type">
            <option value="deposit">定金</option>
            <option value="milestone">阶段款</option>
            <option value="final">尾款</option>
            <option value="refund">退款</option>
          </select>
        </label>
        <label>日期
          <input v-model="form.date" data-testid="payment-date" type="date" required />
        </label>
        <label>金额（{{ basis.currency }}）
          <input v-model="form.amount" data-testid="payment-amount" type="text" inputmode="decimal" placeholder="例如 300.00" required />
        </label>
        <label>收退款方式
          <select v-model="form.method" data-testid="payment-method">
            <option value="bank-transfer">银行转账</option>
            <option value="alipay">支付宝</option>
            <option value="wechat">微信支付</option>
            <option value="cash">现金</option>
            <option value="other">其他</option>
          </select>
        </label>
        <label>备注
          <textarea v-model="form.note" data-testid="payment-note" rows="3" maxlength="300" placeholder="记录款项用途或调整原因"></textarea>
        </label>
        <p v-if="message" class="payment-message" role="status">{{ message }}</p>
        <div class="payment-form-actions">
          <button class="payments-button" data-testid="payment-save" type="submit">{{ editingId ? '保存修改' : '保存记录' }}</button>
          <button v-if="editingId" class="payment-cancel" data-testid="payment-cancel" type="button" @click="cancelEdit">取消编辑</button>
        </div>
      </form>

      <section class="payments-card payment-history" :aria-labelledby="`${idPrefix}payment-history-title`">
        <div class="payment-history-heading">
          <div><h2 :id="`${idPrefix}payment-history-title`">收退款明细</h2><p>按记录日期排列，随时更新或删除。</p></div>
          <span>{{ sortedRecords.length }} 条</span>
        </div>
        <p v-if="!sortedRecords.length" class="payment-empty">还没有收退款记录。</p>
        <ul v-else class="payment-list">
          <li v-for="entry in sortedRecords" :key="entry.id" class="payment-list-item" data-testid="payment-row">
            <div class="payment-row-copy">
              <time>{{ entry.date || '—' }}</time>
              <strong>{{ typeLabels[entry.type] || '收款' }}</strong>
              <span>{{ methodLabels[entry.method] || entry.method || '其他' }}</span>
              <strong>{{ money(entry.amountCents) }}</strong>
              <span>{{ entry.note ? `备注：${entry.note}` : '无备注' }}</span>
            </div>
            <div class="payment-row-actions">
              <button :data-testid="`payment-edit-${entry.id}`" type="button" @click="beginEdit(entry)">编辑</button>
              <button :data-testid="`payment-delete-${entry.id}`" type="button" @click="removeEntry(entry)">删除</button>
            </div>
          </li>
        </ul>
      </section>
    </section>
  </component>
  <main v-else-if="!inline" class="container payments-missing">
    <section class="payments-card"><h1>找不到这份委托</h1><p>请回到委托工作台查看现有项目。</p><RouterLink to="/commission-inbox">返回委托工作台</RouterLink></section>
  </main>
</template>

<style scoped>
.payments-page { padding-top: 2rem; padding-bottom: 5rem; }
.payments-heading { display: flex; justify-content: space-between; align-items: end; gap: 1.5rem; margin-bottom: 1.5rem; }
.payments-eyebrow { margin: 0 0 .35rem; color: var(--c-primary); font-size: .8rem; font-weight: 900; letter-spacing: .12em; }
.payments-heading h1 { margin: 0; font-family: var(--font-heading-cn); font-size: clamp(2rem, 5vw, 3.1rem); }
.payments-heading > div > p:last-child { margin: .35rem 0 0; color: var(--c-muted); }
.payments-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: end; gap: .65rem; }
.payments-link { color: var(--c-primary-deep); font-size: .88rem; font-weight: 800; }
.payments-button { display: inline-flex; justify-content: center; align-items: center; min-height: 2.6rem; box-sizing: border-box; padding: .65rem 1rem; border: 0; border-radius: 999px; background: var(--c-primary); color: #fff; font: inherit; font-size: .85rem; font-weight: 900; text-decoration: none; cursor: pointer; }
.payments-card { padding: clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 20px; background: var(--c-card); box-shadow: 0 14px 32px #4523380a; }
.payments-overview { margin-bottom: 1.25rem; }
.payments-version { display: flex; align-items: center; gap: .8rem; }
.payments-version label { font-size: .85rem; font-weight: 900; }
.payments-version select, .payment-form input, .payment-form select, .payment-form textarea { min-width: 0; border: 1px solid var(--c-line); border-radius: 10px; padding: .65rem .75rem; background: var(--c-bg); color: var(--c-text); font: inherit; }
.payments-summary { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: .75rem; margin: 1.25rem 0 .55rem; }
.payments-summary > div { display: grid; gap: .35rem; min-width: 0; padding: .9rem 1rem; border-radius: 14px; background: var(--c-bg); }
.payments-summary dt { color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.payments-summary dd { margin: 0; font-size: clamp(1rem, 2.2vw, 1.28rem); font-weight: 900; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.payments-summary .payments-balance { background: var(--c-primary-soft); color: var(--c-primary-deep); }
.payments-quote-note, .payments-empty-quote { margin: .75rem 0 0; color: var(--c-muted); font-size: .82rem; }
.payments-layout { display: grid; grid-template-columns: minmax(16rem, .78fr) minmax(0, 1.5fr); align-items: start; gap: 1.25rem; }
.payment-form, .payment-history { display: grid; gap: .85rem; }
.payment-form h2, .payment-history h2 { margin: 0; font-size: 1.15rem; }
.payment-form > label { display: grid; gap: .4rem; color: var(--c-muted); font-size: .82rem; font-weight: 800; }
.payment-form textarea { resize: vertical; }
.payment-form-actions { display: flex; flex-wrap: wrap; gap: .65rem; }
.payment-cancel { border: 1px solid var(--c-line); border-radius: 999px; padding: .6rem .9rem; background: transparent; color: var(--c-text); font: inherit; font-size: .85rem; font-weight: 800; cursor: pointer; }
.payment-message { margin: 0; color: #a33d68; font-size: .82rem; }
.payment-history-heading { display: flex; align-items: start; justify-content: space-between; gap: 1rem; }
.payment-history-heading p { margin: .3rem 0 0; color: var(--c-muted); font-size: .82rem; }
.payment-history-heading > span { color: var(--c-muted); font-size: .8rem; }
.payment-list { display: grid; gap: .65rem; margin: 0; padding: 0; list-style: none; }
.payment-list-item { display: flex; justify-content: space-between; align-items: center; gap: .8rem; padding: .85rem; border: 1px solid var(--c-line); border-radius: 13px; }
.payment-row-copy { display: flex; flex-wrap: wrap; align-items: baseline; gap: .35rem .8rem; min-width: 0; font-size: .84rem; }
.payment-row-copy time, .payment-row-copy > span { color: var(--c-muted); }
.payment-row-copy > strong:last-of-type { color: var(--c-primary-deep); white-space: nowrap; }
.payment-row-actions { display: flex; flex: none; gap: .4rem; }
.payment-row-actions button { border: 0; padding: .3rem; background: transparent; color: var(--c-primary-deep); font: inherit; font-size: .8rem; font-weight: 900; cursor: pointer; }
.payment-empty { margin: 0; padding: 1.3rem; border: 1px dashed var(--c-line); border-radius: 13px; color: var(--c-muted); text-align: center; }
.payments-missing { padding-top: 4rem; padding-bottom: 4rem; }
.payments-missing h1, .payments-missing p { margin-top: 0; }
@media (max-width: 850px) { .payments-summary { grid-template-columns: repeat(3, minmax(0, 1fr)); } .payments-layout { grid-template-columns: 1fr; } }
@media (max-width: 620px) { .payments-heading { align-items: start; flex-direction: column; } .payments-actions { justify-content: start; } .payments-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } .payments-version { align-items: start; flex-direction: column; } .payments-version select { width: 100%; } .payment-list-item { align-items: start; flex-direction: column; } }
</style>
