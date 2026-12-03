import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'cubegen-license',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/CUBEGEN.txt',
          source: readFileSync(new URL('./LICENSE', import.meta.url), 'utf8'),
        })
      },
    },
  ],
  base: '/',
  optimizeDeps: { include: ['cubejs'] },
  build: {
    target: 'es2022',
    license: { fileName: 'licenses/third-party.md' },
  },
})
