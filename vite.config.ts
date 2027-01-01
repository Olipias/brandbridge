import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

declare const process: { env: Record<string, string | undefined> };

const isOfflineSingleFile = process.env.OFFLINE_SINGLEFILE === '1';
const basePath = process.env.VITE_BASE_PATH || (isOfflineSingleFile ? './' : '/');

export default defineConfig({
  base: basePath,
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    watch: {
      ignored: ['**/src/data/upstream/**'],
    },
  },
  build: {
    outDir: isOfflineSingleFile ? 'dist-offline' : 'dist',
    sourcemap: false,
    cssCodeSplit: !isOfflineSingleFile,
    rollupOptions: isOfflineSingleFile
      ? {
          output: {
            inlineDynamicImports: true,
            format: 'iife',
            name: 'BrandBridgeOfflineApp',
          },
        }
      : undefined,
  },
});
