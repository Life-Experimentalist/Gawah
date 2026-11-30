import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

// The page imports the engine's wording (src/messages.js) and the demo scripts (src/demos.js)
// directly, so the screen and the server can never drift apart.
export default defineConfig({
  plugins: [react(), tailwind()],
  build: { outDir: '../public', emptyOutDir: true, sourcemap: false },
  server: { proxy: { '/api': 'http://localhost:3000', '/healthz': 'http://localhost:3000' } },
});
