<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { tr } from '../i18n.js'
import {
  WIDTH, HEIGHT, LAYERS, activeEntries, commit, composite, createHistory, createLayerContexts,
  drawEntry, makeCard, paintSample, pointAt, redo, replayPlan, undo,
} from '../lib/drawing.js'

const emit = defineEmits(['save'])
const t = tr
const brushLabels = {
  watercolor: () => t('樱花水彩', 'Sakura wash', '桜の水彩'),
  pencil: () => t('软铅笔', 'Soft pencil', 'やわらか鉛筆'),
  stars: () => t('荧光星尘', 'Stardust', '星くずペン'),
  erase: () => t('橡皮擦', 'Eraser', '消しゴム'),
}
const layerLabels = {
  background: () => t('背景', 'Background', '背景'),
  color: () => t('铺色', 'Color', '色塗り'),
  ink: () => t('线稿', 'Ink', '線画'),
}
const c = ref(null)
const scrollArea = ref(null)
const panning = ref(false)
const history = shallowRef(createHistory())
const layer = ref('ink')
const visible = ref({ background: true, color: true, ink: true })
const brush = ref('watercolor')
const color = ref('#e5628c')
const size = ref(22)
const zoom = ref(100)
const title = ref('')
const playing = ref(false)
const drawing = ref(false)
const keyboard = ref(false)
const cursor = ref({ x: WIDTH / 2, y: HEIGHT / 2 })
const status = ref('')
const entries = computed(() => activeEntries(history.value))
const canExport = computed(() => entries.value.some((entry) => entry.kind === 'stroke'))
const locked = computed(() => drawing.value || playing.value)
let layers
let out
let activeStroke
let pointer
let panStart
let started = 0
let frame = 0

function updateDisplay() {
  if (!out) return
  out.clearRect(0, 0, WIDTH, HEIGHT)
  composite(out, layers, visible.value)
}

function clearLayers() {
  for (const id of LAYERS) layers[id].clearRect(0, 0, WIDTH, HEIGHT)
}

function redraw() {
  if (!layers) return
  clearLayers()
  entries.value.forEach((entry) => drawEntry(layers, entry))
  updateDisplay()
}

onMounted(() => {
  layers = createLayerContexts()
  out = c.value.getContext('2d')
  redraw()
})

onBeforeUnmount(() => cancelAnimationFrame(frame))

function chooseLayer(id) {
  layer.value = id
  if (!visible.value[id]) setVisibility(id, true)
}

function setVisibility(id, value) {
  visible.value[id] = value
  updateDisplay()
}

function startStroke(point, id) {
  if (!layers || locked.value || !visible.value[layer.value]) return false
  started = performance.now()
  pointer = id
  status.value = ''
  drawing.value = true
  activeStroke = { kind: 'stroke', layer: layer.value, brush: brush.value, color: color.value, size: size.value, points: [point] }
  paintSample(layers[activeStroke.layer], activeStroke, 0)
  updateDisplay()
  return true
}

function acceptPoint(point) {
  const points = activeStroke.points
  const last = points.at(-1)
  if (last.x === point.x && last.y === point.y && last.p === point.p) return
  const index = points.push(point) - 1
  paintSample(layers[activeStroke.layer], activeStroke, index)
}

function finishStroke(cancel = false) {
  if (!drawing.value) return
  if (cancel) {
    redraw()
  } else {
    paintSample(layers[activeStroke.layer], activeStroke, activeStroke.points.length - 1, true)
    history.value = commit(history.value, activeStroke)
    updateDisplay()
  }
  activeStroke = null
  pointer = null
  drawing.value = false
}

function pointerPoint(event, rect, time) {
  return pointAt(event.clientX, event.clientY, rect, event.pressure, event.pointerType, time)
}

function pointerDown(event) {
  if (event.button !== 0 || !event.isPrimary) return
  keyboard.value = false
  if (panning.value && !locked.value) {
    panStart = { id: event.pointerId, x: event.clientX, y: event.clientY, left: scrollArea.value.scrollLeft, top: scrollArea.value.scrollTop }
    c.value.setPointerCapture(event.pointerId)
    return
  }
  if (startStroke(pointerPoint(event, c.value.getBoundingClientRect(), 0), event.pointerId)) {
    c.value.setPointerCapture(event.pointerId)
  }
}

