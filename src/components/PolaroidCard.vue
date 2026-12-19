<script setup>
import { computed, ref } from 'vue'
import WorkArt from './WorkArt.vue'
import { tr } from '../i18n.js'
import { localizedWork } from '../data/works.js'

const props = defineProps({
  work: { type: Object, required: true },
  rotate: { type: Number, default: 0 },
  tapeColor: { type: String, default: '#ffd1dc' },
})
const emit = defineEmits(['select'])
const cardRef = ref(null)
const tiltX = ref(0)
const tiltY = ref(0)
const hovering = ref(false)
const locale = computed(() => tr('zh-CN', 'en-US', 'ja-JP'))
const text = computed(() => localizedWork(props.work, locale.value))

function onMove(event) {
  const element = cardRef.value
  if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const rect = element.getBoundingClientRect()
  tiltY.value = ((event.clientX - rect.left) / rect.width - .5) * 8
  tiltX.value = -((event.clientY - rect.top) / rect.height - .5) * 8
}
function reset() { tiltX.value = tiltY.value = 0 }
</script>

<template>
  <button
    ref="cardRef"
    type="button"
    class="polaroid"
    :class="{ hovering }"
    :style="{
      '--base-rot': rotate + 'deg',
      transform: `rotate(${hovering ? 0 : rotate}deg) perspective(700px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) ${hovering ? 'translateY(-5px) scale(1.025)' : ''}`,
      '--tape-color': tapeColor,
    }"
    :aria-label="`${text.title} — ${tr('打开作品详情', 'Open artwork details', '作品の詳細を開く')}`"
    :data-testid="`work-card-${work.id}`"
    @pointermove="onMove"
    @pointerenter="hovering = true"
    @pointerleave="(hovering = false), reset()"
    @click="emit('select', work.id)"
  >
    <span class="tape" aria-hidden="true"></span>
    <span class="photo">
      <img v-if="work.imageUrl" :src="work.imageUrl" :alt="text.title" :width="work.width" :height="work.height" />
      <WorkArt v-else :work-id="work.sceneId || work.id" :palette="work.palette" :seed="(work.sceneId || work.id).length * 7 + rotate" />
    </span>
    <span class="caption">
      <span class="caption-row">
        <span class="title">{{ text.title }}</span>
        <time>{{ work.date }}</time>
      </span>
      <span class="jp">{{ work.jp }}</span>
      <span class="work-dimensions" :data-testid="`work-dimensions-${work.id}`">{{ tr('原图尺寸', 'Original size', '元のサイズ') }}：{{ work.width }} × {{ work.height }} px</span>
      <span class="desc">{{ text.desc }}</span>
      <span class="tags">
        <span v-for="tag in text.tags" :key="tag" class="chip">{{ tag }}</span>
      </span>
    </span>
  </button>
</template>

<style scoped>
.polaroid {
  position: relative;
  display: block;
  width: 100%;
  text-align: start;
  background: var(--c-card);
  color: var(--c-text);
  border-radius: 14px;
  padding: 14px 14px 18px;
  box-shadow: var(--shadow-flat);
  cursor: pointer;
  transition: transform 0.3s var(--spring), box-shadow 0.25s ease;
  will-change: transform;
}
.polaroid:focus-visible { outline: 3px solid var(--c-primary-deep); outline-offset: 4px; }
.polaroid.hovering { box-shadow: var(--shadow-clay-hover); z-index: 3; }
.tape {
  position: absolute; z-index: 1; top: -12px; left: 50%; width: 92px; height: 26px;
  transform: translateX(-50%) rotate(-3deg); border-radius: 3px; opacity: .85;
  background: var(--tape-color); box-shadow: 0 2px 4px #00000014;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 6px, #000 calc(100% - 6px), transparent);
  mask-image: linear-gradient(90deg, transparent, #000 6px, #000 calc(100% - 6px), transparent);
}
.tape::after { content: ''; position: absolute; inset: 0; background-image: repeating-linear-gradient(45deg, #ffffff59 0 6px, transparent 6px 12px); }
.photo { display: block; border-radius: 8px; overflow: hidden; aspect-ratio: 5 / 4; background: var(--c-bg-soft); }
.photo img { display: block; width: 100%; height: 100%; object-fit: contain; }
.caption { display: block; padding: 14px 6px 0; }
.caption-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.title { font-family: var(--font-heading-cn); font-size: 1.25rem; font-weight: 700; }
.caption-row time { font-size: .75rem; color: var(--c-muted); white-space: nowrap; }
.jp { display: block; font-size: .7rem; letter-spacing: .25em; color: var(--c-primary); margin: 2px 0 8px; }
.work-dimensions { display: block; margin-bottom: 8px; font-size: .78rem; color: var(--c-muted); }
.desc { display: block; min-height: 2.7em; font-size: .88rem; color: var(--c-muted); line-height: 1.6; margin-bottom: 10px; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
