<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import WorkArt from '../../components/WorkArt.vue'
import { locale, tr } from '../../i18n.js'
import { getEditableWork, updateEditableWork } from './api.js'
import { loadWorkDraft, removeWorkDraft, saveWorkDraft } from './draftStore.js'

const route = useRoute()
const work = ref(null)
const title = ref('')
const description = ref('')
const palette = ref([])
const titleInput = ref(null)
const saved = ref(false)
const error = ref('')
const draftError = ref('')
const draftStored = ref(false)
const draftReadFailed = ref(false)
const pendingDraft = ref(null)
const formalFields = ref({ title: '', description: '', palette: [] })
const isCopy = computed(() => Boolean(work.value?.sourceId))
const editingDisabled = computed(() => Boolean(pendingDraft.value) || draftReadFailed.value)
const draftTime = computed(() => pendingDraft.value
  ? new Date(pendingDraft.value.updatedAt).toLocaleString(locale.value)
  : '')
let applyingFields = false

function fieldsFromWork(artwork) {
  const language = { 'en-US': ['en', 'enDesc'], 'ja-JP': ['jp', 'jpDesc'] }[locale.value] || ['title', 'desc']
  return {
    title: artwork?.[language[0]] || '',
    description: artwork?.[language[1]] || '',
    palette: [...(artwork?.palette || [])],
  }
}

function sameFields(first, second) {
  return first.title === second.title && first.description === second.description
    && first.palette.length === second.palette.length
    && first.palette.every((color, index) => color === second.palette[index])
}

function applyFields(fields) {
  applyingFields = true
  title.value = fields.title
  description.value = fields.description
  palette.value = [...fields.palette]
  applyingFields = false
}

function loadEditor(id) {
  work.value = null
  saved.value = false
  error.value = ''
  draftError.value = ''
  draftStored.value = false
  draftReadFailed.value = false
  pendingDraft.value = null
  formalFields.value = fieldsFromWork(null)
  applyFields(formalFields.value)
  try {
    work.value = getEditableWork(id)
  } catch {
    error.value = tr('无法读取作品，本机存储可能不可用。请重试。', 'Could not load the artwork. Local storage may be unavailable. Please try again.', '作品を読み込めません。ローカルストレージを確認して、もう一度お試しください。')
    return
  }
  if (!work.value) return
  formalFields.value = fieldsFromWork(work.value)
  applyFields(formalFields.value)
  let draft
  try {
    draft = loadWorkDraft(work.value.id)
  } catch {
    draftReadFailed.value = true
    draftError.value = tr('无法读取这件作品的本机草稿。为避免覆盖已有草稿，已暂停编辑，请重试读取。', 'Could not read this artwork’s local draft. Editing is paused to protect any existing draft. Please retry.', '下書きを読み込めません。保存済みの下書きを保護するため、編集を一時停止しています。再試行してください。')
    return
  }
  if (!draft) return
  if (!sameFields(draft, formalFields.value)) {
    pendingDraft.value = draft
    return
  }
  try {
    removeWorkDraft(work.value.id)
  } catch {
    draftError.value = tr('本机草稿与已保存作品相同，但草稿清理失败。已保存的作品不受影响，再次保存可重试清理。', 'The local draft matches the saved artwork, but could not be removed. The saved artwork is safe. Save again to retry cleanup.', '下書きは保存済みの作品と同じですが、削除できませんでした。作品は保存されています。再保存して削除を再試行できます。')
  }
}

watch(() => route.params.id, loadEditor, { immediate: true, flush: 'sync' })

