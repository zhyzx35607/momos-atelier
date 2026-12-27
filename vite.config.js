import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: '/momos-atelier/',
  cacheDir: process.env.VITE_CACHE_DIR || 'node_modules/.vite',
  plugins: [vue()],
  test: { environment: 'jsdom', include: ['src/**/*.test.js'] },
})
