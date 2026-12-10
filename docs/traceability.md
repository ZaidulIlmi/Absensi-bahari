# Keterlacakan Kode Spesifikasi

Peta kode spesifikasi (C200) → bagian yang membangunnya → tes → hasil. Diperbarui di setiap fitur (AGENTS.md bagian 2).

> **Perhatian (D-11):** daftar awal disusun dari `BUILD_PLAN.md`. Sejak F-02 ringkasan SB9-D, SB9-C, dan SB9-NF-05..08 diperbarui dari C200; sisa kode masih perlu dicocokkan dengan **Tabel 1.1 C300**.

Kolom: **Fitur** = fitur BUILD_PLAN yang mencakup; **BE / FE / ML** = file atau modul; **ID Tes** = file tes; **Hasil** = status terakhir.
Status: `—` belum dikerjakan · `Sebagian` · `Lulus`.

## Fungsional (SB9-F)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-F-01 | Validasi radius sekolah ≤ 100 m | F-07, F-10, F-11 | API-20/21 `app/api/settings.py` (radius 10–100 m, akurasi GPS, titik sekolah), `app/core/settings_limits.py` | Halaman Pengaturan `src/pages/SettingsPage.tsx` (isian, tempel dari peta, GPS perangkat) | | `backend/tests/test_settings.py`; `src/pages/SettingsPage.test.tsx`, `e2e/settings.spec.ts` | Sebagian (F-07: radius > 100 m ditolak, titik sekolah bisa diatur; validasi jarak saat absen di F-10/F-11) |
| SB9-F-02 | Pencocokan wajah, cosine ≥ 0,60 | F-07..F-11 | API-21: `face_threshold` 0,60–0,99 (`app/core/settings_limits.py`) | Halaman Pengaturan (Ambang kemiripan wajah); `src/ml/parity.test.ts` (onnxruntime-web = Python) | `sb9_ml.detect`/`embed`/`compare` (YuNet + SFace, `engine.py`) | `ml/tests/test_face.py`, `test_parity.py`; `backend/tests/test_settings.py`; `frontend/src/ml/parity.test.ts`, `src/pages/SettingsPage.test.tsx` | Sebagian (F-09: rekam wajah menolak 0/2 wajah, orang berbeda, dan wajah milik guru lain; F-08: orang sama 0,73–0,83, orang beda ≤ 0,30, 0/2 wajah ditolak; F-07: ambang < 0,60 ditolak; pencocokan saat absen di F-10/F-11) |
| SB9-F-03 | Pindai kartu siswa ≤ 1 detik | F-12 | | | | | — |
| SB9-F-04 | PDF kartu QR A4, 8 kartu/lembar | F-06, F-13 | `app/services/qr_tokens.py` (kode acak 192 bit, unik), API-16/17/19 (`reset_qr_token`; kode tidak pernah dikirim, D-36) | S06 Siswa: "Buat kartu QR baru" (`src/pages/StudentsSection.tsx`) | | `backend/tests/test_students.py` (`test_api16_qr_token_*`, `test_api17_buat_ulang_qr_token`, `test_api19_impor_180_siswa`); `src/pages/StudentsSection.test.tsx` | Sebagian (F-06: kode kartu acak dan unik; PDF di F-13) |
| SB9-F-05 | Unduh laporan Excel/PDF ≤ 4 detik | F-14..F-16 | | | | | — |
| SB9-F-06 | Simpan/ubah data ≤ 1 detik | F-05, F-06 | API-04..07 `app/api/teachers.py`; API-10..13 `classes.py`; API-15..19 `students.py`; API-21 `settings.py`; `app/api/common.py` | S06 `src/pages/DataMasterPage.tsx`, `TeachersSection.tsx`, `ClassesSection.tsx`, `StudentsSection.tsx`, `StudentImportPanel.tsx`, `components/FormField.tsx`, `DeleteDialog.tsx`, `MasterData.tsx` | | `backend/tests/test_teachers.py`, `test_classes.py`, `test_students.py`, `test_settings.py` (`*_simpan_maksimal_1_detik`, `test_api19_impor_180_siswa`); `src/pages/DataMasterPage.test.tsx`, `ClassesSection.test.tsx`, `StudentsSection.test.tsx`, `e2e/teachers.spec.ts`, `e2e/classes-students.spec.ts` | Lulus (server dev: guru tambah 0,107 s; kelas maks. 0,021 s; siswa tambah maks. 0,016 s, ubah maks. 0,010 s; impor 180 siswa 0,021 s; pengaturan maks. 0,020 s; target ≤ 1 s) |
| SB9-F-07 | Liveness ≥ 0,50, lolos palsu ≤ 2% | F-07, F-08, F-10, F-11 | API-21: `liveness_threshold` 0,50–0,99 | Halaman Pengaturan (Ambang liveness) | `sb9_ml.check_liveness` (MiniFASNetV2) | `ml/tests/test_face.py` (foto cetak ditolak); `backend/tests/test_settings.py`; `src/pages/SettingsPage.test.tsx` | Sebagian (F-09: foto cetak ditolak saat rekam wajah; F-08: foto cetak 0,0035/0,0007, asli 0,9998; **lolos palsu ≤ 2% belum diukur**, D-41) |
| SB9-F-08 | Login username/NIP sampai beranda sesuai peran ≤ 2 detik | F-03 | `app/api/auth.py` (API-01..03), `app/core/jwt.py`, `app/api/deps.py`, `app/core/rate_limit.py` | `src/pages/LoginPage.tsx` (S01), `src/auth/*`, `src/pages/AccountPage.tsx` | | `backend/tests/test_auth.py`, `test_jwt.py`, `test_rate_limit.py`; `src/pages/LoginPage.test.tsx`, `src/auth/*.test.ts(x)`, `e2e/login.spec.ts`, `e2e/login-backend.spec.ts` | Lulus (F-03: BE rata-rata 0,096 s; ujung ke ujung 152 ms rata-rata, maks. 175 ms) |
| SB9-F-09 | Daftar akun + rekam wajah ≤ 3 detik, NIP/username unik | F-05, F-09 | API-04..07 `app/api/teachers.py` (D-34, D-35); API-08/09/25/26 `app/api/faces.py`, `app/services/faces.py` (D-43) | `src/pages/TeachersSection.tsx` (Rekam/Reset wajah), `src/pages/FaceEnrollPage.tsx`, `src/components/FaceCapture.tsx` | `sb9_ml.enroll_samples` (`enroll.py`) | `backend/tests/test_teachers.py`, `test_faces.py`; `ml/tests/test_enroll.py`; `src/pages/DataMasterPage.test.tsx`, `TeachersFace.test.tsx`, `FaceEnrollPage.test.tsx`, `src/components/FaceCapture.test.tsx`, `e2e/teachers.spec.ts`, `e2e/face.spec.ts` | Lulus (F-05: akun + NIP/username unik; F-09: rekam 3 foto 0,92–1,18 s di server asli, ≤ 3 s) |
| SB9-F-10 | Peringkat datang paling awal (kode sementara, D-03) | F-16 | | | | | — |

