# F-16 — Peringkat datang paling awal (Frontend)

- Tanggal: 2026-12-11
- Status: Selesai
- Kode spesifikasi: SB9-F-10 (sementara, D-03), SB9-F-05, SB9-NF-14, SDBM-UI-03, SDBM-UI-05
- Referensi C300: layar S05, S08, S02; API-39, API-45/46 (baru, lihat `docs/backend/api.md`); Tabel 3.7

## Tes yang ditulis lebih dulu

Data tiruan `src/test/earlyFixtures.ts` memakai angka yang sama dengan `backend/tests/test_early_arrivals.py`: guru 1 Budi, 2 Dedi, 2 Gita, 4 Andi, 5 Citra; siswa 1 Cici, 2 Bayu, 3 Ani, 4 Fajar.

| Berkas | Kasus |
|---|---|
| `src/pages/ReportsEarly.test.tsx` (6) | `?tab=paling-awal` membuka tab langsung; tabel guru dengan badge pink "Peringkat 1", **seri Dedi/Gita sama-sama nomor 2**, persen "100,0%", jam "06.35"; aturan "Datang awal = absen paling lambat pukul 07.00 WIB"; grafik tampil; jenis Siswa → kolom Kelas, keterangan jam pindai, filter kelas `classroom_id`; periode Semester + bulan → `period=semester&month=2026-11`; unduh Excel memakai filter yang tampil; tanpa data → pesan kuning, unduh tidak aktif, tanpa grafik; panah kiri/kanan berputar di tiga tab |
| `src/pages/DashboardPage.test.tsx` (+3) | panel "5 Guru Paling Awal" (urutan, badge pink, ringkasan) dan "5 Siswa Paling Awal" (kelas, keterangan jam pindai), tautan ke `/laporan?tab=paling-awal`; tanggal di bulan lain → `month=2026-11`, kosong → "Belum ada yang datang awal pada periode ini."; peringkat gagal → pesan merah hanya di panelnya |
| `src/pages/TeacherHomePage.test.tsx` (+3) | posisi sendiri "Peringkat 2 dari 5 guru" + ringkasan; 3 siswa kelas 4A dengan badge; keterangan "jam Anda memindai kartu"; **nama guru lain tidak tampil**; bukan wali + belum datang awal → tanpa daftar siswa dan tanpa permintaan siswa; kelas wali tanpa data → keterangan kosong |
| `src/lib/earlyArrivals.test.ts` (3) | alamat API-45/46 (isian kosong tidak dikirim), teks ringkasan, teks posisi sendiri |

**Hasil pertama dijalankan (sebelum kode): 15 tes baru gagal.**
- Penyebabnya: tab, panel, dan bagian S02 belum ada, dan `lib/earlyArrivals` belum ada.
- Tes lama S02 sempat ikut gagal karena kesalahan di fungsi `setup` tes (kembali sebelum `render`). Kesalahan itu diperbaiki sebelum kode dibuat.

Ditulis setelah kode:
- `e2e/early-arrivals.spec.ts` (7);
- `e2e/screenshots-early.spec.ts`;
- tambahan tiruan API-45 di `e2e/dashboardHelpers.ts`.

Perbaikan saat kode dibuat:
- Tes S08 dibungkus `ThemeProvider`, karena grafik memakai warna token tema aktif. Batas tunggu grafik dinaikkan menjadi 5 detik, karena impor Recharts pertama di jsdom bisa lebih dari 1 detik.
- Label "Jenis" bentrok dengan tablist "Jenis laporan" di Playwright (strict mode), jadi diganti "Jenis peringkat".
- `npm run build` gagal: `lib/earlyArrivals.ts` mengimpor tipe dari `ThemeProvider.tsx`, padahal berkas itu ikut dibaca fixture e2e (tsconfig tanpa JSX). Tipe `Theme` ditulis ulang sebagai literal.

## Yang dibangun

- `src/lib/earlyArrivals.ts`: tipe API-45, `earlyPath`, `earlyExportPath`, `earlySummary`, `myPositionText`, `earlyColors`, label periode, keterangan jam pindai.
- `src/components/EarlyRank.tsx`: `RankBadge` (pink, garis tepi untuk 1–3) dan `EarlyRankList`.
- `src/components/EarlyChart.tsx`: grafik batang horizontal Recharts. Warna token, angka di ujung batang, tanpa animasi, dimuat terpisah.
- `src/components/EarlyArrivalsPanel.tsx`: isi tab S08 (filter, aturan, unduh, grafik, tabel).
- `src/pages/ReportsPage.tsx`: tab "Paling Awal", `?tab=` awal, navigasi panah berputar, panel dipasang saat pertama dibuka.
- `src/pages/DashboardPage.tsx`: `EarlyPanel` × 2 (guru, siswa).
- `src/pages/TeacherHomePage.tsx`: bagian "Datang paling awal bulan ini" (`MyEarlyPosition`, `ClassEarly`).