function pointerMove(event) {
  if (panStart?.id === event.pointerId) {
    scrollArea.value.scrollLeft = panStart.left - event.clientX + panStart.x
    scrollArea.value.scrollTop = panStart.top - event.clientY + panStart.y
    return
  }
  if (!drawing.value || pointer !== event.pointerId) return
  const rect = c.value.getBoundingClientRect()
  const samples = event.getCoalescedEvents?.()
  for (const sample of samples?.length ? samples : [event]) acceptPoint(pointerPoint(sample, rect, sample.timeStamp - started))
  updateDisplay()
}

function pointerEnd(event, cancel = false) {
  if (panStart?.id === event.pointerId) {
    panStart = null
    return
  }
  if (pointer !== event.pointerId) return
  if (!cancel) {
    const last = activeStroke.points.at(-1)
    acceptPoint({ ...pointerPoint(event, c.value.getBoundingClientRect(), event.timeStamp - started), p: last.p })
  }
  finishStroke(cancel)
}

function keyHandler(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) redoStep()
    else undoStep()
    return
  }
  if (playing.value || (drawing.value && pointer !== 'keyboard')) return
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  if (event.key in directions) {
    event.preventDefault()
    keyboard.value = true
    const [dx, dy] = directions[event.key]
    const stride = event.shiftKey ? 4 : 20
    cursor.value = {
      x: Math.min(WIDTH, Math.max(0, cursor.value.x + dx * stride)),
      y: Math.min(HEIGHT, Math.max(0, cursor.value.y + dy * stride)),
    }
    if (drawing.value) {
      acceptPoint({ ...cursor.value, p: 0.5, t: performance.now() - started })
      updateDisplay()
    }
  } else if (event.key === ' ' && !event.repeat) {
    event.preventDefault()
    keyboard.value = true
    if (drawing.value) finishStroke()
    else startStroke({ ...cursor.value, p: 0.5, t: 0 }, 'keyboard')
  } else if (event.key === 'Escape' && pointer === 'keyboard') {
    finishStroke(true)
  }
}

function canvasBlur() {
  keyboard.value = false
  if (pointer === 'keyboard') finishStroke()
}

function undoStep() {
  if (locked.value) return
  history.value = undo(history.value)
  redraw()
}

function redoStep() {
  if (locked.value) return
  history.value = redo(history.value)
  redraw()
}

function clearLayer() {
  if (locked.value) return
  history.value = commit(history.value, { kind: 'clear', layer: layer.value })
  redraw()
}

function stopReplay() {
  cancelAnimationFrame(frame)
  playing.value = false
  redraw()
}

function replay() {
  if (playing.value) return stopReplay()
  if (drawing.value || !canExport.value) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    redraw()
    status.value = t('已显示完整画作（减少动态效果）。', 'Showing the finished drawing (reduced motion).', '完成した絵を表示しました（動きの軽減）。')
    return
  }
  const plan = replayPlan(entries.value)
  let next = 0
  const start = performance.now()
  clearLayers()
  updateDisplay()
  playing.value = true
  status.value = ''
  function advance(timestamp) {
    let painted = 0
    while (next < plan.length && plan[next].at <= timestamp - start && painted < 300) {
      const { entry, index, finish } = plan[next++]
      if (entry.kind === 'clear') drawEntry(layers, entry)
      else paintSample(layers[entry.layer], entry, index, finish)
      painted++
    }
    if (painted) updateDisplay()
    if (next < plan.length) frame = requestAnimationFrame(advance)
    else playing.value = false
  }
  frame = requestAnimationFrame(advance)
}

function download(card) {
  if (locked.value || !canExport.value) return
  const link = document.createElement('a')
  link.download = card ? 'momo-doodle-card.png' : 'momo-doodle.png'
  link.href = (card ? makeCard(c.value) : c.value).toDataURL('image/png')
  link.click()
  status.value = t('PNG 已准备下载。', 'PNG ready to download.', 'PNG をダウンロードできます。')
}

function save() {
  if (locked.value || !canExport.value) return
  status.value = ''
  const card = makeCard(c.value)
  const thumbnail = document.createElement('canvas')
  thumbnail.width = 300
  thumbnail.height = Math.round(card.height / card.width * thumbnail.width)
  thumbnail.getContext('2d').drawImage(card, 0, 0, thumbnail.width, thumbnail.height)
  const time = new Date()
  emit('save', {
    id: globalThis.crypto?.randomUUID?.() || `doodle-${time.getTime()}`,
    date: time.toISOString(),
    title: title.value.trim() || t('未命名涂鸦', 'Untitled doodle', '無題のらくがき'),
    preview: thumbnail.toDataURL('image/png'),
    entries: entries.value,
    visible: { ...visible.value },
  })
}

