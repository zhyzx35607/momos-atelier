<script setup>
import { computed, ref, watch } from 'vue'
import {
  addProjectStage,
  moveProjectStage,
  normalizeProjectStages,
  setProjectStageStatus,
} from './model.js'

const MAX_STAGES = 100

const props = defineProps({
  stages: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
  saveState: { type: Object, default: () => ({}) },
  currentStage: { type: String, default: '' },
  progressDescription: { type: String, default: '' },
  nextStep: { type: String, default: '' },
})

const emit = defineEmits(['save'])
const draft = ref([])
const validationMessage = ref('')
const currentStageDraft = ref('')
const progressDescriptionDraft = ref('')
const nextStepDraft = ref('')

watch(() => JSON.stringify(props.stages), (stages) => {
  draft.value = normalizeProjectStages(JSON.parse(stages || '[]'))
}, { immediate: true })

watch(
  () => [props.currentStage, props.progressDescription, props.nextStep],
  ([currentStage, progressDescription, nextStep]) => {
    currentStageDraft.value = String(currentStage ?? '')
    progressDescriptionDraft.value = String(progressDescription ?? '')
    nextStepDraft.value = String(nextStep ?? '')
  },
  { immediate: true },
)

const visibleStages = computed(() => props.editable ? draft.value : props.stages)
const completeCount = computed(() => visibleStages.value.filter((stage) => stage.status === 'complete').length)
const nextStage = computed(() => visibleStages.value.find((stage) => stage.status !== 'complete'))
const progress = computed(() => visibleStages.value.length ? Math.round((completeCount.value / visibleStages.value.length) * 100) : 0)

function dateLabel(value) {
  if (!value) return '尚未安排日期'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(date)
}

function addStage() {
  if (draft.value.length >= MAX_STAGES) return
  draft.value = addProjectStage(draft.value)
  validationMessage.value = ''
}

function updateStageStatus(stageId, status) {
  draft.value = setProjectStageStatus(draft.value, stageId, status)
}

function moveStage(index, offset) {
  const target = index + offset
  if (target < 0 || target >= draft.value.length) return
  draft.value = moveProjectStage(draft.value, index, target)
}

function removeStage(index) {
  draft.value = draft.value.filter((_, currentIndex) => currentIndex !== index)
}

function saveStages() {
  const missingNameIndex = draft.value.findIndex((stage) => !stage.name.trim())
  if (missingNameIndex !== -1) {
    validationMessage.value = `请填写第 ${missingNameIndex + 1} 个阶段的名称。`
    return
  }
  validationMessage.value = ''
  emit('save', {
    stages: draft.value.map((stage) => ({ ...stage, name: stage.name.trim(), description: stage.description.trim() })),
    currentStage: currentStageDraft.value.trim(),
    progressDescription: progressDescriptionDraft.value.trim(),
    nextStep: nextStepDraft.value.trim(),
  })
}
</script>

