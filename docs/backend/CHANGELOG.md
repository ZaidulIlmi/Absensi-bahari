# CHANGELOG — Backend

## 2026-12-09 — F-00 Penyiapan proyek
- Kerangka FastAPI (`app/main.py`, `create_app()`), prefix `/api`, CORS dari `.env`.
- Konfigurasi `.env` lewat pydantic-settings (`app/core/config.py`) + `.env.example`.
- Endpoint `GET /api/health` (API-00).
- pytest + httpx + pytest-cov (minimal 70%), ruff (lint + format).
- Laporan: [tasks/F-00-penyiapan-proyek.md](tasks/F-00-penyiapan-proyek.md)

## 2026-12-09 — F-02 Database dan migrasi
- 11 tabel C300 3.2 sebagai model SQLAlchemy 2 (`app/db/models.py`) dan migrasi Alembic `0001_skema_awal_c300.py`.
- Constraint UNIQUE/CHECK/FK/NOT NULL sesuai C300 + keputusan D-16..D-25 (bawaan C200 untuk radius/ambang, NIP unik, DOUBLE, collation biner untuk kode/token, RESTRICT/CASCADE).
- Seed idempoten `python -m app.db.seed`: satu baris `school_settings` (nilai sementara) dan akun Admin TU (argon2id).
- `app/core/security.py`: `hash_password`, `verify_password` (argon2id).
- Perbaikan `migrations/env.py`: versi skema kini tercatat (commit setelah `SET time_zone`).
- CI: tes backend di MySQL 8.0 dan MariaDB 10.11.
- Laporan: [tasks/F-02-database-dan-migrasi.md](tasks/F-02-database-dan-migrasi.md)

## 2026-12-09 — F-03 Login dan hak akses
- API-01 `POST /api/auth/login` (username **atau NIP**), API-02 `GET /api/auth/me`, API-03 `POST /api/auth/change-password`.
- Token JWT HS256 (PyJWT) berlaku 8 jam (`JWT_EXPIRE_MINUTES`); di produksi `JWT_SECRET` lemah ditolak.
- Penjaga peran `require_api("API-xx")` + peta peran tunggal `app/core/permissions.py` untuk API-02..44 (Tabel 3.5 + 3.7 C300, D-27); tes memastikan setiap rute baru wajib dijaga.
- Pembatasan percobaan login: 5 kali gagal per (IP, username) → kunci 15 menit (429 + `Retry-After`).
- Log audit login berhasil/gagal/terkunci dan ganti kata sandi (`app/services/audit.py`), tanpa kata sandi.
- Bentuk error seragam `{"detail": {"code", "message"}}` berbahasa Indonesia (`app/core/errors.py`).
- Dependency sesi database per permintaan (`get_db`); router didaftarkan lewat `app/api/__init__.py: API_ROUTERS`.
- Laporan: [tasks/F-03-login-dan-hak-akses.md](tasks/F-03-login-dan-hak-akses.md)

## 2026-12-09 — F-04 Log audit
- API-22 `GET /api/admin/audit-logs` (Admin, Kepsek): `limit` 1–200 (bawaan 50), `offset`, filter `action`, `actor_user_id`, `q`, `date_from`/`date_to` dalam zona waktu sekolah; respons berisi label aksi, pelaku, detail JSON, `total`, `timezone`, daftar aksi.
- Log audit tidak bisa diubah/dihapus lewat aplikasi: event ORM menolak UPDATE/DELETE (per objek dan massal) dengan `AuditLogImmutableError`; hanya rute GET.
- Pencatat `record_audit` kini hanya menerima aksi terdaftar di `ACTION_LABELS` (label bahasa Indonesia), dipakai semua fitur berikutnya.
- `app/services/school_time.py`: zona waktu sekolah, batas UTC untuk tanggal lokal, keluaran UTC berakhiran `Z`.
- Dependensi baru `tzdata`.
- Laporan: [tasks/F-04-log-audit.md](tasks/F-04-log-audit.md)

