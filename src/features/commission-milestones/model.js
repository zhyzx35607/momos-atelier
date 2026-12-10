function makeStageId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `stage-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function text(value) {
  return String(value ?? '').trim()
}

export function normalizeProjectStage(stage = {}, index = 0) {
  return {
    id: text(stage?.id) || `stage-${index + 1}`,
    name: text(stage?.name),
    date: text(stage?.date),
    description: text(stage?.description),
    status: stage?.status === 'complete' ? 'complete' : 'pending',
  }
}

export function normalizeProjectStages(stages) {
  return Array.isArray(stages) ? stages.map(normalizeProjectStage) : []
}

export function createProjectStage(stage = {}) {
  return normalizeProjectStage({ ...stage, id: text(stage.id) || makeStageId() })
}
