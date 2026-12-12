import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* Two tools in one project. `npm run build` builds Fluid nodes (dist/),
 * `npm run build:dots` builds Dot field (dist-dots/, entry renamed to index.html). */
const dots = process.env.TOOL === 'dots';
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1200,
    outDir: dots ? 'dist-dots' : 'dist',
    rollupOptions: { input: dots ? 'dots.html' : 'index.html' },
  },
});
