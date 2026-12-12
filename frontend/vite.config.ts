/// <reference types="vitest/config" />
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { contentSecurityPolicy, securityHeaders } from './src/security/headers.ts';
import { pwaManifest } from './src/pwa/manifest.ts';

// SB9-NF-15: harus jalan di Chrome, Firefox, Safari; Android 9+ dan iOS 14+.
// Target build diturunkan ke Safari 14 (bawaan Vite hanya Safari 16+). Lihat docs/decisions.md D-12.
const BROWSER_TARGETS = ['es2020', 'chrome87', 'edge88', 'firefox78', 'safari14', 'ios14'];

// F-11 (D-45): file wasm onnxruntime-web disajikan di /ort/ dan model ONNX di /models/.
const ORT_DIR = resolve(import.meta.dirname, 'node_modules/onnxruntime-web/dist');
const ORT_FILES = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];
const MODELS_DIR = process.env.SB9_ML_MODELS_DIR ?? resolve(import.meta.dirname, '../ml/models');
const MIME: Record<string, string> = { '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.onnx': 'application/octet-stream' };

function serveFrom(prefix: string, folder: string, allowed: (name: string) => boolean): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = (req.url ?? '').split('?')[0];
    if (!url.startsWith(prefix)) return next();
    const name = decodeURIComponent(url.slice(prefix.length));
    const path = resolve(folder, name);
    if (!allowed(name) || name.includes('/') || name.includes('\\') || !existsSync(path)) {
      res.statusCode = 404;
      return res.end();
    }
    const ext = name.slice(name.lastIndexOf('.'));
    res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
    res.setHeader('Content-Length', String(statSync(path).size));
    createReadStream(path).pipe(res);
  };
}

/** Pengembangan & pratinjau: /ort/* dari node_modules, /models/*.onnx dari ml/models (produksi: Nginx). */
function offlineAssets(): Plugin {
  const install = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use(serveFrom('/ort/', ORT_DIR, (n) => ORT_FILES.includes(n)));
    server.middlewares.use(serveFrom('/models/', MODELS_DIR, (n) => n.endsWith('.onnx')));
  };
  return {
    name: 'sb9-offline-assets',
    configureServer: install,
    configurePreviewServer: install,
    generateBundle() {
      for (const file of ORT_FILES) {
        this.emitFile({ type: 'asset', fileName: `ort/${file}`, source: readFileSync(resolve(ORT_DIR, file)) });
      }
    },
  };
}

/**
 * F-17 (SB9-NF-08, D-51): CSP dari satu sumber (src/security/headers.ts).
 * - build: <meta http-equiv="Content-Security-Policy"> di awal <head> index.html (tetap berlaku
 *   bila halaman dibuka dari cache service worker);
 * - `vite preview`: header keamanan yang sama dengan Nginx produksi.
 * Server pengembangan (`npm run dev`) sengaja tanpa CSP: HMR React memakai skrip sebaris.
 */
function securityPolicy(apiBaseUrl: string): Plugin {
  return {
    name: 'sb9-security-policy',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (ctx.server) return html;
        // Tepat setelah <meta charset> (charset tetap paling awal), sebelum skrip apa pun.
        const meta = `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy({ apiBaseUrl, forMeta: true })}" />`;
        const withMeta = html.replace(/(<meta charset="UTF-8" \/>)/, `$1\n    ${meta}`);
        if (withMeta === html) throw new Error('F-17: <meta charset="UTF-8" /> tidak ditemukan di index.html');
        return withMeta;
      },
    },
    configurePreviewServer(server) {
      const headers = securityHeaders({ apiBaseUrl });
      server.middlewares.use((_req, res, next) => {
        for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
        next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendUrl = env.VITE_DEV_BACKEND_URL || 'http://localhost:8000';

  return {
    plugins: [
      react(),
      offlineAssets(),
      securityPolicy(env.VITE_API_BASE_URL || '/api'),
      // F-11: PWA — aplikasi tetap terbuka tanpa internet (cangkang aplikasi + wasm ORT di-cache).
      // Model ONNX disimpan aplikasi sendiri di Cache Storage "sb9-models" setelah dicek SHA-256.
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'script',
        manifest: pwaManifest,
        workbox: {
          // D-55: font Plus Jakarta Sans ikut di-cache, hanya huruf Latin (subset lain tidak dipakai).
          globPatterns: ['**/*.{js,mjs,css,html,png,svg,ico,wasm}', 'assets/plus-jakarta-sans-latin*-wght-normal-*.woff2'],
          maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/models\//, /^\/ort\//],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    build: {
      target: BROWSER_TARGETS,
      cssTarget: BROWSER_TARGETS,
      // D-55: berkas font tidak pernah disisipkan sebagai data: (CSP font-src 'self' menolaknya).
      assetsInlineLimit: (filePath: string) => (filePath.endsWith('.woff2') ? false : undefined),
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
        exclude: [
          'src/**/*.test.{ts,tsx}',
          'src/test/**',
          'src/main.tsx',
          'src/vite-env.d.ts',
          // Hanya jalan di browser sungguhan (kanvas, Cache Storage, wasm); diuji lewat Playwright.
          'src/offline/browser.ts',
          'src/ml/testPhotos.ts',
        ],
        thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
      },
    },
  };
});
