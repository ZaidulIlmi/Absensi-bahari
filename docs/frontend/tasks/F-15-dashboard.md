# F-15 — Dashboard Admin/Kepala Sekolah (Frontend)

- Tanggal: 2026-12-11
- Status: Selesai (kartu "5 Guru/Siswa Paling Awal" ditambahkan di F-16, lihat [F-16](F-16-peringkat-paling-awal.md))
- Kode spesifikasi: SB9-F-05, SB9-NF-14, SDBM-UI-01, SDBM-UI-03, SDBM-UI-05
- Referensi C300: layar S05 (mockup Gambar 3.5); API-44; Tabel 3.7 (Admin TU, Kepala Sekolah); C200 Fitur 5

## Tes yang ditulis lebih dulu

Ditulis sebelum kode, dengan data tiruan `src/test/dashboardFixtures.ts` (angka sama dengan `backend/tests/test_dashboard.py`):

| Berkas | Kasus |
|---|---|
| `src/pages/DashboardPage.test.tsx` (11) | kartu ringkasan (guru hadir "2/3", "0 terlambat · 66,7%", guru alpa, siswa hadir "2/4", sesi "0/2"); progres per kelas (wali, status sesi, jumlah per status, %), ringkasan siswa, guru yang belum absen; **hari ini saat jam absen buka → "belum absen", bukan alpa** + keterangan jam; pilih tanggal → `?date=`, maks. hari ini, tombol Hari ini; tanggal tanpa kegiatan → pesan kuning; tren → tabel angka per hari; aksi cepat Admin TU (Kartu QR) dan Kepala Sekolah (tanpa Kartu QR); Muat ulang; **muat ulang otomatis tiap 60 detik**; gagal dimuat → pesan merah |
| `src/lib/dashboard.test.ts` (1) | warna grafik = token `primary`/`accent` mode terang dan gelap |

**Hasil pertama dijalankan (sebelum kode):** kedua berkas gagal dimuat (`DashboardPage` dan `lib/dashboard` belum ada), sehingga 12 tes tidak bisa dijalankan.

**Ditulis setelah kode:** `e2e/dashboard.spec.ts` (6) dan `e2e/screenshots-dashboard.spec.ts`.

Perbaikan tes saat kode dibuat:
- **Kelas tanpa sesi pada tanggal lewat:** tes awal mengharapkan "Belum dibuka". Menurut D-49, kelas tanpa sesi pada tanggal lewat tidak dihitung, jadi label yang benar "Tidak ada sesi". Tes diubah, dan "Belum dibuka" dicek di tes hari ini.
- **Tes muat ulang otomatis:** jam asli dikembalikan sebelum `waitFor`, karena `waitFor` memakai `setInterval` yang dipalsukan di tes itu. Tanpa ini tes kadang gagal saat seluruh suite berjalan.

Perbaikan kode karena tes: tanggal hari ini (`max` isian Tanggal) diturunkan langsung dari jawaban server, tidak lewat effect, sehingga sudah ada sejak render pertama.

## Yang dibangun

- `src/pages/DashboardPage.tsx` (S05): kartu ringkasan, progres per kelas, ringkasan siswa, guru belum absen, tren, aksi cepat, pilih tanggal, muat ulang (manual dan otomatis tiap 60 detik untuk hari ini).
- `src/components/TrendChart.tsx`: grafik garis Recharts, warna dari token mode aktif, garis siswa putus-putus, tanpa animasi, dimuat terpisah (`React.lazy`).
- `src/lib/dashboard.ts`: tipe API-44, `summaryPath`, `countsText`, `trendColors`.
- `src/components/icons.tsx`: ikon `users`, `student`, `calendar`, `chevron-right`.
- `src/App.tsx`: rute `/dashboard` → `DashboardPage`.

## File yang dibuat / diubah