## 2026-12-09 — F-05 Kelola guru
- API-04 `GET /api/admin/teachers` (Admin, Kepsek; cari `q`, filter `is_active`), API-05 `POST` tambah, API-06 `PATCH` ubah nama/NIP/status/kata sandi, API-07 `DELETE` hapus (Admin).
- Username dan NIP unik **dan dicek silang** (username ≠ NIP guru lain), karena login memakai username atau NIP (D-30). Tabrakan bersamaan dari constraint database tetap dijawab 409.
- Hapus ditolak (409) bila guru masih wali kelas atau punya riwayat: absen, sesi, pindaian, atau log audit akunnya (D-34). Sebagai gantinya, guru dinonaktifkan.
- Error per kolom membawa `field` (`api_error(..., field=...)`); pesan bahasa Indonesia sesuai C200 UC-06/Fitur 9.
- Log audit `teacher_created`, `teacher_updated` (perubahan lama → baru, tanpa kata sandi), `teacher_deleted`.
- `UtcDateTime` dipindah ke `app/api/schemas.py` untuk dipakai bersama.
- Laporan: [tasks/F-05-kelola-guru.md](tasks/F-05-kelola-guru.md)

## 2026-12-09 — F-06 Kelola kelas dan siswa
- API-10..13 `/api/admin/classes`: daftar (Admin, Kepsek; jumlah siswa aktif/total, urut tingkat lalu nama), tambah, ubah nama/tingkat/wali kelas, hapus (Admin). Tingkat 1–6, wali kelas harus guru aktif, nama unik.
- API-15..18 `/api/admin/students`: daftar berhalaman (`limit`/`offset`, filter kelas, cari nama/NIS, status), tambah, ubah (pindah/lepas kelas, nonaktifkan, `reset_qr_token`), hapus.
- Kode kartu `qr_token` dibuat acak oleh server (`app/services/qr_tokens.py`, 192 bit, dicek unik) dan tidak pernah dikirim di respons atau log audit.
- API-19 `POST /api/admin/students/import`: impor CSV (`nis`, `nama`, `kelas`; koma/titik koma; UTF-8/ANSI; maks. 1 MB, 2000 baris). Baris valid disimpan, baris gagal dilaporkan dengan nomor baris dan alasan (D-37).
- Hapus ditolak (409) untuk kelas yang masih punya siswa atau riwayat sesi, dan siswa yang punya riwayat absensi (D-36).
- Log audit `classroom_created/updated/deleted`, `student_created/updated/deleted`, `students_imported`.
- Bantuan bersama `app/api/common.py` (validasi kolom, error 409/422, `saving()` penangkap tabrakan UNIQUE) dipakai juga oleh `teachers.py`; fixture tes `api_client` dan `auth_headers`.
- Dependensi baru `python-multipart`.
- Laporan: [tasks/F-06-kelola-kelas-dan-siswa.md](tasks/F-06-kelola-kelas-dan-siswa.md)

## 2026-12-10 — F-07 Pengaturan sekolah
- API-20 `GET /api/admin/settings` (Admin, Kepsek) dan API-21 `PUT /api/admin/settings` (Admin) untuk satu baris `school_settings`.
- Nilai di luar batas C200 ditolak 422 per kolom: radius > 100 m, ambang wajah < 0,60, liveness < 0,50; juga koordinat, jam (format dan urutan), akurasi GPS, umur absen offline, zona waktu (D-38).
- Batas ditulis sekali di `app/core/settings_limits.py` dan dikirim di API-20 (`limits`, `timezones`) untuk frontend.
- Log audit `settings_updated` dengan perubahan lama → baru; tanpa log bila tidak ada yang berubah.
- Laporan: [tasks/F-07-pengaturan-sekolah.md](tasks/F-07-pengaturan-sekolah.md)

