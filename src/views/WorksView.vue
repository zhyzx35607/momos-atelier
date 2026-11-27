<script setup>
// 作品集：分类过滤 + 散落拍立得墙
import { computed, ref } from 'vue'
import PolaroidCard from '../components/PolaroidCard.vue'
import { works } from '../data/works'

const filters = ['全部', '原创', '同人', '场景', '少女', '猫咪']
const active = ref('全部')

const filtered = computed(() =>
  active.value === '全部' ? works : works.filter((w) => w.tags.includes(active.value))
)

const TAPES = ['#ffd1dc', '#c8b6e2', '#b8e6c8', '#a8d8ea', '#fdbcb4']
const rotation = (i) => [-3, 2.5, -1.5, 3.5, -2.5, 2][i % 6]
</script>

<template>
  <div class="works-page container">
    <div class="section-head" v-reveal>
      <span class="jp">さくひん</span>
      <h2>作品集</h2>
      <svg class="squiggle" viewBox="0 0 120 12"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      <p class="lead">每一张都是某个下午、某杯汽水、某场梦留下来的证据。</p>
    </div>

    <div class="filter-bar" v-reveal>
      <button
        v-for="f in filters"
        :key="f"
        class="filter-chip"
        :class="{ active: active === f }"
        @click="active = f"
      >
        {{ f }}
      </button>
    </div>

    <TransitionGroup name="wall" tag="div" class="wall">
      <div v-for="(w, i) in filtered" :key="w.id" class="wall-item" v-reveal="(i % 3) * 100">
        <PolaroidCard :work="w" :rotate="rotation(i)" :tape-color="TAPES[i % TAPES.length]" />
      </div>
    </TransitionGroup>

    <p class="tip" v-reveal>把鼠标放到画上试试，它们会看你哦</p>
  </div>
</template>

<style scoped>
.works-page {
  padding-top: 56px;
}
.lead {
  margin-top: 14px;
  color: var(--c-muted);
}
.filter-bar {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 44px;
}
.filter-chip {
  padding: 8px 20px;
  border-radius: 999px;
  font-weight: 700;
  font-size: 0.9rem;
  background: var(--c-card);
  color: var(--c-muted);
  box-shadow: var(--shadow-flat);
  cursor: pointer;
  transition: all 0.25s var(--spring);
}
.filter-chip:hover {
  transform: translateY(-2px);
  color: var(--c-primary-deep);
}
.filter-chip.active {
  background: var(--c-primary);
  color: #fff;
  transform: scale(1.06);
  box-shadow: 0 8px 18px rgba(229, 98, 140, 0.35);
}
.wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 40px 32px;
  padding-top: 12px;
}
.wall-item:nth-child(even) {
  transform: translateY(18px);
}
.tip {
  text-align: center;
  margin-top: 48px;
  font-size: 0.8rem;
  letter-spacing: 0.2em;
  color: var(--c-muted);
}
/* 过滤切换动画 */
.wall-enter-active {
  transition: all 0.45s var(--spring);
}
.wall-leave-active {
  transition: all 0.2s ease;
  position: absolute;
}
.wall-enter-from {
  opacity: 0;
  transform: translateY(30px) scale(0.9);
}
.wall-leave-to {
  opacity: 0;
  transform: scale(0.9);
}
.wall-move {
  transition: transform 0.45s var(--spring);
}
@media (max-width: 640px) {
  .wall-item:nth-child(even) {
    transform: none;
  }
}
</style>