## Non-fungsional (SB9-NF)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-NF-01 | Cek lokasi ≤ 2 detik | F-10, F-18 | | | | | — |
| SB9-NF-02 | Pencocokan wajah ≤ 3 detik | F-08, F-10, F-18 | | | `sb9_ml.analyze`, model dimuat sekali (`warm_up`) | `ml/tests/test_face.py::test_waktu_proses_maksimal_3_detik_di_cpu` | Sebagian (F-08: 0,22 s rata-rata di laptop; ujung ke ujung di F-10, VPS di F-18) |
| SB9-NF-03 | Pindai kartu ≤ 1 detik, jarak 10–30 cm | F-12, F-18 | | | | | — |
| SB9-NF-04 | 50 pengguna bersamaan | F-15, F-18 | | | | | — |
| SB9-NF-05 | Embedding wajah terenkripsi AES-256, tanpa foto mentah (kerahasiaan) | F-08, F-09, F-11, F-17 | `app/services/faces.py` (embedding terenkripsi terikat ke guru, foto base64 hanya di memori), `FACE_EMBEDDING_KEY` (`app/core/config.py`) | `FaceCapture` (foto hanya di memori sampai dikirim) | `sb9_ml.encrypt_embedding`/`decrypt_embedding` (AES-256-GCM, D-42) | `ml/tests/test_crypto.py`; `backend/tests/test_faces.py::test_api25_foto_tidak_tersimpan_di_disk_maupun_database`, `test_api25_embedding_terenkripsi_dan_terikat_ke_guru`, `test_config.py` | Sebagian (F-08/F-09: enkripsi dan penyimpanan embedding, foto tidak tersimpan; cache offline di HP pada F-11) |
| SB9-NF-06 | Perlindungan data biometrik & autentikasi | F-02, F-08, F-11, F-17 | `app/core/security.py` (hash password argon2id) | | `sb9_ml.crypto` (embedding terikat ke guru lewat data terkait GCM), model diverifikasi SHA-256 (`assets.py`) | `backend/tests/test_security.py`; `ml/tests/test_crypto.py`, `test_assets.py` | Sebagian (F-02: hash password; F-08: enkripsi embedding, model tidak bisa ditukar diam-diam) |
| SB9-NF-07 | Log audit permanen (waktu, perangkat, akun), tidak bisa diubah | F-03, F-04, F-05, F-06, F-07, F-09, F-11, F-12, F-17 | `app/services/audit.py` (hanya tambah, aksi terdaftar), penjaga ORM di `app/db/models.py`, API-22 `app/api/audit_logs.py` | `src/pages/AuditLogPage.tsx`, `auditFormat.ts`, `lib/format.ts` | | `backend/tests/test_audit.py`, `test_auth.py`, `test_teachers.py`, `test_classes.py`, `test_students.py`, `test_settings.py`, `test_faces.py`; `src/pages/AuditLogPage.test.tsx`, `e2e/audit.spec.ts` | Sebagian (F-09: rekam/gagal rekam/hapus wajah tercatat tanpa embedding; F-07: perubahan pengaturan tercatat lama → baru; F-06: perubahan kelas/siswa dan impor tercatat tanpa kode kartu; F-05: data guru tanpa kata sandi; F-04: waktu, IP, perangkat, akun; ubah/hapus lewat aplikasi ditolak. Sisa: ID pemindai F-12, sinkronisasi F-11, hak DB per tabel F-20) |
| SB9-NF-08 | Jalur data terenkripsi (HTTPS) | F-03, F-17, F-20 | Token Bearer (bukan cookie), `JWT_SECRET` kuat wajib di produksi (`app/core/config.py`), API-03 | `src/auth/api.ts` (Bearer, `/api` domain sama) | | `backend/tests/test_jwt.py::test_produksi_menolak_rahasia_jwt_lemah`, `test_auth.py` (API-03) | Sebagian (F-03: kredensial & token; HTTPS/TLS 1.3 di F-17/F-20) |
| SB9-NF-09 | Aktif ≥ 99% pukul 06.00–17.00 WIB | F-20 | `app/api/health.py` (endpoint monitor) | | | `backend/tests/test_health.py` | Sebagian (F-00) |
| SB9-NF-10 | Cadangan harian, pemulihan ≤ 2 jam | F-20 | | | | | — |
| SB9-NF-11 | ≥ 100.000 presensi/tahun tanpa melambat | F-02, F-16, F-18 | `app/db/models.py` (indeks tanggal), migrasi `0001` | | | `backend/tests/test_migrations.py::test_indexes_for_daily_queries` | Sebagian (F-02: indeks; uji 100.000 baris di F-18) |
| SB9-NF-12 | Pengguna baru selesai ≤ 3 menit | F-21 | | | | | — |
| SB9-NF-13 | SUS ≥ 75 dari ≥ 10 responden | F-21 | | | | | — |
| SB9-NF-14 | Kontras ≥ 4,5:1 | F-01, F-19 | | `src/theme/tokens.ts`, `contrast.ts`, `index.css`, `ThemeProvider.tsx` | | `src/theme/contrast.test.ts`, `tokens.test.ts`, `ThemeProvider.test.tsx`, `src/test/no-hardcoded-colors.test.ts`, `e2e/theme.spec.ts` | Lulus (F-01: 40/40 pasangan ≥ 4,5:1, terendah 4,70:1) |
| SB9-NF-15 | Chrome, Safari, Firefox; Android 9+, iOS 14+ | F-01, F-19 | | `vite.config.ts` (target Safari 14), `browserslist`, Tailwind v3.4 (D-12), `playwright.config.ts` | | `e2e/smoke.spec.ts`, `e2e/theme.spec.ts` | Sebagian (F-01: target build iOS 14; diuji di Chromium saja, browser lain di F-19) |
| SB9-NF-16 | VPS Ubuntu 22.04, pindah server ≤ 4 jam | F-00, F-20 | `app/core/config.py` (.env), `app/api/health.py` | `.env.example` | `models_dir()` + `SB9_ML_MODELS_DIR` | `backend/tests/test_config.py`, `test_health.py`, `ml/tests/test_package.py` | Sebagian (F-00; hosting belum diputuskan, D-09) |
| SB9-NF-17 | Cakupan tes otomatis ≥ 70% | F-00 (semua fitur) | pytest-cov `fail_under=70` | Vitest `thresholds 70` | pytest-cov `fail_under=70` | CI `.github/workflows/ci.yml` | Lulus (F-09: BE 99%, FE 96,5%, ML 99%) |

