# F-23 — Penutupan otomatis sesi absensi siswa (Backend)

- Tanggal: 2026-12-11 (laporan disusun 2026-12-13)
- Status: Selesai — catatan: dokumentasi ini terlambat, baru dibuat setelah kode di-commit (`c1b2c3e`)
- Kode spesifikasi: SB9-F-03, SB9-F-05, SB9-NF-07, SB9-D-08
- Referensi C300: 3.2 `school_settings`, `student_sessions`; API-20/21, API-38; layar S06 Pengaturan. Tidak ada di C300 sebagai fitur tersendiri (tambahan, D-56)

## Tes yang ditulis lebih dulu

Laporan ini disusun setelah fitur selesai. Kode dan tes masuk dalam satu commit (`c1b2c3e`), jadi
urutan "tes gagal dulu" tidak bisa dibuktikan. Tes yang ada di `backend/tests/test_auto_close.py`
(9):

1. nilai bawaan di API-20: aktif, `17:00`;
2. Admin TU mengubah jam dan mematikan → tersimpan dan tercatat di log audit;
3. kolom tidak dikirim saat PUT → tidak berubah;
4. jam tidak valid ditolak 422 dengan pesan format;
5. sesi hari ini sebelum jam tutup → tetap terbuka;
6. sesi hari ini setelah jam tutup → ditutup, siswa tanpa catatan menjadi `alpa`;
7. sesi tanggal sebelumnya yang masih terbuka → langsung ditutup;
8. penutupan otomatis dimatikan → tidak ada sesi yang ditutup;
9. sesi yang sudah ditutup atau `school_settings` belum ada → aman, tidak melempar error.

## Yang dibangun

- Dua kolom baru `school_settings`: `session_auto_close_enabled` (bawaan aktif) dan
  `session_auto_close_time` (bawaan `17:00` waktu sekolah), migrasi `0003`.
- Penjadwal di proses API (`app/services/auto_close_job.py`) memeriksa tiap
  `AUTO_CLOSE_INTERVAL_SECONDS` (bawaan 60 detik, `AUTO_CLOSE_JOB=false` mematikan). Sesi hari ini
  ditutup setelah jam tutup; sesi tanggal sebelumnya yang masih terbuka langsung ditutup.
- Penutupan memakai jalur yang sama dengan API-38 (`_close`): siswa aktif tanpa catatan diberi
  `unscanned_default_status` (bawaan `alpa`), metode `auto`, satu transaksi per sesi. Log audit
  `student_session_closed` dengan `actor_user_id = null`, `auto_closed: true`, dan `reason`.
- API-20/21 mengirim dan mengubah kedua kolom; validasi jam `HH:MM` memakai pesan yang sama dengan
  jam absen.

## File yang dibuat / diubah

- `backend/migrations/versions/0003_tutup_sesi_otomatis.py` (baru).
- `backend/app/services/auto_close_job.py` (baru), `backend/app/services/sessions.py`
  (`auto_close_due_sessions`), `backend/app/main.py` (lifespan penjadwal), `backend/app/api/deps.py`
  (session factory untuk penjadwal).
- `backend/app/api/settings.py`, `backend/app/db/models.py`, `backend/app/core/config.py`.
- `backend/tests/test_auto_close.py` (baru), `tests/conftest.py`, `tests/c300_spec.py`.

## Perubahan database / API / model

- Migrasi `0003`: dua kolom `school_settings` (lihat `docs/backend/database.md`).
- API-20/21: dua kolom baru; kolom boleh tidak dikirim saat PUT (tidak diubah).
- Tidak ada endpoint baru.

## Cara menjalankan dan mencoba

```bash
cd backend
python -m pytest tests/test_auto_close.py -q
# coba manual: jalankan server, buka sesi kelas, set jam tutup yang sudah lewat di Pengaturan,
# tunggu ≤ 60 detik, lalu lihat sesi tertutup di API-32 dan log audit.
```

## Hasil pengujian

- Verifikasi ulang 2026-12-13 (MySQL/MariaDB, Python 3.11): `test_auto_close.py` **9 lulus**;
  gabungan dengan `test_promotion.py`, `test_settings.py`, `test_sessions.py`, `test_auth.py`,
  `test_permissions.py` → **156 lulus, 0 gagal**.
- Angka dari commit aslinya: 729 lulus, cakupan 99% (tidak dihitung ulang di laporan ini).
- Target C200: tidak ada target khusus; penjadwal berjalan di luar permintaan pengguna dan memakai
  satu query + satu transaksi per sesi yang ditutup.

## Keputusan dan penyimpangan

- D-56: penutupan otomatis aktif secara bawaan (`17:00`), dapat dimatikan Admin TU. Penjadwal
  berjalan **di proses API dengan satu worker** (D-29, `deploy/systemd/sb9-api.service`); beberapa
  worker akan menjalankan penjadwal ganda, jadi jumlah worker tetap 1.
- Alasan: sesi yang lupa ditutup membuat status siswa tidak final dan laporan/dashboard menghitung
  "belum" terus; penutupan otomatis menyamakan hasil dengan API-38.

## Masalah yang diketahui / pekerjaan lanjutan

- Bila penutupan otomatis dan pindaian/penutupan manual terjadi benar-benar bersamaan, penyisipan
  baris `auto` dapat bertabrakan dengan UNIQUE dan permintaan manual gagal 500. Belum ditangani
  (catatan: jalur pindai sudah menangani tabrakan; jalur tutup belum).
- Dokumentasi fitur ini baru dilengkapi 2026-12-13; `docs/frontend` untuk kotak centang di halaman
  Pengaturan belum diperiksa dalam pekerjaan ini.
