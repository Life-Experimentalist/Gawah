import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'

export default defineConfig({
  server: { port: 3000 },
  // NITRO_PRESET picks the target: node-server (default) or cloudflare_module.
  plugins: [tanstackStart(), nitro(), viteReact()],
})
