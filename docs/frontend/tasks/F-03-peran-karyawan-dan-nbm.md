# F-03 — Peran Karyawan dan NIP menjadi NBM (Frontend)

- Tanggal: 2026-12-14
- Status: Selesai. Tangkapan layar terang/gelap khusus tampilan karyawan belum dibuat (lihat bagian akhir).
- Kode spesifikasi: SB9-C-01, SB9-F-08, SB9-F-09, SDBM-UI-02, SDBM-UI-03
- Referensi C300: layar S01, S02, S06, S08; Tabel 3.7. Keputusan: D-58.

## Tes yang ditulis lebih dulu

Saat pertama dijalankan: **28 gagal** (peran `karyawan` belum dikenal, label masih "NIP", tab dan tombol masih "Guru"/"Tambah guru").

| File | Kasus |
|---|---|
| `src/layout/AppShell.test.tsx` | Menu karyawan: Beranda, Absen Masuk, Riwayat Saya, Rekam Wajah, Akun Saya; tanpa `/guru/pindai` dan `/guru/rekap`; beranda `/guru`; label "Karyawan"; tanpa menu absen pulang |
| `src/auth/session.test.ts` | Sesi tersimpan dengan peran `karyawan` dibaca kembali |
| `src/pages/TeacherHomePage.test.tsx` | Beranda karyawan tanpa kartu "Kelas wali", tanpa "Pindai Kartu Siswa", tanpa catatan jam siswa; Absen Masuk, Riwayat Saya, Rekam Wajah tetap ada |
| `src/pages/DataMasterPage.test.tsx` | Tab "Guru & Karyawan"; tombol/formulir "Tambah guru atau karyawan"; pilihan peran Guru/Kepala Sekolah/Karyawan dengan petunjuk; peran `karyawan` dan NBM terkirim; penanda "Karyawan" dan kolom "NBM" di daftar; label NBM di formulir dan pesan ganda |
| `src/pages/ClassesSection.test.tsx` | Pilihan wali kelas tidak berisi akun karyawan |
| `src/pages/AccountPage.test.tsx` | Profil menampilkan "NBM", bukan "NIP" |
| `src/pages/LoginPage.test.tsx`, `src/App.test.tsx`, `src/auth/*.test.ts(x)` | Label "Username atau NBM" dan pesan "Username/NBM atau kata sandi salah" |
| `src/pages/auditFormat.test.ts`, `AuditLogPage.test.tsx` | Alasan "username/NBM tidak terdaftar"; kunci `nip` tampil sebagai "NBM" |
| `e2e/login.spec.ts`, `login-backend.spec.ts`, `teachers.spec.ts`, `screens.ts`, `screenshots.spec.ts` | Label NBM dan nama tombol baru |

## Yang dibangun

- Peran `karyawan` di `Role`, `ROLE_LABELS`, menu per peran, dan pembaca sesi.
- Absen tanpa internet aktif untuk karyawan (`OfflineProvider`).
- S02 Beranda: kartu "Kelas wali" dan tombol "Pindai Kartu Siswa" disembunyikan untuk karyawan; menu cepat menjadi dua kolom.
- S06 Data Master: tab "Guru & Karyawan", pilihan peran Karyawan, penanda "Karyawan" (biru muda, beda dari penanda pink Kepala Sekolah), judul formulir "Ubah data karyawan" bila perannya karyawan. Pilihan wali kelas di tab Kelas tidak menampilkan karyawan.
- Label NBM di S01, Akun Saya, Data Master, rekap guru S08, peringkat, dan Log Audit.

## File yang dibuat / diubah

- Diubah: `src/layout/navigation.ts`, `src/auth/session.ts`, `src/offline/OfflineProvider.tsx`, `src/pages/TeacherHomePage.tsx`, `src/pages/TeachersSection.tsx`, `src/pages/DataMasterPage.tsx`, `src/pages/ClassesSection.tsx`, `src/pages/LoginPage.tsx`, `src/pages/AccountPage.tsx`, `src/pages/TeacherReportPanel.tsx`, `src/components/EarlyArrivalsPanel.tsx`, `src/lib/earlyArrivals.ts`, `src/pages/auditFormat.ts`.
- Tes: lihat tabel di atas, ditambah `src/test/fetchMock.ts` (`karyawanUser`).

## Perubahan database / API / model

Tidak ada di frontend. Frontend memakai nilai `role: "karyawan"` dari API-01/02/04 dan kunci `nip` yang sama.

## Cara menjalankan dan mencoba

```bash
cd frontend
npx vitest run src/layout src/pages/TeacherHomePage.test.tsx src/pages/DataMasterPage.test.tsx
npx playwright test e2e/login.spec.ts e2e/teachers.spec.ts --workers=1
```

Pratinjau menu karyawan tanpa backend: buka `/pratinjau` dan pilih peran "Karyawan".

## Hasil pengujian

