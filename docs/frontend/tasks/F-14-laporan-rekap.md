# F-14 — Laporan rekap (Frontend)

- Tanggal: 2026-12-11
- Status: Selesai
- Kode spesifikasi: SB9-F-05, SB9-D-08, SDBM-UI-05, SDBM-UI-01, SDBM-UI-03
- Referensi C300: layar S08; API-39..43, API-34, API-37; Tabel 3.7 (Admin TU, Kepala Sekolah, guru wali); C200 Fitur 5 dan UC-05

## Tes yang ditulis lebih dulu

Ditulis sebelum kode, dengan data tiruan `src/test/reportFixtures.ts` (angka sama dengan hitungan manual di `backend/tests/test_reports.py`):

| Berkas | Kasus |
|---|---|
| `src/pages/ReportsPage.test.tsx` (11) | tab Guru: rekap langsung tampil tanpa filter (persen "75,0%", jam "06.52", badge "nonaktif", periode panjang, "Hari efektif: 4 hari", ringkasan "Kehadiran: 42,9%"/"Alpa: 8"); **rentang terbalik ditolak dengan pesan C200 tanpa memanggil server**, unduh tidak aktif; rentang + guru → kehadiran harian (03/12 "Alpa"); **unduh Excel memakai filter yang tampil**, berkas disimpan, pesan hijau; unduh gagal → pesan merah; **data kosong → pesan, kedua tombol tidak aktif (UC-05)**. Tab Siswa: kelas → rekap per siswa (Bayu "33,3%"), wali kelas, sesi "Masih dibuka"; **Kepala Sekolah tanpa tombol Koreksi**; unduh PDF siswa; ganti bulan; **Admin TU koreksi status (API-34 + PATCH API-37 `{status}`), pesan hijau, rekap dimuat ulang, Tutup koreksi**; koreksi gagal → pesan merah, status kembali |
| `src/pages/ClassRecapPage.test.tsx` (3) | satu kelas wali langsung dipilih, ada tombol Koreksi, unduh Excel 2 klik; bukan wali → pesan penjelasan tanpa tabel; daftar kelas gagal dimuat |
| `src/lib/reports.test.ts` (3) | `percentText`, `monthLabel`, pembentuk alamat API |

**Hasil pertama dijalankan (sebelum kode):** ketiga berkas gagal dimuat (`ReportsPage`, `ClassRecapPage`, `lib/reports` belum ada), sehingga 17 tes tidak bisa dijalankan.

**Ditulis setelah kode:**
- `ReportsPage.test.tsx` "panah kanan/kiri berpindah tab" (1);
- `e2e/reports.spec.ts` (6) dan `e2e/screenshots-reports.spec.ts`.

Saat kode dibuat, tes tidak diubah. Tiga perbaikan kode karena tes:
- panel tab memakai `aria-label` ("Rekap guru"), bukan `aria-labelledby` ke tab "Guru", karena label "Guru" ikut cocok dengan pilihan guru;
- panel Siswa baru tampil setelah daftar kelas dimuat (sebelumnya pilihan kelas bisa dipilih saat masih kosong);
- tombol unduh baru tampil setelah rekap dimuat (sebelumnya bisa diklik saat masih tidak aktif, tes kadang gagal).

## Yang dibangun

- `src/pages/ReportsPage.tsx` (S08): tab Guru/Siswa, panah kiri/kanan, kedua panel tetap terpasang.
- `src/pages/TeacherReportPanel.tsx`: rentang tanggal + Tampilkan, validasi rentang (C200), pilihan guru, ringkasan, tabel rekap guru, tabel harian satu guru, unduh (API-40/41).
- `src/components/StudentReportPanel.tsx`: kelas + bulan, ringkasan, tabel rekap siswa, tabel per tanggal sesi dengan Koreksi, unduh (API-42/43). Jawaban kelas lama diabaikan bila kelas berganti.
- `src/components/SessionCorrection.tsx`: koreksi status per siswa (API-34/37), gulir + fokus ke panel, status kembali bila gagal.
- `src/pages/ClassRecapPage.tsx`: Rekap Kelas guru wali (API-39 hanya kelas wali).
- `src/components/ReportDownloads.tsx` (`ReportDownloads`, `SummaryChips`), `src/lib/useFileDownload.ts`, `src/lib/reports.ts`.
- `src/App.tsx`: rute `/laporan` dan `/guru/rekap`.

## File yang dibuat / diubah

