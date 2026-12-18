<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { tr } from '../i18n.js'
import { entries, saveEntry, downloadMarkdown, diffVersions, countWords, readDraft, saveDraft, clearDraft } from '../journal/store.js'
import { renderMarkdown } from '../journal/markdown.js'

const route = useRoute()
const router = useRouter()
const title = ref('')
const markdown = ref('')
const markdownEditor = ref(null)
const wordGoalInput = ref('')
const status = ref('')
const draftPending = ref(null)
const draftReady = ref(false)
const draftSaved = ref(false)
const draftSaveFailed = ref(false)
const savedFields = ref({ title: '', markdown: '', wordGoalInput: '' })
const versionAId = ref('')
const versionBId = ref('')
const preview = computed(() => renderMarkdown(markdown.value))
const currentWordCount = computed(() => countWords(markdown.value))
const hasWordGoalInput = computed(() => String(wordGoalInput.value).trim() !== '')
const wordGoal = computed(() => {
  const value = String(wordGoalInput.value).trim()
  if (!/^\d+$/.test(value)) return null
  const goal = Number(value)
  return Number.isSafeInteger(goal) && goal > 0 ? goal : null
})
const wordGoalProgress = computed(() => wordGoal.value
  ? Math.min(100, Math.floor(currentWordCount.value / wordGoal.value * 100))
  : 0)
const currentEntry = computed(() => entries.find(entry => entry.id === route.params.id))
const savedVersions = computed(() => currentEntry.value?.versions ?? [])
const versionA = computed(() => savedVersions.value.find(version => version.id === versionAId.value))
const versionB = computed(() => savedVersions.value.find(version => version.id === versionBId.value))
const versionDiff = computed(() => diffVersions(versionA.value, versionB.value))
const versionDiffGroups = computed(() => [
  {
    type: 'rewritten',
    label: tr('改写内容', 'Rewritten text', '書き換え'),
    items: versionDiff.value.rewritten.map(item => ({ field: item.field, before: item.from, after: item.to })),
  },
  {
    type: 'added',
    label: tr('新增内容', 'Added text', '追加された内容'),
    items: versionDiff.value.added.map(item => ({ field: item.field, before: null, after: item.text })),
  },
  {
    type: 'deleted',
    label: tr('删除内容', 'Deleted text', '削除された内容'),
    items: versionDiff.value.deleted.map(item => ({ field: item.field, before: item.text, after: null })),
  },
].filter(group => group.items.length))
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

function returnToEditor() {
  markdownEditor.value?.focus()
  markdownEditor.value?.scrollIntoView({ block: 'center' })
}

watch(() => route.params.id, id => {
  draftReady.value = false
  draftPending.value = null
  draftSaved.value = false
  draftSaveFailed.value = false
  const entry = entries.find(e => e.id === id)
  title.value = entry?.title ?? ''
  markdown.value = entry?.markdown ?? ''
  wordGoalInput.value = entry?.wordGoal == null ? '' : String(entry.wordGoal)
  savedFields.value = { title: title.value, markdown: markdown.value, wordGoalInput: wordGoalInput.value }
  status.value = id && !entry ? 'missing' : ''
  selectDefaultVersions(entry)
  const draft = readDraft(id)
  if (draft && (draft.title !== savedFields.value.title || draft.markdown !== savedFields.value.markdown || draft.wordGoalInput !== savedFields.value.wordGoalInput)) {
    draftPending.value = draft
    draftSaved.value = true
    return
  }
  if (draft) clearDraft(id)
  draftReady.value = true
}, { immediate: true })

watch([title, markdown, wordGoalInput], () => {
  if (!draftReady.value) return
  const fields = { title: title.value, markdown: markdown.value, wordGoalInput: wordGoalInput.value }
  if (Object.keys(fields).every(key => fields[key] === savedFields.value[key])) {
    clearDraft(route.params.id)
    draftSaved.value = false
    draftSaveFailed.value = false
    return
  }
  try {
    saveDraft(route.params.id, fields)
    draftSaved.value = true
    draftSaveFailed.value = false
  } catch {
    draftSaved.value = false
    draftSaveFailed.value = true
  }
}, { flush: 'sync' })

function restoreDraft() {
  if (!draftPending.value) return
  title.value = draftPending.value.title
  markdown.value = draftPending.value.markdown
  wordGoalInput.value = draftPending.value.wordGoalInput
  draftPending.value = null
  draftSaved.value = true
  draftReady.value = true
}

