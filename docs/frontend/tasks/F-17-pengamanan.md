# F-17 — Pengamanan (Frontend)

- Tanggal: 2026-12-11
- Status: Selesai. Bagian backend (HTTPS wajib, header API, error seragam, batas isian, cek ulang hak akses) ada di [laporan backend](../../backend/tasks/F-17-pengamanan.md).
- Kode spesifikasi: SB9-NF-08 (utama), SB9-NF-05, SB9-NF-06, SDBM-UI-03
- Referensi C300: 3.6 (keamanan), semua layar S01–S08 (dijalankan di bawah CSP)

## Tes yang ditulis lebih dulu

| Berkas | Kasus |
|---|---|
| `src/security/headers.test.ts` (Vitest, 8 tes) | Semua sumber hanya `'self'`; tidak ada `*`, `http:`, atau `https:` bebas. Tanpa `'unsafe-inline'`/`'unsafe-eval'`; `script-src 'self' 'wasm-unsafe-eval'`; `style-src 'self'`. PDF `blob:` dan gambar `data:`/`blob:` boleh. Versi `<meta>` tanpa `frame-ancestors`. API di domain lain → hanya asalnya yang ditambahkan ke `connect-src`; alamat relatif atau rusak → `'self'` saja. Kamera dan lokasi `(self)`, mikrofon mati. Header nosniff/DENY/no-referrer/COOP. **Setiap header sama persis dengan `add_header` di contoh Nginx** |
| `e2e/security.spec.ts` (Playwright, 3 tes) | `vite preview` mengirim semua header di `/`, `/masuk`, `/registerSW.js`. `index.html` memuat CSP `<meta>` sebelum skrip apa pun, dan tidak ada skrip sebaris. Skrip sebaris yang disisipkan tidak jalan dan `fetch` ke domain luar diblokir (pelanggaran `script-src-elem` dan `connect-src` tercatat) |
| `e2e/test.ts` (fixture otomatis) | Mencatat event `securitypolicyviolation` dan pesan konsol CSP di **setiap** tes e2e; tes gagal bila ada. Ke-23 spesifikasi lama diubah mengimpor `test` dari sini (24 dengan `security.spec.ts`) |
| `src/auth/api.test.ts` (+1) | 422 seragam `invalid_field` dari backend → pesan server dan `field` diteruskan |

**Hasil pertama dijalankan (sebelum kode):**
- Vitest: `headers.test.ts` gagal (modul `./headers` belum ada).
- Playwright: build gagal TS2307 (`../src/security/headers` belum ada), jadi ketiga tes keamanan gagal.

Saat kode dibuat:
- `<meta>` sempat disisipkan Vite sebelum `<meta charset>` dengan tanda kutip di-escape (`&#39;`). Diganti dengan penyisipan manual tepat setelah charset.
- Tes "skrip sebaris diblokir" menerima setiap pelanggaran dua kali, karena header dan `<meta>` sama-sama berlaku. Tes diubah membandingkan jenis pelanggaran yang unik.
- Fixture terbukti menangkap pelanggaran: percobaan pertama tes tersebut gagal dengan 47 pesan CSP sebelum dikosongkan.

## Yang dibangun

- `src/security/headers.ts`: `contentSecurityPolicy({ apiBaseUrl, forMeta })`, `securityHeaders()`, `PERMISSIONS_POLICY`. Tanpa JSX/DOM, jadi bisa dipakai `vite.config.ts` dan Playwright.
- `vite.config.ts`, plugin `sb9-security-policy`:
  - build: CSP `<meta>` setelah `<meta charset>`; build gagal bila charset tidak ditemukan;
  - `vite preview`: header keamanan;
  - server pengembangan tanpa CSP.
- `tsconfig.node.json`: `allowImportingTsExtensions` (impor `./src/security/headers.ts` dari konfigurasi Vite tanpa peringatan `configLoader`).
- `e2e/test.ts` + perubahan impor di semua spesifikasi e2e.

## File yang dibuat / diubah

- Baru:
  - `frontend/src/security/headers.ts`, `headers.test.ts`
  - `frontend/e2e/test.ts`, `frontend/e2e/security.spec.ts`
- Diubah:
  - `frontend/vite.config.ts`, `frontend/tsconfig.node.json`, `frontend/src/auth/api.test.ts`
  - `frontend/e2e/*.spec.ts` (impor `test`)
  - `frontend/README.md`
- Dokumen:
  - `docs/frontend/{design-system,offline,CHANGELOG}.md`
  - `docs/decisions.md` (D-51, butir frontend), `docs/traceability.md`, `docs/backend/security.md` (rujukan)
  - `BUILD_PLAN.md` (F-17 dicentang)

## Perubahan database / API / model

Tidak ada. Frontend kini menerima bentuk 422 seragam dari backend F-17; kode lama (`src/auth/api.ts`) sudah mendukungnya sejak F-05.

## Cara menjalankan dan mencoba

```bash
cd frontend
npx vitest run src/security
npx playwright test e2e/security.spec.ts
npm run build && npm run preview     # lalu: curl -I http://localhost:4173/  → content-security-policy, x-frame-options, …
```

## Hasil pengujian

- Vitest: **564 lulus**, 0 gagal (50 berkas).
- Cakupan:
  - keseluruhan: baris 97,65%, pernyataan 95,5%, cabang 88,78%, fungsi 94,35%;
  - `src/security`: fungsi dan cabang 100%.
- Playwright:
  - **77 lulus**, 61 dilewati (60 tangkapan layar tanpa `SCREENSHOTS=1`, 1 butuh backend);
  - dengan `SCREENSHOTS=1`, ke-60 tes tangkapan layar juga **lulus tanpa pelanggaran CSP**. Gambar yang dihasilkan sama dengan versi di repo dan tidak di-commit ulang, karena tampilan tidak berubah.
- Dengan demikian semua layar S01–S08 berjalan di bawah CSP tanpa pelanggaran, dalam mode terang dan gelap, di komputer dan HP. Itu termasuk onnxruntime-web (rekam wajah, absen tanpa internet), grafik Recharts (S05, S08), pratinjau PDF kartu QR (S07), dan kamera pindai kartu.
- `npm run typecheck` bersih.
- Backend 664 lulus (cakupan 99%), ML 99 lulus.
- Uji terhadap target C200, SB9-NF-08:
  - sisi frontend: hanya memanggil API di domain yang sama, dan halaman tidak bisa dibingkai atau disisipi skrip;
  - HTTPS/TLS 1.3 dijaga Nginx + backend (laporan backend).

## Keputusan dan penyimpangan

D-51 (butir frontend):
- CSP satu sumber di tiga tempat (`<meta>`, preview, Nginx);
- `<meta>` tetap dipasang agar halaman dari cache service worker terlindungi;
- hanya `'wasm-unsafe-eval'`, `blob:`, dan `data:` sebagai pengecualian;
- pengembangan tanpa CSP, dijaga tes e2e.

## Masalah yang diketahui / pekerjaan lanjutan

- Tidak ada layar baru, jadi `screens.md` tidak berubah.
- Firefox dan Safari belum diuji di bawah CSP. Playwright baru memakai Chromium; WebKit/Firefox ditambahkan di F-19.
- Header HSTS frontend dipasang Nginx. Uji di server sungguhan (sertifikat, `curl -I https://…`) di F-20.
