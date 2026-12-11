<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../../i18n.js'
import ArtworkPaletteEditor from './ArtworkPaletteEditor.vue'
import { loadPaletteProjects } from './palette.js'

const groups = ref([])
const active = ref(null)
const savedCount = computed(() => groups.value.reduce((count, group) => count + group.palettes.length, 0))

function refresh() {
  const projects = loadPaletteProjects()
  groups.value = Object.entries(projects).map(([projectId, palettes]) => ({
    projectId,
    projectName: palettes[0]?.projectName || projectId,
    palettes,
  })).filter((group) => group.palettes.length)
}

function open(projectId, projectName, palette) {
  active.value = { projectId, projectName, paletteId: palette.id }
}

function close() {
  active.value = null
  refresh()
}

onMounted(() => {
  refresh()
  window.addEventListener('momo-artwork-palettes-changed', refresh)
  window.addEventListener('storage', refresh)
})

onBeforeUnmount(() => {
  window.removeEventListener('momo-artwork-palettes-changed', refresh)
  window.removeEventListener('storage', refresh)
})
</script>

<template>
  <div class="saved-palettes container">
    <header class="section-head">
      <span class="jp">カラー</span>
      <h1>{{ tr('我的调色盘', 'My palettes', 'マイパレット') }}</h1>
      <svg class="squiggle" viewBox="0 0 120 12" aria-hidden="true"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8" /></svg>
      <p class="lead">{{ tr('从作品中提取颜色，保存下来，留给下一幅作品。', 'Save colors from your artwork for the next piece.', '作品から色を保存して、次の作品に使えます。') }}</p>
    </header>

    <p v-if="!savedCount" class="empty-state">
      {{ tr('还没有保存的调色盘。打开一幅作品，点选“颜色”开始制作。', 'No palettes saved yet. Open an artwork and choose Colors to create one.', '保存したパレットはありません。作品を開いて「カラー」から作成できます。') }}
      <RouterLink to="/works">{{ tr('浏览作品', 'Browse artwork', '作品を見る') }}</RouterLink>
    </p>

    <section v-for="group in groups" :key="group.projectId" class="project-group" :aria-label="group.projectName">
      <h2>{{ group.projectName }}</h2>
      <div class="palette-grid">
        <article v-for="palette in group.palettes" :key="palette.id" class="palette-card" :data-testid="`saved-palette-${palette.id}`">
          <button type="button" class="palette-open" :aria-label="`${tr('打开', 'Open', '開く')} ${palette.name}`" @click="open(group.projectId, group.projectName, palette)">
            <span class="palette-colors" aria-hidden="true">
              <span v-for="swatch in palette.swatches" :key="swatch.id" :style="{ backgroundColor: swatch.hex }"></span>
            </span>
            <span class="palette-card-copy">
              <strong>{{ palette.name }}</strong>
              <small>{{ palette.swatches.length }} {{ tr('种颜色', 'colors', '色') }}</small>
            </span>
          </button>
        </article>
      </div>
    </section>

    <ArtworkPaletteEditor v-if="active" :key="`${active.projectId}-${active.paletteId}`" :project-id="active.projectId"
                          :project-name="active.projectName" :initial-palette-id="active.paletteId" @close="close"
    />
  </div>
</template>

<style scoped>
.saved-palettes { padding-top: 56px; padding-bottom: 72px; }
.lead { margin-top: 14px; color: var(--c-muted); }
.empty-state { display: grid; justify-items: start; gap: 10px; margin-top: 36px; padding: 24px; border-radius: 20px; background: var(--c-card); box-shadow: var(--shadow-clay); }
.empty-state a { color: var(--c-primary-deep); font-weight: 700; text-decoration: underline; }
.project-group { margin-top: 34px; }
.project-group h2 { margin-bottom: 12px; font-size: 1.3rem; }
.palette-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr)); gap: 14px; }
.palette-card { min-width: 0; overflow: hidden; border-radius: 18px; background: var(--c-card); box-shadow: var(--shadow-clay); }
.palette-open { display: block; width: 100%; text-align: start; }
.palette-colors { display: flex; height: 86px; }
.palette-colors span { flex: 1; min-width: 0; }
.palette-card-copy { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 15px; }
.palette-card-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.palette-card-copy small { flex: none; color: var(--c-muted); }
</style>
