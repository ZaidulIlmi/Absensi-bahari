# Frontend — React + Vite + TypeScript

Aplikasi web (PWA) untuk guru, Admin TU, dan Kepala Sekolah. Layar S01–S08 ditulis di [`docs/frontend/screens.md`](../docs/frontend/screens.md). Frontend memanggil backend hanya lewat API di [`docs/backend/api.md`](../docs/backend/api.md).

## Setup

```bash
cd frontend
npm install
npx playwright install chromium firefox webkit   # sekali saja, untuk tes e2e (F-19)
cp .env.example .env.local        # opsional
```

## Menjalankan

```bash
npm run dev        # http://localhost:5173, /api diteruskan ke http://localhost:8000
npm run build      # hasil di dist/ (index.html membawa CSP <meta>, F-17)
npm run preview    # build dengan header keamanan yang sama dengan Nginx produksi
```

`npm run dev` sengaja tanpa CSP (HMR memakai skrip sebaris). Aturan CSP untuk komponen: [`docs/frontend/design-system.md` bagian 9](../docs/frontend/design-system.md).

## Tes

```bash
npm test           # Vitest (unit/komponen)
npm run coverage   # target cakupan ≥ 70% (SB9-NF-17)
npm run typecheck  # pemeriksaan TypeScript
npm run e2e        # Playwright (build + preview otomatis); impor `test` dari e2e/test.ts — tes gagal bila ada pelanggaran CSP
npm run screenshots  # tangkapan layar terang/gelap ke docs/frontend/img/
```

Sejak F-19 `npm run e2e` menjalankan 5 proyek Playwright (SB9-NF-15): `chromium`, `firefox`, `webkit` (Safari), `android` (Pixel 5) dan `iphone` (iPhone 12). Satu proyek saja: `npx playwright test --project=webkit`. Di komputer yang lambat batasi worker, mis. `--workers=3`.

- `e2e/accessibility.spec.ts`: semua layar (`e2e/screens.ts`) diperiksa axe-core WCAG 2.1 AA di mode terang dan gelap, huruf ≥ 16 px, target sentuh ≥ 48×48 px dengan jarak ≥ 8 px, tanpa gulir samping di 360/768/1366 px, tabel ≤ 25 baris.
- `e2e/camera.spec.ts`: kamera dan kotak bidik di setiap peramban.
- Spesifikasi yang butuh video kamera tiruan dari berkas hanya jalan di Chromium (`CHROMIUM_ONLY` di `playwright.config.ts`).
- Uji di HP sungguhan (Android 9+, iOS 14+): protokol di [`docs/frontend/tasks/F-19-uji-browser-dan-aksesibilitas.md`](../docs/frontend/tasks/F-19-uji-browser-dan-aksesibilitas.md).

## Tema dan komponen

Warna hanya lewat token (`bg-primary`, `text-danger`, …); palet bawaan Tailwind tidak tersedia. Panduan lengkap: [`docs/frontend/design-system.md`](../docs/frontend/design-system.md).

Logo sekolah: `src/assets/logo-sd-bahari.png` (logo resmi, D-13). Favicon dan ikon PWA di `public/` dibuat dari logo itu; lihat `src/assets/README.md` bila logo diganti.
