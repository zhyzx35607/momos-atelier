<script setup>
import { RouterView } from 'vue-router'
import NavBar from './components/NavBar.vue'
import SiteFooter from './components/SiteFooter.vue'
import SakuraFall from './components/SakuraFall.vue'
import CursorSparkles from './components/CursorSparkles.vue'
</script>

<template>
  <div class="app-shell">
    <SakuraFall />
    <CursorSparkles />
    <NavBar />

    <main class="page-main">
      <RouterView v-slot="{ Component }">
        <Transition name="star-wipe" mode="out-in">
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
