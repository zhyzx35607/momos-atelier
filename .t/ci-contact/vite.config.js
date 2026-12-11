import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: '/momos-atelier/',
  plugins: [vue()],
  test: { environment: 'jsdom', include: ['src/**/*.test.js'] },
})
