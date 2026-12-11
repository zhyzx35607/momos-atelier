<script setup>
// 404：迷路的小画家
import { RouterLink } from 'vue-router'
</script>

<template>
  <div class="nf-page container">
    <div class="nf-card clay-card" v-reveal>
      <span class="nf-jp">まいご</span>
      <h1 class="nf-code">404</h1>
      <p class="nf-text">糟糕，这一页被风吹走啦……</p>
      <p class="nf-sub">也许它混进了某张草稿里，先回画室找找看吧。</p>
      <RouterLink to="/" class="nf-home">← 回到首页</RouterLink>
    </div>
  </div>
</template>

<style scoped>
.nf-page {
  display: grid;
  place-items: center;
  min-height: 60vh;
  padding: 40px 0;
}
.nf-card {
  text-align: center;
  padding: 56px 48px;
  max-width: 480px;
}
.nf-jp {
  font-size: 0.8rem;
  color: var(--c-muted);
  letter-spacing: 0.3em;
}
.nf-code {
  font-family: var(--font-heading);
  font-size: 4.5rem;
  color: var(--c-primary);
  line-height: 1.1;
  margin: 8px 0 12px;
}
.nf-text {
  font-size: 1.15rem;
  font-weight: 700;
  margin-bottom: 6px;
}
.nf-sub {
  color: var(--c-muted);
  margin-bottom: 24px;
}
.nf-home {
  display: inline-block;
  padding: 10px 24px;
  border-radius: 999px;
  background: var(--c-primary);
  color: #fff;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.25s var(--spring), background 0.25s ease;
}
.nf-home:hover {
  transform: translateY(-2px);
  background: var(--c-primary-deep);
}
</style>
