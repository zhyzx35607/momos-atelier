<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { tr } from '../../i18n.js'

const props = defineProps({
  versions: { type: Array, required: true },
  requests: { type: Array, default: () => [] },
  initialBeforeId: { type: String, default: '' },
  initialAfterId: { type: String, default: '' },
})

const beforeId = ref('')
const afterId = ref('')
const mode = ref('slider')
const sliderPosition = ref(50)
const fitMode = ref('contain')
const zoom = ref(100)
const pan = ref({ x: 0, y: 0 })
const panning = ref(false)
const imageSizes = ref({})
const panStart = ref(null)
const frameSizes = ref({})
const frameElements = new Map()
const sliderStage = ref(null)
const sliderDragging = ref(false)
let resizeObserver

const beforeVersion = computed(() => props.versions.find((version) => version.id === beforeId.value) || null)
const afterVersion = computed(() => props.versions.find((version) => version.id === afterId.value) || null)
const pairIsDifferentSize = computed(() => {
  const before = imageSizes.value[beforeId.value]
  const after = imageSizes.value[afterId.value]
  return Boolean(before && after && (before.width !== after.width || before.height !== after.height))
})
const afterClip = computed(() => ({ clipPath: `inset(0 0 0 ${sliderPosition.value}%)` }))
const dividerStyle = computed(() => ({ left: `${sliderPosition.value}%` }))

function imageGeometry(version, frameId) {
  const size = imageSizes.value[version.id]
  const frame = frameSizes.value[frameId]
  if (!size || !frame?.width || !frame?.height) return { inset: '0', width: '100%', height: '100%' }
  const containScale = Math.min(frame.width / size.width, frame.height / size.height)
  const coverScale = Math.max(frame.width / size.width, frame.height / size.height)
  const scale = fitMode.value === 'contain' ? containScale : coverScale
  return {
    left: '50%',
    top: '50%',
    width: `${size.width * scale}px`,
    height: `${size.height * scale}px`,
    transform: `translate(-50%, -50%) translate(${pan.value.x}px, ${pan.value.y}px) scale(${zoom.value / 100})`,
  }
}

function versionRequests(version) {
  return props.requests.filter((request) => request.versionId === version.id)
}

function setFrame(frameId, element) {
  if (!element) {
    const old = frameElements.get(frameId)
    if (old) resizeObserver?.unobserve(old)
    frameElements.delete(frameId)
    return
  }
  frameElements.set(frameId, element)
  resizeObserver?.observe(element)
  measureFrame(frameId, element)
}

function measureFrame(frameId, element = frameElements.get(frameId)) {
  if (!element) return
  const rect = element.getBoundingClientRect()
  frameSizes.value = { ...frameSizes.value, [frameId]: { width: rect.width, height: rect.height } }
}

function setSliderStage(element) {
  sliderStage.value = element
  setFrame('slider', element)
}

function measureFrames() {
  for (const [frameId, element] of frameElements) measureFrame(frameId, element)
}

