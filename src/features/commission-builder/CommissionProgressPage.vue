<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { fetchSharedClientPortal } from '../client-portal/api.js'

const route = useRoute()
const portal = ref(null)
const loading = ref(true)
const unavailable = ref(false)
let requestId = 0

const stages = computed(() => (Array.isArray(portal.value?.projectStages)
  ? portal.value.projectStages
  : []).map((stage, index) => ({
  id: typeof stage?.id === 'string' && stage.id ? stage.id : `stage-${index + 1}`,
  name: safeText(stage?.name) || `阶段 ${index + 1}`,
  date: safeText(stage?.date),
  description: safeText(stage?.description),
  complete: stage?.status === 'complete',
})))

const currentStage = computed(() => safeText(portal.value?.currentStage))
const progressDescription = computed(() => safeText(portal.value?.progressDescription))
const nextStep = computed(() => safeText(portal.value?.nextStep))
const updatedAt = computed(() => dateLabel(portal.value?.updatedAt, true))

function safeText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function dateLabel(value, includeTime = false) {
  const text = safeText(value)
  if (!text) return ''
  const date = new Date(text.length === 10 ? `${text}T00:00:00` : text)
  if (Number.isNaN(date.getTime())) return text
  return new Intl.DateTimeFormat('zh-CN', includeTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' }).format(date)
}

async function loadPortal() {
  const currentRequestId = ++requestId
  const briefId = String(route.params.id ?? '').trim()
  portal.value = null
  unavailable.value = false
  loading.value = true

  if (!briefId) {
    loading.value = false
    return
  }

  try {
    const result = await fetchSharedClientPortal(briefId)
    if (currentRequestId !== requestId) return
    portal.value = result && typeof result === 'object' ? result : null
  } catch (error) {
    if (currentRequestId !== requestId) return
    unavailable.value = error?.status !== 404
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

watch(() => route.params.id, loadPortal, { immediate: true })
onBeforeUnmount(() => { requestId += 1 })
</script>

<template>
  <main class="commission-progress container" data-testid="commission-progress-page">
    <header class="progress-heading">
      <span class="progress-eyebrow">委托进度</span>
      <h1>制作进展</h1>
      <p>查看当前阶段、最近更新和接下来的安排。</p>
    </header>

    <section v-if="loading" class="progress-card state-card" role="status" data-testid="commission-progress-loading">
      <span class="loading-mark" aria-hidden="true"></span>
      <p>正在载入委托进度…</p>
    </section>

    <section v-else-if="unavailable" class="progress-card state-card" role="alert" data-testid="commission-progress-unavailable">
      <h2>暂时无法载入进度</h2>
      <p>请稍后再试；如果问题持续，请联系创作者。</p>
      <button type="button" class="retry-button" @click="loadPortal">重新载入</button>
    </section>

    <section v-else-if="!portal" class="progress-card state-card" data-testid="commission-progress-not-found">
      <h2>找不到这份委托进度</h2>
      <p>请检查链接是否正确，或向创作者索取最新的进度链接。</p>
    </section>

    <template v-else>
      <section class="progress-card timeline-card" aria-labelledby="phase-title" data-testid="commission-progress-timeline">
        <div class="card-heading">
          <div>
            <span class="section-eyebrow">制作阶段</span>
            <h2 id="phase-title">阶段时间线</h2>
          </div>
          <span v-if="stages.length" class="progress-count">已完成 {{ stages.filter(stage => stage.complete).length }} / {{ stages.length }}</span>
        </div>

        <ol v-if="stages.length" class="phase-list">
          <li v-for="(stage, index) in stages" :key="stage.id" class="phase-item" :class="{ 'is-complete': stage.complete }" data-testid="commission-progress-phase">
            <span class="phase-marker" aria-hidden="true">{{ stage.complete ? '✓' : index + 1 }}</span>
            <div class="phase-copy">
              <div class="phase-title-row">
                <h3>{{ stage.name }}</h3>
                <span class="phase-status" :class="{ complete: stage.complete }">{{ stage.complete ? '已完成' : '待进行' }}</span>
              </div>
              <time v-if="stage.date" :datetime="stage.date">{{ dateLabel(stage.date) }}</time>
              <p v-if="stage.description">{{ stage.description }}</p>
            </div>
          </li>
        </ol>
        <p v-else class="empty-copy">创作者设置阶段后，时间线会显示在这里。</p>
      </section>

      <section class="progress-card update-card" aria-labelledby="update-title" data-testid="commission-progress-latest-update">
        <span class="section-eyebrow">最近更新</span>
        <h2 id="update-title">{{ currentStage || '制作进展' }}</h2>
        <p v-if="progressDescription" class="update-copy">{{ progressDescription }}</p>
        <p v-else class="empty-copy">创作者尚未添加最新进度说明。</p>
        <time v-if="updatedAt" class="updated-at" :datetime="portal.updatedAt">更新于 {{ updatedAt }}</time>
      </section>

      <section class="progress-card next-step-card" aria-labelledby="next-step-title" data-testid="commission-progress-next-step">
        <span class="section-eyebrow">接下来</span>
        <h2 id="next-step-title">下一步安排</h2>
        <p v-if="nextStep">{{ nextStep }}</p>
        <p v-else class="empty-copy">当前暂无额外安排。</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.commission-progress { display: grid; gap: 1rem; max-width: 820px; padding-top: clamp(1.5rem, 5vw, 3.5rem); padding-bottom: 3rem; }
.progress-heading { margin-bottom: .4rem; }
.progress-eyebrow, .section-eyebrow { color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; letter-spacing: .14em; }
.progress-heading h1 { margin-top: .3rem; font-size: clamp(1.8rem, 5vw, 2.7rem); }
.progress-heading p { margin-top: .5rem; color: var(--c-muted); line-height: 1.6; }
.progress-card { min-width: 0; padding: clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 22px; background: var(--c-card); box-shadow: var(--shadow-soft, 0 10px 28px rgba(70, 46, 67, .06)); }
.card-heading, .phase-title-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .65rem; }
.card-heading h2, .update-card h2, .next-step-card h2, .state-card h2 { margin-top: .25rem; font-size: clamp(1.2rem, 3vw, 1.55rem); }
.progress-count, .phase-status { display: inline-flex; align-items: center; padding: .3rem .65rem; border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .76rem; font-weight: 850; }
.phase-status.complete { background: color-mix(in srgb, var(--c-mint, #b8e6c8) 65%, var(--c-card)); }
.phase-list { position: relative; display: grid; gap: .75rem; margin: 1rem 0 0; padding: 0; list-style: none; }
.phase-item { display: grid; grid-template-columns: 2rem minmax(0, 1fr); align-items: start; gap: .8rem; padding: .9rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.phase-marker { display: grid; width: 2rem; height: 2rem; place-items: center; border-radius: 50%; background: var(--c-secondary-soft); color: var(--c-primary-deep); font-weight: 900; }
.is-complete .phase-marker { background: color-mix(in srgb, var(--c-mint, #b8e6c8) 65%, var(--c-card)); }
.phase-copy { display: grid; gap: .4rem; min-width: 0; }
.phase-copy h3 { font-size: 1rem; }
.phase-copy time, .updated-at { color: var(--c-primary-deep); font-size: .8rem; font-weight: 800; }
.phase-copy p, .update-copy, .next-step-card > p, .empty-copy { color: var(--c-muted); line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.update-card, .next-step-card { display: grid; justify-items: start; gap: .5rem; }
.updated-at { margin-top: .1rem; }
.state-card { display: grid; justify-items: start; gap: .5rem; }
.state-card p { color: var(--c-muted); line-height: 1.6; }
.loading-mark { width: 1.4rem; height: 1.4rem; border: 3px solid var(--c-secondary-soft); border-top-color: var(--c-primary); border-radius: 50%; animation: turn .8s linear infinite; }
.retry-button { margin-top: .3rem; min-height: 2.5rem; padding: .55rem .9rem; border: 0; border-radius: 999px; background: var(--c-primary-soft); color: var(--c-primary-deep); font: inherit; font-weight: 850; cursor: pointer; }
@keyframes turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .loading-mark { animation-duration: 1.8s; } }
</style>
