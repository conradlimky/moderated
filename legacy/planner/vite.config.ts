import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { resolve } from 'path';

// Built as one self-contained HTML page so it can be embedded in the Moderated site.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  resolve: { alias: { '@shared': resolve(__dirname, 'shared') } },
});
