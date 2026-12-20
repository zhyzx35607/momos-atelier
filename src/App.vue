<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { tr } from './i18n.js'
import CommandPalette from './components/CommandPalette.vue'
import { RouterView, useRoute } from 'vue-router'
import NavBar from './components/NavBar.vue'
import SiteFooter from './components/SiteFooter.vue'
import SakuraFall from './components/SakuraFall.vue'
import CursorSparkles from './components/CursorSparkles.vue'
const commandsOpen = ref(false)
const route = useRoute()
let routeEntryPending = false

watch(() => route.fullPath, () => {
  routeEntryPending = true
})

function focusMainAfterRouteEnter() {
  if (!routeEntryPending) return
  routeEntryPending = false
  document.getElementById('main-content')?.focus()
}

function commandShortcut(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    commandsOpen.value = !commandsOpen.value
  }
}
function skipToContent() {
  document.getElementById('main-content')?.focus()
}
onMounted(() => window.addEventListener('keydown', commandShortcut))
onBeforeUnmount(() => window.removeEventListener('keydown', commandShortcut))
</script>

<template>
  <div class="app-shell">
    <SakuraFall />
    <CursorSparkles />
    <a class="skip-link" href="#main-content" @click.prevent="skipToContent">{{ tr('跳到正文', 'Skip to content', '本文へスキップ') }}</a>
    <NavBar @commands="commandsOpen = true" />
    <CommandPalette v-model="commandsOpen" />

    <main id="main-content" class="page-main" tabindex="-1">
      <RouterView v-slot="{ Component }">
        <Transition name="star-wipe" mode="out-in" @after-enter="focusMainAfterRouteEnter">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>

    <SiteFooter />
  </div>
</template>

<style>
.page-main {
  min-height: 60vh;
}

/* 星星擦除式页面过渡 */
.star-wipe-enter-active {
  transition: opacity 0.45s ease, transform 0.5s var(--spring), clip-path 0.55s ease;
}
.star-wipe-leave-active {
  transition: opacity 0.25s ease, transform 0.3s ease;
}
.star-wipe-enter-from {
  opacity: 0;
  transform: translateY(28px) scale(0.985);
  clip-path: circle(0% at 50% 12%);
}
.star-wipe-enter-to {
  clip-path: circle(140% at 50% 12%);
}
.star-wipe-leave-to {
  opacity: 0;
  transform: translateY(-14px);
}
</style>