function discardDraft() {
  clearDraft(route.params.id)
  draftPending.value = null
  draftSaved.value = false
  draftSaveFailed.value = false
  draftReady.value = true
}

async function save() {
  if (!title.value.trim() || !markdown.value.trim()) { status.value = 'required'; return }
  if (hasWordGoalInput.value && !wordGoal.value) { status.value = 'invalidWordGoal'; return }
  try {
    const entry = saveEntry({ id: route.params.id, title: title.value, markdown: markdown.value, wordGoal: wordGoal.value })
    selectDefaultVersions(entry)
    savedFields.value = { title: entry.title, markdown: entry.markdown, wordGoalInput: entry.wordGoal == null ? '' : String(entry.wordGoal) }
    clearDraft(route.params.id)
    draftPending.value = null
    draftSaved.value = false
    draftSaveFailed.value = false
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
  invalidWordGoal: tr('目标字数必须是正整数。', 'The word goal must be a positive whole number.', '目標文字数は正の整数にしてください。'),
  draftSaved: tr('草稿已保存在本机', 'Draft saved on this device', '下書きをこの端末に保存しました'),
  draftSaveFailed: tr('无法在本机保存草稿。', 'Could not save the draft on this device.', 'この端末に下書きを保存できませんでした。'),
  draftPrompt: tr('发现尚未正式保存的本机草稿。', 'An unsaved local draft is available.', '未保存の下書きがあります。'),
  restoreDraft: tr('恢复草稿', 'Restore draft', '下書きを復元'),
  discardDraft: tr('放弃草稿', 'Discard draft', '下書きを破棄'),
}))
</script>