## 2026-12-10 — F-09 Pendaftaran wajah guru
- API-25 `POST /api/teacher/face/enroll` dan API-26 `DELETE /api/teacher/face` (guru sendiri); API-08 `POST` dan API-09 `DELETE /api/admin/teachers/{id}/face` (Admin TU).
- 3–5 foto base64 di JSON (tidak ada file sementara) → `sb9_ml.enroll_samples` (satu wajah, liveness ≥ ambang Pengaturan, orang yang sama) → embedding AES-256-GCM terikat ke guru di `teacher_face_samples`; rekam ulang mengganti sampel lama.
- Wajah yang sudah terdaftar untuk guru lain ditolak 409 (mencegah absen titip).
- Log audit `face_enrolled`, `face_enroll_failed`, `face_deleted` (tanpa embedding).
- Konfigurasi `FACE_EMBEDDING_KEY` (wajib di produksi) dan `MAX_REQUEST_BYTES` (8 MB, 413 sebelum badan dibaca); model wajah dimuat saat aplikasi mulai.
- API-02 `/auth/me` ditambah `face_enrolled` dan `face_enrolled_at` untuk guru.
- Backend memakai paket `sb9_ml` (`pip install -e ../ml`); CI backend mengunduh model + foto uji.
- Laporan: [tasks/F-09-pendaftaran-wajah-guru.md](tasks/F-09-pendaftaran-wajah-guru.md)

## 2026-12-10 — F-10 Absen masuk guru online (GPS + wajah)
- API-23 `GET /api/teacher/me` (profil, kelas wali, status hari ini, titik/jam absen), API-27 `GET /api/teacher/attendance/today` (status + nonce sekali pakai 15 menit), API-28 riwayat (bawaan 30 hari), API-29 `POST /api/teacher/attendance/check-in`.
- API-29: jam absen, satu absen per hari, nonce (dipakai sekali, juga bila gagal), akurasi GPS, jarak haversine dihitung ulang di server, liveness lalu kemiripan wajah (`sb9_ml.verify`), status hadir/terlambat dari jam server; kiriman ulang `client_event_id` yang sama tidak membuat data ganda.
- Pesan C200 Fitur 1/2/7 dan UC-02 (jarak ditampilkan); setiap percobaan tercatat (`teacher_checkin`, `teacher_checkin_failed`).
- `app/core/clock.py` (`get_now`) agar waktu bisa ditetapkan di tes; `app/services/geo.py` (haversine), `app/services/attendance.py`.
- Laporan: [tasks/F-10-absen-masuk-guru-online.md](tasks/F-10-absen-masuk-guru-online.md)

## 2026-12-10 — F-11 Absen guru tanpa internet + sinkronisasi
- API-31 `GET /api/teacher/offline-pack`: embedding terenkripsi ulang dengan kunci paket acak, 7 nonce offline (`off-`, satu per tanggal), pengaturan absen, daftar model + SHA-256; log `offline_pack_issued`.
- API-30 `POST /api/teacher/attendance/sync`: 1–20 kejadian, tiap kejadian dicek ulang penuh (nonce tanggal kejadian, umur ≤ 24 jam, jam dan status dari `captured_at`, satu absen per tanggal, akurasi, jarak, liveness, kemiripan embedding, tolak salinan sampel); `source = offline`, `synced_at`, `synced_late`; id ganda → `duplicate` tanpa data ganda; setiap kejadian tercatat.
- `app/services/offline.py`.
- Laporan: [tasks/F-11-absen-guru-tanpa-internet.md](tasks/F-11-absen-guru-tanpa-internet.md)

## 2026-12-10 — F-12 Sesi kelas dan pindai kartu siswa
- API-24 `GET /api/teacher/classes`: semua kelas (kelas wali di atas), jumlah siswa aktif, sesi hari ini.
- API-32 daftar sesi, API-33 buka sesi (sesi terbuka yang sama dipakai bersama; 409 bila sudah ditutup), API-34 detail + daftar siswa, API-35 bundel offline (hash kode kartu per sesi, bukan kode asli), API-36 kirim pindaian online/offline (1–100, cek ulang per kejadian, `client_event_id` idempoten), API-37 ubah status manual, API-38 tutup sesi (belum dipindai → `unscanned_default_status`, metode `auto`).
- Hak akses: buka sesi, bundel, dan pindai hanya Guru (D-46); Admin TU lihat, koreksi, tutup.
- Log audit `student_session_opened`, `student_scan_synced`, `student_attendance_updated`, `student_session_closed`.
- `app/services/sessions.py`, `app/api/sessions.py`.
- Laporan: [tasks/F-12-sesi-kelas-pindai-kartu.md](tasks/F-12-sesi-kelas-pindai-kartu.md)

