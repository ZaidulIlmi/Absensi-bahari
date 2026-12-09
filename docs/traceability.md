# Keterlacakan Kode Spesifikasi

Peta kode spesifikasi (C200) → bagian yang membangunnya → tes → hasil. Diperbarui di setiap fitur (AGENTS.md bagian 2).

> **Perhatian (D-11):** daftar awal disusun dari `BUILD_PLAN.md`. Sejak F-02 ringkasan SB9-D, SB9-C, dan SB9-NF-05..08 diperbarui dari C200; sisa kode masih perlu dicocokkan dengan **Tabel 1.1 C300**.

Kolom: **Fitur** = fitur BUILD_PLAN yang mencakup; **BE / FE / ML** = file atau modul; **ID Tes** = file tes; **Hasil** = status terakhir.
Status: `—` belum dikerjakan · `Sebagian` · `Lulus`.

## Fungsional (SB9-F)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-F-01 | Validasi radius sekolah ≤ 100 m | F-07, F-10, F-11 | | | | | — |
| SB9-F-02 | Pencocokan wajah, cosine ≥ 0,60 | F-07..F-11 | | | | | — |
| SB9-F-03 | Pindai kartu siswa ≤ 1 detik | F-12 | | | | | — |
| SB9-F-04 | PDF kartu QR A4, 8 kartu/lembar | F-06, F-13 | | | | | — |
| SB9-F-05 | Unduh laporan Excel/PDF ≤ 4 detik | F-14..F-16 | | | | | — |
| SB9-F-06 | Simpan/ubah data ≤ 1 detik | F-05, F-06 | | | | | — |
| SB9-F-07 | Liveness ≥ 0,50, lolos palsu ≤ 2% | F-07, F-08, F-10, F-11 | | | | | — |
| SB9-F-08 | Login sampai beranda ≤ 2 detik | F-03 | | | | | — |
| SB9-F-09 | Daftar akun + rekam wajah ≤ 3 detik, NIP/username unik | F-05, F-09 | | | | | — |
| SB9-F-10 | Peringkat datang paling awal (kode sementara, D-03) | F-16 | | | | | — |

## Non-fungsional (SB9-NF)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-NF-01 | Cek lokasi ≤ 2 detik | F-10, F-18 | | | | | — |
| SB9-NF-02 | Pencocokan wajah ≤ 3 detik | F-08, F-10, F-18 | | | | | — |
| SB9-NF-03 | Pindai kartu ≤ 1 detik, jarak 10–30 cm | F-12, F-18 | | | | | — |
| SB9-NF-04 | 50 pengguna bersamaan | F-15, F-18 | | | | | — |
| SB9-NF-05 | Embedding wajah terenkripsi AES-256, tanpa foto mentah (kerahasiaan) | F-08, F-09, F-11, F-17 | | | | | — |
| SB9-NF-06 | Perlindungan data biometrik & autentikasi | F-02, F-08, F-11, F-17 | `app/core/security.py` (hash password argon2id) | | | `backend/tests/test_security.py` | Sebagian (F-02: hash password) |
| SB9-NF-07 | Log audit permanen (waktu, perangkat, akun), tidak bisa diubah | F-04, F-11, F-12, F-17 | | | | | — |
| SB9-NF-08 | Jalur data terenkripsi (HTTPS) | F-03, F-17, F-20 | | | | | — |
| SB9-NF-09 | Aktif ≥ 99% pukul 06.00–17.00 WIB | F-20 | `app/api/health.py` (endpoint monitor) | | | `backend/tests/test_health.py` | Sebagian (F-00) |
| SB9-NF-10 | Cadangan harian, pemulihan ≤ 2 jam | F-20 | | | | | — |
| SB9-NF-11 | ≥ 100.000 presensi/tahun tanpa melambat | F-02, F-16, F-18 | `app/db/models.py` (indeks tanggal), migrasi `0001` | | | `backend/tests/test_migrations.py::test_indexes_for_daily_queries` | Sebagian (F-02: indeks; uji 100.000 baris di F-18) |
| SB9-NF-12 | Pengguna baru selesai ≤ 3 menit | F-21 | | | | | — |
| SB9-NF-13 | SUS ≥ 75 dari ≥ 10 responden | F-21 | | | | | — |
| SB9-NF-14 | Kontras ≥ 4,5:1 | F-01, F-19 | | `src/theme/tokens.ts`, `contrast.ts`, `index.css`, `ThemeProvider.tsx` | | `src/theme/contrast.test.ts`, `tokens.test.ts`, `ThemeProvider.test.tsx`, `src/test/no-hardcoded-colors.test.ts`, `e2e/theme.spec.ts` | Lulus (F-01: 40/40 pasangan ≥ 4,5:1, terendah 4,70:1) |
| SB9-NF-15 | Chrome, Safari, Firefox; Android 9+, iOS 14+ | F-01, F-19 | | `vite.config.ts` (target Safari 14), `browserslist`, Tailwind v3.4 (D-12), `playwright.config.ts` | | `e2e/smoke.spec.ts`, `e2e/theme.spec.ts` | Sebagian (F-01: target build iOS 14; diuji di Chromium saja, browser lain di F-19) |
| SB9-NF-16 | VPS Ubuntu 22.04, pindah server ≤ 4 jam | F-00, F-20 | `app/core/config.py` (.env), `app/api/health.py` | `.env.example` | `models_dir()` + `SB9_ML_MODELS_DIR` | `backend/tests/test_config.py`, `test_health.py`, `ml/tests/test_package.py` | Sebagian (F-00; hosting belum diputuskan, D-09) |
| SB9-NF-17 | Cakupan tes otomatis ≥ 70% | F-00 (semua fitur) | pytest-cov `fail_under=70` | Vitest `thresholds 70` | pytest-cov `fail_under=70` | CI `.github/workflows/ci.yml` | Lulus (F-01: FE 96,5%; BE 100%, ML 100%) |