## Batasan (SB9-C)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-C-01 | Web responsif + RBAC tiga peran (Tabel 2.1); juga dipakai C200 untuk biaya ≤ Rp725.000/tahun (D-31) | F-00, F-03, F-20 | `app/core/permissions.py`, `require_api` di `app/api/deps.py` | `src/layout/navigation.ts`, `src/auth/guards.tsx` | | `backend/tests/test_permissions.py` (3 peran × 43 API), `src/App.test.tsx`, `src/layout/AppShell.test.tsx`, `e2e/login.spec.ts` | RBAC: Lulus (F-03). Biaya: — (D-09) |
| SB9-C-02 | Siswa tidak punya akun, hanya dipindai | F-12 | | | | | — |
| SB9-C-03 | Presensi guru hanya GPS ≤ 100 m + wajah, tanpa izin/cuti | F-02, F-10 | `school_settings.radius_m` (bawaan 100), `teacher_attendances.status` CK | | | `backend/tests/test_constraints.py` | Sebagian (F-02: skema) |
| SB9-C-04 | Tanpa integrasi sistem luar; hanya Geolocation & Camera API, wajib HTTPS | F-10, F-17 | | | | | — |
| SB9-C-05 | *(dirujuk C200 tetapi tidak didefinisikan, D-10)* | | | | | | — |