## 2026-12-10 — F-13 Cetak kartu QR siswa
- API-14 `GET /api/admin/classes/{classroom_id}/qr-cards.pdf` (Admin):
  - PDF A4, 8 kartu ukuran KTP per lembar;
  - siswa aktif urut nama, atau siswa terpilih (`student_id` berulang);
  - 422 `no_students` dengan pesan C200;
  - header `Content-Disposition`, `Cache-Control: no-store`, `X-Card-Count`, dibuka lewat CORS.
- `app/services/qr_cards.py`:
  - kartu bertema biru–pink–putih;
  - logo dari `SCHOOL_LOGO_PATH` (baru di `.env`), atau pengganti "SD BM9";
  - QR vektor segno koreksi galat Q;
  - nama panjang dikecilkan atau dibungkus.
- Log audit `qr_cards_printed` (tanpa kode kartu).
- Dependensi baru: `reportlab`, `segno`. Dependensi dev: `pypdfium2`, `zxing-cpp`, `pillow`.
- Laporan: [tasks/F-13-cetak-kartu-qr-siswa.md](tasks/F-13-cetak-kartu-qr-siswa.md)

## 2026-12-10 — F-14 Laporan rekap
- API-39 `GET /api/reports/classes` (Guru: kelas wali saja).
- API-40/41 rekap guru per rentang tanggal:
  - hari efektif dari data, alpa, % kehadiran, rata-rata jam masuk, detail harian per guru;
  - unduhan xlsx ("Rekap Guru" + "Harian") dan pdf.
- API-42/43 rekap siswa per bulan per kelas:
  - matriks status per tanggal sesi, jumlah per status, %, jumlah per hari;
  - unduhan xlsx ("Rekap Siswa" + "Per Hari") dan pdf.
- Rentang terbalik → pesan C200. Tanpa data → "Data presensi tidak ditemukan" (unduhan 404, tanpa berkas). Guru kelas lain → 403.
- Log audit `report_downloaded`. Excel aman dari formula injection.
- `app/services/reports.py`, `app/services/report_files.py`, `app/api/reports.py`.
- `app/services/brand.py`: warna tema dipakai bersama kartu QR (F-13).
- Dependensi baru: `openpyxl` (MIT).
- Laporan: [tasks/F-14-laporan-rekap.md](tasks/F-14-laporan-rekap.md)