watch([title, description, palette], () => {
  if (applyingFields || !work.value || editingDisabled.value) return
  saved.value = false
  error.value = ''
  draftStored.value = false
  const fields = { title: title.value, description: description.value, palette: [...palette.value] }
  if (sameFields(fields, formalFields.value)) {
    try {
      removeWorkDraft(work.value.id)
      draftError.value = ''
    } catch {
      draftError.value = tr('内容已回到已保存状态，但本机草稿清理失败。再次保存可重试清理。', 'Your edits match the saved artwork, but the local draft could not be removed. Save again to retry cleanup.', '編集内容は保存済みの作品と同じですが、下書きを削除できませんでした。再保存して削除を再試行できます。')
    }
    return
  }
  try {
    saveWorkDraft(work.value.id, fields)
    draftStored.value = true
    draftError.value = ''
  } catch {
    draftError.value = tr('最新修改未能保存为本机草稿，刷新或关闭页面后可能无法恢复。请先手动保存作品，或复制内容备份。', 'The latest edits could not be saved as a local draft and may be lost on refresh or close. Save the artwork or copy your edits to keep them.', '最新の編集を下書きに保存できませんでした。再読み込みや終了で失われる可能性があります。作品を保存するか、内容をコピーしてください。')
  }
}, { deep: true, flush: 'sync' })

function restoreDraft() {
  if (!pendingDraft.value) return
  applyFields(pendingDraft.value)
  pendingDraft.value = null
  draftStored.value = true
  draftError.value = ''
  nextTick(() => titleInput.value?.focus())
}

function discardDraft() {
  if (!pendingDraft.value || !work.value) return
  try {
    removeWorkDraft(work.value.id)
    applyFields(formalFields.value)
    pendingDraft.value = null
    draftStored.value = false
    draftError.value = ''
    nextTick(() => titleInput.value?.focus())
  } catch {
    draftError.value = tr('无法放弃草稿：本机草稿尚未删除，请重试。已保存的作品不受影响。', 'Could not discard the local draft. Please retry. The saved artwork is unchanged.', '下書きを削除できませんでした。もう一度お試しください。保存済みの作品は変更されていません。')
  }
}

