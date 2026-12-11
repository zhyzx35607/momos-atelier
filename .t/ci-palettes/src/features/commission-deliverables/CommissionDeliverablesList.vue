<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../../i18n.js'

const props = defineProps({
  projectId: { type: String, required: true },
  delivery: { type: Object, default: null },
})

const publishedDelivery = computed(() => (
  props.delivery?.projectId === props.projectId && props.delivery.published ? props.delivery : null
))
const files = computed(() => publishedDelivery.value?.deliverables || [])
const finalFiles = computed(() => files.value.filter((file) => file.isFinal))

function submittedLabel(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function previewLink(file) {
  return {
    name: 'delivery-gallery',
    params: { id: props.projectId },
    query: publishedDelivery.value?.shareToken ? { token: publishedDelivery.value.shareToken } : {},
    hash: `#artwork-${file.id}`,
  }
}
</script>

<template>
  <section class="deliverables-card" data-testid="client-delivery-list" aria-labelledby="client-deliverables-title">
    <div class="deliverables-heading">
      <div>
        <span class="eyebrow">{{ tr('项目文件', 'PROJECT FILES', 'プロジェクトファイル') }}</span>
        <h2 id="client-deliverables-title">{{ tr('交付文件', 'Delivered files', '納品ファイル') }}</h2>
      </div>
      <span class="status-pill" data-testid="client-delivery-status">{{ files.length ? tr('已交付', 'Delivered', '納品済み') : tr('尚未交付', 'Not delivered yet', '未納品') }}</span>
    </div>
    <template v-if="files.length">
      <p class="delivery-summary" data-testid="client-delivery-summary">{{ tr(`已交付 ${files.length} 个文件，其中 ${finalFiles.length} 个已标记为最终版本。`, `${files.length} files delivered; ${finalFiles.length} marked as final.`, `${files.length} ファイルを納品済み、${finalFiles.length} 件が最終版です。`) }}</p>
      <p v-if="publishedDelivery.note" class="delivery-note">{{ publishedDelivery.note }}</p>
      <div class="deliverable-list">
        <article v-for="file in files" :key="file.id" class="deliverable" data-testid="client-deliverable">
          <div class="file-preview">
            <img v-if="file.type?.startsWith('image/') && file.dataUrl" :src="file.dataUrl" :alt="file.name" loading="lazy" />
            <span v-else aria-hidden="true">{{ tr('文件', 'FILE', 'ファイル') }}</span>
          </div>
          <div class="file-copy">
            <div class="file-heading">
              <h3>{{ file.name }}</h3>
              <span v-if="file.isFinal" class="final-version" data-testid="client-deliverable-final">{{ tr('最终版本', 'Final version', '最終版') }}</span>
            </div>
            <p v-if="file.note" class="file-note">{{ file.note }}</p>
            <p class="file-meta">
              <time v-if="file.submittedAt" :datetime="file.submittedAt" data-testid="client-deliverable-submitted-at">{{ tr('提交于', 'Submitted', '提出日') }} · {{ submittedLabel(file.submittedAt) }}</time>
              <span v-else>{{ tr('提交时间未记录', 'Submission time unavailable', '提出日時は未記録') }}</span>
              <span v-if="file.versionLabel && file.versionLabel !== file.id">{{ file.versionLabel }}</span>
            </p>
            <div class="file-actions">
              <RouterLink class="file-link" data-testid="client-deliverable-preview" :to="previewLink(file)">{{ tr('查看预览', 'View preview', 'プレビューを見る') }}</RouterLink>
              <a v-if="file.dataUrl" class="file-link" data-testid="client-deliverable-download" :href="file.dataUrl" :download="file.name">{{ tr('下载文件', 'Download file', 'ファイルをダウンロード') }}</a>
            </div>
          </div>
        </article>
      </div>
    </template>
    <p v-else class="empty-copy">{{ tr('艺术家发布交付文件后，会显示文件说明、提交时间和下载入口。', 'Files will appear here after the artist publishes the delivery.', 'アーティストが納品を公開すると、ファイルや説明、提出日時が表示されます。') }}</p>
  </section>
</template>

<style scoped>
.deliverables-card { min-width: 0; padding: clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 22px; background: var(--c-card); box-shadow: var(--shadow-soft, 0 10px 28px rgba(70, 46, 67, .06)); }
.deliverables-heading, .file-heading, .file-actions { display: flex; align-items: center; flex-wrap: wrap; gap: .55rem; }
.deliverables-heading { justify-content: space-between; gap: 1rem; }
.eyebrow { color: var(--c-primary-deep); font-size: .7rem; font-weight: 900; letter-spacing: .15em; }
.deliverables-heading h2 { margin-top: .2rem; font-size: clamp(1.25rem, 3vw, 1.65rem); }
.status-pill, .final-version { display: inline-flex; align-items: center; padding: .3rem .65rem; border-radius: 999px; background: var(--c-secondary-soft); font-size: .76rem; font-weight: 900; }
.final-version { background: color-mix(in srgb, var(--c-mint, #c8eed8) 60%, var(--c-card)); font-size: .7rem; }
.delivery-summary, .empty-copy { margin-top: .75rem; color: var(--c-muted); line-height: 1.5; }
.delivery-note, .file-note { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
.delivery-note { margin-top: .75rem; }
.deliverable-list { display: grid; gap: .8rem; margin-top: 1rem; }
.deliverable { display: grid; grid-template-columns: minmax(100px, 150px) minmax(0, 1fr); gap: 1rem; padding: .8rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.file-preview { display: grid; place-items: center; min-height: 100px; overflow: hidden; border-radius: 12px; background: var(--c-card); color: var(--c-muted); font-size: .72rem; font-weight: 900; }
.file-preview img { display: block; width: 100%; height: 100%; min-height: 100px; max-height: 150px; object-fit: contain; }
.file-copy { display: grid; align-content: center; gap: .45rem; min-width: 0; }
.file-heading h3 { overflow-wrap: anywhere; font-size: 1rem; }
.file-meta { display: flex; flex-wrap: wrap; gap: .35rem .8rem; color: var(--c-muted); font-size: .76rem; }
.file-actions { margin-top: .25rem; }
.file-link { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: .55rem .85rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); text-decoration: none; font-size: .82rem; font-weight: 850; }
@media (max-width: 640px) {
  .deliverable { grid-template-columns: 1fr; }
  .file-preview img { max-height: 220px; }
}
</style>
