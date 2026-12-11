<script setup>
import { onMounted, ref } from 'vue'
import CanvasStudio from '../components/CanvasStudio.vue'
import { locale, tr } from '../i18n.js'
import { readWall, saveWall, WALL_LIMIT, WALL_KEY } from '../lib/drawing.js'

const t = tr
const studio = ref(null)
const heading = ref(null)
const wall = ref([])
const notice = ref('')
const storage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
}

onMounted(() => { wall.value = readWall(storage) })

function pin(record) {
  try {
    wall.value = saveWall(storage, record, wall.value)
    notice.value = t('已贴到本机的拍立得墙。', 'Pinned to this device’s doodle wall.', 'この端末の壁に貼りました。')
  } catch {
    notice.value = t('无法保存。请导出 PNG，或移除旧卡片后再试。', 'Could not save. Export a PNG or remove an older card and try again.', '保存できません。PNG を書き出すか、古いカードを削除して再試行してください。')
  }
}

function remove(record) {
  try {
    const next = wall.value.filter((card) => card.id !== record.id)
    storage.setItem(WALL_KEY, JSON.stringify(next))
    wall.value = next
    notice.value = t('已从墙上取下这张卡片。', 'Card removed from the wall.', 'カードを壁から外しました。')
    heading.value.focus()
  } catch {
    notice.value = t('无法移除卡片。', 'Could not remove the card.', 'カードを外せませんでした。')
  }
}

function open(card) {
  studio.value.load(card, true)
  studio.value.$el.scrollIntoView({ block: 'start' })
  studio.value.$el.querySelector('canvas').focus({ preventScroll: true })
}

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(date)
}
</script>

<template>
  <div class="container sketchbook">
    <header class="section-head">
      <span class="jp">アトリエ</span>
      <h1>{{ t('云端涂鸦室', 'Cloud Sketchbook', '雲のお絵かき帳') }}</h1>
      <svg class="squiggle" viewBox="0 0 120 12" aria-hidden="true"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      <p>{{ t('在空白纸上留个小小的印记，把今天贴进拍立得。', 'Leave a little mark on the blank page and pin a piece of today to the wall.', '真っ白な紙に小さな印を描いて、今日のひとこまを壁に。') }}</p>
    </header>
    <CanvasStudio ref="studio" @save="pin" />
    <section class="gallery" aria-labelledby="wall-title">
      <h2 id="wall-title" ref="heading" tabindex="-1">{{ t('访客拍立得涂鸦墙', 'Visitor Doodle Wall', 'みんなのらくがきウォール') }}</h2>
      <p>{{ t(`仅保存在此设备，最多保留最近 ${WALL_LIMIT} 张。`, `Saved on this device. The latest ${WALL_LIMIT} cards stay on the wall.`, `この端末にだけ保存し、最新の ${WALL_LIMIT} 枚を表示します。`) }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="!wall.length" class="empty">{{ t('这里还没有卡片。把第一张涂鸦贴上去吧！', 'No cards yet. Pin the first doodle!', 'まだカードがありません。最初の一枚を貼りましょう！') }}</p>
      <div v-else class="doodles" data-testid="doodle-wall">
        <article v-for="(card, index) in wall" :key="card.id" class="doodle clay-card" :style="{ '--tilt': [-1, 1, -0.5][index % 3] + 'deg' }">
          <img :src="card.preview" alt="" width="300" height="217" loading="lazy" />
          <h3>{{ card.title }}</h3>
          <time :datetime="card.date">{{ formatDate(card.date) }}</time>
          <div class="card-actions">
            <button type="button" @click="open(card)">{{ t('打开并回放', 'Open and replay', '開いて再生') }}</button>
            <button type="button" :aria-label="t('取下', 'Remove', '外す') + ': ' + card.title" @click="remove(card)">{{ t('取下', 'Remove', '外す') }}</button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.sketchbook { padding-top: 48px; }
.section-head { margin-bottom: 28px; }
.section-head h1 { font-size: clamp(2rem, 5vw, 3.4rem); }
.section-head p { margin-top: 10px; }
.gallery { margin-top: 42px; }
.gallery p { margin: 6px 0 12px; }
.doodles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr)); gap: 24px; margin-top: 24px; }
.doodle { padding: 14px; position: relative; transform: rotate(var(--tilt)); width: 100%; }
.doodle::before { content: ''; position: absolute; top: -9px; left: calc(50% - 28px); width: 56px; height: 20px; background: var(--c-secondary); opacity: .72; transform: rotate(-6deg); }
.doodle img { width: 100%; height: auto; border-radius: 12px; }
.doodle h3 { overflow-wrap: anywhere; margin-top: 8px; }
.doodle time { font-size: .81rem; }
.card-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.card-actions button { min-height: 36px; border-radius: 14px; background: var(--c-bg-soft); padding: 6px 10px; font-weight: 700; }
.card-actions button:hover { background: var(--c-primary-soft); }
.empty { padding: 22px; border: 1px dashed var(--c-line); border-radius: 18px; }
@media (max-width: 500px) { .doodle { transform: none; } }
</style>
