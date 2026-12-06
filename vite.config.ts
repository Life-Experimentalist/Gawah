import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'

export default defineConfig({
  server: { port: 3000 },
  // NITRO_PRESET picks the target: node-server (default) or cloudflare_module.
  plugins: [
    tanstackStart(),
    nitro({
      features: { websocket: true },
      // The voice relay for Vertex is a WebSocket, which TanStack's file routes cannot upgrade.
      handlers: [{ route: '/api/live/relay', handler: './src/server/live-relay.ts' }],
    }),
    viteReact(),
  ],
})
