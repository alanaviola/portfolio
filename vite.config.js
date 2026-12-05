import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Two pages: the homepage and the Road to a Triathlon page at /triathlon/.
// Vite builds both into dist/, and Vercel serves dist/triathlon/index.html at /triathlon/.
export default defineConfig({
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        triathlon: resolve(import.meta.dirname, 'triathlon/index.html'),
      },
    },
  },
})
