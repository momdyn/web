import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { outDir: '../app', emptyOutDir: true, sourcemap: false, target: 'es2022', chunkSizeWarningLimit: 1000 },
  worker: { format: 'es' },
});
