import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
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