- Vitest: 132 tes di berkas yang disentuh lulus. Seluruh suite dengan coverage: 617 lulus, 2 gagal karena batas waktu (`DashboardPage`, `ReportsEarly`, `App`; berganti-ganti setiap putaran). Kedua berkas itu lulus 20/20 saat dijalankan sendiri, dan kode sebelum perubahan ini juga gagal 4 tes dengan pola yang sama di mode coverage. Jadi kegagalan itu tidak berasal dari perubahan ini.
- Playwright (`login`, `teachers`, `theme`): Chromium 27/27, Firefox + WebKit 54/54 saat dijalankan satu per satu (`--workers=1`). Saat paralel, beberapa tes "login ≤ 2 detik" dan batas waktu gagal karena mesin terbebani.
- `tsc -b --noEmit`: tanpa galat.

## Keputusan dan penyimpangan

- D-58: kata yang tampil "NBM", kunci data tetap `nip`.
- Tombol "Tambah guru atau karyawan" menggantikan "Tambah guru" agar Admin TU tahu karyawan didaftarkan di tab yang sama.

## Masalah yang diketahui / pekerjaan lanjutan

- Tangkapan layar terang/gelap untuk Beranda karyawan dan formulir dengan pilihan Karyawan belum dibuat. Tangkapan layar tidak di-commit atas permintaan pengguna (2026-12-14); bila diperlukan, jalankan `npm run screenshots` setelah menambah skenario karyawan di `e2e/screenshots.spec.ts`.

## Lanjutan 2026-12-14 — Tab Karyawan di S08 (F-14, D-59)

- Tes ditulis lebih dulu di `src/pages/ReportsPage.test.tsx`. Ada 3 gagal saat pertama dijalankan:
  - urutan tab Guru, Karyawan, Siswa, Paling Awal;
  - rekap karyawan dimuat saat tab dibuka, dengan pilihan, ringkasan, dan tabel karyawan;
  - unduh Excel memakai `group=karyawan`.
- Dibangun: tab Karyawan di `ReportsPage`, properti `group` di `TeacherReportPanel`, dan `group` di jalur API dalam `src/lib/reports.ts`.
- Hasil:
  - berkas laporan lulus 14/14 (`ReportsPage`) dan 20/20 (`ReportsPage` + `ReportsEarly`);
  - e2e `reports.spec.ts` 18/18 lulus;
  - `tsc` bersih;
  - satu tes lama `ReportsEarly` (`?tab=paling-awal`) kadang kehabisan waktu saat seluruh suite berjalan, sama seperti sebelum perubahan.

## Lanjutan 2026-12-14 — Dashboard dan peringkat karyawan terpisah (F-15, F-16, D-60)

- Tes ditulis lebih dulu. Ada 8 gagal saat pertama dijalankan:
  - `DashboardPage.test.tsx` (+5):
    - panel Karyawan (hadir 1/2, Sinta alpa, tidak muncul di "Guru belum absen");
    - belum absen saat jam absen buka;
    - keterangan kosong bila tanpa karyawan;
    - kolom tren Guru, Karyawan, Siswa;
    - kartu "5 Karyawan Paling Awal".
  - `ReportsEarly.test.tsx` (+1): jenis Karyawan, kolom NBM, unduhan `type=employee`.
  - `TeacherHomePage.test.tsx` (+1): karyawan memanggil `type=employee`, "Peringkat 1 dari 1 karyawan".
  - `earlyArrivals.test.ts`: `myPositionText(..., 'karyawan')`.
- Dibangun:
  - `src/lib/dashboard.ts`: `StaffSummary`, `employees`, `employees_percent`, warna `employees` (`text-muted`).
  - `src/components/TrendChart.tsx`: garis Karyawan titik-titik, hanya bila ada datanya.
  - `src/pages/DashboardPage.tsx`: panel Karyawan, `MissingList` dipakai guru dan karyawan, kolom tren Karyawan, kartu peringkat ketiga (`lg` 2 kolom, `xl` 3 kolom).
  - `src/lib/earlyArrivals.ts`: `EarlyType` + `employee`, `EARLY_TYPE_NOUNS`.
  - `src/components/EarlyArrivalsPanel.tsx`: pilihan Karyawan.
  - `src/pages/TeacherHomePage.tsx`: jenis peringkat dari peran.
  - e2e: `earlyHelpers.ts` mengenal `employee`; `dashboard.spec.ts` memeriksa 3 garis tren; `early-arrivals.spec.ts` memeriksa kartu dan panel karyawan.
- Hasil:
  - berkas yang tersentuh 38/38 lulus;
  - seluruh Vitest 626 lulus, 2 gagal: tes lama yang kadang kehabisan waktu saat seluruh suite berjalan (`DashboardPage` "kartu ringkasan", `ReportsEarly` `?tab=paling-awal`), keduanya lulus saat dijalankan sendiri;
  - saat dijalankan dengan cakupan, ada 11 tes lama yang kehabisan waktu karena beban; semuanya lulus saat diulang tanpa cakupan;
  - e2e `dashboard.spec.ts` + `early-arrivals.spec.ts` 39/39 lulus (Chromium, Firefox, WebKit);
  - `accessibility.spec.ts` 80/80 lulus (Chromium);
  - `tsc -b --noEmit` bersih.
- Tangkapan layar S05 dan S08 belum diperbarui; tangkapan layar tidak di-commit atas permintaan pengguna.