function versionDate(version) {
  const date = new Date(version?.createdAt || '')
  return Number.isNaN(date.getTime())
    ? tr('日期未知', 'Date unavailable', '日付なし')
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function versionOption(version) {
  return `${version.label || version.image?.name || tr('作品版本', 'Artwork version', '作品バージョン')} · ${versionDate(version)}`
}

function resetView() {
  pan.value = { x: 0, y: 0 }
  zoom.value = 100
  sliderPosition.value = 50
}

function setPair(nextBeforeId, nextAfterId) {
  beforeId.value = nextBeforeId
  afterId.value = nextAfterId
  resetView()
}

function syncVersions() {
  const ids = props.versions.map((version) => version.id)
  if (ids.length < 2) {
    setPair('', '')
    return
  }
  const nextBefore = ids.includes(props.initialBeforeId)
    ? props.initialBeforeId
    : ids.includes(beforeId.value) ? beforeId.value : ids[0]
  let nextAfter = ids.includes(props.initialAfterId)
    ? props.initialAfterId
    : ids.includes(afterId.value) ? afterId.value : ids.at(-1)
  if (nextBefore === nextAfter) nextAfter = ids.find((id) => id !== nextBefore) || ''
  if (nextBefore !== beforeId.value || nextAfter !== afterId.value) setPair(nextBefore, nextAfter)
}

function chooseBefore(event) {
  const nextBefore = event.target.value
  const nextAfter = nextBefore === afterId.value
    ? props.versions.find((version) => version.id !== nextBefore)?.id || ''
    : afterId.value
  setPair(nextBefore, nextAfter)
}

function chooseAfter(event) {
  const nextAfter = event.target.value
  const nextBefore = nextAfter === beforeId.value
    ? props.versions.find((version) => version.id !== nextAfter)?.id || ''
    : beforeId.value
  setPair(nextBefore, nextAfter)
}

function rememberImageSize(version, event) {
  const image = event.target
  imageSizes.value = {
    ...imageSizes.value,
    [version.id]: { width: image.naturalWidth, height: image.naturalHeight },
  }
  measureFrames()
}

function startPan(event) {
  if (!panning.value || event.target.closest('button, input, select')) return
  event.preventDefault()
  panStart.value = { x: event.clientX, y: event.clientY, panX: pan.value.x, panY: pan.value.y }
  event.currentTarget.setPointerCapture(event.pointerId)
}

function movePan(event) {
  if (!panStart.value) return
  pan.value = {
    x: panStart.value.panX + event.clientX - panStart.value.x,
    y: panStart.value.panY + event.clientY - panStart.value.y,
  }
}

function endPan() {
  panStart.value = null
}

function updateSliderFromPointer(event) {
  const bounds = sliderStage.value?.getBoundingClientRect()
  if (!bounds?.width) return
  sliderPosition.value = Math.round(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * 100)
}

function startSliderDrag(event) {
  if (panning.value) return
  sliderDragging.value = true
  event.currentTarget.setPointerCapture(event.pointerId)
  updateSliderFromPointer(event)
}

function moveSliderDrag(event) {
  if (sliderDragging.value) updateSliderFromPointer(event)
}

function endSliderDrag() {
  sliderDragging.value = false
}

watch(() => props.versions, syncVersions, { immediate: true })
watch(() => [props.initialBeforeId, props.initialAfterId], syncVersions)

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(measureFrames)
    for (const element of frameElements.values()) resizeObserver.observe(element)
  } else window.addEventListener('resize', measureFrames)
  measureFrames()
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  window.removeEventListener('resize', measureFrames)
})
</script>

