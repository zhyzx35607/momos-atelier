<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { locale, tr } from '../../i18n.js'
import { defaultPricing, estimateCommission } from './pricing.js'
import { resolveWorkReference } from './workReference.js'

const props = defineProps({
  pricing: { type: Object, default: () => defaultPricing },
})
const emit = defineEmits(['submit'])
const COMMISSION_DRAFT_STORAGE_KEY = 'momo-commission-brief-draft-v1'
const COMMISSION_DRAFT_VERSION = 1
const COMMISSION_SELECTOR_SNAPSHOT_PREFIX = 'momo-commission-selector-v1:'
const route = useRoute()
const router = useRouter()

const form = reactive({
  artworkType: props.pricing.artworkTypes[0]?.id ?? '',
  size: props.pricing.sizes[0]?.id ?? '',
  usage: props.pricing.usages[0]?.id ?? '',
  deadline: props.pricing.deadlines[0]?.id ?? '',
  clientName: '',
  email: '',
  idea: '',
})
const referenceText = ref('')
const workReference = ref(null)
const pendingWorkReference = ref(null)
const submitted = ref(false)
const submitting = ref(false)
const referenceError = ref(false)
const draftMessage = ref('')
const submitMessage = ref('')
const storedDraftPresent = ref(hasStoredDraft())
const savedDraftAvailable = ref(readSavedDraft() !== null)
const draftFileInput = ref(null)
const pendingImportedDraft = ref(null)
const pendingImportFileName = ref('')
const draftImportStatus = ref('')
const draftImportStatusIsError = ref(false)
const pendingImportedWorkReference = computed(() => resolveWorkReference(pendingImportedDraft.value?.workReferenceId))
const initialOptions = {
  artworkType: props.pricing.artworkTypes[0]?.id ?? '',
  size: props.pricing.sizes[0]?.id ?? '',
  usage: props.pricing.usages[0]?.id ?? '',
  deadline: props.pricing.deadlines[0]?.id ?? '',
}
let handledRouteRequest = ''
let draftImportRequest = 0
const activeEstimate = computed(() => estimateCommission(form, props.pricing))
const references = computed(() => referenceText.value.split('\n').map((item) => item.trim()).filter(Boolean))
const activeBrief = computed(() => ({
  ...form,
  references: references.value,
  workReference: workReference.value,
  estimate: activeEstimate.value,
}))
const briefOptionLabels = {
  artworkTypes: {
    portrait: ['Portrait', '人像'],
    character: ['Character illustration', '角色插画'],
    scene: ['Full scene', '完整场景'],
  },
  sizes: {
    small: ['Small', '小尺寸'],
    medium: ['Medium', '中尺寸'],
    large: ['Large', '大尺寸'],
  },
  usages: {
    personal: ['Personal use', '个人用途'],
    commercial: ['Commercial use', '商业用途'],
  },
  deadlines: {
    standard: ['Flexible schedule', '时间灵活'],
    rush: ['Rush', '加急'],
  },
}
const briefPreview = computed(() => {
  const lines = ['委托需求简报']
  const addField = (label, value) => {
    const content = String(value ?? '')
    if (content.trim()) lines.push(`${label}：${content}`)
  }
  const selectedLabel = (field, options, id) => {
    const option = options.find((item) => item.id === id)
    if (!option) return ''
    const [defaultLabel, chineseLabel] = briefOptionLabels[field]?.[id] ?? []
    return option.label === defaultLabel ? chineseLabel : option.label.trim()
  }

  addField('画作类型', selectedLabel('artworkTypes', props.pricing.artworkTypes, form.artworkType))
  addField('画布尺寸', selectedLabel('sizes', props.pricing.sizes, form.size))
  addField('使用方式', selectedLabel('usages', props.pricing.usages, form.usage))
  addField('期望交付时间', selectedLabel('deadlines', props.pricing.deadlines, form.deadline))

  const idea = String(form.idea)
  if (idea.trim()) lines.push('', `创意说明：\n${idea}`)

  if (references.value.length) lines.push('', `参考链接：\n${references.value.join('\n')}`)

  if (workReference.value) {
    lines.push('', `参考作品：${workReference.value.title}`, `作品链接：${workReference.value.url}`)
  }

  addField(
    '参考估价（非正式报价）',
    money(activeEstimate.value.total, activeEstimate.value.currency, 'zh-CN'),
  )
  return lines.join('\n')
})
const briefPreviewRows = computed(() => briefPreview.value.split('\n').reduce((rows, line) => {
  return rows + Math.max(1, Math.ceil(Array.from(line).length / 22))
}, 0))
const previewVisible = ref(false)
const previewTextarea = ref(null)
const briefCopyMessage = ref('')
watch(briefPreview, () => {
  briefCopyMessage.value = ''
})

function cancelBriefPreview() {
  previewVisible.value = false
  briefCopyMessage.value = ''
}

async function focusPreviewField(testId) {
  previewVisible.value = false
  briefCopyMessage.value = ''
  await nextTick()
  const field = document.querySelector(`[data-testid="${testId}"]`)
  if (!field) return
  field.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  try {
    field.focus({ preventScroll: true })
  } catch {
    field.focus()
  }
}

function previewOptionLabel(field, options, id) {
  const option = options.find((item) => item.id === id)
  if (!option) return ''
  const [defaultLabel, chineseLabel] = briefOptionLabels[field]?.[id] ?? []
  return option.label === defaultLabel ? chineseLabel : option.label.trim()
}

async function copyBriefPreview() {
  briefCopyMessage.value = ''
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(briefPreview.value)
    briefCopyMessage.value = '需求单已复制。'
  } catch {
    previewVisible.value = true
    briefCopyMessage.value = '无法自动复制，文本已选中；请按 Ctrl+C（Mac 按 ⌘C）。'
    await nextTick()
    previewTextarea.value?.focus()
    previewTextarea.value?.select()
  }
}

