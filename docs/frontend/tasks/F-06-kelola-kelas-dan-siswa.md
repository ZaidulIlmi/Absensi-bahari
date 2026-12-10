# F-06 — Kelola kelas dan siswa (Frontend)

- Tanggal: 2026-12-09
- Status: Selesai (S06 bagian Kelas dan Siswa, unggah CSV). Cetak kartu QR di S07 (F-13).
- Kode spesifikasi: SB9-F-06, SB9-F-04, SB9-D-02 (juga SDBM-UI-01, SDBM-UI-03, SDBM-UI-05)
- Referensi C300: layar S06 "Kelola Data Guru, Kelas, & Siswa"; Tabel 3.5 API-10..13, API-15..19; Tabel 3.7 (Admin kelola, Kepsek baca)

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/pages/ClassesSection.test.tsx` (10 tes) | isi tabel (kelas, tingkat, wali, "28 siswa aktif dari 30 siswa"); kepsek tanpa Tambah/Ubah/Hapus; gagal muat → pesan merah; **kolom wajib kosong ditandai tanpa memanggil server**; pilihan wali = guru aktif dari API-04; tambah berhasil (isi kiriman, pesan hijau, daftar dimuat ulang); **nama ganda 409 → kolom ditandai, formulir tetap terisi**; ganti wali, wali lama yang nonaktif tetap muncul di pilihan; hapus kelas kosong; **kelas masih punya siswa → pesan merah, "Ya, hapus" nonaktif** |
| `src/pages/StudentsSection.test.tsx` (13 tes) | halaman pertama 25 baris dari server; **filter cari/kelas/status dikirim ke API-15 dan kembali ke halaman 1**; kepsek tanpa Tambah/Impor/Ubah/Hapus; kolom wajib kosong; tambah berhasil, **kiriman tanpa kode kartu**; **NIS ganda → kolom NIS ditandai, isian tetap**; ubah: lepas dari kelas + "Buat kartu QR baru" (`reset_qr_token`); **punya riwayat → "Nonaktifkan saja"**; impor: petunjuk + contoh CSV, tanpa berkas, berkas > 1 MB ditolak di perangkat, **unggah → "Berhasil: X dari Y baris diimpor" + tabel baris gagal + daftar dimuat ulang**, server menolak berkas |
| `src/pages/DataMasterPage.test.tsx` (1 tes diganti) | tab Kelas dan Siswa menampilkan tabelnya (sebelumnya: keterangan "dibangun di F-06") |
| `src/auth/api.test.ts` (+1 tes) | `FormData` dikirim tanpa `Content-Type: application/json` |
| `e2e/classes-students.spec.ts` (4 tes) | admin menambah kelas dengan wali; admin mengimpor CSV dan melihat baris gagal; kepsek hanya melihat; HP 360 px: tombol siswa ≥ 48 px dan halaman tidak melebar |

**Hasil pertama dijalankan (sebelum kode):**
- Vitest: `ClassesSection.test.tsx` dan `StudentsSection.test.tsx` gagal dimuat (komponen belum ada); 2 tes gagal (tab F-06 di `DataMasterPage.test.tsx`, `FormData` di `api.test.ts`).
- Playwright: **4 gagal** (`classes-students.spec.ts`).

## Yang dibangun

- `src/pages/ClassesSection.tsx`: tabel kelas (urut tingkat lalu nama, jumlah siswa aktif/total, wali nonaktif ditandai kuning "(nonaktif)"), formulir tambah/ubah (Nama kelas, Tingkat 1–6, Wali kelas dari guru aktif), konfirmasi hapus, mode baca saja untuk kepsek.
- `src/pages/StudentsSection.tsx`: daftar siswa berhalaman dari server (25 baris), filter cari nama/NIS, kelas, status; formulir tambah/ubah (NIS, Nama lengkap, Kelas; saat ubah: "Tanpa kelas (lulus/pindah)", "Siswa aktif", "Buat kartu QR baru" + petunjuk kuning); hapus dengan "Nonaktifkan saja" bila punya riwayat.
- `src/pages/StudentImportPanel.tsx`: panel "Impor siswa dari CSV" dengan petunjuk, tautan "Unduh contoh CSV", pilihan berkas, pemeriksaan di perangkat (tanpa berkas, > 1 MB), hasil hijau + peringatan kuning + tabel "Baris yang gagal diimpor" (Baris, NIS, Nama, Kelas, Alasan merah).
- Bagian bersama (dipakai juga oleh `TeachersSection.tsx`, perilaku F-05 tetap):
  - `src/components/DeleteDialog.tsx`: konfirmasi hapus `role="alertdialog"` dengan tombol pengganti opsional;
  - `src/components/MasterData.tsx`: `ActiveBadge`, `RowActions`, `ReadOnlyNote`, `CheckboxField`, `WarningHint`;
  - `src/components/FormField.tsx`: `SelectField` (pilihan berlabel dengan pesan salah per kolom);
  - `src/lib/useApiResource.ts`: memuat data GET, mengabaikan jawaban lama bila path berubah;
  - `src/lib/forms.ts`: pesan dan pembantu error per kolom.
- `src/auth/api.ts`: badan `FormData` dikirim apa adanya (browser mengatur `multipart/form-data`).
- `src/pages/DataMasterPage.tsx`: tab Kelas dan Siswa memuat bagian baru.

## File yang dibuat / diubah

- Baru: `src/pages/ClassesSection.tsx`, `StudentsSection.tsx`, `StudentImportPanel.tsx`, `src/components/DeleteDialog.tsx`, `MasterData.tsx`, `src/lib/forms.ts`, `useApiResource.ts`, `src/pages/ClassesSection.test.tsx`, `StudentsSection.test.tsx`, `e2e/classes-students.spec.ts`
- Diubah: `src/pages/DataMasterPage.tsx`, `DataMasterPage.test.tsx`, `TeachersSection.tsx`, `src/components/FormField.tsx`, `src/auth/api.ts`, `api.test.ts`, `src/test/fetchMock.ts` (badan `FormData`), `e2e/screenshots.spec.ts` (tangkapan F-06)
- Dok: `docs/frontend/{screens,design-system,CHANGELOG}.md`, tangkapan `docs/frontend/img/f06-s06-*` (12 gambar)

## Perubahan database / API / model

- Database: tidak ada. API: memanggil API-10..13, API-15..19 (dibangun di backend F-06), dan API-04 untuk pilihan wali. Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd frontend
npm run dev                      # backend di port 8000
# masuk sebagai Admin TU → Data Master → tab Kelas / Siswa → Impor CSV
npx vitest run src/pages/ClassesSection.test.tsx src/pages/StudentsSection.test.tsx
npx playwright test e2e/classes-students.spec.ts
SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts -g "F-06"
```

