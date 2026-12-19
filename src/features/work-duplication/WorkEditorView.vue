<script setup>
import { ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import WorkArt from '../../components/WorkArt.vue'
import { locale, tr } from '../../i18n.js'
import { getWorkCopy, updateWorkCopy } from './api.js'

const route = useRoute()
const copy = ref(null)
const title = ref('')
const description = ref('')
const palette = ref([])
const saved = ref(false)
const error = ref('')

watch(() => route.params.id, (id) => {
  copy.value = getWorkCopy(id)
  const language = { 'en-US': ['en', 'enDesc'], 'ja-JP': ['jp', 'jpDesc'] }[locale.value] || ['title', 'desc']
  title.value = copy.value?.[language[0]] || ''
  description.value = copy.value?.[language[1]] || ''
  palette.value = [...(copy.value?.palette || [])]
  saved.value = false
  error.value = ''
}, { immediate: true })

function save() {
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
  try {
    const updated = updateWorkCopy(copy.value.id, {
      title: title.value,
      en: title.value,
      jp: title.value,
      desc: description.value,
      enDesc: description.value,
      jpDesc: description.value,
      palette: palette.value,
    })
    if (!updated) throw new Error('Artwork copy not found.')
    copy.value = updated
    saved.value = true
  } catch {
    error.value = tr('保存失败，副本可能已不存在或本地存储不可用。请重试。', 'Could not save. The copy may be missing or local storage unavailable. Please try again.', '保存できませんでした。コピーが見つからないか、ローカルストレージを利用できません。もう一度お試しください。')
  }
}
</script>

<template>
  <div class="work-copy-editor container" data-testid="work-copy-editor">
    <header class="section-head">
      <span class="jp">アレンジ</span>
      <h1>{{ tr('编辑作品副本', 'Edit artwork copy', '作品コピーを編集') }}</h1>
      <p class="lead">{{ tr('为喜欢的作品换一种心情，原作会保持不变。', 'Make it your own. The original artwork stays unchanged.', '好きな作品をアレンジしましょう。元の作品は変更されません。') }}</p>
    </header>

    <div v-if="copy" class="editor-layout">
      <section class="preview-panel" :aria-label="tr('作品预览', 'Artwork preview', '作品プレビュー')">
        <div class="art-preview"><WorkArt :work-id="copy.sceneId" :palette="palette" /></div>
        <p>{{ tr('颜色按画面中的位置一一对应。', 'Each color matches its original place in the artwork.', '各色は元の作品の色の位置に対応します。') }}</p>
      </section>

      <form class="editor-form" @submit.prevent="save">
        <label for="work-copy-title">{{ tr('作品标题', 'Artwork title', '作品タイトル') }}</label>
        <input id="work-copy-title" v-model="title" data-testid="work-copy-title" required @input="saved = false" />

        <label for="work-copy-description">{{ tr('作品描述', 'Description', '作品の説明') }}</label>
        <textarea id="work-copy-description" v-model="description" data-testid="work-copy-description" rows="4" @input="saved = false"></textarea>

        <fieldset>
          <legend>{{ tr('作品颜色', 'Artwork colors', '作品の色') }}</legend>
          <div class="palette-inputs">
            <label v-for="(color, index) in palette" :key="index" class="color-input">
              <span class="color-swatch" :style="{ backgroundColor: color }" aria-hidden="true"></span>
              <span>{{ tr('颜色', 'Color', '色') }} {{ index + 1 }}</span>
              <input v-model="palette[index]" :data-testid="`work-copy-color-${index}`" :aria-label="`${tr('颜色', 'Color', '色')} ${index + 1}`" pattern="#[0-9a-fA-F]{6}" spellcheck="false" required @input="saved = false" />
            </label>
          </div>
        </fieldset>

        <p v-if="saved" role="status" class="save-status">{{ tr('副本已保存。', 'Copy saved.', 'コピーを保存しました。') }}</p>
        <p v-if="error" role="alert" class="save-error">{{ error }}</p>
        <div class="editor-actions">
          <button type="submit" class="btn-pill" data-testid="work-copy-save">{{ tr('保存副本', 'Save copy', 'コピーを保存') }}</button>
          <RouterLink to="/works" class="btn-pill ghost" data-testid="work-copy-close">{{ tr('返回作品集', 'Back to works', '作品集に戻る') }}</RouterLink>
        </div>
      </form>
    </div>
    <div v-else class="missing-copy">
      <p>{{ tr('没有找到这份作品副本，请返回作品集重新选择。', 'This artwork copy was not found. Please choose another from the gallery.', 'この作品コピーは見つかりませんでした。作品集から選び直してください。') }}</p>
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
.missing-copy { display: grid; justify-items: start; gap: 18px; margin-top: 32px; }
@media (max-width: 720px) { .editor-layout { grid-template-columns: 1fr; gap: 20px; } .preview-panel, .editor-form { padding: 18px; } }
</style>