<template>
  <section class="version-compare" data-testid="artwork-version-compare" :aria-label="tr('作品版本对比', 'Artwork version comparison', '作品バージョン比較')">
    <header class="compare-heading">
      <div>
        <h3>{{ tr('对比作品版本', 'Compare artwork versions', '作品バージョンを比較') }}</h3>
        <p>{{ tr('选择两个版本，查看修改内容。', 'Choose two versions to inspect the changes.', '2つのバージョンを選び、変更点を確認します。') }}</p>
      </div>
      <div class="compare-pair">
        <label>
          <span>{{ tr('之前', 'Before', '変更前') }}</span>
          <select data-testid="version-compare-before" :value="beforeId" @change="chooseBefore">
            <option v-for="version in versions" :key="version.id" :value="version.id" :disabled="version.id === afterId">{{ versionOption(version) }}</option>
          </select>
        </label>
        <label>
          <span>{{ tr('之后', 'After', '変更後') }}</span>
          <select data-testid="version-compare-after" :value="afterId" @change="chooseAfter">
            <option v-for="version in versions" :key="version.id" :value="version.id" :disabled="version.id === beforeId">{{ versionOption(version) }}</option>
          </select>
        </label>
      </div>
    </header>

    <div class="compare-tools">
      <div class="compare-mode" role="group" :aria-label="tr('比较显示方式', 'Comparison view', '比較表示')">
        <button data-testid="comparison-mode-slider" type="button" :aria-pressed="mode === 'slider'" :class="{ active: mode === 'slider' }" @click="mode = 'slider'">
          {{ tr('滑动对比', 'Slider', 'スライダー') }}
        </button>
        <button data-testid="comparison-mode-side-by-side" type="button" :aria-pressed="mode === 'side-by-side'" :class="{ active: mode === 'side-by-side' }" @click="mode = 'side-by-side'">
          {{ tr('并排查看', 'Side by side', '並べて表示') }}
        </button>
      </div>
      <label v-if="pairIsDifferentSize" class="fit-control">
        <span>{{ tr('尺寸适配', 'Image fit', '画像の表示') }}</span>
        <select v-model="fitMode" data-testid="version-compare-fit">
          <option value="contain">{{ tr('完整显示', 'Fit entire image', '全体を表示') }}</option>
          <option value="cover">{{ tr('填满画面', 'Fill frame', '枠に合わせる') }}</option>
        </select>
      </label>
      <label class="zoom-control">
        <span>{{ tr('缩放', 'Zoom', 'ズーム') }} {{ zoom }}%</span>
        <input v-model.number="zoom" data-testid="comparison-zoom" type="range" min="100" max="300" step="25" :aria-label="tr('同步缩放', 'Linked zoom', '連動ズーム')" />
      </label>
      <button data-testid="comparison-pan-toggle" class="pan-toggle" type="button" :aria-pressed="panning" @click="panning = !panning">
        {{ panning ? tr('完成移动', 'Done panning', '移動を終了') : tr('移动画面', 'Pan images', '画像を移動') }}
      </button>
    </div>

    <p v-if="pairIsDifferentSize" class="fit-note" data-testid="comparison-fit-note">
      {{ tr('两个版本尺寸不同。选择完整显示以保留全部画面，或填满画面以裁切边缘。', 'The versions have different dimensions. Choose Fit entire image to keep every edge visible, or Fill frame to crop the edges.', '2つのバージョンはサイズが異なります。全体表示は端まで表示し、枠に合わせると端が切り取られます。') }}
    </p>

    <div v-if="beforeVersion && afterVersion" class="compare-views">
      <div v-if="mode === 'side-by-side'" class="compare-side-by-side" data-testid="comparison-side-by-side">
        <figure v-for="(version, index) in [beforeVersion, afterVersion]" :key="version.id" class="compare-image-card">
          <figcaption>
            <strong>{{ version.label || version.image?.name }}</strong>
            <time :datetime="version.createdAt">{{ versionDate(version) }}</time>
          </figcaption>
          <div :ref="(element) => setFrame(index === 0 ? 'before-side' : 'after-side', element)" class="compare-image-frame" :class="{ panning }" @pointerdown="startPan" @pointermove="movePan" @pointerup="endPan" @pointercancel="endPan">
            <div class="image-canvas" :style="imageGeometry(version, index === 0 ? 'before-side' : 'after-side')">
              <img
                :data-testid="index === 0 ? 'comparison-before-image' : 'comparison-after-image'"
                :src="version.image.dataUrl"
                :alt="version.label || version.image.name"
                draggable="false"
                @load="rememberImageSize(version, $event)"
              />
              <span
                v-for="(request, pinIndex) in versionRequests(version)"
                :key="request.id"
                class="compare-pin"
                role="img"
                :style="{ left: `${request.x * 100}%`, top: `${request.y * 100}%` }"
                :aria-label="`${tr('修改请求', 'Revision request', '修正リクエスト')} ${pinIndex + 1}: ${request.comments?.[0]?.text || ''}`"
                :title="request.comments?.[0]?.text || tr('修改请求', 'Revision request', '修正リクエスト')"
              >
                {{ pinIndex + 1 }}
              </span>
            </div>
          </div>
        </figure>
      </div>

      <figure v-else class="compare-slider-view" data-testid="comparison-slider-view">
        <figcaption class="compare-slider-captions">
          <span><strong>{{ beforeVersion.label || beforeVersion.image?.name }}</strong><time :datetime="beforeVersion.createdAt">{{ versionDate(beforeVersion) }}</time></span>
          <span><strong>{{ afterVersion.label || afterVersion.image?.name }}</strong><time :datetime="afterVersion.createdAt">{{ versionDate(afterVersion) }}</time></span>
        </figcaption>
        <div :ref="setSliderStage" class="compare-slider-stage" :class="{ panning }" @pointerdown="startPan" @pointermove="movePan" @pointerup="endPan" @pointercancel="endPan">
          <div class="compare-image-layer before-layer">
            <div class="image-canvas" :style="imageGeometry(beforeVersion, 'slider')">
              <img data-testid="comparison-before-image" :src="beforeVersion.image.dataUrl" :alt="beforeVersion.label || beforeVersion.image.name" draggable="false" @load="rememberImageSize(beforeVersion, $event)" />
              <span
                v-for="(request, pinIndex) in versionRequests(beforeVersion)"
                :key="request.id"
                class="compare-pin"
                role="img"
                :style="{ left: `${request.x * 100}%`, top: `${request.y * 100}%` }"
                :aria-label="`${tr('修改请求', 'Revision request', '修正リクエスト')} ${pinIndex + 1}: ${request.comments?.[0]?.text || ''}`"
                :title="request.comments?.[0]?.text || tr('修改请求', 'Revision request', '修正リクエスト')"
              >
                {{ pinIndex + 1 }}
              </span>
            </div>
          </div>
          <div class="compare-image-layer after-layer" :style="afterClip">
            <div class="image-canvas" :style="imageGeometry(afterVersion, 'slider')">
              <img data-testid="comparison-after-image" :src="afterVersion.image.dataUrl" :alt="afterVersion.label || afterVersion.image.name" draggable="false" @load="rememberImageSize(afterVersion, $event)" />
              <span
                v-for="(request, pinIndex) in versionRequests(afterVersion)"
                :key="request.id"
                class="compare-pin"
                role="img"
                :style="{ left: `${request.x * 100}%`, top: `${request.y * 100}%` }"
                :aria-label="`${tr('修改请求', 'Revision request', '修正リクエスト')} ${pinIndex + 1}: ${request.comments?.[0]?.text || ''}`"
                :title="request.comments?.[0]?.text || tr('修改请求', 'Revision request', '修正リクエスト')"
              >
                {{ pinIndex + 1 }}
              </span>
            </div>
          </div>
          <div class="compare-divider" :style="dividerStyle" aria-hidden="true"><span>↔</span></div>
          <input
            v-model.number="sliderPosition"
            data-testid="version-compare-slider"
            class="compare-range"
            type="range"
            min="0"
            max="100"
            step="1"
            :class="{ disabled: panning }"
            :aria-label="tr('作品版本对比位置', 'Before and after comparison position', '変更前後の比較位置')"
            :aria-valuetext="`${sliderPosition}% ${tr('之前可见', 'before visible', '変更前が表示')}`"
            @pointerdown="startSliderDrag"
            @pointermove="moveSliderDrag"
            @pointerup="endSliderDrag"
            @pointercancel="endSliderDrag"
          />
        </div>
      </figure>
    </div>
    <p v-else class="compare-empty">{{ tr('需要至少两个作品版本才能进行对比。', 'At least two artwork versions are needed to compare.', '比較には2つ以上の作品バージョンが必要です。') }}</p>
  </section>
