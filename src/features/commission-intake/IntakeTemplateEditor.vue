<script setup>
import { ref, watch } from 'vue'
import { getQuestionTemplate, saveQuestionTemplate } from './store.js'

const props = defineProps({
  artworkType: { type: String, default: '' },
})

const questions = ref([])
const message = ref('')
const messageIsError = ref(false)
let nextQuestionId = 0

watch(() => props.artworkType, (artworkType) => {
  questions.value = getQuestionTemplate(artworkType)
  message.value = ''
  messageIsError.value = false
}, { immediate: true })

function makeQuestionId() {
  return `question-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${++nextQuestionId}`}`
}

function markEdited() {
  message.value = ''
  messageIsError.value = false
}

function addQuestion() {
  if (questions.value.length >= 30) {
    message.value = '每种委托类型最多可设置 30 个问题。'
    messageIsError.value = true
    return
  }
  questions.value.push({ id: makeQuestionId(), label: '', type: 'textarea', required: false })
  markEdited()
}

function removeQuestion(index) {
  questions.value.splice(index, 1)
  markEdited()
}

function save() {
  const type = props.artworkType.trim()
  if (!type) {
    message.value = '请先选择委托类型。'
    messageIsError.value = true
    return
  }
  if (!questions.value.length) {
    message.value = '至少保留一个问题。'
    messageIsError.value = true
    return
  }
  if (questions.value.some(question => !question.label.trim())) {
    message.value = '请填写每个问题的内容。'
    messageIsError.value = true
    return
  }

  const saved = saveQuestionTemplate(type, questions.value.map(question => ({
    ...question,
    label: question.label.trim(),
  })))
  message.value = saved ? '需求问题已保存。' : '保存失败，请检查问题设置后重试。'
  messageIsError.value = !saved
}
</script>

<template>
  <section class="intake-template-editor" data-testid="intake-template-editor" aria-labelledby="intake-template-title">
    <header class="intake-template-heading">
      <div>
        <h3 id="intake-template-title">需求问题设置</h3>
        <p>为「{{ artworkType || '当前委托类型' }}」设置客户提交委托后需要补充的信息。</p>
      </div>
      <span class="intake-template-count">{{ questions.length }}/30</span>
    </header>

    <div v-if="questions.length" class="intake-template-list">
      <fieldset
        v-for="(question, index) in questions"
        :key="question.id"
        class="intake-template-question"
        :data-testid="`intake-template-question-${index}`"
      >
        <legend>问题 {{ index + 1 }}</legend>
        <label class="intake-template-label">
          问题内容
          <input
            v-model="question.label"
            type="text"
            :data-testid="`intake-question-label-${index}`"
            maxlength="200"
            required
            :aria-label="`问题 ${index + 1} 内容`"
            placeholder="例如：希望画面使用哪些颜色？"
            @input="markEdited"
          />
        </label>
        <div class="intake-template-options">
          <label class="intake-template-label">
            回答方式
            <select v-model="question.type" :aria-label="`问题 ${index + 1} 回答方式`" @change="markEdited">
              <option value="text">单行文字</option>
              <option value="textarea">长文本</option>
            </select>
          </label>
          <label class="intake-template-required">
            <input v-model="question.required" type="checkbox" @change="markEdited" />
            必填
          </label>
          <button class="intake-template-remove" type="button" :aria-label="`删除问题 ${index + 1}`" @click="removeQuestion(index)">
            删除
          </button>
        </div>
      </fieldset>
    </div>

    <p v-else class="intake-template-empty">暂时没有问题。保存前请至少添加一个问题。</p>

    <div class="intake-template-actions">
      <button
        class="intake-template-secondary"
        data-testid="intake-template-add"
        type="button"
        :disabled="questions.length >= 30"
        @click="addQuestion"
      >
        添加问题
      </button>
      <button class="intake-template-primary" data-testid="intake-template-save" type="button" @click="save">
        保存需求问题
      </button>
    </div>
    <p v-if="message" class="intake-template-message" :class="{ error: messageIsError }" :role="messageIsError ? 'alert' : 'status'">
      {{ message }}
    </p>
  </section>
</template>

<style scoped>
.intake-template-editor {
  display: grid;
  gap: 1rem;
  padding: 1rem;
  border: 1px solid var(--line, #e5d9d0);
  border-radius: 1rem;
  background: var(--surface, #fffaf6);
}

.intake-template-heading,
.intake-template-options,
.intake-template-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.intake-template-heading h3,
.intake-template-heading p,
.intake-template-question legend,
.intake-template-empty,
.intake-template-message {
  margin: 0;
}

.intake-template-heading h3,
.intake-template-question legend {
  color: var(--ink, #3b302c);
  font-weight: 700;
}

.intake-template-heading p,
.intake-template-empty,
.intake-template-count,
.intake-template-message {
  color: var(--muted, #766861);
  font-size: 0.9rem;
}

.intake-template-list {
  display: grid;
  gap: 0.75rem;
}

.intake-template-question {
  display: grid;
  min-width: 0;
  gap: 0.75rem;
  margin: 0;
  padding: 0.85rem;
  border: 1px solid var(--line, #e5d9d0);
  border-radius: 0.75rem;
}

.intake-template-label {
  display: grid;
  gap: 0.35rem;
  color: var(--ink, #3b302c);
  font-size: 0.9rem;
}

.intake-template-label input,
.intake-template-label select {
  width: 100%;
  min-height: 2.5rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--line, #d7c8bf);
  border-radius: 0.55rem;
  background: var(--surface, #fff);
  color: inherit;
  font: inherit;
}

.intake-template-options {
  justify-content: flex-start;
  flex-wrap: wrap;
}

.intake-template-options > .intake-template-label {
  min-width: 10rem;
}

.intake-template-required {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  align-self: end;
  min-height: 2.5rem;
  color: var(--ink, #3b302c);
}

.intake-template-remove,
.intake-template-secondary,
.intake-template-primary {
  min-height: 2.5rem;
  padding: 0.55rem 0.85rem;
  border: 1px solid var(--line, #d7c8bf);
  border-radius: 999px;
  background: transparent;
  color: var(--ink, #3b302c);
  font: inherit;
  cursor: pointer;
}

.intake-template-remove {
  align-self: end;
  color: var(--muted, #766861);
}

.intake-template-actions {
  justify-content: flex-end;
  flex-wrap: wrap;
}

.intake-template-primary {
  border-color: var(--accent, #8d4e61);
  background: var(--accent, #8d4e61);
  color: white;
}

.intake-template-secondary:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.intake-template-message.error {
  color: #a52f3e;
}

@media (max-width: 34rem) {
  .intake-template-actions > button {
    flex: 1;
  }
}
</style>
