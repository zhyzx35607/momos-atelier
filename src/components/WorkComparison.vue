<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import WorkArt from './WorkArt.vue'
import { localizedWork } from '../data/works.js'
import { tr, locale } from '../i18n.js'

const props = defineProps({ works: { type: Array, required: true } })
const emit = defineEmits(['close', 'select'])
const dialog = ref(null)
const localizedWorks = computed(() => props.works.map((work) => localizedWork(work, locale.value)))
let previousOverflow = ''
let returnFocus

onMounted(() => {
  returnFocus = document.activeElement
  previousOverflow = document.body.style.overflow
  dialog.value?.showModal()
  document.body.style.overflow = 'hidden'
})

onBeforeUnmount(() => {
  dialog.value?.close()
  document.body.style.overflow = previousOverflow
  if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus({ preventScroll: true })
})
</script>

<template>
  <dialog ref="dialog" class="comparison-dialog" data-testid="gallery-comparison" aria-labelledby="gallery-comparison-title" aria-describedby="gallery-comparison-description"
          @cancel.prevent="emit('close')" @click.self="emit('close')"
  >
    <div class="comparison-body">
      <header class="comparison-header">
        <div>
          <h2 id="gallery-comparison-title">{{ tr('作品并排比较', 'Artwork comparison', '作品の並列比較') }}</h2>
          <p id="gallery-comparison-description">{{ tr('原图按比例完整显示。查看细节会打开作品详情，退出后保留筛选和比较选择。', 'Originals are shown in full, without cropping. Open artwork details for a closer look; filters and comparison selections stay when you return.', '元画像を切り抜かずに表示します。詳細を開いて戻っても、絞り込みと比較の選択は保持されます。') }}</p>
        </div>
        <button class="comparison-exit" type="button" data-testid="gallery-compare-exit" autofocus @click="emit('close')">
          {{ tr('退出比较', 'Exit comparison', '比較を終了') }} <span aria-hidden="true">×</span>
        </button>
      </header>
      <div class="comparison-grid">
        <article v-for="work in localizedWorks" :key="work.id" class="comparison-work" :data-testid="`gallery-comparison-work-${work.id}`" :aria-labelledby="`gallery-comparison-title-${work.id}`">
          <h3 :id="`gallery-comparison-title-${work.id}`">{{ work.title }}</h3>
          <div class="comparison-art" role="img" :aria-label="work.title">
            <img v-if="work.imageUrl" :src="work.imageUrl" alt="" :width="work.width" :height="work.height" />
            <WorkArt v-else :work-id="work.sceneId || work.id" :palette="work.palette" />
          </div>
          <p class="comparison-dimensions" :data-testid="`gallery-comparison-dimensions-${work.id}`">
            {{ tr('原图尺寸', 'Original dimensions', '元画像のサイズ') }}<br />
            <strong>{{ work.width }} × {{ work.height }} px</strong>
          </p>
          <button class="btn-pill comparison-detail" type="button" :data-testid="`gallery-comparison-detail-${work.id}`"
                  :aria-label="tr(`查看${work.title}的作品详情`, `View artwork details for ${work.title}`, `「${work.title}」の作品詳細を表示`)"
                  @click="emit('select', work.id)"
          >
            {{ tr('查看作品详情', 'View artwork details', '作品詳細を見る') }}
          </button>
        </article>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.comparison-dialog { position: fixed; inset: 0; width: min(1140px, calc(100% - 24px)); max-width: none; max-height: calc(100dvh - 24px); margin: auto; padding: 0; overflow-y: auto; border: 1px solid var(--c-line); border-radius: 22px; background: var(--c-card); color: var(--c-text); box-shadow: var(--shadow-clay-hover); }
.comparison-dialog::backdrop { background: #2b2440bc; backdrop-filter: blur(5px); }
.comparison-body { padding: clamp(12px, 3vw, 32px); }
.comparison-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
.comparison-header h2 { margin: 0; font-size: clamp(1.25rem, 3vw, 1.9rem); }
.comparison-header p { max-width: 650px; margin: 8px 0 0; color: var(--c-muted); font-size: .88rem; }
.comparison-exit { display: flex; align-items: center; gap: 10px; flex: none; min-height: 42px; padding: 8px 14px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg-soft); color: var(--c-text); font: inherit; font-weight: 700; cursor: pointer; }
.comparison-exit span { font-size: 1.25rem; }
.comparison-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: clamp(8px, 2vw, 24px); }
.comparison-work { display: flex; flex-direction: column; align-items: stretch; gap: 14px; min-width: 0; padding: clamp(10px, 2vw, 20px); border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); overflow-wrap: anywhere; }
.comparison-work h3 { min-height: 2.8em; margin: 0; font-size: clamp(.96rem, 2vw, 1.35rem); line-height: 1.4; }
.comparison-art { width: 100%; aspect-ratio: 5 / 4; overflow: hidden; border-radius: 8px; background: var(--c-card); }
.comparison-art img { display: block; width: 100%; height: 100%; object-fit: contain; }
.comparison-dimensions { margin: 0; color: var(--c-muted); font-size: .85rem; }
.comparison-dimensions strong { color: var(--c-text); font-variant-numeric: tabular-nums; }
.comparison-detail { align-self: flex-start; margin-top: auto; max-width: 100%; text-align: center; }
.comparison-dialog button:focus-visible { outline: 3px solid var(--c-primary-deep); outline-offset: 4px; }
@media (max-width: 640px) {
  .comparison-dialog { width: calc(100% - 16px); max-height: calc(100dvh - 16px); border-radius: 16px; }
  .comparison-header { flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
  .comparison-exit { margin-left: auto; }
  .comparison-work { gap: 10px; border-radius: 12px; }
  .comparison-detail { padding: 9px 10px; font-size: .78rem; }
}
</style>