</template>

<style scoped>
.version-compare { display: grid; gap: .75rem; min-width: 0; padding: .9rem; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-bg-soft); color: var(--c-text); }
.compare-heading, .compare-pair, .compare-tools, .compare-mode { display: flex; align-items: center; gap: .65rem; }
.compare-heading { justify-content: space-between; align-items: flex-start; }
.compare-heading h3 { margin: 0; font-size: 1rem; }
.compare-heading p, .fit-note, .compare-empty { margin: .2rem 0 0; color: var(--c-muted); font-size: .76rem; }
.compare-pair { align-items: flex-start; }
.compare-pair label, .fit-control, .zoom-control { display: grid; gap: .25rem; min-width: 0; color: var(--c-muted); font-size: .68rem; font-weight: 850; }
.compare-pair select, .fit-control select { max-width: min(30vw, 16rem); min-height: 36px; padding: .35rem .5rem; border: 1px solid var(--c-line); border-radius: 9px; background: var(--c-card); color: var(--c-text); font: inherit; font-weight: 700; }
.compare-tools { flex-wrap: wrap; justify-content: flex-start; }
.compare-mode { padding: .2rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); }
.compare-mode button, .pan-toggle { min-height: 34px; padding: .35rem .65rem; border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--c-text); font: inherit; font-size: .72rem; font-weight: 850; cursor: pointer; }
.compare-mode button.active, .pan-toggle[aria-pressed="true"] { border-color: var(--c-primary); background: var(--c-primary-soft); color: var(--c-primary-deep); }
.zoom-control { min-width: 130px; margin-left: auto; }
.zoom-control input { width: 100%; accent-color: var(--c-primary); }
.fit-note { margin: 0; }
.compare-views, .compare-side-by-side { min-width: 0; }
.compare-side-by-side { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
.compare-image-card, .compare-slider-view { min-width: 0; margin: 0; overflow: hidden; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-card); }
.compare-image-card figcaption, .compare-slider-captions { display: flex; align-items: flex-start; justify-content: space-between; gap: .6rem; padding: .5rem .65rem; color: var(--c-text); font-size: .74rem; }
.compare-image-card figcaption { flex-direction: column; }
.compare-image-card figcaption strong, .compare-slider-captions strong { overflow-wrap: anywhere; }
.compare-image-card time, .compare-slider-captions time { color: var(--c-muted); font-size: .68rem; font-weight: 750; }
.compare-slider-captions span { display: grid; min-width: 0; gap: .18rem; }
.compare-slider-captions span:last-child { text-align: right; }
.compare-image-frame, .compare-slider-stage { position: relative; min-height: 260px; height: clamp(260px, 44vw, 440px); overflow: hidden; background: var(--c-bg); }
.compare-image-frame { display: grid; place-items: center; }
.image-canvas { position: absolute; transform-origin: center; }
.image-canvas img { display: block; width: 100%; height: 100%; user-select: none; }
.compare-slider-stage { touch-action: pan-y; }
.compare-slider-stage.panning, .compare-image-frame.panning { cursor: grab; touch-action: none; }
.compare-slider-stage.panning:active, .compare-image-frame.panning:active { cursor: grabbing; }
.compare-image-layer { position: absolute; inset: 0; overflow: hidden; }
.before-layer { z-index: 0; }
.after-layer { z-index: 1; }
.compare-pin { position: absolute; z-index: 4; display: grid; place-items: center; width: 1.7rem; height: 1.7rem; padding: 0; transform: translate(-50%, -50%); border: 2px solid #fff; border-radius: 50%; background: var(--c-primary); box-shadow: 0 2px 8px #28203375; color: #fff; font: inherit; font-size: .68rem; font-weight: 900; cursor: help; }
.compare-divider { position: absolute; z-index: 2; top: 0; bottom: 0; display: grid; place-items: center; width: 2px; transform: translateX(-50%); background: #fff; box-shadow: 0 0 0 1px #211d2f55; pointer-events: none; }
.compare-divider span { display: grid; place-items: center; width: 2rem; height: 2rem; border: 2px solid #fff; border-radius: 50%; background: var(--c-primary); box-shadow: 0 1px 6px #211d2f66; color: #fff; font-size: 1rem; font-weight: 900; }
.compare-range { position: absolute; z-index: 3; inset: 0; width: 100%; height: 100%; margin: 0; appearance: none; background: transparent; cursor: col-resize; }
.compare-range::-webkit-slider-runnable-track { height: 100%; background: transparent; }
.compare-range::-moz-range-track { height: 100%; background: transparent; }
.compare-range::-webkit-slider-thumb { width: 18px; height: 100%; appearance: none; background: transparent; }
.compare-range::-moz-range-thumb { width: 18px; height: 100%; border: 0; border-radius: 0; background: transparent; }
.compare-range:focus-visible { outline: 3px solid var(--c-primary); outline-offset: -3px; }
.compare-range.disabled { pointer-events: none; }
.compare-range:focus-visible + .compare-divider span { outline: 3px solid var(--c-sky, #8bc7ed); outline-offset: 3px; }
.compare-empty { padding: 1.4rem; text-align: center; }
@media (max-width: 720px) {
  .compare-heading { flex-direction: column; }
  .compare-pair { width: 100%; }
  .compare-pair label { flex: 1; }
  .compare-pair select { max-width: 100%; width: 100%; }
  .compare-side-by-side { grid-template-columns: 1fr; }
  .compare-image-frame, .compare-slider-stage { min-height: 220px; height: clamp(220px, 68vw, 360px); }
}
</style>
