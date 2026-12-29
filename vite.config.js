import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: { output: { manualChunks(id) {
      if (id.includes('node_modules/phaser')) return 'phaser'
      if (id.includes('node_modules')) return 'vendor'
    } } },
  },
  server: { host: true, port: 5173 },
})
