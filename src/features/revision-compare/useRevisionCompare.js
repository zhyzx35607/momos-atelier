import { computed, ref, watch } from 'vue'

export function useRevisionCompare(props, resetView) {
  const beforeId = ref('')
  const afterId = ref('')
  const mode = ref('side-by-side')
  const modeChosenByUser = ref(false)
  const imageSizes = ref({})

  const beforeVersion = computed(() => props.versions.find((version) => version.id === beforeId.value) || null)
  const afterVersion = computed(() => props.versions.find((version) => version.id === afterId.value) || null)
  const pairIsDifferentSize = computed(() => {
    const before = imageSizes.value[beforeId.value]
    const after = imageSizes.value[afterId.value]
    return Boolean(before && after && (before.width !== after.width || before.height !== after.height))
  })

  function updateDefaultMode() {
    if (modeChosenByUser.value) return
    const before = imageSizes.value[beforeId.value]
    const after = imageSizes.value[afterId.value]
    mode.value = before && after && before.width === after.width && before.height === after.height
      ? 'slider'
      : 'side-by-side'
  }

  function setPair(nextBeforeId, nextAfterId) {
    beforeId.value = nextBeforeId
    afterId.value = nextAfterId
    modeChosenByUser.value = false
    updateDefaultMode()
    resetView()
  }

  function syncVersions(preferInitial = false) {
    const ids = props.versions.map((version) => version.id)
    if (ids.length < 2) {
      if (beforeId.value || afterId.value) setPair('', '')
      return
    }

    const beforeCandidates = preferInitial
      ? [props.initialBeforeId, beforeId.value]
      : [beforeId.value, props.initialBeforeId]
    const afterCandidates = preferInitial
      ? [props.initialAfterId, afterId.value]
      : [afterId.value, props.initialAfterId]
    const nextBeforeId = beforeCandidates.find((id) => ids.includes(id)) || ids[0]
    let nextAfterId = afterCandidates.find((id) => ids.includes(id)) || ids.at(-1)
    if (nextBeforeId === nextAfterId) nextAfterId = ids.find((id) => id !== nextBeforeId) || ''

    if (nextBeforeId !== beforeId.value || nextAfterId !== afterId.value) {
      setPair(nextBeforeId, nextAfterId)
    }
  }

  function chooseBefore(event) {
    const nextBeforeId = event.target.value
    const nextAfterId = nextBeforeId === afterId.value
      ? props.versions.find((version) => version.id !== nextBeforeId)?.id || ''
      : afterId.value
    setPair(nextBeforeId, nextAfterId)
  }

  function chooseAfter(event) {
    const nextAfterId = event.target.value
    const nextBeforeId = nextAfterId === beforeId.value
      ? props.versions.find((version) => version.id !== nextAfterId)?.id || ''
      : beforeId.value
    setPair(nextBeforeId, nextAfterId)
  }

  function chooseMode(nextMode) {
    if (nextMode !== 'slider' && nextMode !== 'side-by-side') return
    modeChosenByUser.value = true
    mode.value = nextMode
  }

  function recordImageSize(versionId, size) {
    const width = Number(size?.width)
    const height = Number(size?.height)
    if (!versionId || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return
    imageSizes.value = { ...imageSizes.value, [versionId]: { width, height } }
    updateDefaultMode()
  }

  watch(() => props.versions, () => syncVersions(), { immediate: true })
  watch(() => [props.initialBeforeId, props.initialAfterId], () => syncVersions(true))

  return {
    beforeId,
    afterId,
    beforeVersion,
    afterVersion,
    mode,
    imageSizes,
    pairIsDifferentSize,
    chooseBefore,
    chooseAfter,
    chooseMode,
    recordImageSize,
  }
}
