<script setup>
// 逐字弹入标题：进入视口后每个字带弹簧节奏跳出
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  text: { type: String, required: true },
  tag: { type: String, default: 'h2' },
  step: { type: Number, default: 55 },
  startDelay: { type: Number, default: 0 },
})

const chars = computed(() => Array.from(props.text))
const rootRef = ref(null)
const inView = ref(false)
let io = null

onMounted(() => {
  io = new IntersectionObserver(
    (entries) => {
      // 进入视口播放，离开后重置（可反复播放）
      inView.value = entries[0].isIntersecting
    },
    { threshold: 0.4 }
  )
  io.observe(rootRef.value)
})

onBeforeUnmount(() => io?.disconnect())
</script>

<template>
  <component :is="tag" ref="rootRef" class="stagger" :class="{ in: inView }" :aria-label="text">
    <span
      v-for="(c, i) in chars"
      :key="i"
      class="char"
      aria-hidden="true"
      :style="{ transitionDelay: startDelay + i * step + 'ms' }"
    >{{ c === ' ' ? ' ' : c }}</span>
  </component>
</template>

<style scoped>
.stagger {
  display: inline-block;
}
.char {
  display: inline-block;
  opacity: 0;
  transform: translateY(0.7em) rotate(8deg) scale(0.6);
  transition: opacity 0.4s ease, transform 0.55s var(--spring);
}
.stagger.in .char {
  opacity: 1;
  transform: none;
}
</style>
