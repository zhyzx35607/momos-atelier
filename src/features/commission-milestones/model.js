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
  return normalizeProjectStage({ ...stage, id: text(stage.id) || makeStageId() })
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
