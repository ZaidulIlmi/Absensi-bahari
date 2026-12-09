# Frontend — React + Vite + TypeScript

Aplikasi web (PWA) untuk guru, Admin TU, dan Kepala Sekolah. Layar S01–S08 ditulis di [`docs/frontend/screens.md`](../docs/frontend/screens.md). Frontend memanggil backend hanya lewat API di [`docs/backend/api.md`](../docs/backend/api.md).

## Setup

```bash
cd frontend
npm install
npx playwright install chromium   # sekali saja, untuk tes e2e
cp .env.example .env.local        # opsional
```

## Menjalankan

```bash
npm run dev        # http://localhost:5173, /api diteruskan ke http://localhost:8000
npm run build      # hasil di dist/
```

## Tes

```bash
npm test           # Vitest (unit/komponen)
npm run coverage   # target cakupan ≥ 70% (SB9-NF-17)
npm run typecheck  # pemeriksaan TypeScript
npm run e2e        # Playwright (build + preview otomatis)
npm run screenshots  # tangkapan layar terang/gelap ke docs/frontend/img/
```

## Tema dan komponen

Warna hanya lewat token (`bg-primary`, `text-danger`, …); palet bawaan Tailwind tidak tersedia. Panduan lengkap: [`docs/frontend/design-system.md`](../docs/frontend/design-system.md).

Logo sekolah: simpan di `src/assets/logo-sd-bahari.png`.
