import { defineConfig } from 'vite';
export default defineConfig({
  root: 'client',
  esbuild: { jsx: 'automatic' },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
  build: { outDir: '../dist/client', emptyOutDir: true },
});