## Batasan (SB9-C)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-C-01 | Biaya ≤ Rp725.000/tahun | F-00, F-03, F-20 | | | | | — (lihat D-09) |
| SB9-C-02 | Siswa tidak punya akun, hanya dipindai | F-12 | | | | | — |
| SB9-C-03 | Presensi guru hanya GPS ≤ 100 m + wajah, tanpa izin/cuti | F-02, F-10 | `school_settings.radius_m` (bawaan 100), `teacher_attendances.status` CK | | | `backend/tests/test_constraints.py` | Sebagian (F-02: skema) |
| SB9-C-04 | Tanpa integrasi sistem luar; hanya Geolocation & Camera API, wajib HTTPS | F-10, F-17 | | | | | — |
| SB9-C-05 | *(dirujuk C200 tetapi tidak didefinisikan, D-10)* | | | | | | — |

## Data (SB9-D)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-D-01 | Jenis data: master (guru, siswa, kelas, pengguna, vektor wajah) dan transaksi presensi | F-02 | 11 tabel `app/db/models.py`, migrasi `0001` | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-02 | Sumber data: impor Excel/CSV, sampel wajah, kamera HP, Geolocation | F-02 | skema kolom sumber (`source`, `device_info`) | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-03 | Format: input CSV/XLSX & kamera; ekspor XLSX/PDF & kartu QR | F-06, F-13, F-14 |  | | |  | — |
| SB9-D-04 | Volume: ±15 guru, ±180 siswa, 6 kelas; ±42.900 presensi/tahun | F-02 | `classrooms`, `students`, `teacher_profiles` | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-05 | Frekuensi: log harian, rekap bulanan, data siswa tahunan | F-02 | kolom `date`, `is_active` | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-06 | Retensi 6 tahun; foto mentah dihapus setelah ekstraksi | F-02 | tidak ada kolom foto; RESTRICT pada riwayat | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-07 | Keamanan: UU PDP, vektor wajah AES-256, RBAC | F-02 | `teacher_face_samples.embedding` (TEXT terenkripsi), `users.role` CK | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-08 | Pemrosesan: status Hadir/Terlambat/Izin/Sakit/Alpa, persentase, grafik | F-02 | CK status `student_attendances`, `teacher_attendances`; jam di `school_settings` | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |

## Antarmuka pengguna (SDBM-UI)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SDBM-UI-01 | Huruf ≥ 16 px, tombol ≥ 48×48 px | F-01, F-19 | | `src/index.css`, `tailwind.config.ts` (tanpa text-xs/sm, `min-h-touch`), `Button.tsx`, `ThemeToggle.tsx`, `AppShell.tsx` | | `src/test/font-size.test.ts`, `e2e/theme.spec.ts` | Lulus (F-01, Chromium) |
| SDBM-UI-02 | Maks. 3 langkah dari beranda sampai presensi tercatat | F-10, F-12 | | | | | — |
| SDBM-UI-03 | Pesan status warna + ikon + teks Indonesia | F-01, F-10 | | `src/components/StatusMessage.tsx`, `icons.tsx` | | `src/components/StatusMessage.test.tsx` | Sebagian (F-01: komponen; dipakai di S03 F-10) |
| SDBM-UI-04 | Kotak kamera ≥ 60% layar + bingkai pemandu | F-09, F-12 | | | | | — |
| SDBM-UI-05 | Responsif, maks. 25 baris/halaman, unduh ≤ 2 klik | F-01, F-14, F-16 | | `src/components/DataTable.tsx`, `src/layout/AppShell.tsx` | | `src/components/DataTable.test.tsx`, `src/layout/AppShell.test.tsx`, `e2e/theme.spec.ts` | Sebagian (F-01: responsif + 25 baris; unduh ≤ 2 klik di F-14) |
| SB9-UI-01 | Target sentuh ≥ 48×48 dp, kontras tinggi (= SDBM-UI-01) | F-01 | | lihat SDBM-UI-01 | | lihat SDBM-UI-01 | Lulus (F-01) |
