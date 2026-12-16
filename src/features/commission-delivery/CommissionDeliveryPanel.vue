<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../../i18n.js'

const props = defineProps({
  projectId: { type: String, required: true },
  delivery: { type: Object, default: null },
  completed: { type: Boolean, default: false },
})

const emit = defineEmits(['complete'])

const projectDelivery = computed(() => (
  props.delivery?.projectId === props.projectId ? props.delivery : null
))
const deliverables = computed(() => (
  Array.isArray(projectDelivery.value?.deliverables) ? projectDelivery.value.deliverables : []
))
const finalDeliverables = computed(() => deliverables.value.filter(file => file.isFinal))
const deliveryNote = computed(() => String(projectDelivery.value?.note || '').trim())
const publishedDelivery = computed(() => (
  projectDelivery.value?.published
    ? { ...projectDelivery.value, deliverables: deliverables.value }
    : null
))
const customerPage = computed(() => ({
  name: 'delivery-gallery',
  params: { id: props.projectId },
  query: publishedDelivery.value?.shareToken ? { token: publishedDelivery.value.shareToken } : {},
}))
</script>

<template>
  <section class="commission-delivery-panel" data-testid="commission-delivery-panel" :aria-label="tr('交付状态', 'Delivery status', '納品状況')">
    <div class="delivery-panel-copy">
      <strong>{{ tr('客户交付', 'Client delivery', 'クライアントへの納品') }}</strong>
      <span v-if="completed" class="delivery-panel-status is-complete" data-testid="commission-delivery-complete">
        {{ tr('项目已完成', 'Project completed', 'プロジェクト完了') }}
      </span>
      <span v-else-if="publishedDelivery" class="delivery-panel-status is-published" data-testid="commission-delivery-published">
        {{ tr(`已发布 ${publishedDelivery.deliverables.length} 个文件，${finalDeliverables.length} 个最终版本`, `${publishedDelivery.deliverables.length} file${publishedDelivery.deliverables.length === 1 ? '' : 's'} published · ${finalDeliverables.length} final`, `${publishedDelivery.deliverables.length} 点を公開済み · 最終版 ${finalDeliverables.length} 点`) }}
      </span>
      <span v-else-if="deliverables.length" class="delivery-panel-status" data-testid="commission-delivery-draft">
        {{ tr('交付内容已保存，等待发布', 'Delivery saved and ready to publish', '納品内容を保存済み、公開待ち') }}
      </span>
      <span v-else class="delivery-panel-status" data-testid="commission-delivery-empty">
        {{ tr('尚未创建交付页面', 'No delivery page yet', '納品ページは未作成です') }}
      </span>
    </div>

    <div v-if="deliverables.length" class="delivery-panel-summary" data-testid="commission-delivery-summary">
      <span class="delivery-summary-label">{{ tr('最终交付文件', 'Final delivery files', '最終納品ファイル') }}</span>
      <ul>
        <li v-for="file in finalDeliverables" :key="file.id">{{ file.title || file.name }}</li>
        <li v-if="!finalDeliverables.length" class="delivery-summary-empty">{{ tr('还没有标记最终版本', 'No final version selected yet', '最終版がまだ選択されていません') }}</li>
      </ul>
      <p v-if="deliveryNote"><span>{{ tr('交付说明', 'Delivery note', '納品メモ') }}：</span>{{ deliveryNote }}</p>
    </div>

    <div class="delivery-panel-actions">
      <RouterLink class="delivery-panel-link" :to="`/delivery-editor/${encodeURIComponent(projectId)}`" :data-testid="`delivery-editor-${projectId}`">
        {{ publishedDelivery ? tr('编辑交付页面', 'Edit delivery page', '納品ページを編集') : tr('准备交付页面', 'Prepare delivery page', '納品ページを準備') }}
        →
      </RouterLink>
      <RouterLink v-if="publishedDelivery" class="delivery-panel-link is-secondary" :to="customerPage" data-testid="commission-delivery-open-customer">
        {{ tr('查看客户页面', 'View client page', 'クライアントページを見る') }} ↗
      </RouterLink>
      <button
        v-if="publishedDelivery && !completed"
        class="delivery-panel-link is-complete-action"
        type="button"
        data-testid="commission-delivery-mark-complete"
        @click="emit('complete')"
      >
        {{ tr('标记项目已完成', 'Mark project complete', 'プロジェクトを完了にする') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.commission-delivery-panel { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .8rem; margin-top: .8rem; padding: .85rem 1rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.delivery-panel-copy { display: grid; gap: .25rem; }
.delivery-panel-copy strong { font-size: .9rem; }
.delivery-panel-status { color: var(--c-muted); font-size: .8rem; }
.delivery-panel-status.is-published, .delivery-panel-status.is-complete { color: var(--c-primary-deep); font-weight: 800; }
.delivery-panel-summary { display: grid; flex: 1 1 100%; gap: .25rem; padding-top: .65rem; border-top: 1px solid var(--c-line); color: var(--c-text); font-size: .8rem; }
.delivery-summary-label { color: var(--c-muted); font-size: .74rem; font-weight: 800; }
.delivery-panel-summary ul { display: flex; flex-wrap: wrap; gap: .35rem; margin: 0; padding: 0; list-style: none; }
.delivery-panel-summary li { padding: .2rem .5rem; border-radius: 999px; background: var(--c-card); overflow-wrap: anywhere; }
.delivery-panel-summary .delivery-summary-empty { color: var(--c-muted); background: transparent; padding-left: 0; }
.delivery-panel-summary p { margin: .15rem 0 0; color: var(--c-muted); line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
.delivery-panel-summary p span { color: var(--c-text); font-weight: 800; }
.delivery-panel-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.delivery-panel-link { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: .5rem .75rem; border: 1px solid var(--c-line); border-radius: 11px; background: var(--c-primary-soft); color: var(--c-primary-deep); font: inherit; font-size: .8rem; font-weight: 850; text-decoration: none; cursor: pointer; }
.delivery-panel-link.is-secondary { background: var(--c-card); color: var(--c-text); }
.delivery-panel-link.is-complete-action { background: color-mix(in srgb, var(--c-mint, #c8eed8) 48%, var(--c-card)); }
.delivery-panel-link:focus-visible { outline: 3px solid var(--c-primary); outline-offset: 3px; }
@media (max-width: 600px) {
  .commission-delivery-panel { align-items: stretch; flex-direction: column; flex-wrap: nowrap; }
  .delivery-panel-summary { flex: initial; }
  .delivery-panel-actions { align-items: stretch; flex-direction: column; flex-wrap: nowrap; }
  .delivery-panel-link { width: 100%; }
}
</style>
