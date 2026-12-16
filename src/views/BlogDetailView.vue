<script setup>
// Blog detail page with a stationery layout and safe Markdown rendering
import { computed } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { posts, localizedPost } from '../data/posts.js'
import { locale, tr } from '../i18n.js'
import { entries, journalPost, countWords } from '../journal/store.js'
import { renderMarkdown } from '../journal/markdown.js'

const route = useRoute()
const all = computed(() => [...entries.map(journalPost), ...posts.map(p => localizedPost(p, locale.value))])
const idx = computed(() => all.value.findIndex(p => p.id === route.params.id))
const post = computed(() => all.value[idx.value])
const prev = computed(() => all.value[idx.value - 1])
const next = computed(() => all.value[idx.value + 1])
const content = computed(() => renderMarkdown(post.value?.markdown ?? post.value?.paragraphs?.join('\n\n') ?? ''))
const currentWordCount = computed(() => post.value?.markdown !== undefined ? countWords(post.value.markdown) : 0)
const wordGoalProgress = computed(() => post.value?.wordGoal
  ? Math.min(100, Math.floor(currentWordCount.value / post.value.wordGoal * 100))
  : 0)
</script>

<template>
  <div class="detail-page container" v-if="post">
    <nav class="crumb" v-reveal>
      <RouterLink to="/blog">← {{ tr('回到手帐', 'Back to journal', '日記へ戻る') }}</RouterLink>
    </nav>

    <article class="letter" v-reveal="80">
      <div class="letter-head" :style="{ background: `linear-gradient(150deg, ${post.cover[0]}, ${post.cover[1]})` }">
        <span class="letter-jp">てがみ</span>
        <h1>{{ post.title }}</h1>
        <div class="letter-meta">
          <time>{{ post.date }}</time>
          <span v-if="post.weather" class="stamp">{{ post.weather }}</span>
          <span v-if="post.mood" class="stamp">{{ post.mood }}</span>
        </div>
      </div>

      <div class="letter-body">
        <div v-if="post.markdown !== undefined" class="reading-word-status" data-testid="journal-reading-word-status">
          <span>{{ tr('当前字数', 'Current word count', '現在の文字数') }}：{{ currentWordCount }}</span>
          <div v-if="post.wordGoal" class="reading-word-progress" data-testid="journal-reading-word-progress">
            <div class="reading-word-progress-label">
              <span>{{ tr('目标进度', 'Goal progress', '目標の進捗') }}：{{ currentWordCount }} / {{ post.wordGoal }}</span>
              <span>{{ wordGoalProgress }}%</span>
            </div>
            <div class="reading-word-progress-track" role="progressbar" :aria-label="tr('目标字数进度', 'Word goal progress', '目標文字数の進捗')" :aria-valuemin="0" :aria-valuemax="post.wordGoal" :aria-valuenow="Math.min(currentWordCount, post.wordGoal)">
              <span class="reading-word-progress-fill" :style="{ width: `${wordGoalProgress}%` }"></span>
            </div>
          </div>
        </div>
        <div class="markdown-body" v-html="content"></div>
        <RouterLink v-if="post.markdown !== undefined" :to="{ name: 'journal-editor', params: { id: post.id } }">{{ tr('编辑手帐', 'Edit entry', '記事を編集') }}</RouterLink>
        <p v-else class="sign">— Momo</p>
      </div>

      <div class="letter-tags">
        <span v-for="t in post.tags" :key="t" class="chip">{{ t }}</span>
      </div>
    </article>

    <nav class="pager" v-reveal>
      <RouterLink v-if="prev" :to="`/blog/${prev.id}`" class="pager-btn clay-card">
        <small>{{ tr('上一篇', 'Previous entry', '前の記事') }}</small>
        <span>{{ prev.title }}</span>
      </RouterLink>
      <span v-else></span>
      <RouterLink v-if="next" :to="`/blog/${next.id}`" class="pager-btn clay-card next">
        <small>{{ tr('下一篇', 'Next entry', '次の記事') }}</small>
        <span>{{ next.title }}</span>
      </RouterLink>
    </nav>
  </div>

  <div v-else class="detail-page container not-found">
    <p>{{ tr('这篇手帐好像被风吹走了……', 'This entry seems to have blown away…', 'この記事は風に飛ばされたみたい…') }}</p>
    <RouterLink to="/blog" class="btn-pill">{{ tr('回到手帐列表', 'Back to journal', '日記一覧へ') }}</RouterLink>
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
.reading-word-status {
  display: grid;
  gap: 0.6rem;
  margin-bottom: 1rem;
  color: var(--c-muted);
  font-size: 0.9rem;
}
.reading-word-progress {
  display: grid;
  gap: 0.35rem;
}
.reading-word-progress-label {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}
.reading-word-progress-track {
  height: 0.55rem;
  overflow: hidden;
  border-radius: 999px;
  background: var(--c-bg-soft);
}
.reading-word-progress-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--c-primary);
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