<template>
  <section class="stages-card" :class="{ 'is-editable': editable }" data-testid="commission-stages">
    <div class="stages-heading">
      <div>
        <span class="eyebrow">项目进度</span>
        <h2>委托阶段</h2>
      </div>
      <span v-if="visibleStages.length" class="progress-count" aria-live="polite" aria-atomic="true" data-testid="stage-progress-count">已完成 {{ completeCount }} / {{ visibleStages.length }}</span>
    </div>

    <div v-if="visibleStages.length" class="progress-track" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="`已完成 ${completeCount} / ${visibleStages.length}`" :aria-label="`委托阶段进度 ${progress}%`">
      <span :style="{ width: `${progress}%` }"></span>
    </div>

    <template v-if="editable">
      <p class="stages-intro">添加并排序阶段，保存后客户可查看更新。</p>
      <div class="progress-fields" data-testid="commission-progress-editor">
        <label>
          <span>当前制作阶段</span>
          <input id="current-stage-input" v-model="currentStageDraft" data-testid="current-stage-input" type="text" maxlength="160" placeholder="例如：线稿绘制中" />
        </label>
        <label>
          <span>进度说明</span>
          <textarea id="progress-description-input" v-model="progressDescriptionDraft" data-testid="progress-description-input" rows="3" maxlength="2000" placeholder="向客户说明当前进展、已完成内容或需要等待的事项"></textarea>
        </label>
        <label>
          <span>下一步安排</span>
          <textarea id="next-step-input" v-model="nextStepDraft" data-testid="next-step-input" rows="2" maxlength="500" placeholder="例如：完成线稿后发给你确认"></textarea>
        </label>
      </div>
      <p v-if="nextStage" class="next-stage" data-testid="stage-next-step"><strong>下一步：</strong>{{ nextStage.name || '未命名阶段' }}<span v-if="nextStage.date"> · {{ dateLabel(nextStage.date) }}</span></p>
      <ol v-if="draft.length" class="stage-list stage-editor-list" data-testid="commission-stage-editor">
        <li v-for="(stage, index) in draft" :key="stage.id" class="stage-item" data-testid="stage-editor-row">
          <div class="stage-number" aria-hidden="true">{{ index + 1 }}</div>
          <div class="stage-fields">
            <label>
              <span>阶段名称</span>
              <input v-model="stage.name" :aria-label="`第 ${index + 1} 阶段名称`" :data-testid="`stage-name-${index}`" type="text" maxlength="80" placeholder="例如：草稿设计" :aria-invalid="Boolean(validationMessage && !stage.name.trim())" @input="validationMessage = ''" />
            </label>
            <label>
              <span>计划日期</span>
              <input v-model="stage.date" :aria-label="`第 ${index + 1} 阶段日期`" :data-testid="`stage-date-${index}`" type="date" />
            </label>
            <label class="description-field">
              <span>阶段说明</span>
              <textarea v-model="stage.description" :aria-label="`第 ${index + 1} 阶段说明`" :data-testid="`stage-note-${index}`" rows="2" maxlength="500" placeholder="写下本阶段安排或需要客户准备的内容"></textarea>
            </label>
          </div>
          <div class="stage-actions">
            <label class="stage-status-label">
              <span>完成状态</span>
              <select :value="stage.status" :aria-label="`第 ${index + 1} 阶段完成状态`" :data-testid="`stage-status-${index}`" @change="updateStageStatus(stage.id, $event.target.value)">
                <option value="pending">待进行</option>
                <option value="complete">已完成</option>
              </select>
            </label>
            <button class="small-button" type="button" :aria-label="`将第 ${index + 1} 阶段上移`" :data-testid="`stage-up-${index}`" :disabled="index === 0" @click="moveStage(index, -1)">上移</button>
            <button class="small-button" type="button" :aria-label="`将第 ${index + 1} 阶段下移`" :data-testid="`stage-down-${index}`" :disabled="index === draft.length - 1" @click="moveStage(index, 1)">下移</button>
            <button class="small-button remove-button" type="button" :aria-label="`删除第 ${index + 1} 阶段`" :data-testid="`stage-remove-${index}`" @click="removeStage(index)">删除</button>
          </div>
        </li>
      </ol>
      <p v-else class="empty-copy">还没有阶段，添加后即可安排草稿、审核和交付等进度。</p>
      <div class="editor-footer">
        <button class="secondary-button" type="button" data-testid="stage-add" :disabled="draft.length >= MAX_STAGES" @click="addStage">添加阶段</button>
        <button class="save-button" type="button" data-testid="stage-save" :disabled="saveState.saving" @click="saveStages">
          {{ saveState.saving ? '保存中…' : '保存阶段' }}
        </button>
      </div>
      <p v-if="validationMessage" class="save-message save-error" role="alert" data-testid="stage-validation-message">{{ validationMessage }}</p>
      <p v-if="draft.length >= MAX_STAGES" class="save-message" role="status">每份委托最多添加 100 个阶段。</p>
      <p v-if="saveState.message" class="save-message" :class="`save-${saveState.status}`" role="status" data-testid="stage-save-state">{{ saveState.message }}</p>
    </template>

    <template v-else>
      <dl v-if="currentStage || progressDescription || nextStep" class="progress-summary" data-testid="commission-progress-summary">
        <div v-if="currentStage" data-testid="current-stage-field">
          <dt>当前制作阶段</dt>
          <dd data-testid="current-stage-value">{{ currentStage }}</dd>
        </div>
        <div v-if="progressDescription" data-testid="progress-description-field">
          <dt>进度说明</dt>
          <dd data-testid="progress-description-value">{{ progressDescription }}</dd>
        </div>
        <div v-if="nextStep" data-testid="next-step-field">
          <dt>下一步安排</dt>
          <dd data-testid="next-step-value">{{ nextStep }}</dd>
        </div>
      </dl>
      <p v-if="nextStage" class="next-stage" data-testid="stage-next-step"><strong>下一步：</strong>{{ nextStage.name || '未命名阶段' }}<span v-if="nextStage.date"> · {{ dateLabel(nextStage.date) }}</span></p>
      <ol v-if="stages.length" class="stage-list client-stage-list" data-testid="project-stage-list">
        <li v-for="(stage, index) in stages" :key="stage.id" class="stage-item" :class="{ 'is-complete': stage.status === 'complete' }" data-testid="project-stage-row">
          <div class="stage-number" aria-hidden="true">{{ stage.status === 'complete' ? '✓' : index + 1 }}</div>
          <div class="client-stage-copy">
            <div class="client-stage-heading">
              <h3>{{ stage.name || `阶段 ${index + 1}` }}</h3>
              <span class="stage-state" :class="{ complete: stage.status === 'complete' }">{{ stage.status === 'complete' ? '已完成' : '待进行' }}</span>
            </div>
            <time v-if="stage.date" class="stage-date" :datetime="stage.date">{{ dateLabel(stage.date) }}</time>
            <p v-if="stage.description" class="stage-description">{{ stage.description }}</p>
          </div>
        </li>
      </ol>
      <p v-else class="empty-copy">创作者设置阶段后，进度和下一步安排会显示在这里。</p>
    </template>
  </section>
