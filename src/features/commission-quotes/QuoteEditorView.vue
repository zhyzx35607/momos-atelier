<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import {
  amountToCents,
  calculateQuote,
  emptyQuoteDraft,
  generateQuoteVersion,
  getQuoteVersions,
  loadQuoteDraft,
  saveQuoteDraft,
} from './model.js'

const route = useRoute()
const router = useRouter()
const projectId = computed(() => String(route.params.id || ''))
const brief = computed(() => briefs.find(item => item.id === projectId.value))
const items = ref([])
const discount = ref('0.00')
const deposit = ref('0.00')
const note = ref('')
const versions = ref([])
const savedMessage = ref('')

function inputId() {
  return `quote-line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function centsText(cents) {
  return (Number(cents || 0) / 100).toFixed(2)
}

function editableDraft(draft) {
  const source = draft.items.length ? draft.items : [{ id: inputId(), name: '', quantity: 1, unitPriceCents: 0 }]
  items.value = source.map(item => ({
    id: item.id || inputId(),
    name: item.name || '',
    quantity: item.quantity || 1,
    unitPriceText: item.unitPriceCents ? centsText(item.unitPriceCents) : '',
  }))
  discount.value = draft.discountCents ? centsText(draft.discountCents) : '0.00'
  deposit.value = draft.depositCents ? centsText(draft.depositCents) : '0.00'
  note.value = draft.note || ''
}

function loadProject() {
  if (!projectId.value) return
  editableDraft(loadQuoteDraft(projectId.value))
  versions.value = getQuoteVersions(projectId.value)
  savedMessage.value = ''
}

watch(projectId, loadProject, { immediate: true })

function isMoneyInput(value) {
  return /^(\d+)(?:\.(\d{1,2}))?$/.test(String(value ?? '').trim())
}

function toDraft() {
  return {
    ...emptyQuoteDraft(),
    currency: 'CNY',
    items: items.value.map(item => ({
      id: item.id,
      name: item.name.trim(),
      quantity: Number(item.quantity),
      unitPriceCents: amountToCents(item.unitPriceText),
    })),
    discountCents: amountToCents(discount.value),
    depositCents: amountToCents(deposit.value),
    note: note.value.trim(),
  }
}

const calculation = computed(() => {
  try { return calculateQuote(toDraft()) } catch { return null }
})

const validationMessage = computed(() => {
  if (!brief.value) return ''
  if (!items.value.length) return '请至少添加一个报价项目。'
  if (items.value.some(item => !item.name.trim())) return '请填写每个报价项目的名称。'
  if (items.value.some(item => !Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) < 1)) return '数量请填写大于 0 的整数。'
  if (items.value.some(item => !isMoneyInput(item.unitPriceText))) return '单价请填写有效金额，最多保留两位小数。'
  if (!isMoneyInput(discount.value) || !isMoneyInput(deposit.value)) return '折扣和定金请填写有效金额，最多保留两位小数。'
  if (!calculation.value) return '报价金额超出可计算范围，请检查数量和单价。'
  if (amountToCents(discount.value) > calculation.value.subtotalCents) return '折扣不能超过项目小计。'
  if (amountToCents(deposit.value) > calculation.value.totalCents) return '定金不能超过报价总额。'
  return ''
})

function money(cents) {
  return `¥${(Number(cents || 0) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function addItem() {
  items.value.push({ id: inputId(), name: '', quantity: 1, unitPriceText: '' })
}

function removeItem(index) {
  items.value.splice(index, 1)
}

function refreshVersions() {
  versions.value = getQuoteVersions(projectId.value)
}

function saveDraft() {
  if (validationMessage.value) {
    savedMessage.value = ''
    return
  }
  saveQuoteDraft(projectId.value, toDraft())
  refreshVersions()
  savedMessage.value = '报价草稿已保存在此浏览器。'
}

function generateVersion() {
  if (validationMessage.value) {
    savedMessage.value = ''
    return
  }
  const version = generateQuoteVersion(projectId.value, toDraft())
  refreshVersions()
  router.push(`/commission-quotes/${encodeURIComponent(projectId.value)}/print/${encodeURIComponent(version.id)}`)
}

function dateLabel(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(date)
}

function versionMoney(version) {
  return money(version.calculation.totalCents)
}
</script>

<template>
  <section v-if="brief" class="quote-editor container" aria-labelledby="quote-editor-title">
    <RouterLink class="quote-editor-back" to="/commission-inbox">← 返回委托工作台</RouterLink>
    <header class="quote-editor-heading">
      <div>
        <span class="quote-editor-kicker">委托项目 · 分项报价</span>
        <h1 id="quote-editor-title">为 {{ brief.clientName || brief.name || '客户' }} 制作报价</h1>
        <p>{{ brief.idea }}</p>
      </div>
      <div class="quote-client-card">
        <span>客户资料</span>
        <strong>{{ brief.clientName || brief.name || '未填写姓名' }}</strong>
        <a v-if="brief.email" :href="`mailto:${brief.email}`">{{ brief.email }}</a>
        <small v-else>此委托未填写联系邮箱</small>
        <RouterLink class="quote-editor-back" :to="`/commission-payments/${encodeURIComponent(projectId)}`">查看收款记录 →</RouterLink>
      </div>
    </header>

    <div class="quote-editor-layout">
      <form class="quote-form clay-card" @submit.prevent="saveDraft">
        <div class="quote-form-heading">
          <div><h2>报价项目</h2><p>按草图、上色、背景或其他工作逐项填写，金额以人民币计算。</p></div>
          <button class="quote-add-item" type="button" data-testid="quote-add-item" @click="addItem">＋ 添加项目</button>
        </div>

        <div class="quote-item-head" aria-hidden="true"><span>项目名称</span><span>数量</span><span>单价（元）</span><span>金额</span><span></span></div>
        <div v-for="(item, index) in items" :key="item.id" class="quote-item-row">
          <label class="quote-item-name">
            <span class="visually-hidden">项目名称 {{ index + 1 }}</span>
            <input v-model="item.name" :data-testid="`quote-item-name-${index}`" maxlength="80" placeholder="例如：角色草图" />
          </label>
          <label>
            <span class="visually-hidden">数量 {{ index + 1 }}</span>
            <input v-model.number="item.quantity" :data-testid="`quote-item-quantity-${index}`" type="number" min="1" step="1" />
          </label>
          <label>
            <span class="visually-hidden">单价（元） {{ index + 1 }}</span>
            <input v-model="item.unitPriceText" :data-testid="`quote-item-price-${index}`" inputmode="decimal" placeholder="0.00" />
          </label>
          <strong class="quote-line-amount">{{ money(calculation?.lines[index]?.amountCents) }}</strong>
          <button class="quote-remove-item" type="button" :aria-label="`删除报价项目 ${index + 1}`" @click="removeItem(index)">×</button>
        </div>

        <div class="quote-adjustments">
          <label>折扣（元）<input v-model="discount" data-testid="quote-discount" inputmode="decimal" placeholder="0.00" /></label>
          <label>定金（元）<input v-model="deposit" data-testid="quote-deposit" inputmode="decimal" placeholder="0.00" /></label>
        </div>
        <label class="quote-note-field">报价备注
          <textarea v-model="note" data-testid="quote-note" maxlength="1200" rows="4" placeholder="例如：包含两轮小幅修改，确认后 14 天内交付。"></textarea>
        </label>
        <p v-if="validationMessage" class="quote-validation" role="alert">{{ validationMessage }}</p>
        <p v-if="savedMessage" class="quote-saved" role="status">{{ savedMessage }}</p>
        <div class="quote-form-actions">
          <button class="quote-save-button" type="submit" data-testid="quote-save-draft">保存报价草稿</button>
          <button class="quote-generate-button" type="button" data-testid="quote-generate" :disabled="Boolean(validationMessage)" @click="generateVersion">生成并查看第 {{ versions.length + 1 }} 版报价单</button>
        </div>
      </form>

      <aside class="quote-summary clay-card" aria-label="报价金额汇总">
        <span class="quote-summary-kicker">实时汇总 · 人民币</span>
        <div><span>项目小计</span><strong data-testid="quote-subtotal">{{ money(calculation?.subtotalCents) }}</strong></div>
        <div><span>折扣</span><strong data-testid="quote-discount-total">−{{ money(calculation?.discountCents) }}</strong></div>
        <div class="quote-total"><span>报价总额</span><strong data-testid="quote-total">{{ money(calculation?.totalCents) }}</strong></div>
        <div><span>定金</span><strong data-testid="quote-deposit-total">{{ money(calculation?.depositCents) }}</strong></div>
        <div class="quote-balance"><span>应付尾款</span><strong data-testid="quote-balance">{{ money(calculation?.balanceCents) }}</strong></div>
        <p>确认生成后，报价内容会按版本保存。修改草稿不会改变已生成的报价单。</p>
      </aside>
    </div>

    <section class="quote-history" aria-labelledby="quote-history-title">
      <div class="quote-history-heading"><div><span class="quote-editor-kicker">版本记录</span><h2 id="quote-history-title">已生成的报价单</h2></div><span>{{ versions.length }} 个版本</span></div>
      <ol v-if="versions.length" class="quote-version-list">
        <li v-for="version in versions" :key="version.id" class="quote-version-card">
          <div><strong>第 {{ version.version }} 版</strong><time :datetime="version.createdAt">{{ dateLabel(version.createdAt) }}</time><p>{{ version.draft.note || '未填写备注' }}</p></div>
          <strong class="quote-version-total">{{ versionMoney(version) }}</strong>
          <RouterLink :to="`/commission-quotes/${encodeURIComponent(projectId)}/print/${encodeURIComponent(version.id)}`">查看并复制报价内容 →</RouterLink>
        </li>
      </ol>
      <p v-else class="quote-no-versions">生成报价单后，版本和金额会保留在这里。</p>
    </section>
  </section>
  <section v-else class="quote-missing container">
    <div class="quote-missing-card clay-card"><h1>找不到这个委托项目</h1><p>请先回到工作台选择一个现有项目。</p><RouterLink class="quote-generate-button" to="/commission-inbox">返回委托工作台</RouterLink></div>
  </section>
</template>

<style scoped>
.quote-editor { display: grid; gap: 1.4rem; padding: clamp(1.5rem, 5vw, 3.5rem) 0 5rem; }
.quote-editor-back { width: fit-content; color: var(--c-primary-deep); font-weight: 800; }
.quote-editor-heading { display: flex; justify-content: space-between; align-items: start; gap: 1rem; }
.quote-editor-kicker, .quote-summary-kicker { color: var(--c-primary-deep); font-size: .75rem; font-weight: 900; letter-spacing: .12em; }
.quote-editor-heading h1 { margin: .35rem 0 .6rem; font-size: clamp(1.8rem, 4vw, 2.7rem); }
.quote-editor-heading p { max-width: 52rem; color: var(--c-muted); line-height: 1.65; }
.quote-client-card { display: grid; gap: .35rem; min-width: 13rem; padding: 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-card); }
.quote-client-card span, .quote-client-card small { color: var(--c-muted); font-size: .78rem; }
.quote-client-card a { color: var(--c-primary-deep); overflow-wrap: anywhere; font-size: .85rem; }
.quote-editor-layout { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(260px, .75fr); align-items: start; gap: 1rem; }
.quote-form, .quote-summary { padding: clamp(1rem, 3vw, 1.5rem); }
.quote-form-heading, .quote-history-heading { display: flex; justify-content: space-between; align-items: center; gap: .8rem; }
.quote-form-heading h2, .quote-history-heading h2 { margin: 0; font-size: 1.35rem; }
.quote-form-heading p { margin: .3rem 0 0; color: var(--c-muted); font-size: .85rem; }
.quote-add-item, .quote-save-button { border: 1px solid var(--c-line); border-radius: 999px; padding: .65rem .9rem; background: var(--c-bg-soft); color: var(--c-primary-deep); font: inherit; font-size: .82rem; font-weight: 900; cursor: pointer; white-space: nowrap; }
.quote-item-head, .quote-item-row { display: grid; grid-template-columns: minmax(8rem, 1.4fr) 5rem minmax(7rem, .8fr) minmax(6rem, .8fr) 2rem; align-items: center; gap: .55rem; }
.quote-item-head { margin-top: 1.25rem; padding: 0 .35rem .5rem; color: var(--c-muted); font-size: .72rem; font-weight: 800; }
.quote-item-row { padding: .45rem 0; border-top: 1px solid var(--c-line); }
.quote-item-row input, .quote-adjustments input, .quote-note-field textarea { box-sizing: border-box; width: 100%; min-width: 0; border: 1px solid var(--c-line); border-radius: 10px; padding: .65rem .7rem; background: var(--c-bg); color: var(--c-text); font: inherit; }
.quote-line-amount { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.quote-remove-item { border: 0; background: none; color: var(--c-muted); font-size: 1.35rem; cursor: pointer; }
.quote-adjustments { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .8rem; margin: 1.2rem 0; }
.quote-adjustments label, .quote-note-field { display: grid; gap: .4rem; color: var(--c-text); font-size: .82rem; font-weight: 800; }
.quote-note-field textarea { resize: vertical; line-height: 1.5; }
.quote-validation, .quote-saved { margin: .8rem 0 0; font-size: .85rem; font-weight: 800; }
.quote-validation { color: #a23248; }
.quote-saved { color: var(--c-primary-deep); }
.quote-form-actions { display: flex; justify-content: end; flex-wrap: wrap; gap: .6rem; margin-top: 1rem; }
.quote-generate-button { display: inline-flex; justify-content: center; border: 0; border-radius: 999px; padding: .72rem 1rem; background: var(--c-primary); color: #fff; font: inherit; font-size: .85rem; font-weight: 900; text-decoration: none; cursor: pointer; }
.quote-generate-button:disabled { opacity: .5; cursor: not-allowed; }
.quote-summary { display: grid; gap: .85rem; position: sticky; top: 1rem; }
.quote-summary > div { display: flex; justify-content: space-between; gap: .8rem; }
.quote-summary > div > span { color: var(--c-muted); }
.quote-summary strong { font-variant-numeric: tabular-nums; }
.quote-summary .quote-total { padding-top: .85rem; border-top: 1px solid var(--c-line); font-size: 1.08rem; }
.quote-summary .quote-total strong { color: var(--c-primary-deep); font-size: 1.25rem; }
.quote-summary .quote-balance { padding: .85rem; border-radius: 12px; background: var(--c-primary-soft); font-weight: 900; }
.quote-summary p { margin: .2rem 0 0; color: var(--c-muted); font-size: .78rem; line-height: 1.55; }
.quote-history { display: grid; gap: .8rem; }
.quote-history-heading > span { color: var(--c-muted); font-size: .85rem; }
.quote-version-list { display: grid; gap: .6rem; margin: 0; padding: 0; list-style: none; }
.quote-version-card { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 1rem; padding: .9rem 1rem; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-card); }
.quote-version-card > div { display: grid; gap: .18rem; }
.quote-version-card time, .quote-version-card p, .quote-no-versions { margin: 0; color: var(--c-muted); font-size: .8rem; }
.quote-version-card a { color: var(--c-primary-deep); font-size: .82rem; font-weight: 900; white-space: nowrap; }
.quote-version-total { white-space: nowrap; }
.quote-no-versions { padding: 1rem; border: 1px dashed var(--c-line); border-radius: 14px; }
.quote-missing { padding: 4rem 0; }
.quote-missing-card { display: grid; justify-items: start; gap: .8rem; padding: 2rem; }
.quote-missing-card h1, .quote-missing-card p { margin: 0; }
.quote-missing-card p { color: var(--c-muted); }
.visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (max-width: 800px) { .quote-editor-heading { flex-direction: column; } .quote-client-card { width: 100%; box-sizing: border-box; } .quote-editor-layout { grid-template-columns: 1fr; } .quote-summary { position: static; grid-row: 1; } }
@media (max-width: 600px) { .quote-item-head { display: none; } .quote-item-row { grid-template-columns: minmax(0, 1fr) 4.2rem; gap: .45rem; padding: .75rem 0; } .quote-item-row label:nth-of-type(1) { grid-column: 1 / 2; } .quote-item-row label:nth-of-type(2) { grid-column: 2 / 3; } .quote-item-row label:nth-of-type(3) { grid-column: 1 / 2; } .quote-line-amount { grid-column: 2 / 3; grid-row: 2; } .quote-remove-item { grid-column: 2 / 3; grid-row: 1; justify-self: end; } .quote-adjustments { grid-template-columns: 1fr; } .quote-version-card { grid-template-columns: 1fr auto; } .quote-version-card > a { grid-column: 1 / -1; } .quote-form-actions { justify-content: stretch; } .quote-form-actions > button { flex: 1; } }
</style>
