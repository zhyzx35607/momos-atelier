<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../../i18n.js'
import { CLIENT_SHORTLISTS_KEY, getProjectShortlists } from './store.js'

const props = defineProps({
  briefId: { type: String, required: true },
  projectLabel: { type: String, default: '' },
})

const refreshKey = ref(0)
const notice = ref('')
const records = computed(() => {
  refreshKey.value
  return getProjectShortlists(props.briefId)
})
const submissions = computed(() => records.value.flatMap((record) =>
  record.submissions.map((submission) => ({ record, submission })),
))

watch(() => props.briefId, () => { refreshKey.value += 1 })

function csvCell(value) {
  const text = String(value ?? '')
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text
  return `"${safeText.replaceAll('"', '""')}"`
}

function csvContent() {
  const rows = [[
    tr('客户', 'Client', 'クライアント'),
    tr('分享入口', 'Gallery entry', '共有ギャラリー'),
    tr('提交时间', 'Submitted at', '提出日時'),
    tr('作品名', 'Artwork', '作品'),
    tr('作品编号', 'Artwork ID', '作品 ID'),
    tr('版本', 'Version', 'バージョン'),
    tr('版本标识', 'Version ID', 'バージョン ID'),
    tr('整体备注', 'Overall note', '全体メモ'),
  ]]
  for (const { record, submission } of submissions.value) {
    for (const item of submission.items) {
      rows.push([
        submission.clientName || record.clientName,
        record.galleryId,
        submission.submittedAt,
        item.name,
        item.artworkId,
        item.versionLabel || item.versionId,
        item.versionId,
        submission.note,
      ])
    }
  }
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`
}

function exportCsv() {
  const blob = new Blob([csvContent()], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `选片单-${props.briefId.replace(/[^\w-]/g, '_')}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function printList() {
  const heading = escapeHtml(props.projectLabel || props.briefId)
  const sections = submissions.value.map(({ record, submission }) => {
    const items = submission.items.map((item) => `<li><strong>${escapeHtml(item.name)}</strong><span>版本：${escapeHtml(item.versionLabel || item.versionId)}</span><small>作品编号：${escapeHtml(item.artworkId)} · 版本标识：${escapeHtml(item.versionId)}</small></li>`).join('')
    return `<section><h2>${escapeHtml(submission.clientName || record.clientName || '客户')} · ${escapeHtml(record.galleryId)}</h2><p>提交时间：${escapeHtml(submission.submittedAt)}</p><ol>${items}</ol><h3>整体备注</h3><p class="note">${escapeHtml(submission.note || '无')}</p></section>`
  }).join('')
  const printWindow = window.open('', '_blank')
  if (!printWindow) {
    notice.value = tr('请允许打开打印页面，再使用浏览器打印。', 'Allow the print page to open, then use your browser’s print command.', '印刷ページを開いて、ブラウザーの印刷機能をご利用ください。')
    return
  }
  printWindow.document.write(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>选片单 · ${heading}</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:850px;margin:32px auto;padding:0 20px;color:#28233a}h1{margin-bottom:24px}section{border-top:1px solid #ccc;padding:18px 0;break-inside:avoid}h2{font-size:19px}ol{padding-left:24px}li{padding:5px 0}li span{margin-left:12px;color:#625b70}li small{display:block;color:#777}.note{white-space:pre-wrap}@media print{body{margin:0 auto}}</style><h1>选片单 · ${heading}</h1>${sections}</html>`)
  printWindow.document.close()
  printWindow.addEventListener('load', () => printWindow.print(), { once: true })
}

function refreshAfterClientUpdate(event) {
  if (!event.key || event.key === CLIENT_SHORTLISTS_KEY) refreshKey.value += 1
}

onMounted(() => window.addEventListener('storage', refreshAfterClientUpdate))
onBeforeUnmount(() => window.removeEventListener('storage', refreshAfterClientUpdate))
</script>

<template>
  <section class="shortlist-panel" data-testid="client-shortlists" :aria-label="tr('客户选片单', 'Client shortlists', 'クライアントのセレクト')">
    <header class="shortlist-heading">
      <div>
        <span class="eyebrow">{{ tr('客户确认', 'CLIENT CONFIRMATION', 'クライアント確認') }}</span>
        <h4>{{ tr('客户选片单', 'Client shortlist', 'クライアントのセレクト') }}</h4>
      </div>
      <div v-if="submissions.length" class="shortlist-actions">
        <button type="button" data-testid="shortlist-export-csv" @click="exportCsv">{{ tr('导出 CSV', 'Export CSV', 'CSV を書き出す') }}</button>
        <button type="button" data-testid="shortlist-print" @click="printList">{{ tr('打印名单', 'Print list', '一覧を印刷') }}</button>
      </div>
    </header>

    <template v-if="submissions.length">
      <article v-for="({ record, submission }, index) in submissions" :key="submission.id" class="shortlist-submission" :data-testid="`shortlist-submission-${index}`">
        <div class="submission-heading">
          <div>
            <strong>{{ submission.clientName || record.clientName || tr('客户', 'Client', 'クライアント') }}</strong>
            <span>{{ tr('画廊入口', 'Gallery entry', 'ギャラリー入口') }} · {{ record.galleryId }}</span>
          </div>
          <time :datetime="submission.submittedAt">{{ submission.submittedAt ? new Date(submission.submittedAt).toLocaleString() : '—' }}</time>
        </div>
        <ol class="shortlist-items">
          <li v-for="item in submission.items" :key="item.artworkId" :data-testid="`shortlist-item-${item.artworkId}`">
            <span class="item-name">{{ item.name }}</span>
            <span class="item-version">{{ tr('版本', 'Version', 'バージョン') }} {{ item.versionLabel || item.versionId }}</span>
            <small>{{ tr('作品编号', 'Artwork ID', '作品 ID') }} {{ item.artworkId }} · {{ tr('版本标识', 'Version ID', 'バージョン ID') }} {{ item.versionId }}</small>
            <RouterLink
              class="locate-link"
              :to="{ name: 'delivery-gallery', params: { id: record.galleryId }, hash: `#artwork-${item.artworkId}` }"
              :aria-label="`${tr('定位作品', 'Locate artwork', '作品を表示')}: ${item.name}`"
              :data-testid="`shortlist-locate-${item.artworkId}`"
            >
              {{ tr('定位作品', 'Locate artwork', '作品を表示') }} ↗
            </RouterLink>
          </li>
        </ol>
        <p class="submission-note"><strong>{{ tr('整体备注', 'Overall note', '全体メモ') }}</strong><span>{{ submission.note || tr('没有备注', 'No note', 'メモなし') }}</span></p>
      </article>
    </template>
    <p v-else class="shortlist-empty">{{ tr('客户提交选片单后，会在这里按分享入口保留每次确认记录。', 'Submitted choices will appear here, grouped by the gallery link and kept for comparison.', '提出された作品は共有ギャラリー別にここへ保存されます。') }}</p>
    <p v-if="notice" class="shortlist-notice" role="status">{{ notice }}</p>
  </section>
</template>

<style scoped>
.shortlist-panel { display: grid; gap: .75rem; margin-top: 1rem; padding: 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.shortlist-heading, .submission-heading { display: flex; justify-content: space-between; align-items: center; gap: .8rem; }
.shortlist-heading h4 { margin: .15rem 0 0; font-size: 1rem; }
.shortlist-actions { display: flex; gap: .45rem; }
.shortlist-actions button, .locate-link { display: inline-flex; align-items: center; justify-content: center; min-height: 36px; padding: .4rem .7rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font: inherit; font-size: .75rem; font-weight: 850; text-decoration: none; cursor: pointer; }
.shortlist-actions button:hover, .locate-link:hover { border-color: var(--c-primary); color: var(--c-primary-deep); }
.shortlist-submission { padding: .8rem; border-radius: 12px; background: var(--c-card); }
.submission-heading > div { display: grid; gap: .15rem; }
.submission-heading > div span, .submission-heading time, .shortlist-empty { color: var(--c-muted); font-size: .75rem; }
.shortlist-items { display: grid; gap: .4rem; margin: .75rem 0; padding: 0; list-style: none; }
.shortlist-items li { display: grid; grid-template-columns: minmax(110px, 1fr) minmax(100px, .7fr) minmax(75px, .5fr) auto; align-items: center; gap: .45rem; padding: .45rem .55rem; border-radius: 9px; background: var(--c-bg-soft); }
.item-name { font-weight: 850; overflow-wrap: anywhere; }
.item-version, .shortlist-items small { color: var(--c-muted); font-size: .72rem; overflow-wrap: anywhere; }
.locate-link { min-height: 30px; padding: .3rem .6rem; }
.submission-note { display: grid; grid-template-columns: auto 1fr; gap: .65rem; margin: 0; font-size: .8rem; }
.submission-note span { white-space: pre-wrap; overflow-wrap: anywhere; }
.shortlist-empty { margin: 0; }
.shortlist-notice { margin: 0; color: var(--c-primary-deep); font-size: .8rem; }
@media (max-width: 700px) { .shortlist-heading, .submission-heading { align-items: flex-start; flex-direction: column; } .shortlist-items li { grid-template-columns: 1fr auto; } .item-version, .shortlist-items small { grid-column: 1; } .locate-link { grid-column: 2; grid-row: 1 / span 3; } }
@media print { .shortlist-actions, .locate-link, .shortlist-empty { display: none; } .shortlist-panel { border: 0; } }
</style>