function money(amount, currency = activeEstimate.value.currency, formatLocale = locale.value) {
  try {
    return new Intl.NumberFormat(formatLocale, { style: 'currency', currency }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}

function markdownFor(brief) {
  const estimate = brief.estimate
  const references = brief.references.length
    ? brief.references.map((link) => `- ${link}`).join('\n')
    : `- ${tr('暂无', 'None provided', 'なし')}`
  return [
    `# ${tr('委托需求简报', 'Commission brief', 'ご依頼ブリーフ')}`,
    '',
    `- ${tr('客户', 'Client', 'お名前')}: ${brief.clientName}`,
    `- ${tr('邮箱', 'Email', 'メール')}: ${brief.email}`,
    `- ${tr('画作类型', 'Artwork type', '作品タイプ')}: ${optionLabel(props.pricing.artworkTypes, brief.artworkType)}`,
    `- ${tr('尺寸', 'Size', 'サイズ')}: ${optionLabel(props.pricing.sizes, brief.size)}`,
    `- ${tr('用途', 'Usage', '用途')}: ${optionLabel(props.pricing.usages, brief.usage)}`,
    `- ${tr('期望时间', 'Deadline', '希望納期')}: ${optionLabel(props.pricing.deadlines, brief.deadline)}`,
    '',
    `## ${tr('创意说明', 'Idea', 'イメージ')}`,
    brief.idea,
    '',
    `## ${tr('参考链接', 'Reference links', '参考リンク')}`,
    references,
    '',
    `## ${tr('参考作品', 'Artwork reference', '参考作品')}`,
    brief.workReference
      ? `- [${brief.workReference.title}](${brief.workReference.url})`
      : `- ${tr('暂无', 'None provided', 'なし')}`,
    '',
    `## ${tr('预估明细', 'Indicative estimate', '概算の内訳')}`,
    ...estimate.lineItems.map((item) => `- ${item.label}: ${money(item.amount, estimate.currency)}`),
    `- **${tr('预估合计', 'Estimated total', '概算合計')}: ${money(estimate.total, estimate.currency)}**`,
    '',
    `_${estimate.note}_`,
    '',
  ].join('\n')
}

function optionLabel(options, id) {
  return options.find((option) => option.id === id)?.label ?? id
}

function draftStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

function hasStoredDraft() {
  const storage = draftStorage()
  if (!storage) return false
  try {
    return storage.getItem(COMMISSION_DRAFT_STORAGE_KEY) !== null
  } catch {
    return false
  }
}

function readSavedDraft() {
  const storage = draftStorage()
  if (!storage) return null
  try {
    const draft = JSON.parse(storage.getItem(COMMISSION_DRAFT_STORAGE_KEY) || 'null')
    if (!draft || draft.version !== COMMISSION_DRAFT_VERSION) return null
    if (!['artworkType', 'size', 'usage', 'deadline', 'idea', 'referenceText'].every((key) => typeof draft[key] === 'string')) return null
    if (Object.hasOwn(draft, 'workReferenceId') && typeof draft.workReferenceId !== 'string') return null
    return draft
  } catch {
    return null
  }
}

function saveDraft(source) {
  const storage = draftStorage()
  if (!storage) {
    draftMessage.value = tr('浏览器暂不允许保存本地草稿。', 'This browser cannot save a local draft right now.', 'このブラウザーではローカル下書きを保存できません。')
    return false
  }
  const draft = {
    version: COMMISSION_DRAFT_VERSION,
    ...draftForTransfer(source),
  }
  try {
    storage.setItem(COMMISSION_DRAFT_STORAGE_KEY, JSON.stringify(draft))
    storedDraftPresent.value = true
    savedDraftAvailable.value = true
    draftMessage.value = tr('草稿已保存在此设备。', 'Draft saved on this device.', 'このデバイスに下書きを保存しました。')
    return true
  } catch {
    draftMessage.value = tr('本地保存失败；请检查浏览器存储空间或设置。', 'Local saving failed; check your browser storage settings.', 'ローカル保存に失敗しました。ブラウザーの設定をご確認ください。')
    return false
  }
}

function draftForTransfer(source = {
  ...form,
  referenceText: referenceText.value,
  workReferenceId: workReference.value?.id,
}) {
  return {
    artworkType: String(source.artworkType),
    size: String(source.size),
    usage: String(source.usage),
    deadline: String(source.deadline),
    idea: String(source.idea),
    referenceText: String(source.referenceText),
    ...(source.workReferenceId ? { workReferenceId: String(source.workReferenceId) } : {}),
  }
}

function exportDraft() {
  if (submitted.value || submitting.value) return
  const envelope = {
    format: 'momo-commission-brief-draft',
    version: COMMISSION_DRAFT_VERSION,
    draft: draftForTransfer(),
  }
  const blobUrl = URL.createObjectURL(new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = 'commission-brief-draft.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
  draftMessage.value = tr('草稿 JSON 已导出。', 'Draft JSON exported.', '下書き JSON を書き出しました。')
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function assertTransferKeys(value, allowed, label) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new Error(`${label}包含不支持的字段。`)
  }
}

function validateImportedDraft(payload) {
  if (!isPlainObject(payload)) throw new Error('导入文件必须是普通对象。')
  assertTransferKeys(payload, ['format', 'version', 'draft'], '导入文件')
  if (payload.format !== 'momo-commission-brief-draft') throw new Error('导入文件的格式不正确。')
  if (payload.version !== COMMISSION_DRAFT_VERSION) throw new Error('导入文件的版本不受支持。')
  if (!isPlainObject(payload.draft)) throw new Error('导入文件中的 draft 必须是普通对象。')

  const requiredFields = ['artworkType', 'size', 'usage', 'deadline', 'idea', 'referenceText']
  assertTransferKeys(payload.draft, [...requiredFields, 'workReferenceId'], 'draft')
  for (const field of requiredFields) {
    if (!Object.hasOwn(payload.draft, field)) throw new Error(`draft 缺少字段「${field}」。`)
    if (typeof payload.draft[field] !== 'string') throw new Error(`draft 字段「${field}」必须是字符串。`)
  }
  if (Object.hasOwn(payload.draft, 'workReferenceId') && typeof payload.draft.workReferenceId !== 'string') {
    throw new Error('draft 字段「workReferenceId」必须是字符串。')
  }
  for (const [field, options, label] of [
    ['artworkType', props.pricing.artworkTypes, '画作类型'],
    ['size', props.pricing.sizes, '画布尺寸'],
    ['usage', props.pricing.usages, '使用方式'],
    ['deadline', props.pricing.deadlines, '期望交付时间'],
  ]) {
    if (!options.some((option) => option.id === payload.draft[field])) {
      throw new Error(`导入草稿的${label}选项不可用。`)
    }
  }
  if (payload.draft.idea.length > 2000) throw new Error('draft 字段「idea」不能超过 2000 个字符。')
  if (payload.draft.referenceText.length > 1200) throw new Error('draft 字段「referenceText」不能超过 1200 个字符。')

  return { ...payload.draft }
}

async function readDraftFile(file) {
  if (!file) throw new Error('请选择要导入的 JSON 文件。')
  if (typeof file.text === 'function') {
    const text = await file.text()
    if (typeof text !== 'string') throw new Error('无法读取文件文本。')
    return text
  }
  if (typeof FileReader === 'undefined') throw new Error('当前浏览器无法读取文件。')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('无法读取文件文本。'))
    reader.onabort = () => reject(new Error('文件读取已取消。'))
    reader.onload = () => {
      if (typeof reader.result !== 'string') reject(new Error('无法读取文件文本。'))
      else resolve(reader.result)
    }
    try {
      reader.readAsText(file)
    } catch {
      reject(new Error('无法读取文件文本。'))
    }
  })
}

function openDraftFilePicker() {
  if (submitted.value || submitting.value) return
  draftImportRequest += 1
  pendingImportedDraft.value = null
  pendingImportFileName.value = ''
  draftImportStatus.value = ''
  draftImportStatusIsError.value = false
  draftFileInput.value?.click()
}