## Hasil pengujian

- Vitest: **276 lulus, 0 gagal**. Dibanding F-05 (240): 24 tes fitur baru (10 kelas, 13 siswa/impor, 1 `FormData`) dan 12 kasus otomatis dari tes ukuran huruf/warna langsung untuk file baru. Satu tes tab di `DataMasterPage.test.tsx` diganti. Cakupan total: pernyataan 96,7%, cabang 91,9%, baris 98%. File baru 100% kecuali `DeleteDialog.tsx` (cabang 90,9%) dan `lib/forms.ts` (87,5%).
- Playwright: **35 lulus**, 21 dilewati (tangkapan layar dan e2e backend asli, hanya bila diminta). Tangkapan F-06: 4 lulus, 12 gambar.
- `tsc -b` bersih.
- **SB9-F-06:** di server asli, simpan kelas maks. 0,021 s, siswa maks. 0,016 s, impor 180 siswa 0,021 s (target ≤ 1 detik); daftar dimuat ulang setelah simpan.
- **SDBM-UI-01:** tombol Tambah siswa/Impor CSV/Ubah/Hapus ≥ 48 px dan halaman tidak melebar di HP 360 px (e2e). **SDBM-UI-03:** hasil impor hijau + ikon, peringatan kuning + ikon, alasan baris gagal merah; pesan salah per kolom merah + ikon + teks. **SDBM-UI-05:** daftar siswa 25 baris per halaman dari server.
- Mode terang dan gelap dicek lewat tangkapan layar (`screens.md`).

## Keputusan dan penyimpangan

- Kode kartu QR tidak pernah sampai ke frontend (D-36). Kartu baru dibuat lewat kotak centang di formulir Ubah; cetaknya di S07 (F-13).
- Impor hanya CSV (D-37). Petunjuk di panel menjelaskan cara menyimpan dari Excel, dan contoh CSV bisa diunduh (tautan `data:` tanpa panggilan server).
- Pilihan "Tanpa kelas (lulus/pindah)" hanya ada di formulir Ubah, karena siswa baru wajib punya kelas (D-36).

## Masalah yang diketahui / pekerjaan lanjutan

- Di HP, tabel siswa digulir menyamping (Status dan Aksi di kanan), sama seperti tabel guru; F-19 bisa menambah tampilan kartu.
- Impor XLSX belum ada (D-37).
- Pilihan kelas di filter dan formulir memakai API-10 (tanpa halaman), cukup untuk ±6 kelas.