function load(record, shouldReplay = false) {
  if (drawing.value) finishStroke()
  if (playing.value) stopReplay()
  history.value = { entries: record.entries, cursor: record.entries.length }
  visible.value = { ...record.visible }
  title.value = record.title
  status.value = ''
  if (shouldReplay) replay()
  else redraw()
}

defineExpose({ load })
</script>

<template>
  <section class="studio clay-card" :aria-label="t('创意画板', 'Drawing studio', 'お絵かきスタジオ')">
    <div class="studio-grid">
      <div class="toolbar">
        <fieldset :disabled="locked">
          <legend>{{ t('笔刷', 'Brushes', 'ブラシ') }}</legend>
          <div class="brushes">
            <button v-for="(label, id) in brushLabels" :key="id" type="button" :aria-pressed="brush === id" @click="brush = id">{{ label() }}</button>
          </div>
          <div class="brush-options">
            <label>
              {{ t('颜色', 'Color', '色') }}
              <input v-model="color" type="color" />
            </label>
            <label>
              {{ t('笔尖', 'Size', '太さ') }}
              <input v-model.number="size" type="range" min="2" max="56" />
              <output>{{ size }} px</output>
            </label>
          </div>
        </fieldset>
        <fieldset :disabled="locked">
          <legend>{{ t('图层', 'Layers', 'レイヤー') }}</legend>
          <div v-for="id in [...LAYERS].reverse()" :key="id" class="layer">
            <button type="button" :aria-pressed="layer === id" @click="chooseLayer(id)">{{ layerLabels[id]() }}</button>
            <label class="visibility">
              <input type="checkbox" :checked="visible[id]" :aria-label="t('显示', 'Show', '表示: ') + ' ' + layerLabels[id]()" @change="setVisibility(id, $event.target.checked)" />
              {{ t('显示', 'Show', '表示') }}
            </label>
          </div>
          <button type="button" :disabled="!canExport" @click="clearLayer">{{ t('清空当前图层', 'Clear active layer', 'このレイヤーを消去') }}</button>
        </fieldset>
      </div>
      <div class="paper-area">
        <div class="zoom">
          <label>
            {{ t('画布缩放', 'Canvas zoom', 'キャンバスの拡大') }}
            <input v-model.number="zoom" :disabled="drawing" type="range" min="100" max="250" step="5" />
            <output>{{ zoom }}%</output>
          </label>
          <button type="button" :disabled="locked" :aria-pressed="panning" @click="panning = !panning">{{ t('拖动画布', 'Pan canvas', 'キャンバスを移動') }}</button>
        </div>
        <div ref="scrollArea" class="paper-scroll" tabindex="0" :aria-label="t('缩放后的画布区域', 'Zoomed canvas area', '拡大されたキャンバス領域')">
          <div class="paper" :style="{ width: zoom + '%' }">
            <canvas
              ref="c" :class="{ 'pan-canvas': panning }" :width="WIDTH" :height="HEIGHT" tabindex="0" data-testid="drawing-canvas"
              :aria-label="t('压力感应画布', 'Pressure sensitive canvas', '筆圧対応のキャンバス')" aria-describedby="canvas-instructions"
              @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerEnd($event)"
              @pointercancel="pointerEnd($event, true)" @lostpointercapture="pointerEnd($event, true)"
              @keydown="keyHandler" @blur="canvasBlur"
            ></canvas>
            <span v-if="keyboard" aria-hidden="true" class="cursor" :style="{ left: cursor.x / WIDTH * 100 + '%', top: cursor.y / HEIGHT * 100 + '%' }"></span>
          </div>
        </div>
        <p id="canvas-instructions">
          {{ t('用触控笔、手指或鼠标作画。键盘可用方向键移动，空格落笔或提笔。', 'Draw with a pen, touch, or mouse. On the keyboard, move with the arrow keys and press Space to lower or lift the brush.', 'ペン・指・マウスで描けます。キーボードでは矢印キーで移動し、スペースで描画開始・終了。') }}
        </p>
      </div>
    </div>
    <div class="actions">
      <button type="button" :disabled="locked || !history.cursor" @click="undoStep">{{ t('撤销', 'Undo', '元に戻す') }}</button>
      <button type="button" :disabled="locked || history.cursor >= history.entries.length" @click="redoStep">{{ t('重做', 'Redo', 'やり直す') }}</button>
      <button type="button" data-testid="replay-drawing" :disabled="drawing || !canExport" @click="replay">{{ playing ? t('停止回放', 'Stop replay', '再生を停止') : t('笔迹回放', 'Replay strokes', '筆跡を再生') }}</button>
      <button type="button" data-testid="export-transparent" :disabled="locked || !canExport" @click="download(false)">{{ t('透明 PNG', 'Transparent PNG', '透過 PNG') }}</button>
      <button type="button" :disabled="locked || !canExport" @click="download(true)">{{ t('卡片 PNG', 'Card PNG', 'カード PNG') }}</button>
    </div>
    <form class="save-doodle" @submit.prevent="save">
      <label>{{ t('作品名称', 'Drawing title', '作品名') }}
        <input v-model="title" maxlength="48" :placeholder="t('例如：樱花邮局', 'E.g. Sakura Post Office', '例：桜の郵便局')" />
      </label>
      <button type="submit" data-testid="save-doodle" :disabled="locked || !canExport">{{ t('贴上涂鸦墙', 'Pin to the wall', '壁に貼る') }}</button>
    </form>
    <p v-if="status" role="status" class="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.studio { padding: clamp(14px, 3vw, 28px); }
