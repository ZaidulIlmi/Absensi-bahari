# F-00 — Penyiapan proyek (Frontend)

- Tanggal: 2026-12-09
- Status: Selesai (untuk bagian frontend)
- Kode spesifikasi: SB9-NF-17 (juga menyentuh SB9-NF-15, SDBM-UI-01)
- Referensi C300: 3.1 (Browser HP Guru, Browser Komputer Sekolah)

## Tes yang ditulis lebih dulu
| File | Kasus | Hasil pertama |
|---|---|---|
| `frontend/src/App.test.tsx` (Vitest) | menampilkan judul "Sistem Informasi Kehadiran"; menampilkan nama sekolah | **Gagal** — `Failed to resolve import "./App"` |
| `frontend/e2e/smoke.spec.ts` (Playwright) | judul tab memuat "SD Bahari Muhammadiyah 9"; `<html lang="id">`; judul halaman tampil | Ditulis sebelum kode, tetapi **tidak dijalankan sebelum kode ada** (Chromium belum terpasang saat itu). Dicatat sebagai penyimpangan dari AGENTS.md 4.2. |

## Yang dibangun
- Kerangka Vite + React + TypeScript (strict, `noUnusedLocals`), Tailwind CSS v4 lewat `@tailwindcss/vite`.
- Halaman sementara tanpa warna langsung (token warna menyusul di F-01).
- `index.html` berbahasa Indonesia, judul tab berisi nama sekolah.
- Proxy `/api` → `VITE_DEV_BACKEND_URL` (bawaan `http://localhost:8000`).
- Vitest (jsdom, Testing Library, jest-dom), coverage v8 dengan batas 70%.
- Playwright: build + preview otomatis di port 4173, proyek Chromium.

## File yang dibuat / diubah
- `frontend/package.json`, `frontend/package-lock.json`, `frontend/.env.example`, `frontend/README.md`
- `frontend/vite.config.ts`, `frontend/playwright.config.ts`
- `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`
- `frontend/index.html`, `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/index.css`
- `frontend/src/test/setup.ts`, `frontend/src/App.test.tsx`, `frontend/e2e/smoke.spec.ts`
- `docs/frontend/CHANGELOG.md`

## Perubahan database / API / model
Tidak ada.

## Cara menjalankan dan mencoba
```bash
cd frontend
npm install
npx playwright install chromium
npm run dev          # http://localhost:5173
npm run coverage
npm run typecheck
npm run e2e
```

## Hasil pengujian
- Vitest: **2 lulus, 0 gagal, cakupan 100%** (statement, cabang, fungsi, baris).
- Playwright (Chromium): **1 lulus, 0 gagal**.
- `npm run typecheck`: tanpa error. `npm run build`: berhasil (JS 219 kB / 68,6 kB gzip).
- Uji terhadap target C200: SB9-NF-17 terpenuhi. SB9-NF-15 baru Chromium (Firefox/WebKit di F-19).

## Keputusan dan penyimpangan
- Playwright hanya Chromium untuk saat ini (D-08 butir 5).
- Tailwind v4 (D-08 butir 6).
- Tes e2e tidak dijalankan dalam keadaan gagal sebelum kode ditulis (lihat tabel di atas).

## Masalah yang diketahui / pekerjaan lanjutan
- Logo sekolah (`src/assets/logo-sd-bahari.png`) belum ada — perlu file logo dari sekolah untuk F-01.
- Linter frontend (ESLint) belum dipasang; untuk sekarang pemeriksaan memakai `tsc` strict. Pertimbangkan di F-01.
- Versi yang terpasang sangat baru (TypeScript 7, Vite 8, Vitest 5); pantau kompatibilitas plugin PWA (vite-plugin-pwa) saat F-11.
