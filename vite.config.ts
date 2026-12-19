import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { offlinePlugin } from './scripts/offline-plugin';
import { pdfResources } from './scripts/pdf-resources';

export default defineConfig({
  plugins: [pdfResources(), offlinePlugin()],
  // Relative asset paths, so the build works from any folder (static hosting, file://).
  base: './',
  // Pre-bundled up front: importing a PDF must not make the dev server reload the page mid-dialog.
  optimizeDeps: { include: ['pdfjs-dist', 'ag-psd'] },
  server: {
    port: 5190,
    strictPort: true,
    // Godot can hold its sample ZIP open while the Inkflo dev server is running.
    watch: { ignored: ['**/examples/godot-reader', '**/examples/godot-reader/**'] },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        selfcheck: resolve(__dirname, 'selfcheck.html'),
      },
    },
  },
});
