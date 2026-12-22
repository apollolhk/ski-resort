import { readdirSync, statSync } from 'node:fs';
import { defineConfig } from 'vite';

const hdDir = new URL('./winter/hd/', import.meta.url);
const hdBytes = readdirSync(hdDir).reduce((n, f) => n + statSync(new URL(f, hdDir)).size, 0);

export default defineConfig({
  base: './',
  define: { HD_BYTES: hdBytes },
  // 解碼器用相對網址找 wasm，不能被預先打包搬走
  optimizeDeps: { exclude: ['three/examples/jsm/loaders/KTX2Loader.js'] },
  assetsInclude: ['**/*.ktx2'],
  build: {
    target: ['safari16.4', 'chrome115'],
    rollupOptions: { input: ['index.html', 'lab.html'] },
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
