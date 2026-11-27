<script setup>
// 博客详情：信纸样式 + **强调** 渲染 + 上一篇/下一篇
import { computed } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { getPost, posts } from '../data/posts'

const route = useRoute()
const post = computed(() => getPost(route.params.id))

const idx = computed(() => posts.findIndex((p) => p.id === route.params.id))
const prev = computed(() => (idx.value > 0 ? posts[idx.value - 1] : null))
const next = computed(() => (idx.value < posts.length - 1 ? posts[idx.value + 1] : null))

// 先做 HTML 转义，再把 **强调** 转成 <strong>（防止 v-html 注入）
function rich(text) {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
  return escaped.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
}
</script>

<template>
  <div class="detail-page container" v-if="post">
    <nav class="crumb" v-reveal>
      <RouterLink to="/blog">← 回到手帐</RouterLink>
    </nav>

    <article class="letter" v-reveal="80">
      <div class="letter-head" :style="{ background: `linear-gradient(150deg, ${post.cover[0]}, ${post.cover[1]})` }">
        <span class="letter-jp">てがみ</span>
        <h1>{{ post.title }}</h1>
        <div class="letter-meta">
          <time>{{ post.date }}</time>
          <span class="stamp">{{ post.weather }}</span>
          <span class="stamp">{{ post.mood }}</span>
        </div>
      </div>

      <div class="letter-body">
        <p v-for="(para, i) in post.paragraphs" :key="i" v-html="rich(para)"></p>
        <p class="sign">—— 饿饿 Momo</p>
      </div>

      <div class="letter-tags">
        <span v-for="t in post.tags" :key="t" class="chip">{{ t }}</span>
      </div>
    </article>

    <nav class="pager" v-reveal>
      <RouterLink v-if="prev" :to="`/blog/${prev.id}`" class="pager-btn clay-card">
        <small>上一篇</small>
        <span>{{ prev.title }}</span>
      </RouterLink>
      <span v-else></span>
      <RouterLink v-if="next" :to="`/blog/${next.id}`" class="pager-btn clay-card next">
        <small>下一篇</small>
        <span>{{ next.title }}</span>
      </RouterLink>
    </nav>
  </div>

  <div v-else class="detail-page container not-found">
    <p>这篇手帐好像被风吹走了……</p>
    <RouterLink to="/blog" class="btn-pill">回到手帐列表</RouterLink>
  </div>
</template>

<style scoped>
.detail-page {
  padding-top: 48px;
  max-width: 780px;
}
.crumb {
  margin-bottom: 20px;
}
.crumb a {
  font-weight: 700;
  color: var(--c-muted);
  cursor: pointer;
  transition: color 0.2s;
}
.crumb a:hover {
  color: var(--c-primary-deep);
}
.letter {
  background: var(--c-card);
  border-radius: var(--radius-outer);
  box-shadow: var(--shadow-clay);
  overflow: hidden;
}
.letter-head {
  padding: 56px 48px 40px;
  color: #fff;
  text-align: center;
  position: relative;
}
.letter-jp {
  position: absolute;
  top: 18px;
  right: 26px;
  writing-mode: vertical-rl;
  letter-spacing: 0.4em;
  font-size: 0.75rem;
  opacity: 0.85;
}
.letter-head h1 {
  font-family: var(--font-heading-cn);
  font-size: clamp(1.5rem, 4vw, 2.2rem);
  text-shadow: 0 2px 8px rgba(74, 68, 88, 0.2);
}
.letter-meta {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  font-size: 0.85rem;
  font-weight: 700;
}
.stamp {
  padding: 2px 12px;
  border: 2px dashed rgba(255, 255, 255, 0.8);
  border-radius: 999px;
}
.letter-body {
  padding: 44px 48px;
  /* 信纸横线 */
  background-image: repeating-linear-gradient(transparent 0 35px, var(--c-line) 35px 36px);
}
.letter-body p {
  margin-bottom: 24px;
  font-size: 1.02rem;
  line-height: 35px;
}
.letter-body :deep(strong) {
  color: var(--c-primary-deep);
  background: linear-gradient(transparent 62%, var(--c-primary-soft) 62%);
  padding: 0 2px;
  border-radius: 3px;
}
.sign {
  text-align: right;
  font-family: var(--font-hand);
  font-size: 1.5rem !important;
  color: var(--c-primary-deep);
  transform: rotate(-2deg);
}
.letter-tags {
  display: flex;
  gap: 8px;
  padding: 0 48px 40px;
}
.pager {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-top: 36px;
}
.pager-btn {
  flex: 1;
  max-width: 48%;
  padding: 16px 20px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pager-btn:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-clay-hover);
}
.pager-btn small {
  color: var(--c-primary-deep);
  font-weight: 800;
  font-size: 0.75rem;
}
.pager-btn span {
  font-weight: 700;
  font-size: 0.92rem;
}
.pager-btn.next {
  text-align: right;
}
.not-found {
  text-align: center;
  padding: 120px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
}
.not-found p {
  font-size: 1.2rem;
  color: var(--c-muted);
}
@media (max-width: 640px) {
  .letter-head,
  .letter-body {
    padding-inline: 26px;
  }
  .letter-tags {
    padding-inline: 26px;
  }
  .pager {
    flex-direction: column;
  }
  .pager-btn {
    max-width: 100%;
  }
}
</style>