async function handleDraftFileSelected(event) {
  const input = event.currentTarget
  const file = input?.files?.[0]
  const request = ++draftImportRequest
  pendingImportedDraft.value = null
  pendingImportFileName.value = ''
  draftImportStatus.value = ''
  draftImportStatusIsError.value = false
  try {
    if (!file || submitted.value || submitting.value) return
    const rawText = await readDraftFile(file)
    if (request !== draftImportRequest || submitted.value || submitting.value) return
    let payload
    try {
      payload = JSON.parse(rawText.replace(/^\uFEFF/, ''))
    } catch {
      throw new Error('文件内容不是有效的 JSON。')
    }
    const importedDraft = validateImportedDraft(payload)
    pendingImportedDraft.value = importedDraft
    pendingImportFileName.value = file.name || 'commission-brief-draft.json'
    draftImportStatus.value = '文件已读取，请确认后导入。'
  } catch (error) {
    if (request !== draftImportRequest || submitted.value || submitting.value) return
    draftImportStatus.value = error instanceof Error && error.message
      ? error.message
      : '导入文件失败，请检查文件内容。'
    draftImportStatusIsError.value = true
  } finally {
    if (input) input.value = ''
  }
}

function cancelDraftImport() {
  draftImportRequest += 1
  pendingImportedDraft.value = null
  pendingImportFileName.value = ''
  draftImportStatus.value = '已取消导入。'
  draftImportStatusIsError.value = false
}

function confirmDraftImport() {
  if (!pendingImportedDraft.value || submitted.value || submitting.value) return
  const importedDraft = draftForTransfer({
    ...pendingImportedDraft.value,
    workReferenceId: pendingImportedWorkReference.value?.id,
  })
  if (!saveDraft(importedDraft)) {
    draftImportStatus.value = '导入失败，未能保存草稿，请检查浏览器存储设置后重试。'
    draftImportStatusIsError.value = true
    return
  }
  applyDraft(importedDraft)
  pendingImportedDraft.value = null
  pendingImportFileName.value = ''
  draftImportStatus.value = '草稿已导入并保存。'
  draftImportStatusIsError.value = false
}

function resumeDraft() {
  if (submitted.value || submitting.value) return
  const draft = readSavedDraft()
  if (!draft) {
    savedDraftAvailable.value = false
    storedDraftPresent.value = hasStoredDraft()
    draftMessage.value = tr('找不到可恢复的草稿，请清除后重新保存。', 'No usable draft was found. Clear it and save again.', '復元できる下書きがありません。削除してから保存し直してください。')
    return
  }
  applyDraft(draft)
  referenceError.value = false
  draftMessage.value = tr('已恢复草稿；不会自动提交，请检查后自行提交。', 'Draft restored; nothing was submitted. Review it and submit when ready.', '下書きを復元しました。自動送信されていません。確認してから送信してください。')
}

function applyDraft(draft) {
  const matchingOption = (options, value, current) => options.some((option) => option.id === value) ? value : current
  form.artworkType = matchingOption(props.pricing.artworkTypes, draft.artworkType, form.artworkType)
  form.size = matchingOption(props.pricing.sizes, draft.size, form.size)
  form.usage = matchingOption(props.pricing.usages, draft.usage, form.usage)
  form.deadline = matchingOption(props.pricing.deadlines, draft.deadline, form.deadline)
  form.idea = draft.idea.slice(0, 2000)
  referenceText.value = draft.referenceText.slice(0, 1200)
  workReference.value = resolveWorkReference(draft.workReferenceId)
  pendingWorkReference.value = null
  referenceError.value = false
}

function hasFormContent() {
  return Object.entries(initialOptions).some(([key, value]) => form[key] !== value)
    || Boolean(form.clientName.trim() || form.email.trim() || form.idea.trim() || referenceText.value.trim())
}

function sameWorkReference(first, second) {
  return first?.id === second?.id
}

function applySelectorSnapshot(snapshot) {
  if (!snapshot || snapshot.version !== 1 || !snapshot.form || typeof snapshot.referenceText !== 'string') return false
  for (const key of Object.keys(initialOptions)) {
    if (typeof snapshot.form[key] === 'string') form[key] = snapshot.form[key]
  }
  for (const key of ['clientName', 'email', 'idea']) {
    if (typeof snapshot.form[key] === 'string') form[key] = snapshot.form[key]
  }
  referenceText.value = snapshot.referenceText
  workReference.value = resolveWorkReference(snapshot.workReferenceId)
  referenceError.value = false
  return true
}

function takeSelectorSnapshot(token) {
  if (typeof token !== 'string' || !token) return null
  try {
    const storage = globalThis.sessionStorage
    const key = `${COMMISSION_SELECTOR_SNAPSHOT_PREFIX}${token}`
    const rawSnapshot = storage.getItem(key)
    storage.removeItem(key)
    const snapshot = JSON.parse(rawSnapshot || 'null')
    return snapshot && Date.now() - Number(snapshot.createdAt) < 20 * 60 * 1000 ? snapshot : null
  } catch {
    return null
  }
}

function handleRouteReference() {
  if (route.name !== 'commission') return
  const requestedId = Array.isArray(route.query.work) ? route.query.work[0] : route.query.work
  const returnToken = Array.isArray(route.query.return) ? route.query.return[0] : route.query.return
  const requestKey = `${requestedId || ''}\u0000${returnToken || ''}`
  if (handledRouteRequest === requestKey) return
  handledRouteRequest = requestKey

  const requestedReference = resolveWorkReference(requestedId)
  if (!requestedReference) return

  const snapshot = takeSelectorSnapshot(returnToken)
  const restoredSnapshot = applySelectorSnapshot(snapshot)
  if (!restoredSnapshot) {
    const draft = readSavedDraft()
    if (draft) applyDraft(draft)
    savedDraftAvailable.value = draft !== null
    storedDraftPresent.value = hasStoredDraft()
  }

  if (sameWorkReference(workReference.value, requestedReference)) {
    pendingWorkReference.value = null
    return
  }

  if (savedDraftAvailable.value || hasFormContent()) {
    pendingWorkReference.value = requestedReference
    return
  }

  workReference.value = requestedReference
  pendingWorkReference.value = null
}

watch(() => [route.name, route.query.work, route.query.return], handleRouteReference, { immediate: true })

function keepWorkReference() {
  pendingWorkReference.value = null
}

function confirmWorkReference() {
  if (!pendingWorkReference.value) return
  workReference.value = pendingWorkReference.value
  pendingWorkReference.value = null
}

function removeWorkReference() {
  workReference.value = null
  pendingWorkReference.value = null
}

function changeWorkReference() {
  if (submitted.value || submitting.value) return
  const storage = (() => {
    try {
      return globalThis.sessionStorage
    } catch {
      return null
    }
  })()
  if (!storage) {
    draftMessage.value = tr('无法暂存当前表单，请检查浏览器的会话存储设置。', 'Could not temporarily preserve this form; check your browser session storage settings.', 'フォームを一時保存できません。ブラウザーのセッションストレージ設定をご確認ください。')
    return
  }

  const token = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  const snapshot = {
    version: 1,
    createdAt: Date.now(),
    form: { ...form },
    referenceText: referenceText.value,
    workReferenceId: workReference.value?.id || null,
  }
  try {
    storage.setItem(`${COMMISSION_SELECTOR_SNAPSHOT_PREFIX}${token}`, JSON.stringify(snapshot))
  } catch {
    draftMessage.value = tr('无法暂存当前表单，请检查浏览器的会话存储空间。', 'Could not temporarily preserve this form; check your browser session storage space.', 'フォームを一時保存できません。ブラウザーのセッションストレージ容量をご確認ください。')
    return
  }
  router.push({ name: 'works', query: { commissionReturn: token } })
}

