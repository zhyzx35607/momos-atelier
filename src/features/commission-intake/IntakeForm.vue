<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getIntake, submitIntake } from './api.js'

const route = useRoute()
const intake = ref(null)
const answers = ref({})
const loading = ref(true)
const submitting = ref(false)
const message = ref('')
let loadRequestId = 0
let submissionId = 0

const questions = computed(() => intake.value?.questions || [])
const title = computed(() => intake.value?.artworkType ? `${intake.value.artworkType}委托需求` : '请补充委托需求')
const isSubmitted = computed(() => Boolean(
  intake.value?.submittedAt || intake.value?.status === 'submitted' || intake.value?.submitted,
))

watch(() => route.params.token, async (token) => {
  const requestId = ++loadRequestId
  submissionId += 1
  submitting.value = false
  loading.value = true
  intake.value = null
  answers.value = {}
  message.value = ''
  try {
    const result = await getIntake(String(token || ''))
    if (requestId !== loadRequestId) return
    if (!result) {
      message.value = '找不到这份需求收集页面，请检查链接或联系画师。'
    } else {
      intake.value = result
      answers.value = { ...(result.answers || {}) }
    }
  } catch {
    if (requestId !== loadRequestId) return
    message.value = '暂时无法打开需求收集页面，请稍后刷新重试。'
  } finally {
    if (requestId === loadRequestId) loading.value = false
  }
}, { immediate: true })

async function submit() {
  if (submitting.value || isSubmitted.value) return
  message.value = ''

  const missing = questions.value.find(question => question.required && !String(answers.value[question.id] || '').trim())
  if (missing) {
    message.value = `请填写必填问题：${missing.label}`
    document.querySelector(`[data-testid="intake-question-${CSS.escape(missing.id)}"]`)?.focus()
    return
  }

  const requestId = ++submissionId
  const token = String(route.params.token || '')
  submitting.value = true
  try {
    const result = await submitIntake(token, answers.value)
    if (requestId !== submissionId) return
    if (!result) {
      message.value = '提交没有成功，请刷新页面后重试。'
      return
    }
    if (typeof result === 'object') intake.value = {
      ...intake.value,
      ...result,
      answers: { ...answers.value },
    }
    else intake.value = { ...intake.value, answers: { ...answers.value }, submitted: true, submittedAt: new Date().toISOString() }
    answers.value = { ...(intake.value.answers || answers.value) }
  } catch (error) {
    if (requestId !== submissionId) return
    message.value = error?.message || '提交失败，请稍后重试。'
  } finally {
    if (requestId === submissionId) submitting.value = false
  }
}
</script>

<template>
  <main class="intake-page container" data-testid="commission-intake-form">
    <header class="intake-intro">
      <span class="intake-kicker">委托需求收集</span>
      <h1>{{ title }}</h1>
      <p v-if="intake?.clientName">你好，{{ intake.clientName }}。请回答下面的问题，帮助画师了解你的想法。</p>
      <p v-else>请回答下面的问题，帮助画师了解你的想法。</p>
    </header>

    <p v-if="loading" class="intake-card" role="status">正在打开需求收集页面…</p>

    <section v-else-if="intake && isSubmitted" class="intake-card" role="status" data-testid="intake-submitted">
      <span class="intake-kicker">已收到回复</span>
      <h2>感谢你补充委托需求</h2>
      <p class="muted-copy">你的回答已提交给画师。</p>
      <dl v-if="questions.length" class="answer-list">
        <div v-for="question in questions" :key="question.id">
          <dt>{{ question.label }}</dt>
          <dd>{{ intake.answers?.[question.id] || '未填写' }}</dd>
        </div>
      </dl>
    </section>

    <section v-else-if="intake" class="intake-card">
      <form @submit.prevent="submit">
        <label v-for="question in questions" :key="question.id" class="question-field">
          <span>{{ question.label }}<b v-if="question.required" aria-hidden="true"> *</b></span>
          <textarea
            v-if="question.type !== 'text'"
            :id="`intake-question-${question.id}`"
            v-model="answers[question.id]"
            :data-testid="`intake-answer-${question.id}`"
            :required="question.required"
            maxlength="4000"
            rows="4"
          ></textarea>
          <input
            v-else
            :id="`intake-question-${question.id}`"
            v-model="answers[question.id]"
            :data-testid="`intake-answer-${question.id}`"
            :required="question.required"
            maxlength="1000"
            type="text"
          />
        </label>
        <p v-if="message" class="intake-message" role="alert">{{ message }}</p>
        <button class="submit-button" type="submit" data-testid="intake-submit" :disabled="submitting">
          {{ submitting ? '正在提交…' : '提交回答' }}
        </button>
      </form>
    </section>

    <section v-else class="intake-card unavailable" role="status">
      <span class="intake-kicker">页面不可用</span>
      <h2>找不到这份需求收集页面</h2>
      <p>{{ message || '请检查链接或联系画师。' }}</p>
    </section>
  </main>
</template>

<style scoped>
.intake-page { display: grid; gap: 1rem; max-width: 760px; padding: clamp(2rem, 5vw, 4rem) 0 5rem; }
.intake-intro { max-width: 680px; margin: 0 auto .35rem; text-align: center; }
.intake-kicker { color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; letter-spacing: .14em; }
.intake-intro h1 { margin: .45rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.intake-intro p, .muted-copy, .unavailable p { color: var(--c-muted); line-height: 1.6; }
.intake-card { min-width: 0; padding: clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 22px; background: var(--c-card); box-shadow: var(--shadow-soft, 0 10px 28px rgba(70, 46, 67, .06)); }
.intake-card form { display: grid; gap: 1rem; }
.question-field { display: grid; gap: .45rem; font-size: .88rem; font-weight: 850; }
.question-field b { color: var(--c-primary-deep); }
.question-field input, .question-field textarea { box-sizing: border-box; width: 100%; padding: .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; line-height: 1.55; }
.question-field textarea { resize: vertical; }
.submit-button { justify-self: end; border: 0; border-radius: 999px; padding: .75rem 1.1rem; background: var(--c-primary); color: #fff; font: inherit; font-weight: 900; cursor: pointer; }
.submit-button:disabled { cursor: wait; opacity: .65; }
.intake-message { margin: 0; color: var(--c-primary-deep); font-weight: 800; }
.answer-list { display: grid; gap: .7rem; margin: 1rem 0 0; }
.answer-list div { padding: .8rem; border-radius: 14px; background: var(--c-bg-soft); }
.answer-list dt { color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.answer-list dd { margin: .25rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.unavailable { text-align: center; }
.unavailable h2 { margin: .3rem 0; }
</style>
