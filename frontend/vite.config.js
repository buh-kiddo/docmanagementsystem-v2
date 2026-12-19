import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.BACKEND_URL || 'http://localhost:5000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // Listen on the local network too, so phones on the same Wi-Fi can open the app.
    host: true,
    proxy: {
      '/api': backend,
      '/uploads': backend
    }
  },
  preview: { port: 3000, host: true },
  build: {
    // The backend serves this folder in production.
    outDir: 'build',
    chunkSizeWarningLimit: 1500
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false
  }
});