## File yang dibuat / diubah

- Baru:
  - `src/lib/earlyArrivals.ts`, `earlyArrivals.test.ts`;
  - `src/components/EarlyRank.tsx`, `EarlyChart.tsx`, `EarlyArrivalsPanel.tsx`;
  - `src/pages/ReportsEarly.test.tsx`, `src/test/earlyFixtures.ts`;
  - `e2e/early-arrivals.spec.ts`, `e2e/earlyHelpers.ts`, `e2e/screenshots-early.spec.ts`;
  - `e2e/fixtures/paling-awal-guru-contoh.xlsx`, `paling-awal-siswa-contoh.pdf` (dibuat dari `report_files.early_xlsx/early_pdf` dengan data sintetis).
- Diubah:
  - `src/pages/ReportsPage.tsx`, `DashboardPage.tsx`, `DashboardPage.test.tsx`;
  - `TeacherHomePage.tsx`, `TeacherHomePage.test.tsx`;
  - `e2e/dashboardHelpers.ts`.
- Dok:
  - `docs/frontend/{screens,design-system,offline,CHANGELOG}.md`;
  - laporan ini;
  - `docs/frontend/tasks/F-15-dashboard.md` (catatan status);
  - `docs/traceability.md`, `BUILD_PLAN.md` (F-16 dicentang);
  - tangkapan layar `docs/frontend/img/f16-*` (16 berkas).

## Perubahan database / API / model

- Database: tidak ada (di bagian frontend).
- API: memakai API-45/46 dari bagian backend F-16 dan API-39.
- Model ML: tidak ada.
- Dependensi: tidak ada yang baru (Recharts sudah ada sejak F-15).

## Cara menjalankan dan mencoba

```bash
cd frontend
npm test -- src/pages/ReportsEarly.test.tsx src/pages/DashboardPage.test.tsx src/pages/TeacherHomePage.test.tsx
npx playwright test e2e/early-arrivals.spec.ts
SCREENSHOTS=1 npx playwright test e2e/screenshots-early.spec.ts   # tangkapan layar docs/frontend/img/f16-*
npm run dev   # /dashboard dan /laporan?tab=paling-awal (Admin/Kepsek), /guru (Guru wali)
```

## Hasil pengujian

- **Vitest:** 554 lulus, 0 gagal. Cakupan baris 97,7%, pernyataan 95,5%. Berkas baru: `EarlyRank.tsx` 100%, `earlyArrivals.ts` 100%, `EarlyChart.tsx` 90%, `EarlyArrivalsPanel.tsx` 100%.
- **Playwright:** 74 lulus, 61 dilewati (tangkapan layar tanpa `SCREENSHOTS=1`). Baru: 7.
- **Typecheck dan build:** lulus. Chunk `EarlyChart-*.js` ±10 KB gzip memakai chunk Recharts bersama.
- **Uji terhadap target:**
  - unduh ≤ 2 klik (SDBM-UI-05): tab dibuka dari menu Laporan, lalu Unduh Excel/PDF. Dari S05: "Lihat semua peringkat" langsung ke tab;
  - tabel ≤ 25 baris per halaman: `DataTable`;
  - HP 360 px tanpa geser samping halaman: lulus (e2e);
  - warna batang dan badge = token mode terang dan gelap: lulus (e2e);
  - keterangan jam pindai siswa tampil di S05, S08, S02: lulus.

## Keputusan dan penyimpangan

- **D-50** (aturan hitung dan hak akses). Di layar:
  - Guru hanya melihat posisinya sendiri pada peringkat guru;
  - siswa hanya kelas walinya di S02;
  - Guru tidak diberi tombol unduh. Rekap kelas tetap bisa diunduh di Rekap Kelas (F-14). API-46 untuk kelas wali tetap tersedia bagi Guru.
- Tabel S08 memuat maks. 100 baris (`limit=100`). Daftar lengkap ada di unduhan.
- Isian bulan memakai `type="month"`. Tampilan nama bulan mengikuti peramban (Chromium uji: "December 2026").

## Masalah yang diketahui / pekerjaan lanjutan

- Kode SB9-F-10 dan API-45/46 masih perlu ditambahkan ke C200/C300 (D-03).
- Tangkapan layar S02 memakai tiruan paket tanpa internet yang menolak, sehingga kartu "Absen tanpa internet" berisi peringatan rekam wajah. Ini hanya data tiruan dan tidak berhubungan dengan F-16.
- Uji di Safari/Firefox dan HP asli di F-19.
