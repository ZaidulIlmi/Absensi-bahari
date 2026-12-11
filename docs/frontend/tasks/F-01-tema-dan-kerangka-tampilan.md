# F-01 — Tema dan kerangka tampilan (Frontend)

- Tanggal: 2026-12-09
- Status: Selesai. Logo resmi dipasang 2026-12-11 (D-13), bersama favicon dan ikon PWA.
- Kode spesifikasi: SB9-NF-14, SB9-NF-15, SDBM-UI-01, SDBM-UI-03, SDBM-UI-05
- Referensi C300: 3.4 (tampilan), layar S01–S08 (menu dan rute sementara)

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/theme/tokens.test.ts` | 12 token sesuai AGENTS.md (terang & gelap); `index.css` berisi nilai yang sama di `:root`, blok `prefers-color-scheme`, dan `[data-theme='dark']`; Tailwind hanya punya warna token |
| `src/theme/contrast.test.ts` | rumus kontras benar (21:1, 1:1, 3 digit, kode salah ditolak); 20 pasangan × 2 mode ≥ 4,5:1 |
| `src/theme/ThemeProvider.test.tsx` | ikut perangkat (terang/gelap); tombol ganti + tersimpan; pilihan tersimpan dipakai; nilai rusak diabaikan; ikut perubahan perangkat; berhenti ikut setelah pilih manual; localStorage diblokir tidak error; `useTheme` di luar provider memberi pesan |
| `src/components/StatusMessage.test.tsx` | hijau/kuning/merah + ikon + role; merah bukan pink; ikon `aria-hidden`; label "Gagal:" terbaca; judul opsional |
| `src/components/DataTable.test.tsx` | batas 25; 60 baris → 25/25/10; tombol nonaktif di ujung; `pageSize` 50 → 25; satu halaman tanpa tombol; kosong → "Belum ada data"; data berkurang → halaman sah; caption |
| `src/components/Logo.test.tsx` | gambar bila file ada; pengganti bila belum; nama aksesibel |
| `src/layout/AppShell.test.tsx` | menu per peran (admin/kepsek/guru); tanpa absen pulang; kode layar S02–S08; header berlogo + tombol tema; menu aktif `aria-current`; tombol menu HP buka/tutup |
| `src/test/no-hardcoded-colors.test.ts` | tidak ada hex, `rgb()`, `bg-[#…]`, atau palet bawaan Tailwind di komponen |
| `src/test/font-size.test.ts` *(ditambahkan sebelum kode komponen)* | `html` 16 px; tidak ada `text-xs`, `text-sm`, `text-[…]` |
| `e2e/theme.spec.ts` (Playwright) | warna latar/teks nyata terang & gelap; header biru; tombol tema tersimpan setelah reload; huruf ≥ 16 px; semua tombol/menu/label ≥ 48×48 px; HP 375 px: menu di balik tombol, tanpa gulir menyamping; komputer: menu samping; tabel 25 baris; ganti peran mengubah menu; buka menu → halaman sementara |

**Hasil pertama dijalankan (sebelum kode):**
- Vitest: **8 file gagal**, 1 lulus (tes lama `App.test.tsx`). 7 file gagal karena modul belum ada (`./tokens`, `./ThemeProvider`, `./StatusMessage`, dll.), 1 gagal karena belum ada file komponen untuk diperiksa.
- Playwright: **gagal** — server uji tidak bisa dibangun (`tailwind.config.ts` mengimpor `src/theme/tailwindColors.ts` yang belum ada).

## Yang dibangun

- Token warna terang/gelap (`tokens.ts` + variabel CSS), Tailwind dibatasi hanya warna token, skala huruf mulai 16 px, ukuran sentuh 48 px.
- Mode gelap: ikut perangkat, tombol ganti manual, simpan di localStorage dengan try/catch, skrip `theme-init.js` anti-kedip.
- Komponen: `ThemeToggle`, `StatusMessage`, `Button`, `DataTable`, `Logo`, `Icon`.
- Kerangka `AppShell` responsif dengan menu per peran, React Router dengan halaman sementara untuk semua menu, halaman pratinjau tema.
- Target build Safari 14 / iOS 14 dan `browserslist`.
- Skrip `npm run screenshots` untuk tangkapan layar dokumentasi.

## File yang dibuat / diubah

- Baru: `src/theme/{tokens,contrast,tailwindColors}.ts`, `src/theme/ThemeProvider.tsx`, `src/components/{Button,DataTable,Logo,StatusMessage,ThemeToggle,icons}.tsx`, `src/layout/{AppShell.tsx,navigation.ts}`, `src/pages/{PreviewPage,PlaceholderPage}.tsx`, `src/assets/README.md`, `public/theme-init.js`, `tailwind.config.ts`, `postcss.config.js`, `src/test/matchMedia.ts`, semua file tes di atas, `e2e/theme.spec.ts`, `e2e/screenshots.spec.ts`
- Diubah: `src/App.tsx`, `src/index.css`, `src/test/setup.ts`, `index.html`, `vite.config.ts`, `package.json` (+ lock), `tsconfig.app.json`, `tsconfig.node.json`, `README.md` (frontend)
- Dok: `docs/frontend/{design-system,screens,CHANGELOG}.md`, `docs/frontend/img/f01-*.png`, `docs/decisions.md`, `docs/traceability.md`

## Perubahan database / API / model
Tidak ada.

## Cara menjalankan dan mencoba

```bash
cd frontend
npm install
npm run dev              # http://localhost:5173 → coba tombol bulan/matahari, pilih peran, perkecil jendela
npm run coverage
npm run typecheck
npm run e2e
npm run screenshots      # perbarui gambar di docs/frontend/img/
```

## Hasil pengujian

- Vitest: **121 lulus, 0 gagal**, cakupan **96,5% statement, 93,8% cabang, 93,9% fungsi, 97,2% baris** (batas 70%).
- Playwright (Chromium): **12 lulus, 0 gagal** (11 tes F-01 + 1 tes asap F-00); tangkapan layar 4 lulus.
- `npm run typecheck`: tanpa error. `npm run build`: berhasil (JS 271 kB / 86 kB gzip, CSS 11,8 kB).
- Uji terhadap target C200:
  - SB9-NF-14: 20 pasangan × 2 mode semuanya ≥ 4,5:1; terendah 4,70:1 (`accent` di atas `accent-soft`, terang).
  - SDBM-UI-01: huruf dasar 16 px (dicek di browser); semua tombol/menu/label ≥ 48×48 px (dicek di browser).
  - SDBM-UI-03: tiga varian pesan selalu warna + ikon + teks.
  - SDBM-UI-05: tabel 25 baris/halaman; tanpa gulir menyamping di 375 px.
  - SB9-NF-15: baru Chromium; Safari/Firefox dan HP sungguhan di F-19.

## Keputusan dan penyimpangan

- **Tailwind v3.4, bukan v4**, dan target build Safari 14 — demi iOS 14+ (D-12). Mengganti D-08 butir 6.
- Logo pengganti selama file asli belum ada (D-13).
- Menu per peran disusun dari BUILD_PLAN karena Tabel 3.7 C300 tidak ada di repo (D-14).
- Halaman pratinjau di `/` dengan pemilih peran, sementara sampai F-03 (D-15).
- Pasangan `primary` di atas `on-primary` ditambahkan ke daftar kontras (dipakai pengganti logo).
- Tes CSS membaca `src/index.css` dari disk karena Vitest mengosongkan impor CSS, termasuk `?raw`.

## Masalah yang diketahui / pekerjaan lanjutan

- ~~File logo asli belum ada~~ → selesai 2026-12-11: logo resmi di `frontend/src/assets/logo-sd-bahari.png`, ikon di `public/`, tes `src/brand.test.ts` (8 kasus, gagal dulu karena berkas dan `src/pwa/manifest.ts` belum ada), tangkapan layar diperbarui.
- Header mode gelap memakai biru muda `#5AA9F0` (sesuai token); bila mitra merasa terlalu terang, ubah token di AGENTS.md lalu tes kontras akan memeriksa ulang.
- React Router v8 dan React 19 belum diuji di Safari 14 sungguhan; diuji di F-19.
- ESLint belum dipasang (pemeriksaan memakai `tsc` strict + tes).
