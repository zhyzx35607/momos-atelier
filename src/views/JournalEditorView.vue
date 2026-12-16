<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { tr } from '../i18n.js'
import { entries, saveEntry, downloadMarkdown, diffVersions } from '../journal/store.js'
import { renderMarkdown } from '../journal/markdown.js'

const route = useRoute()
const router = useRouter()
const title = ref('')
const markdown = ref('')
const status = ref('')
const versionAId = ref('')
const versionBId = ref('')
const preview = computed(() => renderMarkdown(markdown.value))
const currentEntry = computed(() => entries.find(entry => entry.id === route.params.id))
const savedVersions = computed(() => currentEntry.value?.versions ?? [])
const versionA = computed(() => savedVersions.value.find(version => version.id === versionAId.value))
const versionB = computed(() => savedVersions.value.find(version => version.id === versionBId.value))
const versionDiff = computed(() => diffVersions(versionA.value, versionB.value))
const versionDiffMessage = computed(() => {
  if (savedVersions.value.length < 2) return tr('至少保存两个版本后，才能查看文字差异。', 'Save at least two versions to compare their text.', 'テキストを比較するには、2つ以上のバージョンを保存してください。')
  if (!versionA.value || !versionB.value) return tr('请选择两个已保存版本进行比较。', 'Select two saved versions to compare.', '比較する保存済みバージョンを2つ選んでください。')
  if (!versionA.value.title && !versionA.value.markdown && !versionB.value.title && !versionB.value.markdown) return tr('这两个版本都没有可比较的文字内容。', 'Neither version contains text to compare.', '比較できるテキストがどちらのバージョンにもありません。')
  if (!versionDiff.value.rewritten.length && !versionDiff.value.added.length && !versionDiff.value.deleted.length) return tr('这两个已保存版本没有文字差异。', 'These saved versions have no text differences.', 'この2つの保存済みバージョンにテキストの違いはありません。')
  return ''
})

function selectDefaultVersions(entry) {
  const versions = entry?.versions ?? []
  versionAId.value = versions[0]?.id ?? ''
  versionBId.value = versions[versions.length - 1]?.id ?? ''
}

watch(() => route.params.id, id => {
  const entry = entries.find(e => e.id === id)
  title.value = entry?.title ?? ''
  markdown.value = entry?.markdown ?? ''
  status.value = id && !entry ? 'missing' : ''
  selectDefaultVersions(entry)
}, { immediate: true })

async function save() {
  if (!title.value.trim() || !markdown.value.trim()) { status.value = 'required'; return }
  try {
    const entry = saveEntry({ id: route.params.id, title: title.value, markdown: markdown.value })
    selectDefaultVersions(entry)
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
      <p role="status" data-testid="journal-save-status">{{ messages[status] }}</p>
      <section v-if="currentEntry" class="version-comparison" aria-labelledby="version-comparison-title" data-testid="journal-version-comparison">
        <div class="version-heading">
          <div>
            <h2 id="version-comparison-title">{{ tr('版本对比', 'Version comparison', 'バージョン比較') }}</h2>
            <p>{{ tr('仅比较已保存版本；当前未保存的编辑不会纳入对比。', 'Only saved versions are compared; unsaved edits are not included.', '保存済みのバージョンのみ比較します。未保存の編集は含まれません。') }}</p>
          </div>
        </div>
        <div class="version-selectors">
          <label>{{ tr('版本 A', 'Version A', 'バージョン A') }}
            <select v-model="versionAId" data-testid="journal-version-a" :disabled="savedVersions.length < 2">
              <option v-for="version in savedVersions" :key="version.id" :value="version.id">{{ tr('第', 'Version ', '第') }}{{ version.number }}{{ tr('版 · ', ' · ', '版 · ') }}{{ version.date }}</option>
            </select>
          </label>
          <label>{{ tr('版本 B', 'Version B', 'バージョン B') }}
            <select v-model="versionBId" data-testid="journal-version-b" :disabled="savedVersions.length < 2">
              <option v-for="version in savedVersions" :key="version.id" :value="version.id">{{ tr('第', 'Version ', '第') }}{{ version.number }}{{ tr('版 · ', ' · ', '版 · ') }}{{ version.date }}</option>
            </select>
          </label>
        </div>
        <p v-if="versionDiffMessage" class="version-diff-message" role="status" data-testid="journal-version-diff-message">{{ versionDiffMessage }}</p>
        <div v-else class="version-diff" data-testid="journal-version-diff">
          <section v-if="versionDiff.rewritten.length" class="diff-group diff-rewritten">
            <h3>{{ tr('改写内容', 'Rewritten text', '書き換え') }}</h3>
            <article v-for="(item, index) in versionDiff.rewritten" :key="`rewrite-${index}`" class="diff-item">
              <strong>{{ item.field === 'title' ? tr('标题', 'Title', 'タイトル') : tr('正文', 'Body', '本文') }}</strong>
              <div><span>{{ tr('A 版本', 'Version A', 'バージョン A') }}：</span><pre>{{ item.from || '（空行）' }}</pre></div>
              <div><span>{{ tr('B 版本', 'Version B', 'バージョン B') }}：</span><pre>{{ item.to || '（空行）' }}</pre></div>
            </article>
          </section>
          <section v-if="versionDiff.added.length" class="diff-group diff-added">
            <h3>{{ tr('新增内容', 'Added text', '追加された内容') }}</h3>
            <article v-for="(item, index) in versionDiff.added" :key="`added-${index}`" class="diff-item">
              <strong>{{ item.field === 'title' ? tr('标题', 'Title', 'タイトル') : tr('正文', 'Body', '本文') }}</strong>
              <pre>{{ item.text || '（空行）' }}</pre>
            </article>
          </section>
          <section v-if="versionDiff.deleted.length" class="diff-group diff-deleted">
            <h3>{{ tr('删除内容', 'Deleted text', '削除された内容') }}</h3>
            <article v-for="(item, index) in versionDiff.deleted" :key="`deleted-${index}`" class="diff-item">
              <strong>{{ item.field === 'title' ? tr('标题', 'Title', 'タイトル') : tr('正文', 'Body', '本文') }}</strong>
              <pre>{{ item.text || '（空行）' }}</pre>
            </article>
          </section>
        </div>
      </section>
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
.version-comparison { margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--c-line); }
.version-heading h2 { margin: 0; font-size: 1.2rem; }
.version-heading p, .version-diff-message { margin: .35rem 0 0; color: var(--c-muted); }
.version-selectors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin: 1rem 0; }
.version-selectors label { font-size: .9rem; }
.version-selectors select { width: 100%; padding: .65rem; border: 1px solid var(--c-primary); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; }
.version-diff { display: grid; gap: 1rem; }
.diff-group { display: grid; gap: .55rem; }
.diff-group h3 { margin: 0; font-size: 1rem; }
.diff-item { display: grid; gap: .45rem; padding: .8rem; border-radius: 12px; background: var(--c-bg-soft); }
.diff-item > div { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .55rem; align-items: start; }
.diff-item span, .diff-item strong { font-size: .82rem; }
.diff-item pre { min-width: 0; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
.diff-rewritten { --diff-color: #a67d17; }
.diff-added { --diff-color: #26784d; }
.diff-deleted { --diff-color: #a84141; }
.diff-item { border-left: 4px solid var(--diff-color, var(--c-line)); }
@media (max-width: 680px) { .editor-panels { grid-template-columns: minmax(0,1fr); } }
@media (max-width: 520px) { .version-selectors { grid-template-columns: minmax(0,1fr); } }
</style>
