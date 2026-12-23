import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: true
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      // index.html is the Babylon game until the Three.js one replaces it.
      input: ['index.html', 'three.html'].map((page) => resolve(process.cwd(), page)),
      output: {
        manualChunks(id) {
          if (id.includes('@babylonjs/core')) {
            return 'babylon-core'
          }

          if (id.includes('/systems/ui/panels/')) {
            return 'ui-panels'
          }
        },
      },
    },
  }
})
