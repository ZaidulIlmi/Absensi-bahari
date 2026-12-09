# F-05 — Kelola guru (Frontend)

- Tanggal: 2026-12-09
- Status: Selesai untuk bagian Guru di S06. Bagian Kelas dan Siswa dibangun di F-06.
- Kode spesifikasi: SB9-F-06, SB9-F-09 (juga SDBM-UI-01, SDBM-UI-03, SDBM-UI-05)
- Referensi C300: layar S06 "Kelola Data Guru, Kelas, & Siswa"; Tabel 3.5 API-04..07; Tabel 3.7 (Admin kelola, Kepsek baca)

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/pages/DataMasterPage.test.tsx` (15 tes) | Judul S06, tab Guru aktif, isi baris (username, NIP, wali kelas, status wajah, Aktif/Nonaktif); cari + status dikirim ke API-04; gagal muat → pesan merah; tab Kelas menyebut F-06; **kepsek tanpa tombol Tambah/Ubah/Hapus** + keterangan baca saja; **kolom wajib kosong → "Kolom ini wajib diisi" ×4 tanpa memanggil server**; kata sandi < 8; tambah berhasil (isi kiriman, pesan hijau, daftar dimuat ulang, formulir tertutup); **NIP ganda 409 → kolom NIP merah, formulir tetap terisi**; Batal; ubah: formulir terisi data lama, username tidak bisa diubah, hanya kolom berubah dikirim; atur ulang kata sandi; hapus dengan konfirmasi; **hapus ditolak (wali kelas) → pesan merah + "Nonaktifkan saja"**; batal hapus |
| `src/auth/api.test.ts` (+1 tes) | `ApiError.field` diteruskan dari `detail.field` |
| `e2e/teachers.spec.ts` (5 tes) | Admin menambah guru: NIP ganda ditolak dan formulir tetap terisi, lalu berhasil; admin menonaktifkan lewat Ubah; kepsek hanya melihat; guru → Akses ditolak; HP 360 px: tombol ≥ 48 px |

**Hasil pertama dijalankan (sebelum kode):**
- Vitest: `DataMasterPage.test.tsx` gagal dimuat (`DataMasterPage` belum ada); `api.test.ts` **1 gagal** (`field` belum diteruskan), 8 lulus.
- Playwright (`vite build` lalu `vite preview` manual, karena `tsc -b` gagal akibat impor tes yang belum ada): **4 gagal, 1 lulus**. Yang lulus adalah "guru → Akses ditolak", karena penjaga peran sudah ada sejak F-03.
- Ditambahkan setelah laporan cakupan (DataMasterPage 50%): tes panah kiri/kanan pada tab. Langsung lulus karena kodenya sudah ada.

## Yang dibangun

- `src/pages/DataMasterPage.tsx`: layar S06 dengan tab Guru / Kelas / Siswa (pola tab WAI-ARIA).
- `src/pages/TeachersSection.tsx`:
  - daftar guru dengan pencarian dan filter status;
  - formulir tambah/ubah dengan pemeriksaan kolom wajib di perangkat dan error server per kolom;
  - konfirmasi hapus dengan pilihan "Nonaktifkan saja" bila ditolak;
  - pesan hijau setelah berhasil;
  - mode baca saja untuk kepsek.
- `src/components/FormField.tsx`: isian berlabel + petunjuk + pesan salah (merah + ikon + teks, `aria-invalid`, `aria-describedby`); `INPUT_CLASS` bersama.
- `src/components/Button.tsx`: varian `danger`.
- `src/auth/api.ts`: `ApiError.field`.
- `src/App.tsx`: `/data-master` → `DataMasterPage`.
- `e2e/screenshots.spec.ts`: tangkapan layar F-05 (daftar, formulir NIP ganda, hapus ditolak).

## File yang dibuat / diubah

- Baru: `src/pages/DataMasterPage.tsx`, `src/pages/TeachersSection.tsx`, `src/components/FormField.tsx`, `src/pages/DataMasterPage.test.tsx`, `e2e/teachers.spec.ts`, `docs/frontend/img/f05-s06-*.png` (12 gambar)
- Diubah: `src/App.tsx`, `src/auth/api.ts`, `src/auth/api.test.ts`, `src/components/Button.tsx`, `e2e/screenshots.spec.ts`
- Dok: `docs/frontend/{screens,design-system,CHANGELOG}.md`, `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada.
- API yang dipakai: API-04..07 (`docs/backend/api.md`).
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend && uvicorn app.main:app --port 8000
cd frontend && npm run dev
# masuk sebagai Admin TU → menu "Data Master" → tab Guru → "Tambah guru"
npm test                       # Vitest
npx playwright test e2e/teachers.spec.ts
npm run screenshots            # tangkapan layar docs
```

## Hasil pengujian

- Vitest: **240 lulus, 0 gagal** (223 lama + 17 baru). Cakupan total: pernyataan 98%, cabang 93%, baris 99%. `TeachersSection.tsx` 96% pernyataan; `DataMasterPage.tsx` naik dari 50% ke penuh setelah tes keyboard.
- Playwright: **31 lulus**, 17 dilewati (tangkapan layar dan e2e backend asli, hanya bila diminta).
- `tsc -b` bersih.
- **SB9-F-06:** di server asli, simpan dari API maks. 0,107 s (target ≤ 1 detik); halaman memuat ulang daftar setelah simpan.
- **SB9-F-09:** NIP/username ganda ditolak dan ditandai di kolomnya; formulir tetap terisi (C200 UC-06).
- **SDBM-UI-01:** tombol Tambah/Ubah/Hapus/tab ≥ 48 px di HP 360 px (e2e). **SDBM-UI-03:** pesan berhasil/gagal/peringatan memakai warna + ikon + teks. **SB9-NF-14:** warna baru hanya pasangan token yang sudah lolos tes kontras (`danger`/`background`, `primary`/`primary-soft`).
- Mode terang dan gelap dicek lewat tangkapan layar (`screens.md`).

## Keputusan dan penyimpangan

- Formulir dan konfirmasi hapus tampil **di dalam halaman** (di atas tabel), bukan jendela modal. Alasannya: lebih mudah dipakai di HP dan pembaca layar, dan tidak perlu menjebak fokus.
- Pemeriksaan bawaan browser dimatikan (`noValidate`) agar pesan "Kolom ini wajib diisi" seragam berbahasa Indonesia. Format username/NIP diperiksa server (satu sumber aturan, D-35).
- Petunjuk "Perhatian: guru yang dinonaktifkan…" berupa teks + ikon kuning biasa, bukan `StatusMessage` (`role="status"`), karena itu petunjuk tetap, bukan pemberitahuan hasil.

## Masalah yang diketahui / pekerjaan lanjutan

- Di HP, kolom Aksi ada di ujung kanan tabel yang digulir menyamping. Bila Admin TU merasa sulit, F-19 bisa menambah tampilan kartu untuk layar sempit.
- Tab Kelas dan Siswa masih keterangan saja (F-06).
- Status "Wajah" baru bisa berubah setelah F-09 (rekam wajah).
