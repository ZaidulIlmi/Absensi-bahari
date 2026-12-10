# Keamanan Backend

Ringkasan cara backend melindungi akun, data, dan hak akses. Acuan: C300 3.6 (Tabel 3.6 dan 3.7), C200 SB9-NF-05..08, SB9-C-01, UU PDP No. 27/2022. Diperbarui setiap fitur yang menyentuh keamanan.

## 1. Kata sandi (F-02, F-03)

- Disimpan hanya sebagai hash **argon2id** (`argon2-cffi`, parameter bawaan RFC 9106 profil memori rendah) di `users.password_hash`. Teks asli tidak pernah disimpan atau dicatat (`app/core/security.py`).
- Hash dengan parameter lama otomatis diperbarui saat login berhasil (`needs_rehash`).
- Syarat kata sandi baru (API-03): 8–128 karakter dan berbeda dari kata sandi lama. Akun Admin TU pertama (seed) minimal 12 karakter.
- Username yang tidak ada tetap menjalankan verifikasi argon2 tiruan, agar waktu respons tidak membedakan "akun tidak ada" dan "sandi salah".

## 2. Autentikasi: token JWT (F-03)

| Hal | Nilai |
|---|---|
| Pustaka | PyJWT |
| Algoritma | HS256 saja (`alg: none` dan algoritma lain ditolak) |
| Rahasia | `JWT_SECRET` di `.env`; di produksi wajib ≥ 32 karakter dan bukan nilai bawaan (aplikasi menolak jalan) |
| Isi token | `sub` (id pengguna), `role`, `iat`, `exp` — tanpa data pribadi lain |
| Masa berlaku | `JWT_EXPIRE_MINUTES`, bawaan 480 menit (8 jam = satu hari sekolah) |
| Pengiriman | Header `Authorization: Bearer …`; bukan cookie, sehingga tidak rawan CSRF |

Pada **setiap** permintaan, server membaca ulang pengguna dari database (`get_current_user` di `app/api/deps.py`):
- pengguna tidak ada → 401 `invalid_token`;
- akun dinonaktifkan → 401 `account_inactive` (langsung berlaku, tanpa menunggu token habis);
- peran diambil dari database, bukan dari token (perubahan peran langsung berlaku).

Keterbatasan (D-28): tidak ada daftar token yang dicabut. Setelah ganti kata sandi, token lama tetap berlaku sampai `exp`. Untuk memutus semua sesi seketika: nonaktifkan akun, atau ganti `JWT_SECRET` (semua pengguna keluar).

## 3. Pembatasan percobaan login (F-03)

- Kunci per **(alamat IP, username)**: 5 kali gagal dalam 15 menit → dikunci 15 menit (`LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCKOUT_MINUTES`). Selama terkunci, kata sandi benar pun ditolak (429 + `Retry-After`).
- Per (IP, username), bukan per username saja, agar orang luar tidak bisa mengunci akun guru dari jaringan lain; bukan per IP saja, karena guru satu sekolah memakai Wi-Fi (IP) yang sama.
- Login berhasil mengosongkan hitungan. Ganti kata sandi punya kunci sendiri per pengguna (5 kali sandi lama salah).
- Disimpan di memori proses (`app/core/rate_limit.py`, maks. 10.000 kunci) → jalankan uvicorn **satu worker** dan di belakang Nginx dengan `--proxy-headers` (D-29, `deployment.md`).

## 4. Hak akses per peran (F-03) — SB9-C-01, Tabel 3.7 C300

- Tiga peran: `admin` (Admin TU), `kepsek` (Kepala Sekolah), `guru`. Siswa tidak punya akun (SB9-C-02).
- Satu peta peran per ID API di `app/core/permissions.py`; setiap rute memakai `Depends(require_api("API-xx"))`. ID yang tidak dikenal gagal saat aplikasi dibuat.
- Tes pengaman (`tests/test_permissions.py`):
  - peta = matriks C300 yang disalin di `tests/c300_spec.py`;
  - setiap peran × setiap ID API-02..44 → 200 atau 403 sesuai matriks;
  - **setiap rute** di `app/api` wajib punya `x-api-id` dan dijaga tepat satu `require_api` dengan ID yang sama (kecuali API-00/01) — endpoint baru tanpa penjaga membuat tes gagal;
  - semua path di OpenAPI berasal dari `API_ROUTERS`.