## Data (SB9-D)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SB9-D-01 | Jenis data: master (guru, siswa, kelas, pengguna, vektor wajah) dan transaksi presensi | F-02 | 11 tabel `app/db/models.py`, migrasi `0001` | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-02 | Sumber data: impor Excel/CSV, sampel wajah, kamera HP, Geolocation | F-02, F-06 | skema kolom sumber (`source`, `device_info`); API-19 impor CSV `app/api/students.py` | S06 `src/pages/StudentImportPanel.tsx` | | `backend/tests/test_schema_c300.py`, `test_students.py` (`test_api19_*`); `src/pages/StudentsSection.test.tsx`, `e2e/classes-students.spec.ts` | Sebagian (F-06: impor CSV dari Excel; sampel wajah/kamera/GPS di F-08..F-10) |
| SB9-D-03 | Format: input CSV/XLSX & kamera; ekspor XLSX/PDF & kartu QR | F-06, F-13, F-14 | API-19 (CSV `,`/`;`, UTF-8/ANSI) | `StudentImportPanel.tsx` (contoh CSV) | | `backend/tests/test_students.py::test_api19_excel_titik_koma_bom_dan_judul_kolom_lain`, `test_api19_berkas_ansi_windows` | Sebagian (F-06: input CSV; XLSX belum, D-37; ekspor di F-13/F-14) |
| SB9-D-04 | Volume: ±15 guru, ±180 siswa, 6 kelas; ±42.900 presensi/tahun | F-02 | `classrooms`, `students`, `teacher_profiles` | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-05 | Frekuensi: log harian, rekap bulanan, data siswa tahunan | F-02 | kolom `date`, `is_active` | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-06 | Retensi 6 tahun; foto mentah dihapus setelah ekstraksi | F-02 | tidak ada kolom foto; RESTRICT pada riwayat | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-07 | Keamanan: UU PDP, vektor wajah AES-256, RBAC | F-02 | `teacher_face_samples.embedding` (TEXT terenkripsi), `users.role` CK | | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py` | Sebagian (F-02: skema) |
| SB9-D-08 | Pemrosesan: status Hadir/Terlambat/Izin/Sakit/Alpa, persentase, grafik | F-02, F-07 | CK status `student_attendances`, `teacher_attendances`; jam di `school_settings`; API-21 jam absen guru/siswa (format + urutan, D-38) | Halaman Pengaturan (Jam absen) | | `backend/tests/test_schema_c300.py`, `test_constraints.py`, `test_migrations.py`, `test_settings.py` | Sebagian (F-02: skema; F-07: jam absen dan batas terlambat bisa diatur; status dihitung di F-10/F-12) |

## Antarmuka pengguna (SDBM-UI)

| Kode | Ringkasan | Fitur | BE | FE | ML | ID Tes | Hasil |
|---|---|---|---|---|---|---|---|
| SDBM-UI-01 | Huruf ≥ 16 px, tombol ≥ 48×48 px | F-01, F-03, F-05, F-06, F-07, F-19 | | `src/index.css`, `tailwind.config.ts` (tanpa text-xs/sm, `min-h-touch`), `Button.tsx`, `ThemeToggle.tsx`, `AppShell.tsx`, isian S01, `FormField.tsx` (+ `SelectField`), tab S06, `MasterData.tsx` (kotak centang 48 px) | | `src/test/font-size.test.ts`, `e2e/theme.spec.ts`, `e2e/login.spec.ts` (S01 HP 360 px), `e2e/teachers.spec.ts`, `e2e/classes-students.spec.ts` (S06 HP 360 px), `e2e/settings.spec.ts` (Pengaturan HP 360 px) | Lulus (F-01, F-03, F-05, F-06, F-07; Chromium) |
| SDBM-UI-02 | Maks. 3 langkah dari beranda sampai presensi tercatat | F-10, F-12 | | | | | — |
| SDBM-UI-03 | Pesan status warna + ikon + teks Indonesia | F-01, F-03, F-05, F-06, F-07, F-10 | Pesan error API berbahasa Indonesia (`app/core/errors.py`, `field` per kolom sejak F-05) | `src/components/StatusMessage.tsx`, `icons.tsx`, S01, Akun Saya, S06 Guru/Kelas/Siswa (`FormField.tsx`: salah per kolom = merah + ikon + teks; hasil impor hijau + peringatan kuning + alasan per baris) | | `src/components/StatusMessage.test.tsx`, `src/pages/LoginPage.test.tsx`, `src/pages/DataMasterPage.test.tsx`, `ClassesSection.test.tsx`, `StudentsSection.test.tsx`, `e2e/login.spec.ts` | Sebagian (F-01 komponen; F-03 S01; F-05/F-06 S06; S03 di F-10) |
| SDBM-UI-04 | Kotak kamera ≥ 60% layar + bingkai pemandu | F-09, F-12 | | `src/components/FaceCapture.tsx` (62vh, bingkai oval) | | `src/components/FaceCapture.test.tsx`, `e2e/face.spec.ts` (HP 390×844 ≥ 60%) | Sebagian (F-09: wajah, oval; QR persegi di F-12) |
| SDBM-UI-05 | Responsif, maks. 25 baris/halaman, unduh ≤ 2 klik | F-01, F-04, F-05, F-06, F-14, F-16 | API-22, API-15 `limit`/`offset` | `src/components/DataTable.tsx` (+ `serverPagination` F-04), `src/layout/AppShell.tsx`, `src/pages/AuditLogPage.tsx`, S06 Guru/Kelas (tabel 25 baris), S06 Siswa (25 baris dari server) | | `src/components/DataTable.test.tsx`, `src/layout/AppShell.test.tsx`, `e2e/theme.spec.ts`, `e2e/audit.spec.ts` | Sebagian (F-01 responsif + 25 baris; F-04 halaman dari server; unduh ≤ 2 klik di F-14) |
| SB9-UI-01 | Target sentuh ≥ 48×48 dp, kontras tinggi (= SDBM-UI-01) | F-01 | | lihat SDBM-UI-01 | | lihat SDBM-UI-01 | Lulus (F-01) |
