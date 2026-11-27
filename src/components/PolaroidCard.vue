<script setup>
// 拍立得作品卡：随机倾斜 + 和纸胶带 + 鼠标 3D 视差倾斜 + hover 回正
import { ref } from 'vue'
import WorkArt from './WorkArt.vue'

const props = defineProps({
  work: { type: Object, required: true },
  rotate: { type: Number, default: 0 },
  tapeColor: { type: String, default: '#ffd1dc' },
})

const cardRef = ref(null)
const tiltX = ref(0)
const tiltY = ref(0)
const hovering = ref(false)

function onMove(e) {
  const el = cardRef.value
  if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const r = el.getBoundingClientRect()
  const px = (e.clientX - r.left) / r.width - 0.5
  const py = (e.clientY - r.top) / r.height - 0.5
  tiltY.value = px * 10
  tiltX.value = -py * 10
}
function reset() {
  tiltX.value = 0
  tiltY.value = 0
}
</script>

<template>
  <article
    ref="cardRef"
    class="polaroid"
    :class="{ hovering }"
    :style="{
      '--base-rot': rotate + 'deg',
      transform: `rotate(${hovering ? 0 : rotate}deg) perspective(700px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) ${hovering ? 'translateY(-8px) scale(1.03)' : ''}`,
    }"
    @pointermove="onMove"
    @pointerenter="hovering = true"
    @pointerleave="(hovering = false), reset()"
  >
    <span class="tape" :style="{ background: tapeColor }" aria-hidden="true"></span>
    <div class="photo">
      <WorkArt :palette="work.palette" :seed="work.id.length * 7 + rotate" />
    </div>
    <div class="caption">
      <div class="caption-row">
        <h3>{{ work.title }}</h3>
        <time>{{ work.date }}</time>
      </div>
      <p class="jp">{{ work.jp }}</p>
      <p class="desc">{{ work.desc }}</p>
      <div class="tags">
        <span v-for="t in work.tags" :key="t" class="chip">{{ t }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.polaroid {
  position: relative;
  background: var(--c-card);
  border-radius: 14px;
  padding: 14px 14px 18px;
  box-shadow: var(--shadow-flat);
  cursor: pointer;
  transition: transform 0.35s var(--spring), box-shadow 0.3s ease;
  will-change: transform;
}
.polaroid.hovering {
  box-shadow: var(--shadow-clay-hover);
  z-index: 3;
}
.tape {
  position: absolute;
  top: -12px;
  left: 50%;
  width: 92px;
  height: 26px;
  transform: translateX(-50%) rotate(-3deg);
  border-radius: 3px;
  opacity: 0.85;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
  /* 胶带撕边纹理 */
  -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 6px, #000 calc(100% - 6px), transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0, #000 6px, #000 calc(100% - 6px), transparent 100%);
}
.tape::after {
  content: '';
  position: absolute;
  inset: 0;
  background-image: repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.35) 0 6px, transparent 6px 12px);
}
.photo {
  border-radius: 8px;
  overflow: hidden;
  aspect-ratio: 5 / 4;
  background: var(--c-bg-soft);
}
.caption {
  padding: 14px 6px 0;
}
.caption-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.caption-row h3 {
  font-family: var(--font-heading-cn);
  font-size: 1.25rem;
}
.caption-row time {
  font-size: 0.75rem;
  color: var(--c-muted);
  white-space: nowrap;
}
.jp {
  font-size: 0.7rem;
  letter-spacing: 0.25em;
  color: var(--c-primary);
  margin: 2px 0 8px;
}
.desc {
  font-size: 0.88rem;
  color: var(--c-muted);
  line-height: 1.6;
  margin-bottom: 10px;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