function save() {
  if (!work.value || editingDisabled.value) return
  saved.value = false
  error.value = ''
  if (!title.value.trim()) {
    error.value = tr('请填写作品标题。', 'Please enter an artwork title.', '作品のタイトルを入力してください。')
    return
  }
  if (palette.value.some((color) => !/^#[\da-f]{6}$/i.test(color))) {
    error.value = tr('请为每个颜色填写完整的六位十六进制色值。', 'Enter a six-digit hex value for every color.', '各色に6桁の16進数カラーコードを入力してください。')
    return
  }
  let updated
  try {
    updated = updateEditableWork(work.value.id, {
      title: title.value,
      en: title.value,
      jp: title.value,
      desc: description.value,
      enDesc: description.value,
      jpDesc: description.value,
      palette: palette.value,
    })
    if (!updated) throw new Error('Artwork not found.')
  } catch {
    error.value = tr('保存失败，作品可能已不存在或本地存储不可用。草稿不会因此清除，请重试。', 'Could not save. The artwork may be missing or local storage unavailable. Your draft has not been cleared. Please try again.', '作品が見つからないか、ローカルストレージを利用できません。下書きは削除されていません。もう一度お試しください。')
    return
  }
  work.value = updated
  formalFields.value = fieldsFromWork(updated)
  applyFields(formalFields.value)
  saved.value = true
  draftStored.value = false
  try {
    removeWorkDraft(work.value.id)
    draftError.value = ''
  } catch {
    draftError.value = tr('作品已正式保存，但本机草稿清理失败。再次保存可重试清理；已保存的内容不会丢失。', 'The artwork was saved, but its local draft could not be removed. Save again to retry cleanup; your saved artwork is safe.', '作品は保存されましたが、下書きを削除できませんでした。再保存して削除を再試行できます。保存済みの内容は保護されています。')
  }
}
</script>

<template>
  <div class="work-copy-editor container" data-testid="work-copy-editor">
    <header class="section-head">
      <span class="jp">アレンジ</span>
      <h1>{{ isCopy ? tr('编辑作品副本', 'Edit artwork copy', '作品コピーを編集') : tr('编辑作品', 'Edit artwork', '作品を編集') }}</h1>
      <p v-if="isCopy" class="lead">{{ tr('为喜欢的作品换一种心情，原作会保持不变。', 'Make it your own. The original artwork stays unchanged.', '好きな作品をアレンジしましょう。元の作品は変更されません。') }}</p>
      <p class="lead">{{ tr('未保存的编辑仅作为草稿保存在当前浏览器。点击保存才会更新作品，不会自动同步到其他设备。', 'Unsaved edits stay as drafts in this browser. Save to update the artwork. Drafts do not sync to other devices.', '未保存の編集はこのブラウザーの下書きに残ります。保存すると作品を更新します。他の端末には同期されません。') }}</p>
    </header>

    <div v-if="work" class="editor-layout">
      <section class="preview-panel" :aria-label="tr('作品预览', 'Artwork preview', '作品プレビュー')">
        <div class="art-preview"><WorkArt :work-id="work.sceneId" :palette="palette" /></div>
        <p>{{ tr('颜色按画面中的位置一一对应。', 'Each color matches its original place in the artwork.', '各色は元の作品の色の位置に対応します。') }}</p>
      </section>

      <form class="editor-form" @submit.prevent="save">
        <section v-if="pendingDraft" class="draft-recovery" data-testid="work-draft-recovery" role="group" aria-labelledby="work-draft-heading">
          <h2 id="work-draft-heading">{{ tr('发现未保存的作品草稿', 'Unsaved artwork draft found', '未保存の作品の下書きがあります') }}</h2>
          <p>{{ tr('作品', 'Artwork', '作品') }}：{{ formalFields.title }}</p>
          <p>{{ tr('草稿时间', 'Draft updated', '下書きの更新日時') }}：<time :datetime="pendingDraft.updatedAt">{{ draftTime }}</time></p>
          <p>{{ tr('恢复只会填入编辑器，不会覆盖已保存作品；放弃只会删除这件作品的草稿。', 'Restore fills the editor without changing the saved artwork. Discard removes only this artwork’s draft.', '復元はエディターの内容だけを変更します。破棄はこの作品の下書きだけを削除します。') }}</p>
          <div class="editor-actions">
            <button type="button" class="btn-pill" data-testid="work-draft-restore" @click="restoreDraft">{{ tr('恢复草稿', 'Restore draft', '下書きを復元') }}</button>
            <button type="button" class="btn-pill ghost" data-testid="work-draft-discard" @click="discardDraft">{{ tr('放弃草稿', 'Discard draft', '下書きを破棄') }}</button>
          </div>
        </section>
        <p v-if="draftError" role="alert" class="save-error" data-testid="work-draft-error">{{ draftError }}</p>
        <button v-if="draftReadFailed" type="button" class="btn-pill ghost" data-testid="work-draft-retry" @click="loadEditor(route.params.id)">{{ tr('重试读取草稿', 'Retry loading draft', '下書きの読み込みを再試行') }}</button>

        <label for="work-copy-title">{{ tr('作品标题', 'Artwork title', '作品タイトル') }}</label>
        <input id="work-copy-title" ref="titleInput" v-model="title" data-testid="work-copy-title" :disabled="editingDisabled" required />

        <label for="work-copy-description">{{ tr('作品描述', 'Description', '作品の説明') }}</label>
        <textarea id="work-copy-description" v-model="description" data-testid="work-copy-description" :disabled="editingDisabled" rows="4"></textarea>

        <fieldset :disabled="editingDisabled">
          <legend>{{ tr('作品颜色', 'Artwork colors', '作品の色') }}</legend>
          <div class="palette-inputs">
            <label v-for="(color, index) in palette" :key="index" class="color-input">
              <span class="color-swatch" :style="{ backgroundColor: color }" aria-hidden="true"></span>
              <span>{{ tr('颜色', 'Color', '色') }} {{ index + 1 }}</span>
              <input v-model="palette[index]" :data-testid="`work-copy-color-${index}`" :aria-label="`${tr('颜色', 'Color', '色')} ${index + 1}`" pattern="#[0-9a-fA-F]{6}" spellcheck="false" required />
            </label>
          </div>
        </fieldset>

        <p v-if="draftStored && !saved" role="status" class="save-status" data-testid="work-draft-status">{{ tr('草稿已保存在本机，尚未正式保存。', 'Draft saved on this device. The artwork has not been saved yet.', '下書きをこの端末に保存しました。作品はまだ保存していません。') }}</p>
        <p v-if="saved" role="status" class="save-status">{{ isCopy ? tr('副本已保存。', 'Copy saved.', 'コピーを保存しました。') : tr('作品已保存。', 'Artwork saved.', '作品を保存しました。') }}</p>
        <p v-if="error" role="alert" class="save-error">{{ error }}</p>
        <div class="editor-actions">
          <button type="submit" class="btn-pill" data-testid="work-copy-save" :disabled="editingDisabled">{{ isCopy ? tr('保存副本', 'Save copy', 'コピーを保存') : tr('保存作品', 'Save artwork', '作品を保存') }}</button>
          <RouterLink to="/works" class="btn-pill ghost" data-testid="work-copy-close">{{ tr('返回作品集', 'Back to works', '作品集に戻る') }}</RouterLink>
        </div>
      </form>
    </div>
    <div v-else class="missing-copy">
      <p v-if="error" role="alert" class="save-error">{{ error }}</p>
      <p v-else>{{ tr('没有找到这件作品，请返回作品集重新选择。', 'This artwork was not found. Please choose another from the gallery.', 'この作品は見つかりませんでした。作品集から選び直してください。') }}</p>
      <button v-if="error" type="button" class="btn-pill ghost" @click="loadEditor(route.params.id)">{{ tr('重试读取作品', 'Retry loading artwork', '作品の読み込みを再試行') }}</button>
      <RouterLink to="/works" class="btn-pill" data-testid="work-copy-close">{{ tr('返回作品集', 'Back to works', '作品集に戻る') }}</RouterLink>
    </div>
  </div>
</template>

<style scoped>
.work-copy-editor { padding-top: 48px; padding-bottom: 72px; }
.lead { margin-top: 14px; color: var(--c-muted); }
.editor-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; gap: 32px; margin-top: 32px; }
.preview-panel, .editor-form, .missing-copy { padding: 24px; border: 1px solid var(--c-line); border-radius: var(--radius-card); background: var(--c-card); box-shadow: var(--shadow-flat); }
.art-preview { overflow: hidden; aspect-ratio: 5 / 4; border-radius: 16px; }
.preview-panel p { margin-top: 16px; color: var(--c-muted); font-size: .9rem; }
.editor-form { display: grid; gap: 12px; }
.editor-form > *, .draft-recovery > * { min-width: 0; overflow-wrap: anywhere; }
.editor-form > label, legend { font-weight: 700; }
.editor-form input, .editor-form textarea { width: 100%; min-width: 0; padding: 10px 12px; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-bg-soft); color: var(--c-text); font: inherit; }
.editor-form textarea { resize: vertical; }
fieldset { min-width: 0; padding: 0; border: 0; }
legend { margin-bottom: 12px; }
.palette-inputs { display: grid; gap: 10px; }
.color-input { display: grid; grid-template-columns: 32px 1fr minmax(0, 120px); align-items: center; gap: 12px; }
.color-swatch { width: 32px; height: 32px; border: 1px solid var(--c-line); border-radius: 50%; }
.editor-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px; }
.save-status { color: var(--c-primary-deep); }
.save-error { color: #a23838; }
.draft-recovery { display: grid; gap: 10px; padding: 16px; border: 1px solid var(--c-primary-deep); border-radius: 12px; background: var(--c-bg-soft); }
.draft-recovery h2 { font-size: 1.1rem; }
.editor-form input:disabled, .editor-form textarea:disabled { opacity: .7; cursor: not-allowed; }
.editor-form button:disabled { opacity: .6; cursor: not-allowed; }
.missing-copy { display: grid; justify-items: start; gap: 18px; margin-top: 32px; }
@media (max-width: 720px) { .editor-layout { grid-template-columns: 1fr; gap: 20px; } .preview-panel, .editor-form { padding: 18px; } }
</style>
