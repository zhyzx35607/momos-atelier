<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import WorkArt from '../components/WorkArt.vue'
import { localizedWork } from '../data/works.js'
import { loadOriginalWorks, loadWorkCopies } from '../features/work-duplication/api.js'
import { favoriteIds, isFavorite, toggleFavorite, clearFavorites } from '../lib/favorites.js'
import { locale, tr } from '../i18n.js'

const allWorks = [...loadOriginalWorks(), ...loadWorkCopies()]
const favoriteWorks = computed(() => allWorks
  .filter((work) => favoriteIds.value.includes(work.id))
  .map((work) => localizedWork(work, locale.value)))

function removeFavorite(work) {
  if (isFavorite(work.id)) toggleFavorite(work.id)
}
</script>

<template>
  <main class="container favorites-page" data-testid="favorites-view">
    <header class="section-head">
      <span class="jp">お気に入り</span>
      <h1>{{ tr('我的收藏', 'My favorites', 'お気に入り') }}</h1>
      <svg class="squiggle" viewBox="0 0 120 12" aria-hidden="true"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8" /></svg>
      <p>{{ tr('把喜欢的作品留在这里，随时回来看看。', 'Keep the artwork you love here and revisit it anytime.', 'お気に入りの作品をここに集めて、いつでも見返せます。') }}</p>
    </header>

    <div class="favorites-toolbar">
      <p class="favorites-count" aria-live="polite">
        {{ tr('共收藏', 'Saved', 'お気に入り') }}
        <span data-testid="favorites-count">{{ favoriteWorks.length }}</span>
        {{ tr('件作品', favoriteWorks.length === 1 ? 'work' : 'works', '件の作品') }}
      </p>
      <button
        class="btn-pill ghost"
        type="button"
        data-testid="favorites-clear"
        :disabled="!favoriteWorks.length"
        @click="clearFavorites"
      >
        {{ tr('清空收藏', 'Clear favorites', 'お気に入りをすべて削除') }}
      </button>
    </div>

    <div v-if="!favoriteWorks.length" class="favorites-empty" role="status">
      <h2>{{ tr('还没有收藏作品', 'No favorites yet', 'お気に入りはまだありません') }}</h2>
      <p>{{ tr('去作品集逛逛，点亮喜欢作品上的收藏按钮吧。', 'Visit the gallery and save artwork you love.', '作品集を見て、気に入った作品をお気に入りに追加しましょう。') }}</p>
      <RouterLink class="btn-pill" to="/works">{{ tr('浏览作品集', 'Browse the gallery', '作品集を見る') }} →</RouterLink>
    </div>

    <div v-else class="favorites-grid">
      <article v-for="work in favoriteWorks" :key="work.id" class="favorite-card clay-card">
        <RouterLink
          class="favorite-card-link"
          :to="{ path: '/works', query: { work: work.id } }"
          :data-testid="`favorite-open-${work.id}`"
        >
          <span class="favorite-artwork" aria-hidden="true">
            <img v-if="work.imageUrl" :src="work.imageUrl" :alt="work.title" :width="work.width" :height="work.height" />
            <WorkArt v-else :work-id="work.sceneId || work.id" :palette="work.palette" :seed="(work.sceneId || work.id).length * 7" />
          </span>
          <span class="favorite-caption">
            <span class="favorite-title-row">
              <span class="favorite-title">{{ work.title }}</span>
              <time>{{ work.date }}</time>
            </span>
            <span class="favorite-description">{{ work.desc }}</span>
            <span class="favorite-open-label">{{ tr('查看作品详情', 'View artwork details', '作品の詳細を見る') }} →</span>
          </span>
        </RouterLink>
        <button
          class="favorite-remove"
          type="button"
          :data-testid="`favorite-remove-${work.id}`"
          :aria-label="`${tr('移除收藏', 'Remove favorite', 'お気に入りから削除')}：${work.title}`"
          @click="removeFavorite(work)"
        >
          {{ tr('移除收藏', 'Remove favorite', 'お気に入りから削除') }}
        </button>
      </article>
    </div>
  </main>
</template>

<style scoped>
.favorites-page { padding-top: 48px; padding-bottom: 56px; }
.favorites-page .section-head { margin-bottom: 28px; }
.favorites-page .section-head h1 { font-size: clamp(2rem, 5vw, 3.4rem); }
.favorites-page .section-head p { margin-top: 10px; }
.favorites-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin: 0 auto 30px; max-width: 1080px; }
.favorites-count { margin: 0; color: var(--c-muted); font-weight: 700; }
.favorites-count span { color: var(--c-primary-deep); font-size: 1.2em; }
.favorites-toolbar button:disabled { cursor: not-allowed; opacity: .5; transform: none; }
.favorites-empty { max-width: 760px; margin: 0 auto; padding: 44px 24px; border: 1px dashed var(--c-line); border-radius: 20px; text-align: center; color: var(--c-muted); }
.favorites-empty h2 { margin: 0 0 10px; color: var(--c-text); }
.favorites-empty p { margin: 0 0 24px; }
.favorites-empty a { text-decoration: none; }
.favorites-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 28px; max-width: 1080px; margin: 0 auto; }
.favorite-card { overflow: hidden; padding: 14px; }
.favorite-card-link { display: block; color: inherit; text-decoration: none; }
.favorite-card-link:focus-visible, .favorite-remove:focus-visible { outline: 3px solid var(--c-primary-deep); outline-offset: 3px; }
.favorite-artwork { display: block; overflow: hidden; aspect-ratio: 5 / 4; border-radius: 10px; background: var(--c-bg-soft); }
.favorite-artwork img { display: block; width: 100%; height: 100%; object-fit: contain; }
.favorite-caption { display: grid; gap: 9px; padding: 14px 4px 10px; }
.favorite-title-row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.favorite-title { font-family: var(--font-heading-cn); font-size: 1.2rem; font-weight: 800; }
.favorite-title-row time { flex: 0 0 auto; color: var(--c-muted); font-size: .78rem; }
.favorite-description { min-height: 3em; color: var(--c-muted); font-size: .9rem; line-height: 1.55; }
.favorite-open-label { color: var(--c-primary-deep); font-size: .88rem; font-weight: 800; }
.favorite-remove { min-height: 38px; padding: 7px 12px; border-radius: 999px; background: var(--c-bg-soft); color: var(--c-text); font: inherit; font-size: .86rem; font-weight: 700; cursor: pointer; }
.favorite-remove:hover { background: var(--c-primary-soft); }
@media (max-width: 540px) {
  .favorites-toolbar { align-items: flex-start; flex-direction: column; }
  .favorites-grid { gap: 22px; }
}
</style>
