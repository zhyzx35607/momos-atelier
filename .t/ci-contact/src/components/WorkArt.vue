<script setup>
import { computed, useId } from 'vue'
import { artScenes } from '../data/artScenes.js'

const props = defineProps({
  palette: { type: Array, required: true },
  workId: { type: String, default: '' },
  seed: { type: Number, default: 1 },
  sketch: { type: Boolean, default: false },
  preserveAspectRatio: { type: String, default: 'xMidYMid meet' },
})

const gid = `paper-${useId()}`
const scene = computed(() => artScenes[props.workId] ?? artScenes['sakura-dream'])
const colors = computed(() => props.sketch
  ? ['#faf5e7', '#7c7186', '#fcf9f0', '#f3eaf0', '#eeeaf5']
  : props.palette)
const dust = computed(() => Array.from({ length: 34 }, (_, i) => ({
  cx: 9 + ((i * 67 + props.seed * 37) % 284 + 284) % 284,
  cy: 8 + ((i * 83 + props.seed * 17) % 224 + 224) % 224,
  r: .65 + (i % 4) * .53,
})))
function ink(index) {
  return typeof index === 'number' ? colors.value[index] ?? colors.value[0] : index
}
function paint(shape) {
  const { strokeInk = 1, ...attrs } = shape.attrs
  const subtleInk = typeof shape.ink === 'number' && shape.ink !== 1 && shape.ink !== 0
  return {
    ...attrs,
    fill: ink(shape.ink),
    stroke: attrs.stroke ?? (props.sketch ? colors.value[1] : ink(strokeInk)),
    'stroke-width': attrs['stroke-width'] ?? (props.sketch ? 1.1 : subtleInk ? 1.6 : 1.9),
    'stroke-opacity': props.sketch ? .84 : subtleInk ? .62 : .88,
  }
}
</script>

<template>
  <svg xmlns="http://www.w3.org/2000/svg" width="300" height="240" viewBox="0 0 300 240" :preserveAspectRatio="preserveAspectRatio" class="work-art" aria-hidden="true">
    <defs>
      <linearGradient :id="gid" x1="0%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" :stop-color="colors[0]" />
        <stop offset="100%" :stop-color="colors[2] || colors[0]" />
      </linearGradient>
    </defs>
    <rect width="300" height="240" :fill="`url(#${gid})`" />
    <path v-if="sketch" d="M20 120H280M150 14V226M22 20L278 220M278 20L22 220" fill="none" stroke="#aa9dbe" stroke-width=".8" stroke-dasharray="5 6" opacity=".62" />
    <g v-else :fill="colors[2]" opacity=".8">
      <circle v-for="(particle, i) in dust" :key="i" v-bind="particle" />
    </g>
    <g stroke-linejoin="round" stroke-linecap="round">
      <component :is="shape.tag" v-for="(shape, i) in scene" :key="i" v-bind="paint(shape)" />
    </g>
    <rect x="7" y="7" width="286" height="226" rx="15" fill="none" :stroke="colors[2]" stroke-width="1" opacity=".76" />
    <path d="M17 15h15M17 15v15M283 225h-15M283 225v-15" fill="none" :stroke="colors[1]" opacity=".45" stroke-linecap="round" />
  </svg>
</template>

<style scoped>
.work-art {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
