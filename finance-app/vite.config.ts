/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The Node proxy (server/) listens on 127.0.0.1:PROXY_PORT. The browser only talks to /api,
// so Yahoo Finance is never called directly from client code (avoids CORS / endpoint drift).
const PROXY_TARGET = `http://127.0.0.1:${process.env.PORT ?? '3001'}`;

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: PROXY_TARGET, changeOrigin: true },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'server/**/*.{test,spec}.ts'],
    css: false,
  },
});