function clearDraft() {
  const storage = draftStorage()
  if (!storage) {
    draftMessage.value = tr('无法访问浏览器存储，未能清除草稿。', 'Browser storage is unavailable; the draft was not cleared.', 'ブラウザーのストレージにアクセスできず、下書きを削除できませんでした。')
    return
  }
  try {
    storage.removeItem(COMMISSION_DRAFT_STORAGE_KEY)
    storedDraftPresent.value = false
    savedDraftAvailable.value = false
    draftMessage.value = tr('已清除此设备上的草稿。', 'Draft cleared from this device.', 'このデバイスの下書きを削除しました。')
  } catch {
    draftMessage.value = tr('清除失败；草稿仍保留在浏览器中。', 'Could not clear the draft; it remains in your browser.', '削除に失敗しました。下書きはブラウザーに残っています。')
  }
}

function downloadBrief() {
  const brief = activeBrief.value
  const safeName = (brief.clientName || 'commission-brief').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60)
  const blobUrl = URL.createObjectURL(new Blob([markdownFor(brief)], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = `${safeName || 'commission-brief'}.md`
  link.click()
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
}

function submitBrief() {
  if (submitting.value || submitted.value) return
  referenceError.value = references.value.some((reference) => {
    try {
      return !['http:', 'https:'].includes(new URL(reference).protocol)
    } catch {
      return true
    }
  })
  if (referenceError.value) return
  submitMessage.value = ''
  submitting.value = true
  emit('submit', activeBrief.value, (success) => {
    submitting.value = false
    if (!success) {
      submitMessage.value = savedDraftAvailable.value
        ? tr('提交失败；此前保存的草稿仍在，但本次修改未自动保存。若要之后恢复刚才的内容，请再次保存草稿。', 'Submission failed. The previously saved draft remains, but these latest edits were not saved automatically. Save again to keep them for later.', '送信に失敗しました。以前保存した下書きは残っていますが、今回の変更は自動保存されていません。後で使うには、もう一度保存してください。')
        : tr('提交失败；当前页面内容仍在，但还没有已保存的草稿。若要之后恢复，请先保存草稿。', 'Submission failed. Your current page is intact, but there is no saved draft yet. Save a draft to resume later.', '送信に失敗しました。現在のページ内容は残っていますが、保存済みの下書きはありません。後で使うには下書きを保存してください。')
      return
    }
    submitted.value = true
    clearDraft()
  })
}
</script>

<template>
  <section class="commission-page container">
    <header class="commission-intro">
      <span class="commission-kicker">✦ {{ tr('一起把灵感变成画', 'LET’S MAKE YOUR IDEA REAL', 'アイデアを絵にしよう') }}</span>
      <h1>{{ tr('定制一幅属于你的画', 'Build your commission brief', 'あなただけの一枚を') }}</h1>
      <p>{{ tr('告诉我你想画什么，几步整理好需求，并即时查看参考估价。', 'Share what you have in mind, shape a clear request, and see an indicative estimate as you go.', '描いてほしいものを教えてください。内容をまとめながら概算を確認できます。') }}</p>
    </header>

    <form class="commission-layout" @submit.prevent="submitBrief">
      <div class="brief-fields">
        <section class="form-card clay-card" aria-labelledby="artwork-heading">
          <div class="form-section-heading">
            <span class="step-mark">01</span>
            <div>
              <h2 id="artwork-heading">{{ tr('这幅画是什么？', 'What are we making?', 'どんな作品にしますか？') }}</h2>
              <p>{{ tr('选择最接近你构想的类型、尺寸与用途。', 'Choose the closest fit for your idea, format, and usage.', 'イメージに近いタイプ、サイズ、用途を選んでください。') }}</p>
            </div>
          </div>

          <fieldset class="option-fieldset">
            <legend>{{ tr('画作类型', 'Artwork type', '作品タイプ') }}</legend>
            <div class="choice-grid">
              <label v-for="option in pricing.artworkTypes" :key="option.id" class="choice-card" :class="{ selected: form.artworkType === option.id }">
                <input v-model="form.artworkType" type="radio" name="artworkType" :value="option.id" :disabled="submitted" required />
                <span class="choice-icon" aria-hidden="true">{{ option.icon || '✦' }}</span>
                <span class="choice-copy"><strong>{{ option.label }}</strong><small v-if="option.description">{{ option.description }}</small></span>
              </label>
            </div>
          </fieldset>

          <div class="select-grid">
            <label class="field-label">
              {{ tr('画布尺寸', 'Canvas size', 'サイズ') }}
              <select v-model="form.size" data-testid="commission-size" :disabled="submitted" required>
                <option v-for="option in pricing.sizes" :key="option.id" :value="option.id">{{ option.label }}</option>
              </select>
            </label>
            <label class="field-label">
              {{ tr('使用方式', 'Usage', '使用目的') }}
              <select v-model="form.usage" data-testid="commission-usage" :disabled="submitted" required>
                <option v-for="option in pricing.usages" :key="option.id" :value="option.id">{{ option.label }}</option>
              </select>
            </label>
            <label class="field-label">
              {{ tr('期望交付时间', 'Preferred deadline', '希望納期') }}
              <select v-model="form.deadline" data-testid="commission-deadline" :disabled="submitted" required>
                <option v-for="option in pricing.deadlines" :key="option.id" :value="option.id">{{ option.label }}</option>
              </select>
            </label>
          </div>
        </section>

        <section class="form-card clay-card" aria-labelledby="idea-heading">
          <div class="form-section-heading">
            <span class="step-mark">02</span>
            <div>
              <h2 id="idea-heading">{{ tr('描述你的灵感', 'Tell me about your idea', 'イメージを教えてください') }}</h2>
              <p>{{ tr('人物、氛围、颜色或任何细节都很有帮助。', 'Characters, mood, colors, and little details are all helpful.', '人物、雰囲気、色、細かなことも参考になります。') }}</p>
            </div>
          </div>
          <label class="field-label">
            {{ tr('创意说明', 'A few words about the artwork', '作品のイメージ') }}
            <textarea v-model="form.idea" data-testid="commission-idea" :disabled="submitted" required minlength="10" maxlength="2000" rows="6" :placeholder="tr('比如：想画一位在樱花雨中读书的旅人，整体温柔、带一点梦幻感……', 'For example: a traveler reading beneath falling cherry blossoms, soft and a little dreamy…', '例：桜吹雪の中で本を読む旅人。柔らかく、少し夢のような雰囲気…')"></textarea>
            <small class="field-hint">{{ form.idea.length }}/2000</small>
          </label>
          <label class="field-label references-field">
            {{ tr('参考链接（选填）', 'Reference links (optional)', '参考リンク（任意）') }}
            <textarea v-model="referenceText" data-testid="commission-references" :disabled="submitted" rows="3" maxlength="1200" :placeholder="tr('每行粘贴一个链接', 'Paste one link per line', 'リンクを1行に1つずつ')"></textarea>
            <small v-if="referenceError" class="reference-error" role="alert">{{ tr('请使用以 http:// 或 https:// 开头的链接。', 'Use links that start with http:// or https://.', 'http:// または https:// で始まるリンクを入力してください。') }}</small>
          </label>
        </section>

        <section v-if="pendingWorkReference" class="form-card clay-card commission-reference-choice" data-testid="commission-reference-choice" aria-labelledby="reference-choice-heading" role="status">
          <div class="form-section-heading">
            <span class="step-mark" aria-hidden="true">↗</span>
            <div>
              <h2 id="reference-choice-heading">{{ tr('是否替换参考作品？', 'Replace the artwork reference?', '参考作品を変更しますか？') }}</h2>
              <p>{{ tr('已保留当前填写内容。请选择是否将新作品作为参考。', 'Your current form content is preserved. Choose whether to use this artwork as the reference.', '入力内容は保持されています。この作品を参考にするか選んでください。') }}</p>
              <p class="commission-reference-incoming">{{ pendingWorkReference.title }}</p>
            </div>
          </div>
          <div class="draft-actions">
            <button type="button" class="draft-button" data-testid="commission-confirm-work-reference" :disabled="submitted || submitting" @click="confirmWorkReference">
              {{ tr('替换为此作品', 'Use this artwork', 'この作品に変更') }}
            </button>
            <button type="button" class="draft-button" data-testid="commission-keep-work-reference" :disabled="submitted || submitting" @click="keepWorkReference">
              {{ tr('保留当前参考', 'Keep current reference', '現在の参考を保持') }}
            </button>
          </div>
        </section>

        <section v-if="workReference" class="form-card clay-card commission-reference-card" data-testid="commission-work-reference" aria-labelledby="commission-reference-heading">
          <div class="form-section-heading">
            <span class="step-mark" aria-hidden="true">✦</span>
            <div class="commission-reference-details">
              <h2 id="commission-reference-heading">{{ tr('参考作品', 'Artwork reference', '参考作品') }}</h2>
              <a :href="workReference.url" target="_blank" rel="noopener noreferrer">
                <strong>{{ workReference.title }}</strong>
                <small>{{ workReference.url }}</small>
              </a>
            </div>
          </div>
          <div class="draft-actions">
            <button type="button" class="draft-button" data-testid="commission-change-work-reference" :disabled="submitted || submitting" @click="changeWorkReference">
              {{ tr('从作品集中选择', 'Choose from gallery', '作品一覧から選ぶ') }}
            </button>
            <button type="button" class="draft-button draft-clear-button" data-testid="commission-remove-work-reference" :disabled="submitted || submitting" @click="removeWorkReference">
              {{ tr('移除参考作品', 'Remove artwork reference', '参考作品を削除') }}
            </button>
          </div>
        </section>

        <section class="form-card clay-card" aria-labelledby="contact-heading">
          <div class="form-section-heading">
            <span class="step-mark">03</span>
            <div>
              <h2 id="contact-heading">{{ tr('留下联系方式', 'Where can I reach you?', '連絡先を教えてください') }}</h2>
              <p>{{ tr('提交后会先进入讨论，不会自动成为正式报价。', 'Your request starts a conversation; it is not an accepted quote.', '送信後は相談から始まり、この時点では正式なお見積もりではありません。') }}</p>
            </div>
          </div>
          <div class="contact-grid">
            <label class="field-label">
              {{ tr('称呼', 'Your name', 'お名前') }}
              <input v-model="form.clientName" data-testid="commission-name" autocomplete="name" :disabled="submitted" required maxlength="100" />
            </label>
            <label class="field-label">
              {{ tr('邮箱', 'Email address', 'メールアドレス') }}
              <input v-model="form.email" data-testid="commission-email" type="email" autocomplete="email" :disabled="submitted" required maxlength="254" />
            </label>
          </div>
        </section>
      </div>

      <aside class="estimate-card clay-card" aria-labelledby="estimate-heading">
        <div class="estimate-sticker" aria-hidden="true">✦</div>
        <p class="estimate-eyebrow">{{ tr('实时预估', 'LIVE ESTIMATE', 'リアルタイム概算') }}</p>
        <h2 id="estimate-heading">{{ tr('费用参考', 'Your estimate', '概算') }}</h2>
        <p class="estimate-caption">{{ tr('根据当前所选项目即时计算', 'Calculated from your current selections', '現在の選択内容から計算しています') }}</p>
        <div class="estimate-lines" aria-live="polite">
          <div v-for="(item, index) in activeEstimate.lineItems" :key="`${item.label}-${index}`" class="estimate-line">
            <span>{{ item.label }}</span><strong>{{ money(item.amount) }}</strong>
          </div>
        </div>
        <div class="estimate-total">
          <span>{{ tr('预估总额', 'Estimated total', '概算合計') }}</span>
          <strong data-testid="commission-estimate">{{ money(activeEstimate.total) }}</strong>
        </div>
        <div class="estimate-note">
          <span aria-hidden="true">♡</span>
          <p>{{ activeEstimate.note }} {{ tr('这是沟通前的参考估价，艺术家确认需求并接受后才会提供正式报价。', 'This is an indicative estimate. The artist will confirm the scope and send a quote for acceptance.', 'これは参考概算です。内容を確認した後、アーティストが正式なお見積もりをお送りします。') }}</p>
        </div>
        <button type="submit" class="btn-pill submit-button" :disabled="submitted" data-testid="submit-commission">
          {{ submitted ? tr('需求已提交', 'Brief submitted', '送信しました') : tr('提交委托需求', 'Send my brief', '依頼内容を送信') }}
          <span aria-hidden="true">→</span>
        </button>
        <button type="button" class="download-button" data-testid="download-brief" @click="downloadBrief">
          <span aria-hidden="true">↓</span> {{ tr('下载需求简报 .md', 'Download brief .md', 'ブリーフをダウンロード .md') }}
        </button>
        <button type="button" class="download-button brief-preview-toggle" data-testid="preview-commission-brief" :aria-expanded="previewVisible" @click="previewVisible = !previewVisible">
          {{ previewVisible ? '收起需求单预览' : '预览需求单' }}
        </button>
        <section v-if="previewVisible" class="brief-preview" aria-labelledby="brief-preview-heading">
          <div class="brief-preview-heading">
            <h3 id="brief-preview-heading">需求单预览</h3>
            <p>仅包含作品需求与参考估价，不含联系方式。</p>
          </div>
          <div class="brief-preview-groups">
            <section class="brief-preview-group" data-testid="group-commission-preview-artwork" aria-labelledby="commission-preview-artwork-heading">
              <div class="brief-preview-group-heading">
                <h4 id="commission-preview-artwork-heading">作品设置</h4>
                <button type="button" class="draft-button brief-preview-edit" data-testid="edit-commission-preview-artwork" @click="focusPreviewField('commission-size')">
                  编辑
                </button>
              </div>
              <dl class="brief-preview-details">
                <div>
                  <dt>画作类型</dt>
                  <dd>{{ previewOptionLabel('artworkTypes', pricing.artworkTypes, form.artworkType) || '尚未选择' }}</dd>
                </div>
                <div>
                  <dt>画布尺寸</dt>
                  <dd>{{ previewOptionLabel('sizes', pricing.sizes, form.size) || '尚未选择' }}</dd>
                </div>
                <div>
                  <dt>使用方式</dt>
                  <dd>{{ previewOptionLabel('usages', pricing.usages, form.usage) || '尚未选择' }}</dd>
                </div>
                <div>
                  <dt>期望交付时间</dt>
                  <dd>{{ previewOptionLabel('deadlines', pricing.deadlines, form.deadline) || '尚未选择' }}</dd>
                </div>
              </dl>
            </section>

            <section class="brief-preview-group" data-testid="group-commission-preview-idea" aria-labelledby="commission-preview-idea-heading">
              <div class="brief-preview-group-heading">
                <h4 id="commission-preview-idea-heading">创意说明</h4>
                <button type="button" class="draft-button brief-preview-edit" data-testid="edit-commission-preview-idea" @click="focusPreviewField('commission-idea')">
                  编辑
                </button>
              </div>
              <p class="brief-preview-value">{{ form.idea.trim() ? form.idea : '尚未填写' }}</p>
            </section>

            <section class="brief-preview-group" data-testid="group-commission-preview-references" aria-labelledby="commission-preview-references-heading">
              <div class="brief-preview-group-heading">
                <h4 id="commission-preview-references-heading">参考资料</h4>
                <button type="button" class="draft-button brief-preview-edit" data-testid="edit-commission-preview-references" @click="focusPreviewField('commission-references')">
                  编辑
                </button>
              </div>
              <ul v-if="references.length" class="brief-preview-links">
                <li v-for="reference in references" :key="reference">
                  <a :href="reference" target="_blank" rel="noopener noreferrer">{{ reference }}</a>
                </li>
              </ul>
              <p v-else class="brief-preview-value">尚未添加参考链接</p>
              <div v-if="workReference" class="brief-preview-work-reference">
                <span>参考作品</span>
                <a :href="workReference.url" target="_blank" rel="noopener noreferrer">
                  <strong>{{ workReference.title }}</strong>
                  <small>{{ workReference.url }}</small>
                </a>
              </div>
            </section>

            <section class="brief-preview-group" data-testid="group-commission-preview-estimate" aria-labelledby="commission-preview-estimate-heading">
              <div class="brief-preview-group-heading">
                <h4 id="commission-preview-estimate-heading">预估明细</h4>
                <button type="button" class="draft-button brief-preview-edit" data-testid="edit-commission-preview-estimate" @click="focusPreviewField('commission-size')">
                  编辑
                </button>
              </div>
              <div class="brief-preview-estimate-lines">
                <div v-for="(item, index) in activeEstimate.lineItems" :key="`${item.label}-${index}`">
                  <span>{{ item.label }}</span>
                  <strong>{{ money(item.amount, activeEstimate.currency) }}</strong>
                </div>
              </div>
              <div class="brief-preview-estimate-total">
                <span>预估总额</span>
                <strong>{{ money(activeEstimate.total, activeEstimate.currency) }}</strong>
              </div>
              <p class="brief-preview-estimate-note">{{ activeEstimate.note }}</p>
            </section>
          </div>
          <textarea
            ref="previewTextarea"
            class="brief-preview-text"
            data-testid="commission-brief-preview"
            aria-label="委托需求简报预览"
            :value="briefPreview"
            readonly
            :rows="Math.max(12, briefPreviewRows)"
          ></textarea>
          <button type="button" class="download-button brief-copy-button" data-testid="copy-brief-preview" @click="copyBriefPreview">
            复制需求单
          </button>
          <p v-if="briefCopyMessage" class="draft-status" data-testid="commission-copy-status" role="status">{{ briefCopyMessage }}</p>
          <button type="button" class="draft-button brief-preview-cancel" data-testid="cancel-commission-preview" @click="cancelBriefPreview">
            取消预览
          </button>
        </section>
        <div class="commission-draft-controls">
          <p class="draft-scope-copy">{{ tr('草稿只保存在此设备的这个浏览器中，不会同步；称呼、邮箱等联系方式不会保存。附件不会随草稿保存，恢复后需重新选择（当前表单仅支持参考链接）。公共设备使用后请清除草稿。', 'Drafts stay only in this browser on this device and are not synced. Names and email addresses are not saved. Attachments are not saved and must be selected again after resuming (this form currently accepts reference links only). Clear the draft after using a public device.', '下書きはこのデバイスのこのブラウザー内だけに保存され、同期されません。名前やメールアドレスなどの連絡先は保存されません。添付ファイルは保存されないため、復元後に選び直してください（現在のフォームは参考リンクのみ対応）。共有端末では使用後に下書きを削除してください。') }}</p>
          <div class="draft-actions">
            <button type="button" class="draft-button" data-testid="commission-save-draft" :disabled="submitted || submitting" @click="saveDraft()">
              {{ tr('保存本地草稿', 'Save local draft', 'ローカル下書きを保存') }}
            </button>
            <button v-if="savedDraftAvailable || hasFormContent()" type="button" class="draft-button" data-testid="commission-resume-draft" :disabled="!savedDraftAvailable || submitted || submitting" @click="resumeDraft">
              {{ tr('恢复草稿', 'Resume draft', '下書きを復元') }}
            </button>
            <button v-if="storedDraftPresent" type="button" class="draft-button draft-clear-button" data-testid="commission-clear-draft" @click="clearDraft">
              {{ tr('清除草稿', 'Clear draft', '下書きを削除') }}
            </button>
          </div>
          <p v-if="draftMessage" class="draft-status" data-testid="commission-draft-status" role="status">{{ draftMessage }}</p>
          <div class="commission-draft-transfer">
            <p class="draft-scope-copy">JSON 文件可用于跨浏览器迁移草稿，包含画作选项、创意说明、参考链接与参考作品 ID。如有附件，请在迁移后重新选择。</p>
            <div class="draft-actions">
              <button type="button" class="draft-button" data-testid="commission-export-draft" :disabled="submitted || submitting" @click="exportDraft">
                导出草稿
              </button>
              <button type="button" class="draft-button" data-testid="commission-import-draft" :disabled="submitted || submitting" @click="openDraftFilePicker">
                导入草稿
              </button>
            </div>
            <input
              ref="draftFileInput"
              type="file"
              accept=".json,application/json"
              data-testid="commission-draft-file-input"
              aria-label="选择草稿 JSON 文件"
              :disabled="submitted || submitting"
              hidden
              @change="handleDraftFileSelected"
            />
            <section v-if="pendingImportedDraft" class="commission-import-preview" data-testid="commission-import-preview" aria-labelledby="draft-import-heading">
              <h3 id="draft-import-heading">导入预览</h3>
              <p class="draft-import-filename">{{ pendingImportFileName }}</p>
              <p class="draft-scope-copy">确认后将替换以下需求内容。联系方式由当前表单提供，如有附件请重新选择。</p>
              <dl tabindex="0" aria-label="待导入的草稿内容">
                <dt>画作类型</dt>
                <dd>{{ optionLabel(pricing.artworkTypes, pendingImportedDraft.artworkType) }}</dd>
                <dt>画布尺寸</dt>
                <dd>{{ optionLabel(pricing.sizes, pendingImportedDraft.size) }}</dd>
                <dt>使用方式</dt>
                <dd>{{ optionLabel(pricing.usages, pendingImportedDraft.usage) }}</dd>
                <dt>期望交付时间</dt>
                <dd>{{ optionLabel(pricing.deadlines, pendingImportedDraft.deadline) }}</dd>
                <dt>创意说明</dt>
                <dd class="draft-import-text">{{ pendingImportedDraft.idea || '尚未填写' }}</dd>
                <dt>参考链接</dt>
                <dd class="draft-import-text">{{ pendingImportedDraft.referenceText || '尚未填写' }}</dd>
                <dt>参考作品</dt>
                <dd v-if="pendingImportedWorkReference" class="draft-import-artwork">
                  <strong>{{ pendingImportedWorkReference.title }}</strong>
                  <span>{{ pendingImportedWorkReference.id }}</span>
                  <span>{{ pendingImportedWorkReference.url }}</span>
                </dd>
                <dd v-else-if="pendingImportedDraft.workReferenceId">作品 ID {{ pendingImportedDraft.workReferenceId }} 无法恢复，导入后将移除参考作品。</dd>
                <dd v-else>未选择参考作品</dd>
              </dl>
              <div class="draft-actions">
                <button type="button" class="draft-button" data-testid="commission-confirm-import" :disabled="submitted || submitting" @click="confirmDraftImport">
                  确认替换当前草稿
                </button>
                <button type="button" class="draft-button" data-testid="commission-cancel-import" :disabled="submitted || submitting" @click="cancelDraftImport">
                  取消导入
                </button>
              </div>
            </section>
            <p v-if="draftImportStatus" class="draft-status" :class="{ 'draft-import-error': draftImportStatusIsError }" data-testid="commission-draft-import-status" :role="draftImportStatusIsError ? 'alert' : 'status'">{{ draftImportStatus }}</p>
          </div>
        </div>
        <p v-if="submitMessage" role="alert" class="submit-status">{{ submitMessage }}</p>
        <p v-if="submitted" role="status" class="submit-status" data-testid="commission-submit-status">{{ tr('已保存到画室收件箱。艺术家回复前，这只是需求简报与参考估价。', 'Saved to the studio inbox. This is a brief and estimate until the artist replies with a quote.', 'アトリエの受信箱に保存しました。アーティストから正式な見積もりが届くまでは、依頼内容と概算です。') }}</p>
      </aside>
    </form>
  </section>
</template>

<style scoped>
.commission-page { padding: clamp(2rem, 6vw, 4.5rem) 0 5rem; }
.commission-intro { max-width: 780px; margin: 0 auto 2.4rem; text-align: center; }
.commission-kicker { display: inline-flex; align-items: center; gap: .5rem; padding: .35rem .9rem; border-radius: 99px; color: var(--c-primary-deep); background: var(--c-primary-soft); font-size: .75rem; font-weight: 900; letter-spacing: .12em; }
.commission-intro h1 { margin: .85rem 0 .75rem; font-size: clamp(2.1rem, 5vw, 3.35rem); }
.commission-intro p { max-width: 650px; margin: 0 auto; color: var(--c-muted); font-size: 1.05rem; }
.commission-layout { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(280px, .8fr); align-items: start; gap: 1.35rem; }
.brief-fields { display: grid; gap: 1.1rem; min-width: 0; }
.form-card { padding: clamp(1.1rem, 3vw, 1.8rem); }
.form-section-heading { display: flex; align-items: flex-start; gap: .9rem; margin-bottom: 1.35rem; }
.form-section-heading h2 { font-size: 1.28rem; }
.form-section-heading p { margin-top: .25rem; color: var(--c-muted); font-size: .9rem; }
.step-mark { flex: 0 0 2.5rem; height: 2.5rem; display: grid; place-items: center; border-radius: 50%; color: var(--c-primary-deep); background: var(--c-primary-soft); font-weight: 900; font-size: .8rem; }
.option-fieldset { border: 0; min-width: 0; }
.option-fieldset legend, .field-label { font-weight: 800; font-size: .92rem; }
.choice-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .65rem; margin-top: .55rem; }
.choice-card { position: relative; display: flex; align-items: center; gap: .6rem; min-height: 4.4rem; padding: .65rem .75rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg); cursor: pointer; transition: border-color .2s ease, transform .2s ease, background .2s ease; }
.choice-card:hover { transform: translateY(-2px); }
.choice-card.selected { border-color: var(--c-primary); background: color-mix(in srgb, var(--c-primary-soft) 48%, var(--c-card)); box-shadow: inset 0 0 0 1px var(--c-primary); }
.choice-card input { accent-color: var(--c-primary-deep); }
.choice-icon { color: var(--c-primary-deep); font-size: 1.25rem; }
.choice-copy { display: grid; line-height: 1.3; }
.choice-copy strong { font-size: .88rem; }
.choice-copy small { margin-top: .18rem; color: var(--c-muted); font-size: .72rem; }
.select-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .8rem; margin-top: 1.3rem; }
.field-label { display: grid; gap: .4rem; min-width: 0; }
.field-label input, .field-label select, .field-label textarea { width: 100%; min-width: 0; padding: .72rem .8rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; font-weight: 500; }
.field-label input, .field-label select { min-height: 46px; }
.field-label textarea { resize: vertical; line-height: 1.55; }
.field-label input:focus, .field-label select:focus, .field-label textarea:focus { border-color: var(--c-primary); outline: 2px solid color-mix(in srgb, var(--c-primary) 30%, transparent); }
.field-label textarea::placeholder { color: var(--c-muted); opacity: .8; }
.field-hint { display: block; justify-self: end; color: var(--c-muted); font-size: .75rem; font-weight: 500; }
.reference-error { color: var(--c-primary-deep); font-weight: 800; }
.references-field { margin-top: 1rem; }
.commission-reference-choice, .commission-reference-card { display: grid; gap: .65rem; }
.commission-reference-choice .form-section-heading, .commission-reference-card .form-section-heading { margin-bottom: 0; }
.commission-reference-incoming { margin-top: .4rem; color: var(--c-primary-deep); font-weight: 800; }
.commission-reference-details { display: grid; gap: .35rem; min-width: 0; }
.commission-reference-details a { display: grid; gap: .2rem; color: var(--c-primary-deep); overflow-wrap: anywhere; }
.commission-reference-details small { color: var(--c-muted); font-size: .75rem; font-weight: 500; }
.contact-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .8rem; }
.estimate-card { position: sticky; top: 6rem; overflow: hidden; padding: 1.6rem; border: 1px solid color-mix(in srgb, var(--c-primary) 24%, transparent); }
.estimate-sticker { position: absolute; top: -14px; right: 16px; display: grid; place-items: center; width: 50px; height: 50px; border-radius: 50%; background: var(--c-primary); color: #fff; font-size: 1.5rem; transform: rotate(12deg); box-shadow: var(--shadow-flat); }
.estimate-eyebrow { color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; letter-spacing: .15em; }
.estimate-card h2 { margin-top: .2rem; font-size: 1.65rem; }
.estimate-caption { color: var(--c-muted); font-size: .85rem; }
.estimate-lines { display: grid; gap: .75rem; margin: 1.5rem 0 1rem; }
.estimate-line { display: flex; align-items: baseline; justify-content: space-between; gap: .8rem; font-size: .87rem; }
.estimate-line span { color: var(--c-muted); }
.estimate-line strong { flex: 0 0 auto; font-variant-numeric: tabular-nums; }
.estimate-total { display: flex; align-items: baseline; justify-content: space-between; gap: .6rem; padding: 1rem 0; border-top: 1px dashed var(--c-line); border-bottom: 1px dashed var(--c-line); font-weight: 800; }
.estimate-total strong { color: var(--c-primary-deep); font-family: var(--font-heading); font-size: 1.8rem; font-variant-numeric: tabular-nums; }
.estimate-note { display: flex; gap: .7rem; margin: 1rem 0 1.2rem; padding: .85rem; border-radius: 14px; background: var(--c-bg-soft); color: var(--c-muted); font-size: .82rem; line-height: 1.5; }
.estimate-note span { color: var(--c-primary-deep); font-size: 1.15rem; }
.submit-button { display: flex; width: 100%; justify-content: center; margin-top: .3rem; }
.submit-button:disabled { opacity: .72; cursor: default; transform: none; }
.download-button { display: flex; justify-content: center; align-items: center; gap: .5rem; width: 100%; padding: .8rem .5rem; margin-top: .8rem; border-radius: 12px; color: var(--c-primary-deep); background: var(--c-primary-soft); font-weight: 800; cursor: pointer; }
.download-button:hover { filter: brightness(.97); }
.brief-preview { display: grid; gap: .5rem; margin-top: .95rem; padding-top: .95rem; border-top: 1px solid var(--c-line); }
.brief-preview-heading h3 { margin: 0; font-size: 1rem; }
.brief-preview-heading p { margin: .2rem 0 0; color: var(--c-muted); font-size: .78rem; line-height: 1.45; }
.brief-preview-groups { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
.brief-preview-group { display: grid; gap: .65rem; min-width: 0; padding: .8rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg-soft); }
.brief-preview-group-heading { display: flex; align-items: center; justify-content: space-between; gap: .65rem; min-width: 0; }
.brief-preview-group-heading h4 { margin: 0; font-size: .88rem; }
.brief-preview-edit { flex: 0 0 auto; min-height: 32px; padding: .35rem .6rem; font-size: .72rem; }
.brief-preview-details { display: grid; gap: .35rem; margin: 0; font-size: .78rem; }
.brief-preview-details div { display: flex; align-items: baseline; justify-content: space-between; gap: .65rem; min-width: 0; }
.brief-preview-details dt { color: var(--c-muted); }
.brief-preview-details dd { margin: 0; overflow-wrap: anywhere; text-align: right; }
.brief-preview-value, .brief-preview-estimate-note { min-width: 0; margin: 0; color: var(--c-text); font-size: .78rem; line-height: 1.5; overflow-wrap: anywhere; white-space: pre-wrap; }
.brief-preview-links { display: grid; gap: .35rem; min-width: 0; margin: 0; padding-left: 1.1rem; font-size: .78rem; }
.brief-preview-links a, .brief-preview-work-reference a { min-width: 0; color: var(--c-primary-deep); overflow-wrap: anywhere; }
.brief-preview-work-reference { display: grid; gap: .25rem; min-width: 0; padding-top: .45rem; border-top: 1px dashed var(--c-line); font-size: .75rem; }
.brief-preview-work-reference span { color: var(--c-muted); font-weight: 800; }
.brief-preview-work-reference a { display: grid; gap: .15rem; }
.brief-preview-work-reference small { color: var(--c-muted); font-size: .7rem; font-weight: 500; overflow-wrap: anywhere; }
.brief-preview-estimate-lines { display: grid; gap: .35rem; min-width: 0; font-size: .78rem; }
.brief-preview-estimate-lines div, .brief-preview-estimate-total { display: flex; align-items: baseline; justify-content: space-between; gap: .65rem; min-width: 0; }
.brief-preview-estimate-lines span { color: var(--c-muted); }
.brief-preview-estimate-lines strong, .brief-preview-estimate-total strong { flex: 0 0 auto; font-variant-numeric: tabular-nums; }
.brief-preview-estimate-total { padding-top: .45rem; border-top: 1px dashed var(--c-line); font-weight: 800; }
.brief-preview-estimate-total strong { color: var(--c-primary-deep); }
.brief-preview-text { width: 100%; min-height: 12rem; padding: .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; font-size: .82rem; line-height: 1.5; resize: vertical; }
.brief-preview-text:focus { border-color: var(--c-primary); outline: 2px solid color-mix(in srgb, var(--c-primary) 30%, transparent); }
.brief-copy-button { margin-top: 0; cursor: pointer; }
.commission-draft-controls { display: grid; gap: .55rem; margin-top: .85rem; padding-top: .9rem; border-top: 1px solid var(--c-line); }
.draft-scope-copy, .draft-status { margin: 0; color: var(--c-muted); font-size: .78rem; line-height: 1.5; }
.draft-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
.draft-button { flex: 1 1 auto; min-height: 38px; padding: .5rem .7rem; border: 1px solid var(--c-line); border-radius: 10px; color: var(--c-primary-deep); background: var(--c-bg); font: inherit; font-size: .78rem; font-weight: 800; cursor: pointer; }
.draft-button:disabled { cursor: default; opacity: .65; }
.draft-clear-button { color: var(--c-muted); }
.commission-draft-transfer { display: grid; gap: .55rem; padding-top: .75rem; border-top: 1px dashed var(--c-line); }
.commission-import-preview { display: grid; gap: .65rem; min-width: 0; padding: .8rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg-soft); }
.commission-import-preview h3 { margin: 0; font-size: .95rem; }
.draft-import-filename { margin: 0; overflow-wrap: anywhere; font-size: .78rem; font-weight: 800; }
.commission-import-preview dl { display: grid; gap: .25rem; max-height: 22rem; margin: 0; padding-right: .25rem; overflow-y: auto; font-size: .78rem; }
.commission-import-preview dl:focus { outline: 2px solid var(--c-primary); outline-offset: 2px; }
.commission-import-preview dt { margin-top: .35rem; color: var(--c-muted); font-weight: 800; }
.commission-import-preview dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
.draft-import-text { white-space: pre-wrap; }
.draft-import-artwork { display: grid; gap: .2rem; }
.draft-import-error { color: var(--c-primary-deep); font-weight: 800; }
.submit-status { margin-top: .9rem; color: var(--c-muted); font-size: .82rem; text-align: center; }
@media (max-width: 850px) { .commission-layout { grid-template-columns: minmax(0, 1fr); } .estimate-card { position: static; grid-row: 1; } }
@media (max-width: 620px) { .choice-grid { grid-template-columns: minmax(0, 1fr); } .choice-card { min-height: 3.7rem; } .select-grid, .contact-grid { grid-template-columns: minmax(0, 1fr); } .brief-preview-groups { grid-template-columns: minmax(0, 1fr); } .brief-preview-details div { align-items: flex-start; flex-direction: column; gap: .12rem; } .brief-preview-details dd { text-align: left; } }
</style>
