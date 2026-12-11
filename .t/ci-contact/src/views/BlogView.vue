<script setup>
// 手帐博客列表：横线笔记本纸 + 胶带 + 天气/心情印章
import { RouterLink } from 'vue-router'
import { computed } from 'vue'
import { posts, localizedPost } from '../data/posts.js'
import { locale, tr } from '../i18n.js'
import { entries, journalPost } from '../journal/store.js'
const allPosts = computed(() => [...entries.map(journalPost), ...posts.map(post => localizedPost(post, locale.value))])
const orderedPosts = computed(() => [...allPosts.value].sort((a, b) => b.date.localeCompare(a.date)))
</script>

<template>
  <div class="blog-page container">
    <div class="section-head" v-reveal>
      <span class="jp">てちょう</span>
      <h2>{{ tr('饿饿的手帐', 'Momo’s journal', 'モモの日記') }}</h2>
      <svg class="squiggle" viewBox="0 0 120 12"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      <p class="lead">{{ tr('画画之外的日子，也值得被认真记下来。', 'The days between drawings are worth remembering, too.', '絵を描かない日も、大切に書き留めよう。') }}</p>
    </div>

    <div class="journal">
      <RouterLink to="/journal-editor" class="btn-pill" style="align-self:start">{{ tr('写一篇手帐', 'Write an entry', '日記を書く') }}</RouterLink>
      <RouterLink
        v-for="(p, i) in orderedPosts"
        :key="p.id"
        :to="`/blog/${p.id}`"
        class="entry clay-card"
        :class="{ flip: i % 2 === 1 }"
        v-reveal="(i % 2) * 120"
      >
        <span class="tape" aria-hidden="true"></span>
        <div class="entry-cover" :style="{ background: `linear-gradient(150deg, ${p.cover[0]}, ${p.cover[1]})` }">
          <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
            <path fill="#fff" d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"/>
          </svg>
        </div>
        <div class="entry-body">
          <div class="entry-meta">
            <time>{{ p.date }}</time>
            <span v-if="p.weather" class="stamp weather">{{ p.weather }}</span>
            <span v-if="p.mood" class="stamp mood">{{ p.mood }}</span>
          </div>
          <h3>{{ p.title }}</h3>
          <p>{{ p.excerpt }}</p>
          <div class="entry-tags">
            <span v-for="t in p.tags" :key="t" class="chip">{{ t }}</span>
            <span class="read-more">{{ tr('继续读', 'Keep reading', '続きを読む') }} →</span>
          </div>
        </div>
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.blog-page {
  padding-top: 56px;
}
.lead {
  margin-top: 14px;
  color: var(--c-muted);
}
.journal {
  display: flex;
  flex-direction: column;
  gap: 36px;
  max-width: 860px;
  margin-inline: auto;
}
.entry {
  position: relative;
  display: grid;
  grid-template-columns: 180px 1fr;
  overflow: hidden;
  cursor: pointer;
  /* 横线纸纹理 */
  background-image: repeating-linear-gradient(
    transparent 0 30px,
    var(--c-line) 30px 31px
  );
}
.entry:hover {
  transform: translateY(-5px) rotate(0.4deg);
  box-shadow: var(--shadow-clay-hover);
}
.entry.flip {
  grid-template-columns: 1fr 180px;
}
.entry.flip .entry-cover {
  order: 2;
}
.entry.flip:hover {
  transform: translateY(-5px) rotate(-0.4deg);
}
.tape {
  position: absolute;
  top: -10px;
  left: 40px;
  width: 84px;
  height: 24px;
  background: var(--c-sky);
  opacity: 0.8;
  transform: rotate(-4deg);
  border-radius: 3px;
  z-index: 2;
}
.entry-cover {
  display: grid;
  place-items: center;
  min-height: 180px;
}
.entry-body {
  padding: 28px 30px 24px;
}
.entry-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.entry-meta time {
  font-weight: 800;
  font-size: 0.85rem;
  color: var(--c-primary-deep);
}
.stamp {
  font-size: 0.7rem;
  font-weight: 800;
  padding: 2px 10px;
  border-radius: 999px;
  border: 2px dashed currentColor;
}
.stamp.weather {
  color: #6ba8c4;
}
.stamp.mood {
  color: var(--c-primary-deep);
}
.entry-body h3 {
  font-family: var(--font-heading-cn);
  font-size: 1.45rem;
  margin-bottom: 8px;
}
.entry-body p {
  color: var(--c-muted);
  font-size: 0.94rem;
  margin-bottom: 14px;
}
.entry-tags {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.read-more {
  margin-left: auto;
  font-weight: 800;
  font-size: 0.85rem;
  color: var(--c-primary-deep);
}
@media (max-width: 640px) {
  .entry,
  .entry.flip {
    grid-template-columns: 1fr;
  }
  .entry.flip .entry-cover {
    order: 0;
  }
  .entry-cover {
    min-height: 120px;
  }
  .read-more {
    margin-left: 0;
    width: 100%;
  }
}
</style>
