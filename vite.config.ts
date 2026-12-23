import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { defineConfig, type Plugin } from 'vite'

/** Shrink the new game's models in the built site. Few hosts do it for `.glb`. `src/render/unpack.ts` undoes it. */
function packModels(): Plugin {
  let out = ''
  return {
    name: 'pack-models',
    apply: 'build',
    configResolved: (config) => { out = resolve(config.root, config.build.outDir) },
    closeBundle() {
      for (const folder of ['characters', 'env'].map((name) => join(out, 'assets', name))) {
        for (const name of readdirSync(folder)) if (name.endsWith('.glb')) writeFileSync(join(folder, name), gzipSync(readFileSync(join(folder, name)), { level: 9 }))
      }
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [packModels()],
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