.studio-grid { display: grid; grid-template-columns: minmax(0, 220px) minmax(0, 1fr); gap: 18px; }
.toolbar { display: grid; gap: 12px; align-content: start; }
fieldset { min-width: 0; padding: 10px; border: 1px solid var(--c-line); border-radius: 18px; }
legend { font-family: var(--font-heading); padding-inline: 5px; }
.brushes { display: flex; flex-wrap: wrap; gap: 6px; }
button { min-height: 38px; padding: 6px 12px; border-radius: 16px; background: var(--c-bg-soft); font-weight: 700; }
button:hover:not(:disabled), button[aria-pressed='true'] { background: var(--c-primary-soft); }
button:disabled { opacity: 0.5; cursor: default; }
.brush-options { display: grid; gap: 6px; margin-top: 10px; }
label { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 0.87rem; }
input[type='range'] { min-width: 50px; width: 78px; accent-color: var(--c-primary-deep); }
input[type='checkbox'] { accent-color: var(--c-primary-deep); }
input[type='color'] { background: var(--c-bg-soft); border: 1px solid var(--c-line); width: 45px; height: 30px; border-radius: 8px; cursor: pointer; }
.layer { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 6px; }
.visibility { white-space: nowrap; }
.zoom { display: flex; flex-wrap: wrap; justify-content: end; gap: 8px; padding: 0 0 8px; }
.pan-canvas { cursor: grab; }
.pan-canvas:active { cursor: grabbing; }
.paper-scroll {
  overflow: auto; max-height: min(65vh, 560px); border-radius: 18px; background: #fffafc;
  box-shadow: inset 0 0 0 2px #efcad7;
  background-image: radial-gradient(#f1dce4 1px, transparent 1px); background-size: 18px 18px;
}
.paper { position: relative; }
canvas { display: block; width: 100%; height: auto; touch-action: none; cursor: crosshair; }
canvas:focus-visible { outline-offset: -4px; }
.cursor { position: absolute; width: 12px; height: 12px; pointer-events: none; transform: translate(-50%,-50%); border: 2px solid #413449; border-radius: 50%; box-shadow: 0 0 0 1px #fff; }
#canvas-instructions { font-size: 0.82rem; margin-top: 8px; }
.actions, .save-doodle { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.save-doodle { align-items: end; }
.save-doodle input { font: inherit; background: var(--c-bg-soft); color: var(--c-text); border: 1px solid var(--c-line); border-radius: 12px; padding: 7px 10px; max-width: 100%; }
.save-doodle button { background: var(--c-primary-soft); }
.status { margin-top: 8px; }
@media (max-width: 720px) {
  .studio-grid { grid-template-columns: minmax(0, 1fr); }
  .toolbar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 440px) {
  .toolbar { grid-template-columns: minmax(0, 1fr); }
}
</style>