- Baru:
  - `src/pages/ReportsPage.tsx`, `TeacherReportPanel.tsx`, `ClassRecapPage.tsx` (+ tes `ReportsPage.test.tsx`, `ClassRecapPage.test.tsx`);
  - `src/components/StudentReportPanel.tsx`, `SessionCorrection.tsx`, `ReportDownloads.tsx`;
  - `src/lib/reports.ts`, `reports.test.ts`, `useFileDownload.ts`;
  - `src/test/reportFixtures.ts`;
  - `e2e/reports.spec.ts`, `e2e/reportsHelpers.ts`, `e2e/screenshots-reports.spec.ts`;
  - `e2e/fixtures/rekap-guru-contoh.xlsx`, `e2e/fixtures/rekap-siswa-contoh.pdf` (dibuat dari `backend/app/services/report_files.py` dengan data sintetis).
- Diubah:
  - `src/App.tsx`;
  - `src/App.test.tsx` (judul `/laporan` sekarang S08);
  - `src/offline/OfflineProvider.test.tsx` (jam dipatok, lihat bawah).
- Dok:
  - `docs/frontend/{screens,design-system,CHANGELOG}.md`, `docs/frontend/img/f14-*`;
  - `docs/frontend/tasks/F-12-sesi-kelas-pindai-kartu.md` (catatan koreksi status selesai);
  - `docs/traceability.md`, `BUILD_PLAN.md`.

## Perubahan database / API / model

Tidak ada. Frontend memakai API-39..43 dari F-14 BE dan API-34/37 dari F-12.

## Cara menjalankan dan mencoba

```bash
cd backend && uvicorn app.main:app --port 8000
cd frontend && npm run dev
# Kepala Sekolah / Admin TU → menu "Laporan" → "Unduh Excel" (2 klik)
# Guru wali → menu "Rekap Kelas" → "Unduh Excel"
npx playwright test e2e/reports.spec.ts
SCREENSHOTS=1 npx playwright test e2e/screenshots-reports.spec.ts
```

## Hasil pengujian

- **Vitest:** 515 lulus, 0 gagal (45 berkas). Cakupan total 95,5% baris. Berkas F-14 100% baris kecuali `ReportsPage.tsx` (100% baris, 94,7% pernyataan). `tsc` bersih.
- **Playwright:** 61 lulus (55 lama + 6 baru), 53 dilewati (tangkapan layar, hanya dengan `SCREENSHOTS=1`).
- **Backend:** 605 lulus. **ML:** 99 lulus (tidak tersentuh).
- **Target BUILD_PLAN F-14:**
  - angka rekap = hitungan manual: backend `test_reports.py`; layar menampilkan angka server apa adanya (format Indonesia "42,9%");
  - unduh xlsx/pdf ≤ 4 detik pada data 1 tahun: backend, guru 1 tahun xlsx 0,6 detik, pdf 0,3 detik;
  - **≤ 2 klik:** e2e "menu Laporan → Unduh Excel" dan "menu Rekap Kelas → Unduh Excel" (rekap langsung tampil dengan periode bawaan, kelas wali tunggal langsung dipilih);
  - unduhan tercatat: backend (`report_downloaded` di log audit).
- **SDBM-UI-05:** tabel 25 baris per halaman (`DataTable`), HP 360 px tanpa geser samping halaman (e2e).
- **SDBM-UI-01:** tombol unduh ≥ 48 px (e2e), huruf ≥ 16 px (`font-size.test.ts`).
- **Mode terang/gelap:** dicek lewat tangkapan layar komputer dan HP.

## Keputusan dan penyimpangan

- **D-48** (aturan rekap, dari F-14 BE).
- **Koreksi status di layar rekap:** C300 tidak punya layar koreksi khusus; panel koreksi diletakkan di tabel per tanggal sesi S08 (Admin TU) dan Rekap Kelas (guru), memakai API-34/37 yang sudah ada. Kepala Sekolah hanya melihat (Tabel 3.7: API-34/37 untuk Guru dan Admin TU).
- **Unduhan memakai periode yang sedang tampil** (dari jawaban server), bukan isian yang belum diterapkan, agar berkas sama dengan tabel di layar.
- **Isian bulan** memakai `<input type="month">` bawaan peramban; di Chromium tampil "December 2026" (bahasa peramban), sedangkan judul rekap memakai bahasa Indonesia.

## Masalah yang diketahui / pekerjaan lanjutan

- Perbaikan tes F-11: `OfflineProvider.test.tsx` "antrean dikirim otomatis…" memakai jam asli dan gagal bila dijalankan tepat pada 11-12-2026 (tanggal paket di fixture sama dengan hari ini, paket tidak diperbarui). Sekarang jam dipatok ke 12-12-2026 dengan `vi.useFakeTimers({ toFake: ['Date'] })`.
- Grafik kehadiran ada di Dashboard (F-15).
- `<input type="month">` tidak didukung Safari desktop lama (tampil sebagai isian teks "YYYY-MM"); diuji di F-19.
