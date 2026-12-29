import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: { main: 'index.html', rig: 'rig.html' },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/phaser')) return 'phaser'
          if (id.includes('node_modules')) return 'vendor'
          if (id.includes('src/game/config')) return 'game-config'
          if (id.includes('src/game/')) return 'game-engine'
        },
      },
    },
  },
  server: { host: true, port: 5173 },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**'],
  },
})