</template>

<style scoped>
.stages-card { min-width: 0; padding: clamp(1rem, 3vw, 1.5rem); border: 1px solid var(--c-line); border-radius: 22px; background: var(--c-card); box-shadow: var(--shadow-soft, 0 10px 28px rgba(70, 46, 67, .06)); }
.stages-heading, .client-stage-heading, .editor-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .65rem; }
.eyebrow { color: var(--c-primary-deep); font-size: .7rem; font-weight: 900; letter-spacing: .15em; }
.stages-heading h2 { margin-top: .2rem; font-size: clamp(1.25rem, 3vw, 1.65rem); }
.progress-count, .stage-state { display: inline-flex; align-items: center; padding: .3rem .65rem; border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .76rem; font-weight: 850; }
.stage-state.complete { background: color-mix(in srgb, var(--c-mint, #b8e6c8) 65%, var(--c-card)); }
.stages-intro, .empty-copy { margin-top: .75rem; color: var(--c-muted); line-height: 1.5; }
.stage-list { display: grid; gap: .7rem; margin: 1rem 0 0; padding: 0; list-style: none; }
.stage-item { display: grid; grid-template-columns: 2rem minmax(0, 1fr); align-items: start; gap: .8rem; padding: .85rem; border: 1px solid var(--c-line); border-radius: 16px; background: var(--c-bg-soft); }
.stage-number { display: grid; width: 2rem; height: 2rem; place-items: center; border-radius: 50%; background: var(--c-secondary-soft); color: var(--c-primary-deep); font-weight: 900; }
.is-complete .stage-number { background: color-mix(in srgb, var(--c-mint, #b8e6c8) 65%, var(--c-card)); }
.stage-fields { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(150px, .8fr); gap: .65rem; min-width: 0; }
.stage-fields label { display: grid; gap: .25rem; color: var(--c-muted); font-size: .75rem; font-weight: 800; }
.stage-fields input, .stage-fields textarea { width: 100%; min-height: 2.55rem; padding: .55rem .7rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-card); color: var(--c-text); font: inherit; font-size: .88rem; }
.stage-fields textarea { resize: vertical; }
.description-field { grid-column: 1 / -1; }
.stage-status-label { display: flex; align-items: center; gap: .4rem; font-size: .75rem; color: var(--c-muted); font-weight: 800; }
.stage-status-label select { min-height: 2.25rem; padding: .4rem .6rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font: inherit; }
.stage-actions { grid-column: 2; display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
.small-button, .secondary-button, .save-button { min-height: 2.25rem; padding: .45rem .7rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font: inherit; font-size: .76rem; font-weight: 800; cursor: pointer; }
.small-button:disabled, .secondary-button:disabled { cursor: not-allowed; opacity: .45; }
.save-button { border-color: transparent; background: var(--c-primary-soft); color: var(--c-primary-deep); }
.remove-button { color: #a14b62; }
.editor-footer { justify-content: flex-start; margin-top: .85rem; }
.save-button { margin-left: auto; }
.save-button:disabled { cursor: wait; opacity: .65; }
.save-message { margin-top: .65rem; font-size: .85rem; line-height: 1.5; }
.save-success { color: #28764d; }
.save-error { color: #a14b62; }
.progress-track { height: .55rem; overflow: hidden; margin-top: 1rem; border-radius: 999px; background: var(--c-bg-soft); }
.progress-track span { display: block; height: 100%; border-radius: inherit; background: var(--c-primary); transition: width .2s ease; }
.next-stage { margin-top: .75rem; color: var(--c-muted); line-height: 1.5; }
.next-stage strong { color: var(--c-text); }
.client-stage-copy { display: grid; gap: .35rem; min-width: 0; }
.client-stage-heading h3 { font-size: 1rem; }
.stage-date { color: var(--c-primary-deep); font-size: .8rem; font-weight: 800; }
.stage-description { color: var(--c-muted); line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .stage-fields { grid-template-columns: minmax(0, 1fr); }
  .description-field { grid-column: auto; }
  .stage-actions { grid-column: 1 / -1; }
  .save-button { margin-left: 0; }
}
</style>
