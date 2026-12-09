# API Backend

Semua endpoint ada di bawah `/api`. Format JSON. Dokumentasi interaktif (OpenAPI) tersedia di `/api/docs` saat server berjalan.

## Aturan umum (mulai F-03)

- **Autentikasi:** header `Authorization: Bearer <access_token>` dari API-01. Wajib untuk semua endpoint **kecuali** API-00 (`/api/health`) dan API-01 (`/api/auth/login`) (C300 3.5).
- **Hak akses:** setiap endpoint dijaga `require_api("API-xx")` (`backend/app/api/deps.py`) dengan peta peran tunggal di `backend/app/core/permissions.py` (lihat [Matriks hak akses](#matriks-hak-akses-api-02api-44)). Peran dan status aktif dibaca ulang dari database di setiap permintaan.
- **Bentuk error:** semua error buatan aplikasi berbentuk

  ```json
  { "detail": { "code": "invalid_credentials", "message": "Gagal: Username/NIP atau kata sandi salah" } }
  ```

  `message` berbahasa Indonesia dan boleh ditampilkan apa adanya (SDBM-UI-03). Mulai F-05, error yang menyangkut satu kolom formulir membawa `"field": "<nama kolom>"` agar frontend menandai kolom itu (C200 UC-06). Satu pengecualian: isian yang salah bentuk (field hilang, tipe salah) dijawab `422` bawaan FastAPI dengan `detail` berupa daftar; frontend menampilkannya sebagai "Gagal: Data yang diisi belum lengkap atau belum benar".

| Status | `code` | Arti |
|---|---|---|
| 401 | `not_authenticated` | Tanpa token / bukan `Bearer` |
| 401 | `token_expired` | Token habis masa berlakunya ("Gagal: Sesi berakhir, silakan masuk lagi") |
| 401 | `invalid_token` | Token rusak, palsu, atau penggunanya sudah tidak ada |
| 401 | `account_inactive` | Akun dinonaktifkan setelah token dibuat |
| 403 | `forbidden` | Peran tidak berhak ("Gagal: Anda tidak memiliki akses ke fitur ini") |
| 409 | `duplicate` | Data unik sudah dipakai (mulai F-05); membawa `field` |
| 422 | (daftar FastAPI) | Isian tidak valid |
| 429 | `too_many_attempts` | Terlalu banyak percobaan; header `Retry-After` (detik) |

Semua respons 401 membawa header `WWW-Authenticate: Bearer`.

## Daftar endpoint

| ID | Method | Path | Peran | Fitur | Kode spesifikasi |
|---|---|---|---|---|---|
| API-00 | GET | `/api/health` | Publik | F-00 | SB9-NF-09, SB9-NF-16 |
| API-01 | POST | `/api/auth/login` | Publik | F-03 | SB9-F-08 |
| API-02 | GET | `/api/auth/me` | Admin, Kepsek, Guru | F-03 | SB9-F-08 |
| API-03 | POST | `/api/auth/change-password` | Admin, Kepsek, Guru | F-03 | SB9-F-08, SB9-NF-08 |
| API-04 | GET | `/api/admin/teachers` | Admin, Kepsek | F-05 | SB9-F-09 |
| API-05 | POST | `/api/admin/teachers` | Admin | F-05 | SB9-F-06, SB9-F-09 |
| API-06 | PATCH | `/api/admin/teachers/{teacher_id}` | Admin | F-05 | SB9-F-06, SB9-F-09 |
| API-07 | DELETE | `/api/admin/teachers/{teacher_id}` | Admin | F-05 | SB9-F-06, SB9-F-09 |
| API-22 | GET | `/api/admin/audit-logs` | Admin, Kepsek | F-04 | SB9-NF-07 |

API-08..21 dan API-23..44 (C300 Tabel 3.5) ditambahkan saat fiturnya dibangun; perannya sudah ditetapkan di matriks di bawah.

---

## API-00 — Cek kesehatan server

- **Method / path:** `GET /api/health`
- **Peran:** publik (tanpa token), dipakai monitor uptime dan pengecekan setelah pindah server.
- **Request:** tidak ada.
- **Response 200:**
  ```json
  { "status": "ok", "service": "sb9-backend", "version": "0.1.0" }
  ```
- **Kode error:** tidak ada khusus. Jika server mati, tidak ada respons (monitor menganggap gagal).
- **Catatan:** tidak menyentuh database agar selalu cepat. Bukan bagian dari daftar API C300 (lihat `docs/decisions.md` D-08).
- **Kode spesifikasi:** SB9-NF-09, SB9-NF-16.
- **Tes:** `backend/tests/test_health.py`.

---

## API-01 — Login

- **Method / path:** `POST /api/auth/login`
- **Peran:** publik.
- **Request:**
  ```json
  { "username": "198701012010011001", "password": "SandiBenar#2026" }
  ```
  `username` boleh berisi **username atau NIP guru** (SB9-F-08); spasi di awal/akhir dibuang; tidak peka huruf besar/kecil. Panjang: username 1–80, password 1–128.
- **Response 200:**
  ```json
  {
    "access_token": "eyJhbGciOiJIUzI1NiIs...",
    "token_type": "bearer",
    "expires_in": 28800,
    "user": { "id": 2, "username": "pak.budi", "full_name": "Budi Santoso", "role": "guru", "nip": "198701012010011001" }
  }
  ```
  `expires_in` dalam detik (`JWT_EXPIRE_MINUTES` × 60, bawaan 8 jam). `nip` hanya terisi untuk guru.
- **Kode error:**

  | Status | `code` | `message` | Kapan |
  |---|---|---|---|
  | 401 | `invalid_credentials` | Gagal: Username/NIP atau kata sandi salah | Username/NIP tidak ada **atau** kata sandi salah (pesan sama, tidak membocorkan akun mana yang ada) |
  | 403 | `account_inactive` | Gagal: Akun Anda tidak aktif, silakan hubungi Admin Tata Usaha | Kata sandi **benar** tetapi akun nonaktif (C200 UC-01 4c–4d). Bila sandi salah tetap 401 |
  | 422 | — | — | Field kosong/hilang |
  | 429 | `too_many_attempts` | Gagal: Terlalu banyak percobaan. Coba lagi dalam 15 menit | 5 kali gagal dalam 15 menit dari IP yang sama untuk username yang sama; kata sandi benar pun ditolak sampai kunci habis |

- **Log audit:** `login_success` (pelaku = pengguna), `login_failed` (`reason`: `unknown_user` / `wrong_password` / `inactive`), `login_blocked`. Detail berisi username yang dicoba, IP, dan user agent; **kata sandi tidak pernah dicatat**.
- **Waktu proses:** rata-rata 0,096 detik, maks. 0,122 detik (20 kali, tes otomatis); target ≤ 2 detik.
- **Kode spesifikasi:** SB9-F-08, SB9-C-01, SB9-NF-07 (audit).
- **Tes:** `backend/tests/test_auth.py` (bagian API-01), `test_rate_limit.py`, `test_jwt.py`.

## API-02 — Profil pengguna yang login

- **Method / path:** `GET /api/auth/me`
- **Peran:** Admin, Kepsek, Guru.
- **Request:** header `Authorization: Bearer <token>`.
- **Response 200:** objek `user` yang sama dengan API-01.
- **Kode error:** 401 (`not_authenticated`, `token_expired`, `invalid_token`, `account_inactive`).
- **Catatan:** dipakai frontend saat aplikasi dibuka untuk memastikan sesi tersimpan masih berlaku dan peran terbaru.
- **Kode spesifikasi:** SB9-F-08.
- **Tes:** `backend/tests/test_auth.py` (bagian token & API-02).

## API-03 — Ganti kata sandi sendiri

- **Method / path:** `POST /api/auth/change-password`
- **Peran:** Admin, Kepsek, Guru.
- **Request:**
  ```json
  { "current_password": "SandiLama#2026", "new_password": "SandiBaru-2027" }
  ```
- **Response 200:**
  ```json
  { "message": "Berhasil: Kata sandi sudah diganti" }
  ```
- **Kode error:**

  | Status | `code` | `message` |
  |---|---|---|
  | 400 | `wrong_current_password` | Gagal: Kata sandi lama salah |
  | 422 | `invalid_new_password` | Gagal: Kata sandi baru minimal 8 karakter / maksimal 128 karakter / harus berbeda dari kata sandi lama |
  | 429 | `too_many_attempts` | 5 kali sandi lama salah → dikunci 15 menit |
  | 401 | (token) | Belum login |

- **Log audit:** `password_changed`, `password_change_failed`.
- **Catatan:** token lama tetap berlaku sampai habis masa berlakunya (D-28).
- **Kode spesifikasi:** SB9-F-08, SB9-NF-08 (HTTPS diwajibkan di F-17/F-20).
- **Tes:** `backend/tests/test_auth.py` (bagian API-03).

## API-04..07 — Kelola guru (F-05)

Aturan bersama (SB9-F-06, SB9-F-09, C200 UC-06/UC-07):
- Isian diperiksa di server; error per kolom berbentuk `{"detail": {"code", "message", "field"}}`, formulir di frontend tetap terisi.
- **Username** unik untuk semua akun (tidak membedakan huruf besar/kecil, mengikuti kolasi database) dan **tidak boleh sama dengan NIP guru mana pun**; **NIP** unik dan **tidak boleh sama dengan username akun lain**. Alasannya: login memakai "username atau NIP" (API-01, D-30).
- Setiap perubahan dicatat di log audit (SB9-NF-07) tanpa kata sandi: `teacher_created`, `teacher_updated` (isi `changes` = `{kolom: [lama, baru]}`, kata sandi hanya ditulis `"diatur ulang"`), `teacher_deleted`. Detail juga berisi `ip` dan `user_agent`.
- Simpan ≤ 1 detik (SB9-F-06): di database dev, tambah 0,107 s (termasuk hash argon2id), ubah maks. 0,011 s dari 10 kali.

| Kolom | Aturan | Pesan bila salah (`field`) |
|---|---|---|
| `full_name` | wajib, ≤ 120 karakter, spasi di tepi dibuang | "Gagal: Kolom ini wajib diisi" / "Gagal: Nama maksimal 120 karakter" |
| `nip` | wajib, 1–40 karakter `A-Z a-z 0-9 . -` | "Gagal: NIP hanya boleh angka, huruf, titik, atau tanda minus (maks. 40 karakter)" |
| `username` | wajib, 3–80 karakter `A-Z a-z 0-9 . _ -`; tidak bisa diubah setelah dibuat | "Gagal: Username hanya boleh huruf, angka, titik, garis bawah, atau tanda minus (3–80 karakter)" |
| `password` | wajib saat tambah, 8–128 karakter; disimpan sebagai hash argon2id | "Gagal: Kata sandi minimal 8 karakter" / "…maksimal 128 karakter" |

Bentuk guru (`TeacherOut`), dipakai API-04..06:
```json
{
  "id": 3,
  "user_id": 12,
  "username": "pak.budi",
  "full_name": "Budi Santoso, S.Pd.",
  "nip": "198701012010011001",
  "is_active": true,
  "face_enrolled": false,
  "face_enrolled_at": null,
  "homeroom_classes": [ { "id": 7, "name": "4A" } ],
  "created_at": "2026-12-09T01:00:00Z"
}
```
`id` = `teacher_profiles.id` (dipakai sebagai `{teacher_id}` di path dan di tabel lain); `user_id` = `users.id`.

### API-04 — Daftar guru
- **Method / path:** `GET /api/admin/teachers`
- **Peran:** Admin TU, Kepala Sekolah (baca saja, D-27).
- **Query (opsional):** `q` (≤ 80; cari di nama, username, NIP), `is_active` (`true`/`false`).
- **Response 200:** `{"items": [TeacherOut…], "total": 4}`, urut nama. Tanpa halaman di server (jumlah guru sekolah puluhan); frontend menampilkan 25 baris per halaman.
- **Kode error:** 401, 403 (guru).

### API-05 — Tambah guru
- **Method / path:** `POST /api/admin/teachers` — **Peran:** Admin TU.
- **Request:** `{"full_name": "Budi Santoso, S.Pd.", "nip": "198701012010011001", "username": "pak.budi", "password": "SandiAwal-2026"}` (semua wajib; kolom lain ditolak 422).
- **Response 201:** `TeacherOut` (peran akun `guru`, aktif, wajah belum direkam). Guru langsung bisa login dengan username atau NIP.
- **Kode error:**

  | Status | `code` | `field` | Pesan |
  |---|---|---|---|
  | 422 | `invalid_field` | kolom yang salah | lihat tabel aturan di atas |
  | 409 | `duplicate` | `username` | "Gagal: Username sudah dipakai" / "Gagal: Username sudah dipakai sebagai NIP guru lain" |
  | 409 | `duplicate` | `nip` | "Gagal: NIP sudah terdaftar" / "Gagal: NIP sudah dipakai sebagai username akun lain" |
  | 409 | `duplicate` | — | "Gagal: NIP/Username sudah terdaftar atau format data tidak valid" (dua permintaan bersamaan; ditangkap dari constraint UNIQUE database, C200 Fitur 9) |
  | 422 | (daftar FastAPI) | — | kolom hilang atau kolom asing |

### API-06 — Ubah guru
- **Method / path:** `PATCH /api/admin/teachers/{teacher_id}` — **Peran:** Admin TU.
- **Request (semua opsional):** `full_name`, `nip`, `is_active` (bool), `password` (atur ulang kata sandi). `username` **tidak bisa diubah** (422).
- **Response 200:** `TeacherOut` terbaru. Bila tidak ada yang berubah, tidak ada log audit.
- **Menonaktifkan** (`is_active: false`): guru tidak bisa login (403 `account_inactive`) dan token lamanya langsung ditolak (401 `account_inactive`, D-28). Data dan riwayat tetap ada.
- **Kode error:** 404 `teacher_not_found` ("Gagal: Data guru tidak ditemukan"), 409 `duplicate` (`nip`), 422 `invalid_field`.

### API-07 — Hapus guru
- **Method / path:** `DELETE /api/admin/teachers/{teacher_id}` — **Peran:** Admin TU.
- **Response 200:** `{"message": "Berhasil: Data guru dihapus"}`. Akun `users` dan profil dihapus; sampel wajah dan nonce ikut terhapus (FK CASCADE).
- **Ditolak (409) bila** (C300 API-07, D-34):

  | `code` | Kapan | Pesan |
  |---|---|---|
  | `teacher_is_homeroom` | masih wali kelas | "Gagal: Guru masih menjadi wali kelas 4A. Ganti wali kelas dulu, atau nonaktifkan guru" |
  | `teacher_has_history` | punya absen masuk, pernah membuka sesi kelas, pernah memindai kartu siswa, atau akunnya punya log audit (mis. pernah login) | "Gagal: Guru sudah punya riwayat di sistem. Nonaktifkan guru, jangan dihapus" |

- **Kode error lain:** 404 `teacher_not_found`.
- **Kode spesifikasi (API-04..07):** SB9-F-06, SB9-F-09, SB9-NF-07.
- **Tes:** `backend/tests/test_teachers.py` (47 tes).

---

## API-22 — Log audit

- **Method / path:** `GET /api/admin/audit-logs` (hanya GET; POST/PUT/PATCH/DELETE → 405)
- **Peran:** Admin TU, Kepala Sekolah (D-27).
- **Query (semua opsional):**

  | Parameter | Tipe | Keterangan |
  |---|---|---|
  | `limit` | int 1–200, bawaan 50 | Baris per halaman (C300: `?limit=50`, maks. 200). Halaman Log Audit memakai 25 |
  | `offset` | int ≥ 0, bawaan 0 | Lewati N baris (halaman berikutnya) |
  | `action` | string | Jenis aktivitas persis, mis. `login_failed` |
  | `actor_user_id` | int | Hanya aktivitas pengguna ini |
  | `q` | string ≤ 80 | Cari di username, nama lengkap pelaku, dan isi detail (huruf `%`/`_` dianggap biasa) |
  | `date_from`, `date_to` | `YYYY-MM-DD` | Rentang tanggal **inklusif** menurut zona waktu sekolah (`school_settings.timezone`, bawaan `APP_TIMEZONE`) |

- **Response 200:** terbaru dulu (`created_at`, lalu `id` menurun).
  ```json
  {
    "items": [
      {
        "id": 41,
        "created_at": "2026-12-09T00:45:00Z",
        "action": "login_failed",
        "action_label": "Masuk gagal",
        "actor": null,
        "detail": { "username": "pak.budi", "reason": "wrong_password", "ip": "10.0.0.12", "user_agent": "Mozilla/5.0 …" }
      }
    ],
    "total": 137,
    "limit": 25,
    "offset": 0,
    "timezone": "Asia/Jakarta",
    "actions": [ { "action": "login_success", "label": "Masuk berhasil" }, { "action": "login_failed", "label": "Masuk gagal" } ]
  }
  ```
  - `created_at` selalu UTC (akhiran `Z`); tampilkan di zona `timezone`.
  - `actor` = `{id, username, full_name, role}` atau `null` (mis. login gagal dengan username tak terdaftar).
  - `detail` = objek JSON yang disimpan; isi lama yang bukan objek JSON dikirim sebagai `{"teks": "…"}`.
  - `actions` = semua jenis aktivitas terdaftar beserta labelnya (untuk pilihan filter). Aksi lama yang tidak terdaftar tetap tampil dengan `action_label` = `action`.
- **Kode error:** 401 (token), 403 `forbidden` (guru), 422 `invalid_date_range` ("Gagal: Tanggal awal harus sebelum atau sama dengan tanggal akhir"), 422 bawaan untuk `limit`/`offset` di luar batas.
- **Catatan:** membaca log tidak menambah baris log. Uji di database dev: `limit=200&q=admin` dijawab dalam 66 ms.
- **Kode spesifikasi:** SB9-NF-07.
- **Tes:** `backend/tests/test_audit.py`.

---

## Matriks hak akses API-02..API-44

Sumber: kolom "Pengguna" Tabel 3.5 C300, disesuaikan dengan Tabel 3.7 C300 dan C200 SB9-F-05 (D-27). ✔ = boleh, ✘ = 403. Diuji untuk setiap peran × setiap ID di `backend/tests/test_permissions.py`.

| ID | Endpoint (C300) | Admin | Kepsek | Guru | Catatan |
|---|---|---|---|---|---|
| API-02, 03 | auth/me, change-password | ✔ | ✔ | ✔ | |
| API-04 | GET admin/teachers | ✔ | ✔ | ✘ | Kepsek baca saja (Tabel 3.7) |
| API-05..09 | tambah/ubah/hapus guru, wajah guru | ✔ | ✘ | ✘ | |
| API-10 | GET admin/classes | ✔ | ✔ | ✘ | Kepsek baca saja |
| API-11..14 | tambah/ubah/hapus kelas, PDF kartu QR | ✔ | ✘ | ✘ | |
| API-15 | GET admin/students | ✔ | ✔ | ✘ | Kepsek baca saja |
| API-16..19 | tambah/ubah/hapus/impor siswa | ✔ | ✘ | ✘ | |
| API-20 | GET admin/settings | ✔ | ✔ | ✘ | Kepsek baca saja |
| API-21 | PUT admin/settings | ✔ | ✘ | ✘ | |
| API-22 | GET admin/audit-logs | ✔ | ✔ | ✘ | Tabel 3.7: kepsek melihat log audit |
| API-23..31 | /api/teacher/* (profil, wajah, absen, offline) | ✘ | ✘ | ✔ | Hanya data guru itu sendiri |
| API-32..38 | /api/student-sessions/* | ✔ | ✘ | ✔ | Guru: kelas walinya (dibatasi di F-12) |
| API-39 | GET reports/classes | ✔ | ✔ | ✔ | Guru: kelas walinya saja (F-14) |
| API-40, 41 | laporan guru (JSON, unduh) | ✔ | ✔ | ✘ | |
| API-42, 43 | laporan siswa (JSON, unduh) | ✔ | ✔ | ✔ | Guru: kelas walinya saja (C200 SB9-F-05, F-14) |
| API-44 | GET dashboard/summary | ✔ | ✔ | ✘ | |

Pembatasan "data miliknya sendiri / kelas walinya" adalah aturan baris yang dicek di masing-masing endpoint saat dibangun; matriks ini hanya mengatur peran.