- Matriks lengkap: [`api.md` → Matriks hak akses](api.md#matriks-hak-akses-api-02api-44). Pembatasan baris (data guru sendiri, kelas wali) dicek di endpoint masing-masing (F-10, F-12, F-14).
- Frontend juga menyembunyikan menu dan menampilkan "Akses ditolak", tetapi itu hanya kenyamanan; keputusan akhir di server.

## 5. Log audit (F-03 menulis, F-04 menampilkan) — SB9-NF-07

- Hanya fungsi tambah (`app/services/audit.py: record_audit`); tidak ada fungsi/endpoint ubah atau hapus.
- **Tidak bisa diubah/dihapus lewat aplikasi (F-04, D-32):**
  - event ORM `before_update`/`before_delete` pada `AuditLog` dan `do_orm_execute` (untuk `update()`/`delete()` massal) menimbulkan `AuditLogImmutableError`;
  - satu-satunya endpoint log adalah API-22 (GET); metode lain → 405. Tes `test_tidak_ada_endpoint_ubah_atau_hapus_log` gagal bila ada rute non-GET berpath "audit";
  - user di database tidak bisa dihapus selama punya log (FK RESTRICT);
  - lapisan tambahan di server produksi: user database aplikasi hanya `SELECT, INSERT` pada `audit_logs` (`deployment.md`).
- **Pembaca:** Admin TU dan Kepala Sekolah (API-22). Membaca log tidak menambah baris log.
- Setiap `action` wajib didaftarkan di `ACTION_LABELS` beserta label bahasa Indonesia; `record_audit` menolak aksi yang belum terdaftar.
- Dicatat sejak F-03:

  | `action` | Pelaku | Detail |
  |---|---|---|
  | `login_success` | pengguna | IP, user agent |
  | `login_failed` | pengguna bila akunnya ada, selain itu kosong | username yang dicoba, `reason` (`unknown_user` / `wrong_password` / `inactive`), IP, user agent |
  | `login_blocked` | — | username, IP, user agent |
  | `password_changed` | pengguna | IP, user agent |
  | `password_change_failed` | pengguna | IP, user agent |
  | `teacher_created` (F-05) | Admin TU | `teacher_id`, `user_id`, username, NIP, nama, IP, user agent |
  | `teacher_updated` (F-05) | Admin TU | `teacher_id`, username, `changes` = `{kolom: [lama, baru]}`; kata sandi hanya `"diatur ulang"`, IP, user agent |
  | `teacher_deleted` (F-05) | Admin TU | `teacher_id`, `user_id`, username, NIP, nama, IP, user agent |
  | `classroom_created` / `classroom_deleted` (F-06) | Admin TU | `classroom_id`, nama, tingkat, `homeroom_teacher_id`, IP, user agent |
  | `classroom_updated` (F-06) | Admin TU | `classroom_id`, nama, `changes` = `{kolom: [lama, baru]}`, IP, user agent |
  | `student_created` / `student_deleted` (F-06) | Admin TU | `student_id`, NIS, nama, nama kelas, IP, user agent (**tanpa kode kartu**) |
  | `student_updated` (F-06) | Admin TU | `student_id`, NIS, `changes`; kartu baru hanya ditulis `"qr_token": "dibuat ulang"`, IP, user agent |
  | `students_imported` (F-06) | Admin TU | nama berkas, jumlah baris, berhasil, gagal, IP, user agent |
  | `settings_updated` (F-07) | Admin TU | `changes` = `{kolom: [lama, baru]}` (radius, ambang wajah/liveness, koordinat, jam, dll.), IP, user agent |

- Kata sandi (benar maupun salah) tidak pernah masuk log.

## 6. Akun guru dikelola Admin TU (F-05) — SB9-F-09

- Hanya Admin TU yang menambah/mengubah/menghapus guru (API-05..07); Kepala Sekolah hanya membaca (API-04).
- Kata sandi awal dan atur ulang kata sandi disimpan sebagai hash argon2id (8–128 karakter); tidak pernah dikirim balik atau dicatat.
- Username tidak boleh sama dengan NIP guru lain dan sebaliknya, agar login "username atau NIP" tidak bisa mengarah ke akun orang lain (D-30). Username tidak bisa diubah.
- Menonaktifkan guru langsung memutus aksesnya: login ditolak (403) dan token yang masih berlaku ditolak di permintaan berikutnya (401 `account_inactive`), karena status dibaca ulang dari database (D-28).
- Guru yang sudah punya riwayat (absen, sesi, pindaian, log audit) tidak bisa dihapus, hanya dinonaktifkan, agar laporan dan log audit tetap utuh (D-34).

## 7. Data siswa dan kode kartu (F-06) — SB9-F-04, SB9-F-06

- Hanya Admin TU yang menambah/mengubah/menghapus/mengimpor kelas dan siswa (API-11..13, 16..19); Kepala Sekolah hanya membaca (API-10, 15).
- **Kode kartu (`students.qr_token`)** dibuat server dari `secrets.token_urlsafe(24)` (192 bit acak), tidak diturunkan dari NIS atau nama, sehingga kartu tidak bisa ditebak atau dibuat dari data siswa. Kode dicek unik terhadap database (`app/services/qr_tokens.py`).
- Kode kartu **tidak pernah dikirim** di respons API-15..19 dan tidak ditulis di log audit; kode hanya keluar sebagai isi QR di PDF kartu (API-14, F-13). Isian `qr_token` dari klien ditolak (422).
- Kartu hilang atau rusak: API-17 `reset_qr_token: true` membuat kode baru; kartu lama langsung tidak berlaku saat dipindai (F-12).
- Impor CSV (API-19) dibatasi 1 MB dan 2000 baris, dibaca dengan modul `csv` Python (tanpa evaluasi rumus atau makro), dan tidak pernah disimpan ke disk.
- Siswa yang punya riwayat absensi dan kelas yang punya siswa/sesi tidak bisa dihapus, agar laporan tetap utuh (D-36).

## 8. Pengaturan sekolah dan batas C200 (F-07) — SB9-F-01, SB9-F-02, SB9-F-07

- Hanya Admin TU yang mengubah pengaturan (API-21); Kepala Sekolah hanya membaca (API-20). Guru tidak membuka API-20/21; nilai yang guru butuhkan untuk absen dikirim lewat API-23/API-31 (F-10, F-11).
- Batas keamanan presensi **dicek di server**, bukan hanya di formulir: radius ≤ 100 m, ambang kemiripan wajah ≥ 0,60, ambang liveness ≥ 0,50 (`app/core/settings_limits.py`). Admin bisa memperketat (radius lebih kecil, ambang lebih tinggi), tetapi tidak bisa melonggarkan di bawah C200.
- Setiap perubahan tercatat dengan nilai lama dan baru, sehingga pelonggaran/pengetatan bisa ditelusuri (SB9-NF-07).

## 9. Jalur data (SB9-NF-08)

Wajib HTTPS/TLS 1.3 di produksi: diatur di Nginx + sertifikat (F-17, F-20). Token Bearer tanpa HTTPS bisa disadap, jadi server produksi tidak boleh dibuka lewat HTTP biasa.

## 10. Rahasia

Semua rahasia di `backend/.env` (tidak di-commit): `DATABASE_URL`, `JWT_SECRET`, `SEED_ADMIN_PASSWORD`. Contoh tanpa nilai asli di `backend/.env.example`.

## Belum dikerjakan

- Enkripsi embedding wajah AES-256 (F-08, F-09; SB9-NF-05).
- Header keamanan, CSP, HTTPS wajib, cek ulang semua endpoint (F-17).