## 2026-12-11 — F-15 Dashboard Admin/Kepala Sekolah
- API-44 `GET /api/dashboard/summary?date=` (Admin TU, Kepala Sekolah):
  - guru hadir/terlambat/alpa/**belum absen** (selama jam absen hari ini masih buka) + daftar guru yang belum absen;
  - siswa per status dan per kelas (sesi terbuka → "belum"), jumlah sesi buka/tutup/belum dibuka;
  - tren % kehadiran harian guru dan siswa bulan itu (aturan sama dengan kartu ringkasan).
- Tanggal tanpa kegiatan → "Data presensi tidak ditemukan", tanpa alpa (D-48/D-49). Tanggal setelah hari ini ditolak.
- `app/services/dashboard.py`, `app/api/dashboard.py`.
- Laporan: [tasks/F-15-dashboard.md](tasks/F-15-dashboard.md)

## 2026-12-11 — F-16 Peringkat datang paling awal
- API-45 `GET /api/reports/early-arrivals` (type guru/siswa, periode minggu/bulan/semester, bulan, kelas, limit):
  - datang awal = jam datang ≤ batas terlambat; jam guru = `captured_at` atau `check_in_at`; jam siswa = `scanned_at` pindai QR;
  - peringkat: hari datang awal terbanyak → rata-rata jam paling pagi → peringkat sama; % datang awal dari hari hadir;
  - Guru: siswa kelas walinya; peringkat guru hanya posisinya sendiri (`me`).
- API-46 `.../export?format=xlsx|pdf`: sheet "Paling Awal" / PDF dengan penanda pink peringkat 1–3, log audit `report_downloaded`.
- Migrasi `0002`: indeks `teacher_attendances(date, check_in_at)` dan `student_attendances(session_id, scanned_at)`.
- 100.000 data: API-45 ≤ 0,46 detik; unduh xlsx 0,83 / pdf 0,99 detik.
- `app/services/early_arrivals.py`, `app/api/early_arrivals.py`, `app/services/report_files.py` (`early_xlsx`, `early_pdf`).
- Laporan: [tasks/F-16-peringkat-paling-awal.md](tasks/F-16-peringkat-paling-awal.md)

## 2026-12-11 — F-17 Pengamanan
- HTTPS wajib (SB9-NF-08):
  - `HttpsOnly` menolak HTTP biasa di produksi (403 `https_required`), kecuali `/api/health`;
  - `TrustedHostMiddleware` dengan `ALLOWED_HOSTS`;
  - server produksi menolak mulai bila `REQUIRE_HTTPS=false`, host `*`, atau CORS `http://`.
- Header keamanan di setiap jawaban, termasuk error: CSP API `default-src 'none'`, nosniff, `X-Frame-Options: DENY`, `no-referrer`, CORP, Permissions-Policy, `Cache-Control: no-store` bawaan, HSTS saat HTTPS (`HSTS_MAX_AGE`).
- Error seragam berbahasa Indonesia: 422 `invalid_field` (+`field`) / `invalid_json`, 404 `not_found`, 405 `method_not_allowed`, 500 `server_error` tanpa jejak program. 422 tidak lagi berupa daftar FastAPI.
- Batas panjang semua isian teks, token, foto, daftar, dan query (`app/api/schemas.py`: `Text`, `Token`, `Photo`).
- `/api/docs` dan `/api/openapi.json` mati di produksi; `create_app(settings)` menerima pengaturan untuk tes.
- Contoh Nginx `backend/deploy/nginx/sb9.conf.example`: 301 ke HTTPS, TLS 1.3, header + CSP frontend, `X-Forwarded-Proto`.
- Tes: cek ulang hak akses di semua rute asli dan uji isian acak di semua endpoint (`tests/test_security.py`).
- Laporan: [tasks/F-17-pengamanan.md](tasks/F-17-pengamanan.md)

## 2026-12-11 — F-18 Uji kinerja dan kapasitas
- Alat uji di `backend/perf/` (bukan bagian aplikasi; Locust di `pip install -e ".[perf]"`):
  - `seed.py`: satu tahun ajaran rekaan, 137.000 data presensi, akun uji beban, `--reset-today`, menolak database yang bukan `_test`/`_perf`;
  - `locustfile.py`: skenario "pagi sibuk", 45 guru absen + pindai kartu, 5 pimpinan;
  - `report.py`: SB9-NF-04 beban ringan vs 50 pengguna;
  - `bench_queries.py`: SB9-NF-11, data 20 hari vs 200 hari;
  - `endpoints.py`: satu daftar endpoint, dicek terhadap rute asli.
- **Perbaikan deadlock API-27** (`issue_nonce`): nonce lama dihapus per id, bukan `DELETE … WHERE teacher_id AND date <` yang memasang gap lock. Sebelumnya galat 500 MariaDB 1213 saat banyak guru meminta nonce bersamaan.
- Thread ONNX 2 per inferensi (paket ML, `SB9_ML_THREADS`): absen masuk di bawah 50 pengguna tidak melambat.
- Tes: `tests/test_perf_tools.py` (19), `tests/test_concurrency.py` (1).
- Laporan dan hasil: [tasks/F-18-uji-kinerja-dan-kapasitas.md](tasks/F-18-uji-kinerja-dan-kapasitas.md)

## 2026-12-11 — F-19 Uji browser dan aksesibilitas (bagian backend: contoh Nginx)
- `deploy/nginx/sb9.conf.example`, bagian frontend: `frame-ancestors 'self'` dan `X-Frame-Options: SAMEORIGIN` (sebelumnya `'none'`/`DENY`). Safari memblokir iframe `blob:` pratinjau PDF kartu QR (S07) bila `'none'` (D-53). Header API tidak berubah.
- Tidak ada perubahan kode, database, atau API.
- Laporan: [../frontend/tasks/F-19-uji-browser-dan-aksesibilitas.md](../frontend/tasks/F-19-uji-browser-dan-aksesibilitas.md)

## 2026-12-11 — F-20 Deploy, cadangan, dan pindah server
- `app/db/grants.py`: GRANT per tabel untuk user aplikasi, `audit_logs` hanya `SELECT, INSERT` (SB9-NF-07 di tingkat database); CLI `python -m app.db.grants`.
- `deploy/install.sh`: pemasang VPS Ubuntu 22.04 yang aman diulang (paket + Python 3.11 deadsnakes, MariaDB UTC/localhost, user `sb9_app`/`sb9_migrate`, rahasia `/etc/sb9` yang tidak pernah ditimpa, venv + model, systemd, migrasi + seed atau pulih, Nginx + Let's Encrypt, ufw, `verify.sh`). Opsi `--kit --restore` untuk pindah server, `--self-signed --no-firewall` untuk gladi.
- `deploy/backup.sh`: cadangan harian `mysqldump | gzip | gpg AES-256`, `.sha256`, `.counts`, rotasi 14 hari, salinan rclone, `--kit` (kit pemulihan berisi kunci).
- `deploy/restore.sh`: cek checksum + dekripsi dulu, cadangkan data sekarang, lalu timpa, migrasi, hak per tabel, tunggu sehat.
- `deploy/verify.sh`: cek layanan, alembic head, hash model, HTTPS/HSTS/CSP/301/TLS 1.3, `audit_logs` ditolak diubah, umur cadangan.
- `deploy/release.sh`: paket rilis `dist-release/sb9-<tanggal>-<commit>.tar.gz`.
- `deploy/systemd/`: `sb9-api` (1 worker, restart otomatis, hardening), `sb9-backup.timer` (01.30 WIB), `sb9-health.timer` (2 menit).
- `deploy/nginx/sb9.conf.example`: `listen 443 ssl http2;` agar jalan di Nginx 1.18 Ubuntu 22.04.
- Gladi cadangan → pulih 137.000 data: cadangan 1,5 MB/3 detik, pulih 16 detik, jumlah data sama. Gladi Ubuntu/VPS menunggu hosting (D-09).
- Tes: `tests/test_deploy.py` (31).
- Laporan: [tasks/F-20-deploy-cadangan-pindah-server.md](tasks/F-20-deploy-cadangan-pindah-server.md)

## 2026-12-11 — Logo resmi di kartu QR (F-13, F-20, D-13)
- `deploy/install.sh`: `SCHOOL_LOGO_PATH` diisi `/opt/sb9/current/frontend/dist/icon-512.png` (logo resmi dari paket rilis) bila belum diatur.
- `tests/test_deploy.py`: tes baru untuk baris itu. `tests/test_qr_cards.py`: kasus "tanpa logo" kini menetapkan `school_logo_path=None` sendiri, tidak bergantung pada `backend/.env` pengembang.

## 2026-12-11 — F-22 Akun Kepala Sekolah dan kenaikan kelas
- API-05/06 menerima peran `guru` atau `kepsek` (bawaan `guru`), tampil di API-04; Kepala Sekolah boleh API-23, 25–31 (profil, wajah sendiri, absen online/offline, riwayat). API-24 dan API-32..38 tetap Guru (D-56).
- API-47 `POST /api/admin/classes/{classroom_id}/promote`: siswa terpilih naik ke kelas tujuan atau lulus (nonaktif, tanpa kelas); kelas tujuan berisi perlu `confirm_nonempty`; log audit `students_promoted`.
- `app/api/classes.py`, `app/api/teachers.py`, `app/core/permissions.py`, `app/services/audit.py`.
- Tes: `tests/test_promotion.py` (6), `tests/test_teachers.py` (peran kepsek).
- Laporan: [tasks/F-22-kenaikan-kelas.md](tasks/F-22-kenaikan-kelas.md)

## 2026-12-11 — F-23 Penutupan otomatis sesi absensi siswa
- API-20/21: `session_auto_close_enabled` (bawaan aktif) dan `session_auto_close_time` (bawaan `17:00` waktu sekolah); migrasi `0003`.
- Penjadwal di proses API memeriksa tiap `AUTO_CLOSE_INTERVAL_SECONDS` (bawaan 60 detik): sesi hari ini ditutup setelah jam itu, sesi tanggal sebelumnya yang masih terbuka langsung ditutup; hasil sama dengan API-38, log audit tanpa pelaku (`auto_closed: true`).
- `app/services/auto_close_job.py`, `app/services/sessions.py`, `app/main.py`, `app/api/settings.py`, `app/db/models.py`, `app/core/config.py`.
- Tes: `tests/test_auto_close.py` (9).
- Laporan: [tasks/F-23-tutup-sesi-otomatis.md](tasks/F-23-tutup-sesi-otomatis.md)

## 2026-12-13 — Perbaikan profil Kepala Sekolah di API-01/API-02 (F-03, F-09)
- `app/api/auth.py: _profile_of` tidak lagi membatasi peran: akun dengan `teacher_profiles` (guru dan Kepala Sekolah) mendapat `nip`, `face_enrolled`, `face_enrolled_at`; Admin TU tetap `null`.
- Sebelumnya halaman Rekam Wajah dan Akun Saya milik Kepala Sekolah selalu menganggap wajah belum direkam dan menyembunyikan NIP.
- Tes: `tests/test_auth.py` (+2: `/auth/me` dan login kepsek); verifikasi 2026-12-13: 156 lulus pada kelompok tes auth/permissions/promotion/auto-close/settings/sessions.
- Dokumentasi: API-02, matriks peran, `security.md`, D-56.


## 2026-12-14 — Batas login per IP dan `login_blocked` berjenjang (F-03, D-57)
- `app/core/rate_limit.py`: `LoginAttemptLimiter.register_block()` mengembalikan urutan penolakan selama kunci berlaku (0 bila kunci sudah habis); `_Entry.blocked` direset setiap kunci baru.
- `app/api/auth.py`: pembatas kedua per alamat IP saja (100 gagal / 5 menit, semua username) di samping kunci per (IP, username) yang sudah ada; `login_blocked` kini hanya ditulis pada penolakan ke-1, 10, 100, 1.000, … dengan `scope` (`account`/`ip`) dan `attempts`. Login berhasil mengosongkan kedua hitungan.
- `app/core/config.py`, `app/main.py`, `app/api/deps.py`: `LOGIN_IP_MAX_ATTEMPTS` (bawaan 100), `LOGIN_IP_LOCKOUT_MINUTES` (bawaan 5), `get_login_ip_limiter`, `app.state.login_ip_limiter`.
- Alasan: API-01 tanpa login dan tidak memverifikasi sandi pada jalur terkunci, sehingga mengganti-ganti username atau menekan Masuk berulang bisa menulis `audit_logs` tanpa batas (D-57).
- Tes: `tests/test_rate_limit.py` (+2), `tests/test_auth.py` (+3, termasuk fixture `client_ip_limit`).
- Dokumentasi: `security.md`, `api.md`, `deployment.md`, `.env.example`, D-57.

## 2026-12-14 — Peran Karyawan dan NIP menjadi NBM (F-03, F-05, D-58)
- `app/core/permissions.py`: peran keempat `karyawan`. API-23, 25–31 (profil, wajah, absen online/offline) dan API-45/46 boleh; API-24, 32–38 (pindai kartu, sesi kelas) dan API-39/42/43 (rekap kelas) ditolak 403. `OWN_DATA_ROLES = {guru, karyawan}` dipakai `reports.py` dan `early_arrivals.py` agar karyawan hanya melihat posisinya sendiri di peringkat guru.
- Migrasi `0004_peran_karyawan.py`: CHECK `ck_users_role` ditambah `karyawan`.
- API-05/06: `role` boleh `karyawan`; guru yang masih wali kelas tidak bisa diubah menjadi karyawan (409 `teacher_is_homeroom`). API-11/12: karyawan ditolak sebagai wali kelas (422 "Gagal: Wali kelas harus guru, bukan karyawan").
- Semua teks yang dilihat pengguna memakai **NBM**, termasuk pesan galat API-01/05/06, judul kolom Excel/PDF rekap guru (API-41) dan peringkat (API-46). Kolom `teacher_profiles.nip` dan kunci JSON `nip` tetap (C300).
- Tes: `test_permissions` (peran ke-4), `test_constraints` (+1), `test_teachers` (+4, pesan NBM), `test_classes` (+1), `test_early_arrivals` (+1), `test_auth` (+1), judul kolom NBM di `test_reports`/`test_early_arrivals`.
- Laporan: [tasks/F-03-peran-karyawan-dan-nbm.md](tasks/F-03-peran-karyawan-dan-nbm.md)

## 2026-12-14 — Rekap karyawan terpisah dari rekap guru (F-14, D-59)
- API-40/41: parameter `group` = `guru` (bawaan; guru + Kepala Sekolah) atau `karyawan`. Nilai lain 422 `invalid_field`; `teacher_id` di luar kelompok itu 404 `teacher_not_found`.
- `app/services/reports.py`: `REPORT_GROUPS`, `teacher_report(..., group)`; `TeacherReport.group`/`label`.
- `app/services/report_files.py`: judul dan sheet mengikuti kelompok ("REKAP KEHADIRAN KARYAWAN", "Rekap Karyawan"); nama berkas `rekap-karyawan-…`; audit `report_downloaded` mencatat `group`.
- Tes: `tests/test_reports.py` +5 (rekap guru tanpa karyawan, rekap karyawan, detail per kelompok, validasi `group` di API-40/41, unduh Excel/PDF karyawan). Saat pertama dijalankan 5 gagal; kini seluruh suite 760 lulus, cakupan 98,50%.

## 2026-12-14 — Dashboard dan peringkat karyawan terpisah dari guru (F-15, F-16, D-60)
- API-44: `teachers` hanya guru dan Kepala Sekolah; blok baru `employees` (bentuk sama); `trend.days[].employees_percent`.
- API-45/46: `type=employee` (karyawan). `type=teacher` tidak lagi memuat karyawan. Guru hanya membuka `teacher`, karyawan hanya `employee` (lainnya 403 `other_group`). Guru dan karyawan tetap tidak bisa mengunduh peringkat staf. Berkas `paling-awal-karyawan-…`, judul "… — KARYAWAN".
- `app/services/dashboard.py`, `app/api/dashboard.py`, `app/services/early_arrivals.py`, `app/api/early_arrivals.py`, `app/services/report_files.py`.
- Tes: `test_dashboard.py` +4 (dan tren lama memeriksa `employees_percent`), `test_early_arrivals.py` +4 (tes karyawan lama diganti) + 1 kasus validasi. Saat pertama dijalankan 9 gagal; kini seluruh suite 768 lulus, cakupan 98,51%.
- Laporan: [tasks/F-03-peran-karyawan-dan-nbm.md](tasks/F-03-peran-karyawan-dan-nbm.md)
