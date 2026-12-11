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
  if (!Array.isArray(stages)) return []

  const usedIds = new Set()
  return stages.map((stage, index) => {
    const normalized = normalizeProjectStage(stage, index)
    if (usedIds.has(normalized.id)) {
      const baseId = normalized.id
      let suffix = 2
      while (usedIds.has(normalized.id)) normalized.id = `${baseId}-${suffix++}`
    }
    usedIds.add(normalized.id)
    return normalized
  })
}

export function createProjectStage(stage = {}) {
  const details = stage && typeof stage === 'object' ? stage : {}
  return normalizeProjectStage({ ...details, id: text(details.id) || makeStageId() })
}

export function addProjectStage(stages, stage = {}) {
  const currentStages = Array.isArray(stages) ? stages : []
  return normalizeProjectStages([...currentStages, createProjectStage(stage)])
}

export function updateProjectStage(stages, stageId, changes = {}) {
  if (!Array.isArray(stages)) return []
  const id = text(stageId)
  if (!id) return [...stages]
  const updates = changes && typeof changes === 'object' ? changes : {}

  return stages.map((stage, index) => text(stage?.id) === id
    ? normalizeProjectStage({ ...stage, ...updates, id: stage.id }, index)
    : stage)
}

export function setProjectStageStatus(stages, stageId, status) {
  return updateProjectStage(stages, stageId, {
    status: status === 'complete' ? 'complete' : 'pending',
  })
}

export function moveProjectStage(stages, fromIndex, toIndex) {
  const reordered = Array.isArray(stages) ? [...stages] : []
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)
    || fromIndex < 0 || toIndex < 0
    || fromIndex >= reordered.length || toIndex >= reordered.length
    || fromIndex === toIndex) return reordered

  const [stage] = reordered.splice(fromIndex, 1)
  reordered.splice(toIndex, 0, stage)
  return reordered
}