<template>
  <section class="container editor">
    <div class="section-head">
      <h1>{{ tr('手帐创作室', 'Journal studio', '日記スタジオ') }}</h1>
      <p>{{ tr('边写边预览，文章只保存在此浏览器。', 'Preview while you write. Entries stay in this browser.', 'プレビューしながら書けます。記事はこのブラウザーに保存されます。') }}</p>
    </div>
    <div v-if="draftPending" class="local-draft-prompt" data-testid="journal-draft-prompt" role="group" :aria-label="messages.draftPrompt">
      <p>{{ messages.draftPrompt }}</p>
      <button class="btn-pill" data-testid="restore-journal-draft" type="button" @click="restoreDraft">{{ messages.restoreDraft }}</button>
      <button class="btn-pill ghost" data-testid="discard-journal-draft" type="button" @click="discardDraft">{{ messages.discardDraft }}</button>
    </div>
    <form class="clay-card editor-card" @submit.prevent="save">
      <label>{{ tr('标题', 'Title', 'タイトル') }}<input v-model="title" data-testid="journal-title" :disabled="Boolean(draftPending)" required maxlength="100" /></label>
      <label class="word-goal-field">{{ tr('目标字数（可选）', 'Word goal (optional)', '目標文字数（任意）') }}
        <input v-model="wordGoalInput" data-testid="journal-word-goal" :disabled="Boolean(draftPending)" type="number" min="1" step="1" inputmode="numeric" aria-describedby="journal-word-goal-hint" />
      </label>
      <p id="journal-word-goal-hint" class="word-goal-hint">{{ tr('只统计正文；留空则不设目标。', 'Only the body is counted; leave blank for no goal.', '本文のみを数えます。空欄の場合は目標を設定しません。') }}</p>
      <div class="editor-panels">
        <div class="markdown-editor">
          <label for="journal-markdown">Markdown</label>
          <textarea id="journal-markdown" ref="markdownEditor" v-model="markdown" data-testid="journal-markdown" :disabled="Boolean(draftPending)" required maxlength="100000" rows="16" placeholder="## ✦" aria-describedby="journal-word-count"></textarea>
          <span id="journal-word-count" class="word-count" data-testid="journal-word-count" aria-live="polite" aria-atomic="true">{{ tr('当前字数', 'Current word count', '現在の文字数') }}：{{ currentWordCount }}</span>
        </div>
        <section>
          <h2>{{ tr('实时预览', 'Live preview', 'ライブプレビュー') }}</h2>
          <div class="preview-word-status">
            <span>{{ tr('当前字数', 'Current word count', '現在の文字数') }}：{{ currentWordCount }}</span>
            <div v-if="wordGoal" class="word-progress" data-testid="journal-word-progress">
              <div class="word-progress-label">
                <span>{{ tr('目标进度', 'Goal progress', '目標の進捗') }}：{{ currentWordCount }} / {{ wordGoal }}</span>
                <span>{{ wordGoalProgress }}%</span>
              </div>
              <div class="word-progress-track" role="progressbar" :aria-label="tr('目标字数进度', 'Word goal progress', '目標文字数の進捗')" :aria-valuemin="0" :aria-valuemax="wordGoal" :aria-valuenow="Math.min(currentWordCount, wordGoal)">
                <span class="word-progress-fill" :style="{ width: `${wordGoalProgress}%` }"></span>
              </div>
            </div>
          </div>
          <div class="markdown-body" v-html="preview"></div>
        </section>
      </div>
      <div class="editor-actions">
        <button class="btn-pill" data-testid="save-journal" type="submit" :disabled="Boolean(draftPending)">{{ tr('保存手帐', 'Save entry', '記事を保存') }}</button>
        <button class="btn-pill ghost" type="button" :disabled="!markdown.trim()" @click="downloadMarkdown(title, markdown)">{{ tr('导出 .md', 'Export .md', '.md を出力') }}</button>
        <RouterLink v-if="route.params.id && entries.some(e => e.id === route.params.id)" :to="{ name: 'blog-detail', params: { id: route.params.id } }">{{ tr('阅读文章', 'Read entry', '記事を読む') }}</RouterLink>
        <RouterLink v-if="route.params.id" :to="{ name: 'journal-editor' }">{{ tr('新建手帐', 'New entry', '新規作成') }}</RouterLink>
      </div>
      <p v-if="draftSaved || draftSaveFailed" role="status" data-testid="journal-draft-status">{{ messages[draftSaveFailed ? 'draftSaveFailed' : 'draftSaved'] }}</p>
      <p role="status" data-testid="journal-save-status">{{ messages[status] }}</p>
      <section v-if="currentEntry" class="version-comparison" aria-labelledby="version-comparison-title" data-testid="journal-version-comparison">
        <div class="version-heading">
          <div>
            <h2 id="version-comparison-title">{{ tr('版本对比', 'Version comparison', 'バージョン比較') }}</h2>
            <p>{{ tr('并排查看 B 相对 A 的文字差异片段；当前未保存的编辑不会纳入对比。', 'View changed text side by side, from A to B; unsaved edits are not included.', 'A から B へのテキストの変更箇所を並べて表示します。未保存の編集は含まれません。') }}</p>
          </div>
          <button class="btn-pill ghost" type="button" data-testid="journal-return-editor" @click="returnToEditor">{{ tr('返回编辑器继续修改 ↑', 'Return to editing ↑', '編集に戻る ↑') }}</button>
        </div>
        <div class="version-selectors">
          <label>{{ tr('基准版本（A）', 'Base version (A)', '基準バージョン（A）') }}
            <select v-model="versionAId" data-testid="journal-version-a" :disabled="savedVersions.length < 2">
              <option v-for="version in savedVersions" :key="version.id" :value="version.id">{{ tr('第', 'Version ', '第') }}{{ version.number }}{{ tr('版 · ', ' · ', '版 · ') }}{{ version.date }}</option>
            </select>
          </label>
          <label>{{ tr('对比版本（B）', 'Compared version (B)', '比較バージョン（B）') }}
            <select v-model="versionBId" data-testid="journal-version-b" :disabled="savedVersions.length < 2">
              <option v-for="version in savedVersions" :key="version.id" :value="version.id">{{ tr('第', 'Version ', '第') }}{{ version.number }}{{ tr('版 · ', ' · ', '版 · ') }}{{ version.date }}</option>
            </select>
          </label>
        </div>
        <p v-if="versionDiffMessage" class="version-diff-message" role="status" data-testid="journal-version-diff-message">{{ versionDiffMessage }}</p>
        <div v-else class="version-diff" data-testid="journal-version-diff">
          <section v-for="group in versionDiffGroups" :key="group.type" class="diff-group" :class="`diff-${group.type}`">
            <h3>{{ group.label }}</h3>
            <article v-for="(item, index) in group.items" :key="index" class="diff-item">
              <strong>{{ item.field === 'title' ? tr('标题', 'Title', 'タイトル') : tr('正文', 'Body', '本文') }}</strong>
              <div class="diff-columns">
                <div class="diff-pane" :class="item.before === null ? 'diff-empty' : 'diff-before'" data-testid="journal-diff-before">
                  <span>{{ tr('A · 第', 'A · Version ', 'A · 第') }}{{ versionA.number }}{{ tr('版', '', '版') }}{{ item.before === null ? '' : tr(' · − 原文', ' · − Before', ' · − 変更前') }}</span>
                  <p v-if="item.before === null">{{ tr('无对应内容', 'No corresponding text', '対応する内容なし') }}</p>
                  <pre v-else><del>{{ item.before || tr('（空行）', '(Blank line)', '（空行）') }}</del></pre>
                </div>
                <div class="diff-pane" :class="item.after === null ? 'diff-empty' : 'diff-after'" data-testid="journal-diff-after">
                  <span>{{ tr('B · 第', 'B · Version ', 'B · 第') }}{{ versionB.number }}{{ tr('版', '', '版') }}{{ item.after === null ? '' : tr(' · + 新文', ' · + After', ' · + 変更後') }}</span>
                  <p v-if="item.after === null">{{ tr('无对应内容', 'No corresponding text', '対応する内容なし') }}</p>
                  <pre v-else><ins>{{ item.after || tr('（空行）', '(Blank line)', '（空行）') }}</ins></pre>
                </div>
              </div>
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
.local-draft-prompt { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; margin-bottom: 1rem; padding: 1rem; border-radius: 12px; background: var(--c-bg-soft); }
.local-draft-prompt p { flex: 1 1 100%; margin: 0; font-weight: 700; }
.editor label { display: grid; gap: .4rem; font-weight: 800; min-width: 0; }
.editor input, .editor textarea { width: 100%; padding: .65rem; border: 1px solid var(--c-primary); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; }
.word-goal-field { max-width: 24rem; margin-top: 1rem; }
.word-goal-hint { margin: .4rem 0 0; color: var(--c-muted); font-size: .9rem; }
.markdown-editor { display: grid; gap: .4rem; min-width: 0; }
.editor textarea { resize: vertical; font-family: monospace; font-weight: 400; }
.word-count { color: var(--c-muted); font-size: .9rem; font-weight: 600; }
.editor-panels { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 1rem; margin: 1rem 0; }
.editor-panels h2 { font-size: 1rem; margin-bottom: .5rem; }
.preview-word-status { display: grid; gap: .6rem; margin-bottom: .75rem; color: var(--c-muted); font-size: .9rem; }
.word-progress { display: grid; gap: .35rem; }
.word-progress-label { display: flex; justify-content: space-between; gap: .75rem; }
.word-progress-track { height: .55rem; overflow: hidden; border-radius: 999px; background: var(--c-bg-soft); }
.word-progress-fill { display: block; height: 100%; border-radius: inherit; background: var(--c-primary); transition: width .2s ease; }
.markdown-body { background: var(--c-bg-soft); border-radius: 12px; padding: 1rem; min-height: 8rem; }
.editor-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
.version-comparison { margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--c-line); }
.version-heading { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: .75rem; }
.version-heading > div { flex: 1 1 20rem; }
.version-heading h2 { margin: 0; font-size: 1.2rem; }
.version-heading p, .version-diff-message { margin: .35rem 0 0; color: var(--c-muted); }
.version-selectors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin: 1rem 0; }
.version-selectors label { font-size: .9rem; }
.version-selectors select { width: 100%; padding: .65rem; border: 1px solid var(--c-primary); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; }
.version-diff { display: grid; gap: 1rem; }
.diff-group { display: grid; gap: .55rem; }
.diff-group h3 { margin: 0; font-size: 1rem; }
.diff-item { display: grid; gap: .45rem; padding: .8rem; border-radius: 12px; background: var(--c-bg-soft); }
.diff-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
.diff-pane { min-width: 0; padding: .75rem; border-radius: 8px; border: 1px solid var(--c-line); }
.diff-before { background: color-mix(in srgb, #a84141 12%, var(--c-bg)); border-color: #a84141; }
.diff-after { background: color-mix(in srgb, #26784d 12%, var(--c-bg)); border-color: #26784d; }
.diff-pane > span { display: block; margin-bottom: .5rem; font-weight: 800; }
.diff-pane p { margin: 0; }
.diff-empty { color: var(--c-muted); }
.diff-item span, .diff-item strong { font-size: .82rem; }
.diff-item pre { min-width: 0; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
.diff-item del, .diff-item ins { text-decoration: none; }
.diff-rewritten { --diff-color: #a67d17; }
.diff-added { --diff-color: #26784d; }
.diff-deleted { --diff-color: #a84141; }
.diff-item { border-left: 4px solid var(--diff-color, var(--c-line)); }
@media (max-width: 680px) { .editor-panels, .diff-columns { grid-template-columns: minmax(0,1fr); } }
@media (max-width: 520px) { .version-selectors { grid-template-columns: minmax(0,1fr); } }
</style>
