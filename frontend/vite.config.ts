/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// SB9-NF-15: harus jalan di Chrome, Firefox, Safari; Android 9+ dan iOS 14+.
// Target build diturunkan ke Safari 14 (bawaan Vite hanya Safari 16+). Lihat docs/decisions.md D-12.
const BROWSER_TARGETS = ['es2020', 'chrome87', 'edge88', 'firefox78', 'safari14', 'ios14'];

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendUrl = env.VITE_DEV_BACKEND_URL || 'http://localhost:8000';

  return {
    plugins: [react()],
    build: {
      target: BROWSER_TARGETS,
      cssTarget: BROWSER_TARGETS,
    },
    server: {
      port: 5173,
      // Saat pengembangan, /api diteruskan ke FastAPI agar tidak perlu CORS.
      proxy: {
        '/api': { target: backendUrl, changeOrigin: true },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
        thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
      },
    },
  };
});