- Baru:
  - `src/pages/DashboardPage.tsx`, `DashboardPage.test.tsx`;
  - `src/components/TrendChart.tsx`;
  - `src/lib/dashboard.ts`, `dashboard.test.ts`;
  - `src/test/dashboardFixtures.ts`;
  - `e2e/dashboard.spec.ts`, `e2e/dashboardHelpers.ts`, `e2e/screenshots-dashboard.spec.ts`.
- Diubah: `src/App.tsx`, `src/components/icons.tsx`, `package.json`, `package-lock.json`.
- Dok:
  - `docs/frontend/{screens,design-system,offline,CHANGELOG}.md`, `docs/frontend/img/f15-*`;
  - `docs/traceability.md`, `BUILD_PLAN.md`.

## Perubahan database / API / model

Tidak ada. Frontend memakai API-44 dari F-15 BE.

Dependensi baru:
- `recharts` 3.11.0 (MIT; dipatok ke versi yang sudah dirilis > 2 minggu);
- `react-is` 19.3.1, disamakan dengan versi React. Tanpa ini Recharts memakai `react-is` 17 bawaan library tes, yang tidak mengenali elemen React 19.

## Cara menjalankan dan mencoba

```bash
cd backend && uvicorn app.main:app --port 8000
cd frontend && npm run dev
# masuk sebagai Admin TU / Kepala Sekolah → langsung ke Dashboard
npx playwright test e2e/dashboard.spec.ts
SCREENSHOTS=1 npx playwright test e2e/screenshots-dashboard.spec.ts
```

## Hasil pengujian

- **Vitest:** 532 lulus, 0 gagal (47 berkas). Cakupan total 95,5% baris. `DashboardPage.tsx` dan `lib/dashboard.ts` 100% baris. `TrendChart.tsx` 85,7% (format tooltip hanya jalan di peramban; diuji di e2e). `tsc` bersih.
- **Playwright:** 67 lulus (61 lama + 6 baru), 57 dilewati (tangkapan layar, hanya dengan `SCREENSHOTS=1`).
- **Backend:** 620 lulus. **ML:** 99 lulus (tidak tersentuh).
- **Target BUILD_PLAN F-15:**
  - ringkasan harian sesuai data uji: backend (angka = hitungan manual), layar menampilkan angka server apa adanya (tes Vitest);
  - grafik Recharts dengan warna token tema: e2e memeriksa atribut `stroke` garis = `primary`/`accent` di mode terang dan gelap.
- **SDBM-UI-01/05:** HP 360 px tanpa geser samping, tombol ≥ 48 px (e2e); huruf sumbu grafik 16 px.
- **Ukuran unduhan:** Recharts berada di chunk terpisah `TrendChart-*.js` (427 KB, 120 KB gzip), tidak masuk bundel utama.
- **Mode terang/gelap:** dicek lewat tangkapan layar komputer dan HP.

## Keputusan dan penyimpangan

- **D-49** (aturan dashboard, dari F-15 BE).
- **Tata letak mengikuti mockup S05:** 4 kartu, progres per kelas, ringkasan siswa, aksi cepat. Ditambah daftar "Guru belum absen" (bekal Kepala Sekolah menindaklanjuti) dan grafik tren (C200 Fitur 5 "grafik persentase kehadiran harian").
- **Grafik tanpa animasi**, garis lurus antar hari (bukan kurva halus yang bisa melewati 0–100%). Hari tanpa sesi kelas menjadi celah pada garis siswa, tidak disambung.
- **Chunk grafik ikut di-precache service worker** (lihat `offline.md`).

## Masalah yang diketahui / pekerjaan lanjutan

- Kartu "5 Guru Paling Awal" dan "5 Siswa Paling Awal" di S05: F-16.
- Isian tanggal memakai `<input type="date">` bawaan peramban, sehingga format tampilannya mengikuti bahasa peramban (Chromium: "12/04/2026"). Judul di atasnya selalu tanggal panjang berbahasa Indonesia.
