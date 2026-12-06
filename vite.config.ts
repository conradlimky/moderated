import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { dataAge } from './scripts/data-age';

// Saved data lives in the browser's storage for this exact address, so the port never changes:
// if 5173 is taken, the server stops instead of moving to another port (and an empty plan).
const PORT = 5173;

export default defineConfig({
  // dev only: warns when courses.json is more than a week old
  plugins: [react(), dataAge(resolve(__dirname, 'shared/data/courses.json'))],
  resolve: { alias: { '@shared': resolve(__dirname, 'shared') } },
  server: {
    port: PORT,
    strictPort: true,
    // the old build is kept for reference until the final cleanup; don't watch it
    watch: { ignored: ['**/backup/**', '**/legacy/**'] },
  },
  preview: { port: PORT, strictPort: true },
  // only the app's own page is scanned for dependencies, not the old HTML files
  optimizeDeps: { entries: ['index.html'] },
});
