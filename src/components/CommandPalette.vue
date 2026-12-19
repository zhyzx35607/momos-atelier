<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { languages, locale, setLocale, tr } from '../i18n.js'
import { toggleTheme } from '../theme.js'
import { localizedWork } from '../data/works.js'
import { loadOriginalWorks, loadWorkCopies } from '../features/work-duplication/api.js'
import { entries } from '../journal/store.js'
import { posts, localizedPost } from '../data/posts.js'

const open = defineModel({ type: Boolean, required: true })
const dialog = ref()
const input = ref()
const query = ref('')
const active = ref(0)
const searchableWorks = ref([])
const router = useRouter()
let returnFocus
const actions = computed(() => [
  { title: tr('打开作品审阅', 'Open artwork review', '作品レビューを開く'), route: '/artwork-review' },
  { title: tr('前往画板', 'Open sketchbook', 'お絵描きへ'), route: '/sketchbook' },
  { title: tr('前往手帐编辑器', 'Open journal editor', '日記エディターへ'), route: '/journal-editor' },
  { title: tr('切换昼夜主题', 'Toggle day/night theme', '昼夜テーマを切り替え'), run: () => toggleTheme() },
  ...Object.entries(languages).map(([code, title]) => ({ title, hint: code, run: () => setLocale(code) })),
  ...searchableWorks.value.map(work => {
    const item = localizedWork(work, locale.value)
    return { title: item.title, hint: tr('作品', 'Artwork', '作品'), terms: [item.desc, work.en, work.jp, work.title].join(' '), route: { path: '/works', query: { work: work.id } } }
  }),
  ...[...entries, ...posts.map(p => localizedPost(p, locale.value))].map(post => ({
    title: post.title, hint: tr('手帐', 'Journal', '日記'), terms: [post.excerpt || post.markdown || '', post.title].join(' '), route: { name: 'blog-detail', params: { id: post.id } },
  })),
])
const results = computed(() => {
  const terms = query.value.toLocaleLowerCase().trim().split(/\s+/)
  return actions.value.filter(item => terms.every(term => (item.title + ' ' + (item.hint || '') + ' ' + (item.terms || '')).toLocaleLowerCase().includes(term)))
})
function syncDialog(value) {
  if (value && !dialog.value.open) {
    searchableWorks.value = [...loadOriginalWorks(), ...loadWorkCopies()]
    returnFocus = document.activeElement
    query.value = ''
    active.value = 0
    dialog.value.showModal()
    input.value.focus()
  } else if (!value && dialog.value.open) dialog.value.close()
}
onMounted(() => syncDialog(open.value))
watch(open, syncDialog, { flush: 'post' })
watch(query, () => { active.value = 0 })
function close() {
  open.value = false
  if (returnFocus?.isConnected) returnFocus.focus()
}
function select(item) {
  if (!item) return
  open.value = false
  if (item.route) router.push(item.route)
  else item.run()
}
function move(delta) {
  const length = results.value.length
  if (!length) return
  active.value = (active.value + delta + length) % length
  dialog.value.querySelectorAll('.command-result')[active.value]?.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <dialog ref="dialog" class="command-dialog clay-card" data-testid="command-palette" aria-labelledby="command-title" @close="close" @click.self="open = false">
    <div class="command-inner">
      <div class="command-head">
        <h2 id="command-title">{{ tr('快速搜索', 'Quick search', 'クイック検索') }}</h2>
        <button type="button" class="btn-pill ghost" aria-label="Close / 关闭 / 閉じる" @click="open = false">×</button>
      </div>
      <input ref="input" v-model="query" type="search" data-testid="command-search" :aria-label="tr('搜索作品、手帐与命令', 'Search works, journal and commands', '作品・日記・コマンドを検索')" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="select(results[active])" />
      <p v-if="!results.length" role="status">{{ tr('没有找到结果', 'No matching results', '検索結果がありません') }}</p>
      <ul v-else>
        <li v-for="(item, index) in results" :key="index">
          <button type="button" :data-testid="item.route?.path?.includes('works') ? 'command-work-result' : undefined" class="command-result" :class="{ current: index === active }" :data-current="index === active" @click="select(item)">
            <span>{{ item.title }}</span><small v-if="item.hint">{{ item.hint }}</small>
          </button>
        </li>
      </ul>
    </div>
  </dialog>
</template>

<style scoped>
.command-dialog { width: min(92vw, 38rem); margin: auto; padding: 0; max-height: 80vh; color: var(--c-text); background: var(--c-card); border: 0; }
.command-dialog::backdrop { background: #22182c99; }
.command-inner { padding: 1.1rem; }
.command-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.command-inner input { width: 100%; padding: .7rem; margin: .8rem 0; border: 1px solid var(--c-primary); border-radius: .7rem; background: var(--c-bg); color: var(--c-text); }
.command-inner ul { list-style: none; max-height: 45vh; overflow: auto; }
.command-result { width: 100%; display: flex; justify-content: space-between; gap: .5rem; padding: .65rem; text-align: start; border-radius: .6rem; cursor: pointer; color: inherit; }
.command-result:hover, .command-result.current { background: var(--c-primary-soft); }
.command-result small { color: var(--c-muted); }
</style>
