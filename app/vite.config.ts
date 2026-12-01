import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// `npm run preview` sends the same security headers as the live site, so they can be tested before a release.
const live = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const headers = Object.fromEntries((live.services.app.headers[0].headers as { key: string; value: string }[]).map((h) => [h.key, h.value]))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  preview: { headers },
  build: { chunkSizeWarningLimit: 1500 },
})
