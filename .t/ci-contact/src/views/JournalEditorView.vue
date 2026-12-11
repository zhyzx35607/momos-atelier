<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { tr } from '../i18n.js'
import { entries, saveEntry, downloadMarkdown } from '../journal/store.js'
import { renderMarkdown } from '../journal/markdown.js'

const route = useRoute()
const router = useRouter()
const title = ref('')
const markdown = ref('')
const status = ref('')
const preview = computed(() => renderMarkdown(markdown.value))

watch(() => route.params.id, id => {
  const entry = entries.find(e => e.id === id)
  title.value = entry?.title ?? ''
  markdown.value = entry?.markdown ?? ''
  status.value = id && !entry ? 'missing' : ''
}, { immediate: true })

async function save() {
  if (!title.value.trim() || !markdown.value.trim()) { status.value = 'required'; return }
  try {
    const entry = saveEntry({ id: route.params.id, title: title.value, markdown: markdown.value })
    if (route.params.id !== entry.id) await router.replace({ name: 'journal-editor', params: { id: entry.id } })
    status.value = 'saved'
  } catch {
    status.value = 'failed'
  }
}
const messages = computed(() => ({
  saved: tr('已保存在此浏览器', 'Saved in this browser', 'このブラウザーに保存しました'),
  failed: tr('无法写入本地存储，请先导出。', 'Could not save locally. Export a copy to keep your work.', '保存できません。エクスポートしてください。'),
  missing: tr('此设备上找不到这篇手帐。', 'This entry was not found on this device.', 'この端末に記事がありません。'),
  required: tr('请输入标题和正文。', 'Enter a title and an entry.', 'タイトルと本文を入力してください。'),
}))
</script>

<template>
  <section class="container editor">
    <div class="section-head">
      <h1>{{ tr('手帐创作室', 'Journal studio', '日記スタジオ') }}</h1>
      <p>{{ tr('边写边预览，文章只保存在此浏览器。', 'Preview while you write. Entries stay in this browser.', 'プレビューしながら書けます。記事はこのブラウザーに保存されます。') }}</p>
    </div>
    <form class="clay-card editor-card" @submit.prevent="save">
      <label>{{ tr('标题', 'Title', 'タイトル') }}<input v-model="title" data-testid="journal-title" required maxlength="100" /></label>
      <div class="editor-panels">
        <label>Markdown<textarea v-model="markdown" data-testid="journal-markdown" required maxlength="100000" rows="16" placeholder="## ✦"></textarea></label>
        <section>
          <h2>{{ tr('实时预览', 'Live preview', 'ライブプレビュー') }}</h2>
          <div class="markdown-body" v-html="preview"></div>
        </section>
      </div>
      <div class="editor-actions">
        <button class="btn-pill" data-testid="save-journal" type="submit">{{ tr('保存手帐', 'Save entry', '記事を保存') }}</button>
        <button class="btn-pill ghost" type="button" :disabled="!markdown.trim()" @click="downloadMarkdown(title, markdown)">{{ tr('导出 .md', 'Export .md', '.md を出力') }}</button>
        <RouterLink v-if="route.params.id && entries.some(e => e.id === route.params.id)" :to="{ name: 'blog-detail', params: { id: route.params.id } }">{{ tr('阅读文章', 'Read entry', '記事を読む') }}</RouterLink>
        <RouterLink v-if="route.params.id" :to="{ name: 'journal-editor' }">{{ tr('新建手帐', 'New entry', '新規作成') }}</RouterLink>
      </div>
      <p role="status">{{ messages[status] }}</p>
    </form>
  </section>
</template>

<style scoped>
.editor { padding-top: 3rem; }
.editor-card { padding: clamp(1rem, 4vw, 2.4rem); }
.editor label { display: grid; gap: .4rem; font-weight: 800; min-width: 0; }
.editor input, .editor textarea { width: 100%; padding: .65rem; border: 1px solid var(--c-primary); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; }
.editor textarea { resize: vertical; font-family: monospace; font-weight: 400; }
.editor-panels { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 1rem; margin: 1rem 0; }
.editor-panels h2 { font-size: 1rem; margin-bottom: .5rem; }
.markdown-body { background: var(--c-bg-soft); border-radius: 12px; padding: 1rem; min-height: 8rem; }
.editor-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
@media (max-width: 680px) { .editor-panels { grid-template-columns: minmax(0,1fr); } }
</style>
