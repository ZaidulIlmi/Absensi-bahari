# API Backend

Semua endpoint ada di bawah `/api`. Format JSON. Dokumentasi interaktif (OpenAPI) tersedia di `/api/docs` **hanya saat pengembangan** (`APP_ENV` bukan `production`). Di produksi `/api/docs` dan `/api/openapi.json` menjawab 404 (F-17, D-51).

## Aturan umum (mulai F-03)

- **Autentikasi:** header `Authorization: Bearer <access_token>` dari API-01. Wajib untuk semua endpoint **kecuali** API-00 (`/api/health`) dan API-01 (`/api/auth/login`) (C300 3.5).
- **Hak akses:** setiap endpoint dijaga `require_api("API-xx")` (`backend/app/api/deps.py`) dengan peta peran tunggal di `backend/app/core/permissions.py` (lihat [Matriks hak akses](#matriks-hak-akses-api-02api-44)). Peran dan status aktif dibaca ulang dari database di setiap permintaan.
- **Bentuk error:** semua error buatan aplikasi berbentuk

  ```json
  { "detail": { "code": "invalid_credentials", "message": "Gagal: Username/NBM atau kata sandi salah" } }
  ```

  `message` berbahasa Indonesia dan boleh ditampilkan apa adanya (SDBM-UI-03). Mulai F-05, error yang menyangkut satu kolom formulir membawa `"field": "<nama kolom>"` agar frontend menandai kolom itu (C200 UC-06).

  **Mulai F-17 tidak ada pengecualian.** Isian yang salah bentuk (kolom hilang, tipe salah, teks terlalu panjang), JSON rusak, alamat tidak dikenal, metode salah, dan galat server juga memakai bentuk ini (`app/core/http_security.py`). Contoh:

  ```json
  { "detail": { "code": "invalid_field", "message": "Gagal: Kolom ini wajib diisi", "field": "username" } }
  ```

  `field` ditulis dengan titik untuk isian bersarang, misalnya `events.0.nonce`. Bila ada beberapa kesalahan, hanya yang pertama dilaporkan.

| Status | `code` | Arti |
|---|---|---|
| 401 | `not_authenticated` | Tanpa token / bukan `Bearer` |
| 401 | `token_expired` | Token habis masa berlakunya ("Gagal: Sesi berakhir, silakan masuk lagi") |
| 401 | `invalid_token` | Token rusak, palsu, atau penggunanya sudah tidak ada |
| 401 | `account_inactive` | Akun dinonaktifkan setelah token dibuat |
| 403 | `forbidden` | Peran tidak berhak ("Gagal: Anda tidak memiliki akses ke fitur ini") |
| 409 | `duplicate` | Data unik sudah dipakai (mulai F-05); membawa `field` |
| 413 | `file_too_large` | Berkas unggahan terlalu besar (mulai F-06) |
| 413 | `request_too_large` | Badan permintaan > `MAX_REQUEST_BYTES` (bawaan 8 MB), ditolak sebelum dibaca (mulai F-09) |
| 503 | `face_service_unavailable` | Model wajah, kunci `FACE_EMBEDDING_KEY`, atau pengaturan sekolah belum siap (mulai F-09) |
| 403 | `https_required` | Produksi: permintaan lewat HTTP biasa ("Gagal: Sambungan harus memakai HTTPS"); kecuali API-00 (mulai F-17) |
| 400 | — | Produksi: nama host bukan `ALLOWED_HOSTS` ("Invalid host header", ditolak sebelum aplikasi; mulai F-17) |
| 404 | `not_found` | Alamat tidak ada ("Gagal: Alamat tidak ditemukan") |
| 405 | `method_not_allowed` | Metode salah ("Gagal: Metode permintaan tidak diizinkan") |
| 422 | `invalid_field` | Isian tidak valid; membawa `field`. Pesan menurut jenis kesalahan: "Kolom ini wajib diisi", "Isian harus berupa angka", "Isian terlalu panjang (maks. N karakter)", "Pilihan tidak dikenal", dll. (mulai F-17) |
| 422 | `invalid_json` | Badan permintaan bukan JSON yang benar ("Gagal: Format data tidak valid") |
| 500 | `server_error` | Galat tak terduga; tanpa rincian program ("Gagal: Terjadi kesalahan di server. Coba lagi atau hubungi Admin TU"); rincian hanya di log server |
| 429 | `too_many_attempts` | Terlalu banyak percobaan; header `Retry-After` (detik) |

Semua respons 401 membawa header `WWW-Authenticate: Bearer`.

### Header keamanan (mulai F-17) — SB9-NF-08, C300 3.6

Dipasang di **setiap** jawaban API, termasuk error:

| Header | Nilai | Guna |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | Browser tidak menebak jenis isi |
| `X-Frame-Options` | `DENY` | API tidak bisa dibingkai halaman lain |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` | Jawaban API tidak pernah dijalankan sebagai halaman (kecuali `/api/docs` saat pengembangan) |
| `Referrer-Policy` | `no-referrer` | Alamat tidak bocor ke situs lain |
| `Cross-Origin-Resource-Policy` | `same-site` | Situs lain tidak bisa menyematkan jawaban API |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | Izin perangkat mati untuk jawaban API |
| `Cache-Control` | `no-store` (bila endpoint tidak memasang sendiri) | Data pribadi tidak disimpan di cache |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (hanya lewat HTTPS; `HSTS_MAX_AGE`) | Browser selalu memakai HTTPS |

### Batas panjang isian (mulai F-17)

Setiap teks dan daftar di badan permintaan dan query punya batas, supaya permintaan raksasa ditolak dengan 422, bukan galat database. Batas di bawah ini adalah batas luar. Batas kolom yang lebih ketat (mis. NIS, nama kelas) tetap dicek per endpoint.

| Isian | Batas |
|---|---|
| Teks biasa (nama, NIP, catatan, jam, zona waktu, `device_info`) | 1.000 karakter |
| Token (`nonce`, `client_event_id`, `qr_token`) | 200 karakter |
| Foto base64 (`photo`, `photos[]`) | 8 MB per foto, maks. 10 foto |
| `embedding` | maks. 2.048 angka |
| Query `type`, `format`, `period`, `month`, `limit`, `date` | 40 karakter |

## Daftar endpoint

| ID | Method | Path | Peran | Fitur | Kode spesifikasi |
|---|---|---|---|---|---|
| API-00 | GET | `/api/health` | Publik | F-00 | SB9-NF-09, SB9-NF-16 |
| API-01 | POST | `/api/auth/login` | Publik | F-03 | SB9-F-08 |
| API-02 | GET | `/api/auth/me` | Admin, Kepsek, Guru, Karyawan | F-03 | SB9-F-08 |
| API-03 | POST | `/api/auth/change-password` | Admin, Kepsek, Guru, Karyawan | F-03 | SB9-F-08, SB9-NF-08 |
| API-04 | GET | `/api/admin/teachers` | Admin, Kepsek | F-05 | SB9-F-09 |
| API-05 | POST | `/api/admin/teachers` | Admin | F-05 | SB9-F-06, SB9-F-09 |
| API-06 | PATCH | `/api/admin/teachers/{teacher_id}` | Admin | F-05 | SB9-F-06, SB9-F-09 |
| API-07 | DELETE | `/api/admin/teachers/{teacher_id}` | Admin | F-05 | SB9-F-06, SB9-F-09 |
| API-08 | POST | `/api/admin/teachers/{teacher_id}/face` | Admin | F-09 | SB9-F-09, SB9-F-02, SB9-NF-05 |
| API-09 | DELETE | `/api/admin/teachers/{teacher_id}/face` | Admin | F-09 | SB9-F-02, SB9-NF-05 |
| API-10 | GET | `/api/admin/classes` | Admin, Kepsek | F-06 | SB9-F-06 |
| API-11 | POST | `/api/admin/classes` | Admin | F-06 | SB9-F-06 |
| API-12 | PATCH | `/api/admin/classes/{classroom_id}` | Admin | F-06 | SB9-F-06 |
| API-13 | DELETE | `/api/admin/classes/{classroom_id}` | Admin | F-06 | SB9-F-06 |
| API-14 | GET | `/api/admin/classes/{classroom_id}/qr-cards.pdf` | Admin | F-13 | SB9-F-04 |
| API-15 | GET | `/api/admin/students` | Admin, Kepsek | F-06 | SB9-F-06 |
| API-16 | POST | `/api/admin/students` | Admin | F-06 | SB9-F-06, SB9-F-04 |
| API-17 | PATCH | `/api/admin/students/{student_id}` | Admin | F-06 | SB9-F-06, SB9-F-04 |
| API-18 | DELETE | `/api/admin/students/{student_id}` | Admin | F-06 | SB9-F-06 |
| API-19 | POST | `/api/admin/students/import` | Admin | F-06 | SB9-F-06, SB9-D-02, SB9-D-03 |
| API-20 | GET | `/api/admin/settings` | Admin, Kepsek | F-07 | SB9-F-01, SB9-F-02 |
| API-21 | PUT | `/api/admin/settings` | Admin | F-07 | SB9-F-01, SB9-F-02, SB9-F-07 |
| API-22 | GET | `/api/admin/audit-logs` | Admin, Kepsek | F-04 | SB9-NF-07 |
| API-23 | GET | `/api/teacher/me` | Guru, Kepala Sekolah, Karyawan | F-10 | SB9-F-08, SB9-F-01 |
| API-24 | GET | `/api/teacher/classes` | Guru | F-12 | SB9-F-03 |
| API-25 | POST | `/api/teacher/face/enroll` | Guru, Kepala Sekolah, Karyawan | F-09 | SB9-F-02, SB9-F-09, SB9-NF-05 |
| API-26 | DELETE | `/api/teacher/face` | Guru, Kepala Sekolah, Karyawan | F-09 | SB9-F-02, SB9-NF-05 |
| API-27 | GET | `/api/teacher/attendance/today` | Guru, Kepala Sekolah, Karyawan | F-10 | SB9-F-01, SB9-F-02, SB9-F-07 |
| API-28 | GET | `/api/teacher/attendance/history` | Guru, Kepala Sekolah, Karyawan | F-10 | SB9-F-05 |
| API-29 | POST | `/api/teacher/attendance/check-in` | Guru, Kepala Sekolah, Karyawan | F-10 | SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SB9-NF-02 |
| API-30 | POST | `/api/teacher/attendance/sync` | Guru, Kepala Sekolah, Karyawan | F-11 | SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-07 |
| API-31 | GET | `/api/teacher/offline-pack` | Guru, Kepala Sekolah, Karyawan | F-11 | SB9-F-01, SB9-F-02, SB9-NF-05 |
| API-32 | GET | `/api/student-sessions` | Guru, Admin | F-12 | SB9-F-03 |
| API-33 | POST | `/api/student-sessions/open` | Guru | F-12 | SB9-F-03 |
| API-34 | GET | `/api/student-sessions/{session_id}` | Guru, Admin | F-12 | SB9-F-03, SB9-F-05 |
| API-35 | GET | `/api/student-sessions/{session_id}/offline-bundle` | Guru | F-12 | SB9-F-03, SB9-NF-03 |
| API-36 | POST | `/api/student-sessions/{session_id}/sync` | Guru | F-12 | SB9-F-03, SB9-NF-03, SB9-NF-07 |
| API-37 | PATCH | `/api/student-sessions/{session_id}/attendance/{student_id}` | Guru, Admin | F-12 | SB9-F-03, SB9-F-06 |
| API-38 | POST | `/api/student-sessions/{session_id}/close` | Guru, Admin | F-12 | SB9-F-03, SB9-F-05 |
| API-39 | GET | `/api/reports/classes` | Admin, Kepsek, Guru (kelas wali) | F-14 | SB9-F-05 |
| API-40 | GET | `/api/reports/teachers` | Admin, Kepsek | F-14 | SB9-F-05, SB9-D-08 |
| API-41 | GET | `/api/reports/teachers/export` | Admin, Kepsek | F-14 | SB9-F-05, SB9-NF-07 |
| API-42 | GET | `/api/reports/students` | Admin, Kepsek, Guru (kelas wali) | F-14 | SB9-F-05, SB9-D-08 |
| API-43 | GET | `/api/reports/students/export` | Admin, Kepsek, Guru (kelas wali) | F-14 | SB9-F-05, SB9-NF-07 |
| API-44 | GET | `/api/dashboard/summary` | Admin, Kepsek | F-15 | SB9-F-05, SB9-NF-04 |

Semua API C300 Tabel 3.5 (API-01..44) sudah dibangun, ditambah API-45/46 (peringkat, D-50) dan API-47 (kenaikan kelas, D-56) di luar C300.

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
  `username` boleh berisi **username atau NBM** (Nomor Baku Muhammadiyah, kolom `nip`, D-58) (SB9-F-08); spasi di awal/akhir dibuang; tidak peka huruf besar/kecil. Panjang: username 1–80, password 1–128.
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
  | 401 | `invalid_credentials` | Gagal: Username/NBM atau kata sandi salah | Username/NBM tidak ada **atau** kata sandi salah (pesan sama, tidak membocorkan akun mana yang ada) |
  | 403 | `account_inactive` | Gagal: Akun Anda tidak aktif, silakan hubungi Admin Tata Usaha | Kata sandi **benar** tetapi akun nonaktif (C200 UC-01 4c–4d). Bila sandi salah tetap 401 |
  | 422 | — | — | Field kosong/hilang |
  | 429 | `too_many_attempts` | Gagal: Terlalu banyak percobaan. Coba lagi dalam 15 menit | 5 kali gagal dalam 15 menit dari IP yang sama untuk username yang sama; kata sandi benar pun ditolak sampai kunci habis. D-57: bila satu IP mencatat 100 gagal dalam 5 menit untuk username apa pun, seluruh IP itu ditolak sementara (`Retry-After` ≤ 5 menit) |

- **Log audit:** `login_success` (pelaku = pengguna), `login_failed` (`reason`: `unknown_user` / `wrong_password` / `inactive`), `login_blocked` (`scope`, `attempts`). Detail berisi username yang dicoba, IP, dan user agent; **kata sandi tidak pernah dicatat**. D-57: `login_blocked` hanya ditulis pada penolakan ke-1, 10, 100, 1.000, … agar tabel audit tidak bisa digemukkan lewat permintaan yang ditolak.
- **Waktu proses:** rata-rata 0,096 detik, maks. 0,122 detik (20 kali, tes otomatis); target ≤ 2 detik.
- **Kode spesifikasi:** SB9-F-08, SB9-C-01, SB9-NF-07 (audit).
- **Tes:** `backend/tests/test_auth.py` (bagian API-01), `test_rate_limit.py`, `test_jwt.py`.

## API-02 — Profil pengguna yang login

- **Method / path:** `GET /api/auth/me`
- **Peran:** Admin, Kepsek, Guru, Karyawan.
- **Request:** header `Authorization: Bearer <token>`.
- **Response 200:** objek `user` yang sama dengan API-01. Mulai F-09 objek ini juga berisi `nip`, `face_enrolled` (bool), dan `face_enrolled_at` (UTC, akhiran `Z`) untuk pemilik profil guru — **Guru dan Kepala Sekolah** (D-56); `null` untuk Admin TU. Dipakai halaman Rekam Wajah dan Akun Saya.
- **Kode error:** 401 (`not_authenticated`, `token_expired`, `invalid_token`, `account_inactive`).
- **Catatan:** dipakai frontend saat aplikasi dibuka untuk memastikan sesi tersimpan masih berlaku dan peran terbaru.
- **Kode spesifikasi:** SB9-F-08.
- **Tes:** `backend/tests/test_auth.py` (bagian token & API-02).

## API-03 — Ganti kata sandi sendiri

- **Method / path:** `POST /api/auth/change-password`
- **Peran:** Admin, Kepsek, Guru, Karyawan.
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
- **Username** unik untuk semua akun (tidak membedakan huruf besar/kecil, mengikuti kolasi database) dan **tidak boleh sama dengan NBM mana pun**; **NBM** (kolom `nip`) unik dan **tidak boleh sama dengan username akun lain**. Alasannya: login memakai "username atau NBM" (API-01, D-30).
- Di layar dan pesan, nomor induk disebut **NBM** (Nomor Baku Muhammadiyah); nama kolom dan kunci JSON tetap `nip` sesuai C300 (D-58).
- **Peran** (`role`): `guru` (bawaan), `kepsek`, atau `karyawan` (D-56, D-58). Ketiganya punya profil NBM dan absen masuk; hanya `guru` yang memindai kartu siswa dan bisa menjadi wali kelas.
- Setiap perubahan dicatat di log audit (SB9-NF-07) tanpa kata sandi: `teacher_created`, `teacher_updated` (isi `changes` = `{kolom: [lama, baru]}`, kata sandi hanya ditulis `"diatur ulang"`), `teacher_deleted`. Detail juga berisi `ip` dan `user_agent`.
- Simpan ≤ 1 detik (SB9-F-06): di database dev, tambah 0,107 s (termasuk hash argon2id), ubah maks. 0,011 s dari 10 kali.

| Kolom | Aturan | Pesan bila salah (`field`) |
|---|---|---|
| `full_name` | wajib, ≤ 120 karakter, spasi di tepi dibuang | "Gagal: Kolom ini wajib diisi" / "Gagal: Nama maksimal 120 karakter" |
| `nip` (NBM) | wajib, 1–40 karakter `A-Z a-z 0-9 . -` | "Gagal: NBM hanya boleh angka, huruf, titik, atau tanda minus (maks. 40 karakter)" |
| `username` | wajib, 3–80 karakter `A-Z a-z 0-9 . _ -`; tidak bisa diubah setelah dibuat | "Gagal: Username hanya boleh huruf, angka, titik, garis bawah, atau tanda minus (3–80 karakter)" |
| `password` | wajib saat tambah, 8–128 karakter; disimpan sebagai hash argon2id | "Gagal: Kata sandi minimal 8 karakter" / "…maksimal 128 karakter" |
| `role` | opsional, `guru` / `kepsek` / `karyawan` (bawaan `guru`) | "Gagal: Peran harus Guru, Kepala Sekolah, atau Karyawan" |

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
- **Query (opsional):** `q` (≤ 80; cari di nama, username, NBM), `is_active` (`true`/`false`).
- **Response 200:** `{"items": [TeacherOut…], "total": 4}`, urut nama. Tanpa halaman di server (jumlah guru sekolah puluhan); frontend menampilkan 25 baris per halaman.
- **Kode error:** 401, 403 (guru).

### API-05 — Tambah guru
- **Method / path:** `POST /api/admin/teachers` — **Peran:** Admin TU.
- **Request:** `{"full_name": "Budi Santoso, S.Pd.", "nip": "198701012010011001", "username": "pak.budi", "password": "SandiAwal-2026"}` (semua wajib; kolom lain ditolak 422).
- **Response 201:** `TeacherOut` (peran sesuai `role`, bawaan `guru`; aktif, wajah belum direkam). Akun langsung bisa login dengan username atau NBM.
- **Kode error:**

  | Status | `code` | `field` | Pesan |
  |---|---|---|---|
  | 422 | `invalid_field` | kolom yang salah | lihat tabel aturan di atas |
  | 409 | `duplicate` | `username` | "Gagal: Username sudah dipakai" / "Gagal: Username sudah dipakai sebagai NBM akun lain" |
  | 409 | `duplicate` | `nip` | "Gagal: NBM sudah terdaftar" / "Gagal: NBM sudah dipakai sebagai username akun lain" |
  | 409 | `duplicate` | — | "Gagal: NBM/Username sudah terdaftar atau format data tidak valid" (dua permintaan bersamaan; ditangkap dari constraint UNIQUE database, C200 Fitur 9) |
  | 422 | (daftar FastAPI) | — | kolom hilang atau kolom asing |

### API-06 — Ubah guru
- **Method / path:** `PATCH /api/admin/teachers/{teacher_id}` — **Peran:** Admin TU.
- **Request (semua opsional):** `full_name`, `nip`, `role`, `is_active` (bool), `password` (atur ulang kata sandi). `username` **tidak bisa diubah** (422).
- **Mengubah peran menjadi `karyawan`** ditolak 409 `teacher_is_homeroom` bila guru itu masih wali kelas: "Gagal: Karyawan tidak bisa menjadi wali kelas. Ganti wali kelas 5B dulu" (D-58).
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

## API-10..13 — Kelola kelas (F-06)

Aturan bersama (SB9-F-06, C300 3.2 `classrooms`, D-36):
- Isian diperiksa di server; error per kolom membawa `field`, sama dengan API-04..07.
- Setiap perubahan dicatat di log audit (SB9-NF-07): `classroom_created`, `classroom_updated` (`changes` = `{kolom: [lama, baru]}`), `classroom_deleted`, ditambah `ip` dan `user_agent`.
- Simpan ≤ 1 detik (SB9-F-06): di server dev, tambah/ubah maks. 0,021 s.

| Kolom | Aturan | Pesan bila salah (`field`) |
|---|---|---|
| `name` | wajib, ≤ 80 karakter, unik (tidak membedakan huruf besar/kecil) | "Gagal: Kolom ini wajib diisi" / "Gagal: Nama kelas maksimal 80 karakter" / 409 "Gagal: Nama kelas sudah dipakai" |
| `grade` | wajib, `"1"`..`"6"` (teks, sesuai kolom `VARCHAR(20)`) | "Gagal: Tingkat kelas harus 1 sampai 6" |
| `homeroom_teacher_id` | wajib, `teacher_profiles.id` guru yang **aktif** dan **bukan karyawan** (D-58); satu guru boleh menjadi wali beberapa kelas | "Gagal: Guru tidak ditemukan" / "Gagal: Wali kelas harus guru, bukan karyawan" / "Gagal: Wali kelas harus guru yang aktif" |

Bentuk kelas (`ClassOut`), dipakai API-10..12:
```json
{
  "id": 7,
  "name": "4A",
  "grade": "4",
  "homeroom_teacher": { "id": 3, "full_name": "Budi Santoso, S.Pd.", "nip": "198701012010011001", "is_active": true },
  "active_student_count": 28,
  "student_count": 30,
  "created_at": "2026-12-09T01:00:00Z"
}
```
`student_count` menghitung semua siswa di kelas (aktif dan nonaktif); `active_student_count` hanya yang aktif.

### API-10 — Daftar kelas
- **Method / path:** `GET /api/admin/classes` — **Peran:** Admin TU, Kepala Sekolah (baca saja, D-27).
- **Response 200:** `{"items": [ClassOut…], "total": 6}`, urut tingkat lalu nama. Tanpa halaman (sekolah punya ±6 kelas, SB9-D-04).
- **Kode error:** 401, 403 (guru).

### API-11 — Tambah kelas
- **Method / path:** `POST /api/admin/classes` — **Peran:** Admin TU.
- **Request:** `{"name": "4A", "grade": "4", "homeroom_teacher_id": 3}` (semua wajib; kolom lain ditolak 422).
- **Response 201:** `ClassOut`.
- **Kode error:** 422 `invalid_field`, 409 `duplicate` (`name`), 409 `duplicate` tanpa `field` bila dua permintaan bersamaan bertabrakan di constraint UNIQUE.

### API-12 — Ubah kelas
- **Method / path:** `PATCH /api/admin/classes/{classroom_id}` — **Peran:** Admin TU.
- **Request (semua opsional):** `name`, `grade`, `homeroom_teacher_id`. Ganti wali kelas di sini membuat guru lama bisa dinonaktifkan/dihapus (API-07).
- **Response 200:** `ClassOut` terbaru. Bila tidak ada yang berubah, tidak ada log audit.
- **Kode error:** 404 `classroom_not_found` ("Gagal: Data kelas tidak ditemukan"), 409 `duplicate` (`name`), 422 `invalid_field`.

### API-13 — Hapus kelas
- **Method / path:** `DELETE /api/admin/classes/{classroom_id}` — **Peran:** Admin TU.
- **Response 200:** `{"message": "Berhasil: Kelas 4A dihapus"}`.
- **Ditolak (409) bila** (C300 3.2, D-25):

  | `code` | Kapan | Pesan |
  |---|---|---|
  | `classroom_has_students` | masih ada siswa, aktif maupun nonaktif | "Gagal: Kelas 4A masih punya 2 siswa. Pindahkan atau hapus siswanya dulu" |
  | `classroom_has_history` | sudah punya sesi absensi siswa | "Gagal: Kelas 4A sudah punya riwayat sesi absensi, tidak bisa dihapus" |

- **Kode error lain:** 404 `classroom_not_found`.
- **Kode spesifikasi (API-10..13):** SB9-F-06, SB9-NF-07.
- **Tes:** `backend/tests/test_classes.py`.

---

## API-15..19 — Kelola siswa dan impor CSV (F-06)

Aturan bersama (SB9-F-06, SB9-F-04, C300 3.2 `students`, D-36):
- **Kode kartu (`qr_token`) dibuat server** dengan `secrets.token_urlsafe(24)` (32 karakter acak, tidak diturunkan dari NIS/nama), dicek unik ke database (`app/services/qr_tokens.py`). Kode ini **tidak pernah dikirim** di respons API-15..19 dan tidak dicatat di log audit; kode hanya keluar sebagai isi QR di PDF kartu (API-14, F-13).
- Setiap perubahan dicatat di log audit: `student_created`, `student_updated` (`changes`; pindah kelas ditulis dengan nama kelas; kartu baru ditulis `"qr_token": "dibuat ulang"`), `student_deleted`, `students_imported`.
- Simpan ≤ 1 detik (SB9-F-06): di server dev, tambah siswa rata-rata 0,008 s (maks. 0,016 s), ubah + kartu baru maks. 0,010 s, impor 180 siswa 0,021 s.

| Kolom | Aturan | Pesan bila salah (`field`) |
|---|---|---|
| `nis` | wajib, 1–40 karakter `A-Z a-z 0-9 . -`, unik (tidak membedakan huruf besar/kecil) | "Gagal: NIS hanya boleh angka, huruf, titik, atau tanda minus (maks. 40 karakter)" / 409 "Gagal: NIS sudah terdaftar dalam basis data" |
| `full_name` | wajib, ≤ 120 karakter | "Gagal: Kolom ini wajib diisi" / "Gagal: Nama maksimal 120 karakter" |
| `classroom_id` | wajib saat tambah; harus kelas yang ada. Saat ubah boleh `null` (lulus/pindah sekolah) | "Gagal: Kelas tidak ditemukan" |

Bentuk siswa (`StudentOut`), dipakai API-15..17:
```json
{
  "id": 41,
  "nis": "2024001",
  "full_name": "Ahmad Fauzi",
  "classroom": { "id": 7, "name": "4A" },
  "is_active": true,
  "created_at": "2026-12-09T01:00:00Z"
}
```
`classroom` = `null` bila siswa tidak punya kelas.

### API-15 — Daftar siswa
- **Method / path:** `GET /api/admin/students` — **Peran:** Admin TU, Kepala Sekolah (baca saja).
- **Query (semua opsional):**

  | Parameter | Tipe | Keterangan |
  |---|---|---|
  | `classroom_id` | int ≥ 1 | Hanya siswa kelas ini (nama mengikuti kolom `students.classroom_id`) |
  | `q` | string ≤ 80 | Cari di nama dan NIS (huruf `%`/`_` dianggap biasa) |
  | `is_active` | bool | Filter status |
  | `limit` | int 1–200, bawaan 50 | Baris per halaman (S06 memakai 25) |
  | `offset` | int ≥ 0 | Lewati N baris |

- **Response 200:** `{"items": [StudentOut…], "total": 172, "limit": 25, "offset": 0}`, urut nama.
- **Kode error:** 401, 403 (guru), 422 bawaan untuk parameter di luar batas.

### API-16 — Tambah siswa
- **Method / path:** `POST /api/admin/students` — **Peran:** Admin TU.
- **Request:** `{"nis": "2024001", "full_name": "Ahmad Fauzi", "classroom_id": 7}` (semua wajib; kolom lain, termasuk `qr_token`, ditolak 422).
- **Response 201:** `StudentOut` (aktif; kode kartu sudah dibuat).
- **Kode error:** 422 `invalid_field`, 409 `duplicate` (`nis`), 409 `duplicate` tanpa `field` bila bertabrakan bersamaan.

### API-17 — Ubah siswa
- **Method / path:** `PATCH /api/admin/students/{student_id}` — **Peran:** Admin TU.
- **Request (semua opsional):** `nis`, `full_name`, `classroom_id` (pindah kelas; `null` = lepas dari kelas), `is_active`, `reset_qr_token: true` (kartu hilang/rusak: kode baru dibuat dan kartu lama tidak berlaku lagi).
- **Response 200:** `StudentOut` terbaru. Bila tidak ada yang berubah, tidak ada log audit.
- **Kode error:** 404 `student_not_found` ("Gagal: Data siswa tidak ditemukan"), 409 `duplicate` (`nis`), 422 `invalid_field`.

### API-18 — Hapus siswa
- **Method / path:** `DELETE /api/admin/students/{student_id}` — **Peran:** Admin TU.
- **Response 200:** `{"message": "Berhasil: Data siswa dihapus"}`.
- **Ditolak (409) bila** siswa sudah punya riwayat absensi (`student_attendances`): `code` `student_has_history`, "Gagal: Siswa sudah punya riwayat absensi. Nonaktifkan siswa, jangan dihapus" (C300 API-18, D-36).
- **Kode error lain:** 404 `student_not_found`.

### API-19 — Impor siswa dari CSV
- **Method / path:** `POST /api/admin/students/import` — **Peran:** Admin TU.
- **Request:** `multipart/form-data`, kolom `file` = berkas CSV.
  - Baris pertama berisi judul kolom **`nis`, `nama`, `kelas`** (urutan bebas, huruf besar/kecil bebas). Judul lain yang diterima: `nisn`; `nama lengkap`, `nama siswa`, `full_name`; `rombel`, `class`. Kolom tambahan diabaikan.
  - Pemisah koma `,` atau titik koma `;` (Excel berbahasa Indonesia), dikenali dari baris judul.
  - Encoding UTF-8 (dengan/tanpa BOM) atau ANSI Windows (cp1252).
  - `kelas` harus sama dengan nama kelas yang sudah ada (huruf besar/kecil bebas).
  - Baris kosong dilewati. Maks. **1 MB** dan **2000 baris** data.
- **Perilaku:** baris yang valid **disimpan**, baris yang salah **dilaporkan** (D-37). NIS yang sudah terdaftar **tidak diperbarui**, hanya dilaporkan.
- **Response 200:**
  ```json
  {
    "total_rows": 183,
    "imported": 180,
    "failed": [
      { "line": 14, "nis": "", "full_name": "Intan Permata", "kelas": "2A", "reason": "NIS wajib diisi" }
    ]
  }
  ```
  `line` = nomor baris di berkas (baris judul = 1). Alasan yang mungkin: "NIS wajib diisi", "Nama wajib diisi", "Kelas wajib diisi", "Format NIS tidak valid", "Nama maksimal 120 karakter", `Kelas "7Z" tidak ditemukan`, "NIS ganda di berkas (sama dengan baris 32)", "NIS sudah terdaftar".
- **Kode error (seluruh berkas ditolak, tidak ada yang disimpan):**

  | Status | `code` | Pesan |
  |---|---|---|
  | 413 | `file_too_large` | "Gagal: Ukuran berkas maksimal 1 MB" |
  | 422 | `invalid_csv` | "Gagal: Baris pertama harus berisi judul kolom nis, nama, kelas" |
  | 422 | `invalid_csv` | "Gagal: Berkas CSV tidak berisi data siswa" |
  | 422 | `invalid_csv` | "Gagal: Berkas bukan CSV yang bisa dibaca" |
  | 422 | `invalid_csv` | "Gagal: Maksimal 2000 baris siswa per berkas" |
  | 409 | `duplicate` | "Gagal: Sebagian NIS baru saja didaftarkan pengguna lain, ulangi impor" (tabrakan bersamaan) |
  | 422 | (daftar FastAPI) | kolom `file` tidak dikirim |

- **Log audit:** `students_imported` dengan `filename`, `total_rows`, `imported`, `failed` (jumlah), `ip`, `user_agent`.
- **Kode spesifikasi (API-15..19):** SB9-F-06, SB9-F-04, SB9-D-02, SB9-D-03 (CSV saja, D-37), SB9-NF-07.
- **Tes:** `backend/tests/test_students.py`.

---

## API-08/09, API-25/26 — Wajah guru (F-09)

Aturan bersama (SB9-F-09, SB9-F-02, SB9-NF-05, D-43):
- **Foto dikirim sebagai base64 di JSON**, bukan multipart: `{"photos": ["<base64 JPEG/PNG>", …]}`. Awalan data URL (`data:image/jpeg;base64,`) diterima. Badan JSON dibaca di memori, jadi foto tidak pernah ditulis ke file sementara; foto dibuang setelah permintaan selesai.
- **3–5 foto** (frontend mengirim 3), masing-masing ≤ 1 MB setelah didekode. Server menjalankan `sb9_ml.enroll_samples`: tiap foto harus tepat satu wajah yang cukup besar, **liveness ≥ `school_settings.liveness_threshold`**, dan semua foto **orang yang sama** (cosine antar-foto ≥ `face_threshold`).
- **Wajah tidak boleh milik guru lain:** embedding baru dibandingkan dengan semua sampel guru lain; kemiripan ≥ `face_threshold` → 409 (mencegah satu orang memakai dua akun untuk absen titip). Sampel guru lain yang rusak dilewati dan dicatat di log server.
- Yang disimpan: satu baris `teacher_face_samples` per foto, kolom `embedding` = `sb9_ml.encrypt_embedding` (AES-256-GCM, kunci `FACE_EMBEDDING_KEY`, data terkait `teacher:<id>`). Rekam ulang **mengganti** semua sampel lama. `teacher_profiles.face_enrolled = 1`, `face_enrolled_at` = waktu UTC.
- Log audit: `face_enrolled` (`teacher_id`, `by` = `guru`/`admin`, `samples`, skor `liveness` per foto, `ip`, `user_agent`), `face_enroll_failed` (`reason` = kode error, `photo`, atau `matched_teacher_id` untuk wajah ganda), `face_deleted` (`teacher_id`, `by`, `samples`). Embedding tidak pernah masuk log.
- Simpan ≤ 3 detik (SB9-F-09): di server dev, rekam 3 foto 0,92–1,18 s (termasuk deteksi, liveness, embedding, cek wajah ganda, enkripsi).

Bentuk respons rekam (`EnrollOut`, API-25 dan API-08):
```json
{ "face_enrolled": true, "face_enrolled_at": "2026-12-10T01:00:00Z", "samples": 3, "message": "Berhasil: Data wajah tersimpan" }
```

Kode error rekam (semua `field: "photos"` kecuali 409/503):

| Status | `code` | Pesan |
|---|---|---|
| 422 | `invalid_field` | "Gagal: Kirim 3 sampai 5 foto wajah" / "Gagal: Foto 2 terlalu besar (maks. 1 MB)" |
| 422 | `invalid_image` | "Gagal: Foto 1: Gambar tidak bisa dibaca. Ambil ulang foto wajah." |
| 422 | `no_face` | "Gagal: Foto 1: Wajah tidak terdeteksi. Hadapkan wajah ke kamera dengan cahaya cukup." |
| 422 | `multiple_faces` | "Gagal: Foto 1: Terdeteksi lebih dari satu wajah. Pastikan hanya Anda yang ada di depan kamera." |
| 422 | `face_too_small` | "Gagal: Foto 1: Wajah terlalu jauh. Dekatkan wajah ke kamera." |
| 422 | `liveness_failed` | "Gagal: Foto 2: Wajah terindikasi foto atau layar. Gunakan wajah asli langsung di depan kamera." |
| 422 | `faces_inconsistent` | "Gagal: Foto-foto yang diambil bukan orang yang sama. Ulangi rekam wajah." |
| 409 | `face_registered_elsewhere` | "Gagal: Wajah ini sudah terdaftar untuk guru lain. Hubungi Admin TU." |
| 503 | `face_service_unavailable` | "Gagal: Layanan wajah belum siap. Hubungi Admin TU." (model hilang, kunci belum diatur, atau `school_settings` belum ada) |
| 413 | `request_too_large` | "Gagal: Ukuran data terlalu besar" |

### API-25 — Guru merekam wajahnya sendiri
- **Method / path:** `POST /api/teacher/face/enroll` — **Peran:** Guru, Kepala Sekolah, Karyawan (untuk akunnya sendiri).
- **Request / response / error:** lihat di atas. Akun tanpa profil guru (Admin TU) → 404 `teacher_profile_not_found`.

### API-26 — Guru menghapus data wajahnya sendiri
- **Method / path:** `DELETE /api/teacher/face` — **Peran:** Guru, Kepala Sekolah, Karyawan.
- **Response 200:** `{"message": "Berhasil: Data wajah dihapus"}`. Semua sampel dihapus, `face_enrolled = 0`, `face_enrolled_at = NULL`. Guru tidak bisa absen sampai merekam lagi.
- **Kode error:** 404 `face_not_enrolled` ("Gagal: Data wajah belum direkam"), 404 `teacher_profile_not_found`.

### API-08 — Admin TU merekam (ulang) wajah guru
- **Method / path:** `POST /api/admin/teachers/{teacher_id}/face` — **Peran:** Admin TU (mis. di komputer TU dengan webcam).
- **Request / response / error:** sama dengan API-25; guru tidak ada → 404 `teacher_not_found`.

### API-09 — Admin TU mereset wajah guru
- **Method / path:** `DELETE /api/admin/teachers/{teacher_id}/face` — **Peran:** Admin TU.
- **Response 200:** `{"message": "Berhasil: Data wajah guru direset"}`.
- **Kode error:** 404 `face_not_enrolled`, 404 `teacher_not_found`.
- **Kode spesifikasi (API-08/09/25/26):** SB9-F-09, SB9-F-02, SB9-F-07, SB9-NF-05, SB9-NF-07.
- **Tes:** `backend/tests/test_faces.py` (memakai paket ML asli dan foto uji publik).

---

## API-23, API-27..29 — Beranda dan absen masuk guru (F-10)

Hanya **absen masuk** (tidak ada absen pulang, AGENTS.md 6.8). Semua waktu dari server (dependency `get_now`, UTC); tanggal dan jam sekolah memakai `school_settings.timezone`. Batas (radius, akurasi, ambang wajah/liveness, jam) dibaca dari `school_settings` setiap permintaan (D-44).

Bentuk status hari ini (`TodayOut`, dipakai API-23 dan API-27):
```json
{
  "date": "2026-12-11", "timezone": "Asia/Jakarta",
  "checkin_start": "06:00", "checkin_end": "09:00", "late_after": "07:00",
  "face_enrolled": true, "checked_in": false, "attendance": null,
  "school": { "name": "SD Bahari Muhammadiyah 9", "latitude": -7.218542, "longitude": 112.783415, "radius_m": 100, "max_accuracy_m": 100 }
}
```
`attendance` = `{id, date, check_in_at (UTC Z), status: "hadir"|"terlambat", distance_m, source: "online"|"offline"}` bila sudah absen.

### API-23 — Profil guru (S02 Beranda)
- **Method / path:** `GET /api/teacher/me` — **Peran:** Guru, Kepala Sekolah, Karyawan.
- **Response 200:** `{"teacher": {id, full_name, nip, face_enrolled, face_enrolled_at}, "homeroom_classes": [{id, name}], "today": TodayOut}` (tanpa nonce).
- **Kode error:** 404 `teacher_profile_not_found`, 503 bila `school_settings` belum ada.

### API-27 — Status hari ini + nonce (S03)
- **Method / path:** `GET /api/teacher/attendance/today` — **Peran:** Guru, Kepala Sekolah, Karyawan.
- **Response 200:** `TodayOut` + `nonce` (32+ karakter acak) dan `nonce_expires_at` (UTC). Nonce **hanya** diberikan bila wajah sudah direkam dan belum absen hari ini; selain itu `null`.
- Setiap panggilan membuat nonce baru di `teacher_nonces` (berlaku **15 menit**, hanya untuk tanggal sekolah itu, sekali pakai). Nonce hari sebelumnya milik guru itu dibersihkan.

### API-29 — Absen masuk (GPS + wajah)
- **Method / path:** `POST /api/teacher/attendance/check-in` — **Peran:** Guru, Kepala Sekolah, Karyawan.
- **Request:**
  ```json
  { "nonce": "…", "latitude": -7.21827, "longitude": 112.78341, "accuracy_m": 12.0,
    "photo": "<base64 JPEG, boleh data URL, ≤ 1 MB>", "client_event_id": "<UUID>", "captured_at": "2026-12-10T23:44:58Z" }
  ```
  `captured_at` opsional (waktu foto di perangkat, disimpan untuk keterangan). `client_event_id` 8–80 karakter `A-Z a-z 0-9 . _ : -`.
- **Urutan pemeriksaan** (berhenti di yang pertama gagal):
  1. `client_event_id` sudah tersimpan untuk guru ini → **200** dengan data yang sama (kiriman ulang, tanpa absen ganda);
  2. wajah sudah direkam → 409 `face_not_enrolled`;
  3. jam sekolah dalam `teacher_checkin_start`–`teacher_checkin_end` (per menit, inklusif) → 409 `outside_checkin_hours`;
  4. belum absen hari ini → 409 `already_checked_in`;
  5. isian per kolom (422 `invalid_field` + `field`);
  6. nonce: milik guru ini (409 `invalid_nonce`), belum dipakai (409 `nonce_used`), tanggal hari ini dan ≤ 15 menit (409 `nonce_expired`). **Nonce langsung ditandai terpakai**, juga bila langkah berikutnya gagal;
  7. `accuracy_m` ≤ `max_accuracy_m` → 422 `gps_inaccurate`;
  8. jarak **haversine** dari koordinat kiriman ke titik sekolah ≤ `radius_m` → 422 `outside_radius` (jarak dari perangkat tidak dipercaya);
  9. `sb9_ml.verify`: satu wajah, **liveness ≥ ambang** (422 `liveness_failed`), lalu **cosine tertinggi terhadap semua sampel ≥ ambang** (422 `face_mismatch`); error deteksi lain: `no_face`, `multiple_faces`, `face_too_small`, `invalid_image`;
  10. status: jam sekolah (jam:menit) **lebih dari** `teacher_late_after` → `terlambat`, selain itu `hadir` (07.00:59 masih hadir bila batas 07:00).
- **Response 201:** `{"id", "date", "check_in_at", "status", "distance_m", "message": "Berhasil: Absen masuk tercatat pukul 06.45 WIB (Hadir)"}`.
- Disimpan di `teacher_attendances`: `check_in_at` = waktu server, `captured_at`, koordinat, `accuracy_m`, `distance_m`, `liveness_score`, `method = face`, `source = online`, `client_event_id`, `device_info` (user agent). Foto tidak disimpan.
- **Log audit setiap percobaan (SB9-NF-07):** `teacher_checkin` (`attendance_id`, `status`, `distance_m`, `accuracy_m`, `liveness`, `similarity`, IP, user agent) atau `teacher_checkin_failed` (`reason` = kode error, plus skor/jarak yang sudah dihitung).
- **Pesan error:**

  | Status | `code` | Pesan |
  |---|---|---|
  | 409 | `face_not_enrolled` | "Gagal: Wajah belum direkam. Rekam wajah dulu di menu Rekam Wajah" |
  | 409 | `outside_checkin_hours` | "Gagal: Absen masuk hanya pukul 06.00–09.00 WIB" |
  | 409 | `already_checked_in` | "Gagal: Anda sudah absen masuk hari ini pukul 06.45 WIB" |
  | 409 | `invalid_nonce` / `nonce_used` / `nonce_expired` | "Gagal: Kode sesi absen tidak berlaku / sudah dipakai / kedaluwarsa. Muat ulang halaman lalu coba lagi" |
  | 422 | `gps_inaccurate` | "Gagal: Sinyal GPS kurang akurat (±150 m, batas ±100 m). Coba lagi di tempat terbuka." |
  | 422 | `outside_radius` | "Gagal: Anda berada di luar area SD Bahari Muhammadiyah 9 (Radius > 100m). Jarak Anda 250 m." (C200 Fitur 1 + jarak, UC-02 6b) |
  | 422 | `liveness_failed` | "Gagal: Terindikasi penggunaan media fisik/digital (Anti-spoofing Triggered)" (C200 Fitur 7) |
  | 422 | `face_mismatch` | "Gagal: Wajah tidak cocok dengan data induk terdaftar" (C200 Fitur 2) |
  | 503 | `face_service_unavailable` | kunci, model, atau pengaturan sekolah belum siap |

- **Waktu (SB9-NF-02, ≤ 3 s):** tes otomatis dengan model asli dan MariaDB: ambil nonce + absen 0,42–0,55 s.

### API-28 — Riwayat absen sendiri
- **Method / path:** `GET /api/teacher/attendance/history?date_from=&date_to=` — **Peran:** Guru, Kepala Sekolah, Karyawan.
- Bawaan: 30 hari terakhir sampai hari ini (tanggal sekolah). Maksimal 366 hari.
- **Response 200:** `{"date_from", "date_to", "items": [{date, check_in_at, status, distance_m, source}]}`, terbaru dulu, hanya milik guru itu.
- **Kode error:** 422 `invalid_date_range` ("Gagal: Tanggal awal harus sebelum atau sama dengan tanggal akhir" / "Gagal: Rentang tanggal maksimal 366 hari").
- **Kode spesifikasi (API-23, 27..29):** SB9-F-01, SB9-F-02, SB9-F-07, SB9-F-05, SB9-F-08, SB9-NF-01, SB9-NF-02, SB9-NF-07.
- **Tes:** `backend/tests/test_checkin.py` (46 tes, model ML asli).

---

## API-30, API-31 — Absen guru tanpa internet (F-11)

Alur: saat online HP mengunduh paket (API-31); tanpa internet wajah dicek di HP dengan model ONNX yang sama dan absen disimpan di antrean; saat online lagi antrean dikirim (API-30) dan **server mengecek ulang semuanya** (D-45, `docs/frontend/offline.md`).

### API-31 — Paket offline
- **Method / path:** `GET /api/teacher/offline-pack` — **Peran:** Guru, Kepala Sekolah, Karyawan.
- **Response 200:**
  ```json
  {
    "teacher_id": 3,
    "generated_at": "2026-12-11T00:30:00Z", "expires_at": "2026-12-18T00:30:00Z",
    "pack_key": "<base64 32 byte, acak per unduhan>",
    "samples": ["<base64(iv 12 ‖ AES-256-GCM(embedding float32 LE) ‖ tag), data terkait teacher:3>"],
    "nonces": [{"date": "2026-12-11", "nonce": "off-…"}, "… 7 tanggal sekolah"],
    "settings": {"school_name", "latitude", "longitude", "radius_m", "max_accuracy_m", "checkin_start", "checkin_end", "late_after", "timezone", "face_threshold", "liveness_threshold", "max_sync_age_hours"},
    "models": [{"key": "detector", "filename": "face_detection_yunet_2023mar.onnx", "sha256": "8f23…", "url": "/models/face_detection_yunet_2023mar.onnx"}, "…"]
  }
  ```
- Embedding guru (yang tersimpan dengan `FACE_EMBEDDING_KEY`) **dienkripsi ulang** dengan kunci paket baru setiap unduhan; kunci server tidak pernah keluar. HP menyimpan kunci paket sebagai CryptoKey yang tidak bisa diekspor.
- **Nonce offline:** berawalan `off-`, satu per tanggal sekolah untuk hari ini + 6 hari, disimpan di `teacher_nonces`. Unduh ulang memakai nonce yang sama bila belum terpakai. Nonce offline yang tidak terpakai dan lebih tua dari 2 hari dihapus.
- **Log audit:** `offline_pack_issued` (`teacher_id`, jumlah sampel, jumlah nonce, `expires_at`, IP, user agent; tanpa kunci).
- **Kode error:** 409 `face_not_enrolled`, 503 `face_service_unavailable` (kunci belum diatur), 404 `teacher_profile_not_found`.

### API-30 — Sinkronisasi absen offline
- **Method / path:** `POST /api/teacher/attendance/sync` — **Peran:** Guru, Kepala Sekolah, Karyawan.
- **Request:** `{"events": [ … 1–20 kejadian … ]}` (0 atau > 20 → 422). Satu kejadian:
  ```json
  { "client_event_id": "<UUID>", "nonce": "off-…", "captured_at": "2026-12-10T23:45:00Z",
    "latitude": -7.21827, "longitude": 112.78341, "accuracy_m": 12.0,
    "embedding": [128 angka dari onnxruntime-web], "liveness": 0.93, "device_info": "Android 13; Chrome 128" }
  ```
- **Response 200:** `{"results": [{"client_event_id", "result": "accepted"|"duplicate"|"rejected", "code", "message", "attendance": {…}|null}]}` — satu hasil per kejadian, urutan sama. Kejadian diproses dan disimpan sendiri-sendiri.
- **Pemeriksaan per kejadian** (urutan): isian lengkap (`invalid_event`); `client_event_id` sudah tersimpan → `duplicate` (data yang sama, tanpa ganda; milik guru lain → `invalid_event`); wajah terekam (`face_not_enrolled`); `captured_at` ≤ sekarang + 5 menit (`captured_in_future`); umur ≤ `max_sync_age_hours` (`too_old`, bawaan 24 jam); jam `captured_at` (zona sekolah) dalam jam absen (`outside_checkin_hours`); belum ada absen tanggal itu (`already_checked_in`); nonce `off-` milik guru, **tanggal = tanggal `captured_at`**, belum dipakai (`invalid_nonce`, `nonce_used`; langsung ditandai terpakai); akurasi GPS (`gps_inaccurate`); jarak haversine (`outside_radius`); liveness ≥ ambang (`liveness_failed`); kemiripan embedding dengan sampel ≥ **0,995** → `embedding_replayed` (salinan data terdaftar, bukan tangkapan kamera); kemiripan < ambang → `face_mismatch`.
- **Disimpan:** `source = offline`, `check_in_at` = `captured_at` = waktu foto di HP, status hadir/terlambat **dari `captured_at`**, `synced_at` = waktu server, `synced_late = 1` bila diterima setelah `teacher_checkin_end` hari itu (atau hari berikutnya), `liveness_score`, jarak, `device_info`.
- **Log audit setiap kejadian:** `teacher_checkin` (`source = offline`, `client_event_id`, status, jarak, liveness, kemiripan, `synced_late`) atau `teacher_checkin_failed` (`source = offline`, `client_event_id`, `reason`, skor/jarak).
- **Pesan:** sama dengan API-29 untuk alasan yang sama; tambahan: "Gagal: Absen tanpa internet lebih dari 24 jam baru terkirim, tidak bisa diterima", "Gagal: Jam di perangkat tidak wajar (di masa depan)", "Gagal: Data wajah tidak wajar (sama persis dengan data terdaftar)", "Gagal: Data absen tidak lengkap atau rusak". Berhasil: "Berhasil: Absen tanpa internet pukul 06.45 WIB tersimpan (Hadir)".
- **Kode spesifikasi (API-30/31):** SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05, SB9-NF-06, SB9-NF-07.
- **Tes:** `backend/tests/test_offline.py` (36 tes, model ML asli untuk embedding).

---

## API-24, API-32..38 — Sesi kelas dan pindai kartu siswa (F-12)

Alur S04: guru memilih kelas (API-24) → buka sesi hari ini (API-33) → unduh bundel (API-35) → setiap kartu dicocokkan di HP lalu dikirim (API-36, online langsung; tanpa internet lewat antrean) → koreksi manual bila perlu (API-37) → tutup sesi (API-38). Satu sesi per kelas per tanggal sekolah. Kehadiran siswa hanya tercatat lewat guru (SB9-C-02). Keputusan: D-46.

### API-24 — Kelas untuk guru
- **Method / path:** `GET /api/teacher/classes` — **Peran:** Guru.
- **Response 200:** `{"date": "2026-12-11", "items": [{"id", "name", "grade", "is_homeroom", "homeroom_teacher_name", "student_count", "session": {"id", "status"}|null}]}`. Kelas wali di atas, lalu kelas lain urut nama (guru pengganti, C200 UC-03 "lintas kelas"). `student_count` = siswa aktif; `session` = sesi kelas itu hari ini.
- **Kode error:** 404 `teacher_profile_not_found`.

### API-32 — Daftar sesi
- **Method / path:** `GET /api/student-sessions?date=YYYY-MM-DD&classroom_id=` — **Peran:** Guru, Admin. `date` bawaan = hari ini (zona sekolah).
- **Response 200:** `{"date", "items": [Sesi]}` urut nama kelas. **Sesi** = `{"id", "date", "status": "open"|"closed", "classroom": {"id", "name", "grade"}, "opened_by": "<nama guru>", "opened_at", "closed_at"|null, "counts": {"hadir", "terlambat", "sakit", "izin", "alpa", "belum", "total"}}`. `belum` = siswa tanpa catatan; `total` = jumlah siswa di daftar.

### API-33 — Buka sesi
- **Method / path:** `POST /api/student-sessions/open` — **Peran:** Guru (wali kelas atau guru pengganti).
- **Request:** `{"classroom_id": 3}`.
- **Response:** 201 Sesi baru (tanggal sekolah hari ini, `opened_by_teacher_id` = guru itu). Bila kelas itu sudah punya sesi **terbuka** hari ini → **200** sesi yang sama (dua HP/guru memakai sesi yang sama).
- **Kode error:** 422 `invalid_field` (`classroom_id` kosong), 404 `classroom_not_found`, 409 `session_closed` ("Gagal: Sesi kelas 1A hari ini sudah ditutup. Ubah status siswa lewat daftar sesi."), 404 `teacher_profile_not_found`.
- **Log audit:** `student_session_opened` (`session_id`, `classroom_id`, `date`, IP, user agent).

### API-34 — Detail sesi + daftar siswa
- **Method / path:** `GET /api/student-sessions/{session_id}` — **Peran:** Guru, Admin.
- **Response 200:** Sesi + `"timezone"`, `"student_late_after"`, `"students": [{"student_id", "nis", "full_name", "status"|null, "method": "qr"|"manual"|"auto"|null, "scanned_at"|null, "scanned_by": "<nama guru>"|null, "note"|null}]` urut nama. Daftar = siswa aktif di kelas itu + siswa yang sudah punya catatan di sesi ini. Kode kartu tidak pernah dikirim.
- **Kode error:** 404 `session_not_found`.

### API-35 — Bundel offline
- **Method / path:** `GET /api/student-sessions/{session_id}/offline-bundle` — **Peran:** Guru.
- **Response 200:**
  ```json
  { "session": { "…Sesi…" }, "timezone": "Asia/Jakarta", "student_late_after": "07:00",
    "generated_at": "2026-12-10T23:50:00Z",
    "hash": "sha256(sb9-session:<session_id>:<qr_token>)",
    "students": [{"student_id": 7, "nis": "2026001", "full_name": "Ahmad", "token_hash": "<64 hex>", "status": null}] }
  ```
- **D-46:** C300 menulis "roster + QR token". Yang dikirim adalah **hash SHA-256 kode kartu per sesi**, bukan kode asli, agar kode kartu (D-36) tidak tersalin ke HP. HP menghitung hash yang sama dari isi QR (Web Crypto) untuk mencocokkan nama siswa tanpa internet. Hash berbeda di setiap sesi.
- Hanya siswa aktif di kelas itu.

### API-36 — Kirim hasil pindai (online dan offline)
- **Method / path:** `POST /api/student-sessions/{session_id}/sync` — **Peran:** Guru.
- **Request:** `{"events": [ … 1–100 kejadian … ]}` (0 atau > 100 → 422). Satu kejadian: `{"client_event_id": "<UUID>", "qr_token": "<isi QR>", "scanned_at": "2026-12-10T23:51:00Z", "device_info": "Android 13; Chrome 128"}`. Online: satu kejadian per kartu; offline: isi antrean.
- **Response 200:** `{"results": [{"client_event_id", "result": "recorded"|"duplicate"|"rejected", "code", "message", "student": {"id", "nis", "full_name"}|null, "attendance": {"status", "method", "scanned_at"}|null}], "counts": {…}}`. Setiap kejadian disimpan dalam savepoint sendiri; urutan hasil = urutan kiriman.
- **Pemeriksaan per kejadian** (urutan):

  | Kode | Hasil | Arti / pesan |
  |---|---|---|
  | `invalid_event` | rejected | Isian kosong/rusak (`client_event_id` 8–80 karakter `[A-Za-z0-9._:-]`, `qr_token` ≤ 80, `scanned_at`) |
  | `duplicate` | duplicate | `client_event_id` sudah tersimpan → data yang sama, tanpa baris ganda |
  | `scanned_in_future` | rejected | `scanned_at` > jam server + 5 menit |
  | `wrong_date` | rejected | Tanggal `scanned_at` (zona sekolah) ≠ tanggal sesi |
  | `invalid_code` | rejected | "Gagal: Kode barcode tidak valid atau tidak terdaftar" (C200 Fitur 3; termasuk siswa nonaktif) |
  | `other_class` | rejected | "Gagal: Ahmad terdaftar di kelas 2B, bukan kelas 1A" |
  | `session_closed` | rejected | Sesi sudah ditutup dan `scanned_at` setelah `closed_at` |
  | `already_scanned` | duplicate | "Peringatan: Ahmad sudah tercatat hadir hari ini" (C200 UC-03 6e–6f) |
  | `recorded` | recorded | "Berhasil: Ahmad tercatat hadir pukul 06.51 WIB" |

- **Disimpan:** `method = qr`, `status` = `hadir`, atau `terlambat` bila jam:menit `scanned_at` > `student_late_after`; `scanned_at` = waktu pindai di HP; `scanned_by_teacher_id` = guru pengirim (SB9-NF-07: ID pemindai); `device_info` (atau user agent); `synced_at` = waktu server; `synced_late = 1` bila diterima setelah sesi ditutup atau setelah tanggal sesi.
- **Pindaian offline setelah sesi ditutup:** bila `scanned_at` ≤ `closed_at` dan siswa itu hanya punya status otomatis (`method = auto`), status otomatis diganti hasil pindai. Status manual tidak ditimpa.
- **Log audit:** satu baris `student_scan_synced` per kiriman (`session_id`, `classroom_id`, jumlah `recorded`/`duplicate`, daftar `rejected` berisi `client_event_id` + `code`, IP, user agent). Jejak per siswa ada di baris `student_attendances` (pemindai, perangkat, waktu).
- **Kinerja (SB9-NF-03):** satu kartu < 1 detik di server (`test_sync_performance_one_second_per_card`).

### API-37 — Ubah status manual
- **Method / path:** `PATCH /api/student-sessions/{session_id}/attendance/{student_id}` — **Peran:** Guru, Admin (Tabel 3.7: Admin TU "koreksi status izin/sakit").
- **Request:** `{"status": "hadir"|"terlambat"|"sakit"|"izin"|"alpa", "note": "Surat dokter"}` (`note` opsional, ≤ 255).
- **Response 200:** satu baris daftar siswa (bentuk API-34). Baris baru dibuat bila belum ada (`client_event_id` = `manual-<hex>`); `method` menjadi `manual`; guru pengubah dicatat di `scanned_by_teacher_id` (Admin: tidak diubah). Boleh juga setelah sesi ditutup.
- **Kode error:** 422 `invalid_field` (`status`, `note`), 404 `session_not_found`, 404 `student_not_in_session`.
- **Log audit:** `student_attendance_updated` (`session_id`, `student_id`, `old_status`, `new_status`, `note`, IP, user agent).

### API-38 — Tutup sesi
- **Method / path:** `POST /api/student-sessions/{session_id}/close` — **Peran:** Guru, Admin.
- **Response 200:** Sesi (status `closed`, `closed_at`) + `"auto_marked": 3`.
- Siswa di daftar yang belum punya catatan diberi `school_settings.unscanned_default_status` (bawaan `alpa`), `method = auto`, `scanned_at`/`scanned_by_teacher_id` kosong, `client_event_id` = `auto-<sesi>-<siswa>`.
- **Kode error:** 404 `session_not_found`, 409 `session_closed`.
- **Log audit:** `student_session_closed` (`session_id`, `classroom_id`, `auto_marked`, `auto_status`, IP, user agent).
- **Penutupan otomatis (F-23):** sesi yang lupa ditutup guru ditutup penjadwal server memakai jalur yang sama (`app/services/sessions.py: auto_close_due_sessions`), dengan `actor_user_id = null` dan detail tambahan `auto_closed: true` serta `reason`. Jam dan aktif/mati diatur di API-21 (`session_auto_close_enabled`, `session_auto_close_time`), bawaan aktif pukul `17:00` waktu sekolah.

- **Kode spesifikasi (API-24, 32..38):** SB9-F-03, SB9-F-05, SB9-F-06, SB9-NF-03, SB9-NF-07, SB9-C-02.
- **Tes:** `backend/tests/test_sessions.py` (42 tes).

---

## API-14 — Cetak kartu QR siswa (F-13)

- **Method / path:** `GET /api/admin/classes/{classroom_id}/qr-cards.pdf` — **Peran:** Admin.
- **Query:** `student_id` (opsional, boleh berulang, maks. 200): hanya siswa terpilih, mis. kartu pengganti setelah kode dibuat ulang lewat API-17 (C200 Fitur 4: "per rombongan dan per orangan"). Tanpa `student_id` = semua siswa **aktif** kelas itu.
- **Response 200:** berkas PDF (`application/pdf`), bukan JSON.
  - Header:
    - `Content-Disposition: attachment; filename="kartu-qr-4A.pdf"`, atau `kartu-qr-4A-2-siswa.pdf` untuk siswa terpilih. Nama kelas dibersihkan ke `[A-Za-z0-9_-]`.
    - `Cache-Control: no-store`.
    - `X-Card-Count: 10`.
  - CORS membuka `Content-Disposition` dan `X-Card-Count` ke frontend.
- **Isi PDF:**
  - Kertas A4 tegak, **8 kartu per lembar** (2 kolom × 4 baris).
  - Kartu seukuran KTP (85,6 × 54 mm), siap digunting dan dilaminasi.
  - Siswa urut nama.
  - Isi tiap kartu:
    - header biru bahari berisi logo sekolah (`SCHOOL_LOGO_PATH`; tanpa logo: lingkaran "SD BM9"), "SD BAHARI MUHAMMADIYAH 9", dan "KARTU PRESENSI SISWA";
    - garis pink;
    - nama (dikecilkan atau dibungkus sampai 3 baris);
    - "NIS …";
    - badge pink "Kelas 4A";
    - QR berisi `students.qr_token`.
  - QR digambar sebagai vektor, koreksi galat Q, zona tenang 4 modul, ±33 mm. **Kode kartu tidak ditulis sebagai teks.**
- **Kode error:**
  - 404 `classroom_not_found`.
  - 422 `no_students`: "Gagal: Tidak ada data siswa pada kelas yang dipilih" (C200 Fitur 4, skenario negatif). Terjadi bila kelas tidak punya siswa aktif.
  - 422 `invalid_field` (`student_id`): siswa terpilih bukan siswa aktif kelas itu, atau lebih dari 200 siswa.
- **Log audit:** `qr_cards_printed` dengan `classroom_id`, `classroom_name`, `cards`, `pages`, `selected`, `student_ids` (bila terpilih), IP, dan user agent. **Kode kartu tidak dicatat.**
- **Kinerja (SB9-F-04):** 40 siswa (5 lembar) jauh di bawah 5 detik (`test_api14_maksimal_5_detik_untuk_40_siswa`).
- **Kode spesifikasi:** SB9-F-04, SB9-NF-07.
- **Tes:** `backend/tests/test_qr_cards.py`. PDF dirender lalu QR didekode dengan ZXing dan jsQR, dekoder yang sama dengan S04.

---

## API-39..43 — Laporan rekap (F-14)

Rekap kehadiran guru per rentang tanggal dan siswa per bulan per kelas, dalam bentuk JSON (untuk layar S08 / Rekap Kelas) dan unduhan xlsx/pdf (C200 Fitur 5, UC-05). Angka di JSON dan di berkas berasal dari satu fungsi (`app/services/reports.py`). Keputusan: D-48.

**Hak akses:** Admin TU dan Kepala Sekolah membuka semua laporan. Guru hanya membuka laporan siswa (API-39, 42, 43) untuk **kelas walinya**; kelas lain → 403 `not_homeroom` "Gagal: Anda hanya bisa melihat rekap kelas wali Anda". Laporan guru (API-40/41) untuk Guru → 403.

### API-39 — Kelas untuk filter laporan
- **Method / path:** `GET /api/reports/classes`.
- **Response 200:** `{"items": [{"id", "name", "grade", "homeroom_teacher_name", "active_student_count"}]}`, urut tingkat lalu nama. Guru: hanya kelas walinya (bisa kosong).

### API-40 — Rekap guru atau karyawan (JSON)
- **Method / path:** `GET /api/reports/teachers?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&teacher_id=&group=`.
- **`group` (D-59):** `guru` (bawaan; akun peran `guru` dan `kepsek`) atau `karyawan` (akun peran `karyawan`). Kedua rekap terpisah: rekap guru tidak memuat karyawan dan sebaliknya. Nilai lain → 422 `invalid_field` (`field: group`) "Gagal: Jenis rekap harus guru atau karyawan".
- **Bawaan:** `date_from` = tanggal 1 bulan ini, `date_to` = hari ini (zona sekolah). Rekap harian: `date_from` = `date_to`.
- **Hari efektif (D-48):** tanggal di rentang itu yang punya minimal satu absen guru atau satu sesi kelas. Per guru, hari dihitung mulai tanggal akunnya dibuat. Hari efektif tanpa absen = `alpa`.
- **Response 200:**
  ```json
  { "date_from": "2026-12-01", "date_to": "2026-12-05", "timezone": "Asia/Jakarta",
    "school_days": ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
    "has_data": true, "message": null,
    "items": [{"teacher_id": 1, "nip": "1987…", "full_name": "Budi Santoso", "is_active": true,
               "days": 4, "hadir": 2, "terlambat": 1, "alpa": 1, "percent": 75.0,
               "average_check_in": "06.52"}],
    "totals": {"days": 14, "hadir": 4, "terlambat": 2, "alpa": 8, "percent": 42.9},
    "days": null }
  ```
  - `percent` = (hadir + terlambat) / hari × 100, 1 desimal; `null` bila 0 hari.
  - `average_check_in` = rata-rata jam masuk (zona sekolah).
  - Guru nonaktif tampil bila punya absen di rentang itu.
  - Dengan `teacher_id`: `items` berisi satu guru dan `days` = `[{"date", "status": "hadir"|"terlambat"|"alpa", "check_in": "06.50"|null, "source": "online"|"offline"|null}]`.
  - Tanpa data: `has_data: false`, `message: "Data presensi tidak ditemukan"` (C200 UC-05 4b).
- **Kode error:**
  - 422 `invalid_date_range` (`field: date_from`): "Gagal: Rentang tanggal awal tidak boleh melebihi tanggal akhir" (C200 Fitur 5), atau rentang lebih dari 366 hari;
  - 404 `teacher_not_found`: `teacher_id` tidak ada atau bukan anggota `group` itu ("Gagal: Data guru tidak ditemukan" / "Gagal: Data karyawan tidak ditemukan");
  - 422 `invalid_field` (`group`).

### API-41 — Unduh rekap guru atau karyawan
- **Method / path:** `GET /api/reports/teachers/export?format=xlsx|pdf&date_from=&date_to=&teacher_id=&group=` (`group` sama dengan API-40, D-59).
- **Response 200:** berkas `rekap-guru-<dari>_<sampai>.xlsx|pdf` atau `rekap-karyawan-<dari>_<sampai>.xlsx|pdf`, `Cache-Control: no-store`. Judul berkas "REKAP KEHADIRAN GURU" / "REKAP KEHADIRAN KARYAWAN".
  - xlsx: sheet **"Rekap Guru"** atau **"Rekap Karyawan"** (No, Nama, NBM, Hari efektif, Hadir, Terlambat, Alpa, % Kehadiran, Rata-rata jam masuk, baris Jumlah) dan **"Harian"** (H/T/A per hari efektif).
  - pdf: A4 mendatar, ringkasan dan matriks harian bila ≤ 31 hari efektif.
- **Kode error:**
  - 404 `no_data` "Data presensi tidak ditemukan" (berkas tidak dibuat);
  - 422 `invalid_field` (`format`, `group`), `invalid_date_range`.
- **Log audit:** `report_downloaded` (`report: "teachers"`, `group` (`guru`/`karyawan`), `format`, `date_from`, `date_to`, `teacher_id`, `rows`, IP, user agent).
- **Kinerja:** 1 tahun (30 guru × 250 hari) xlsx ±0,5 detik, pdf ±0,25 detik (target ≤ 4 detik).

### API-42 — Rekap siswa per bulan (JSON)
- **Method / path:** `GET /api/reports/students?month=YYYY-MM&classroom_id=` (`classroom_id` wajib; `month` bawaan bulan ini).
- **Response 200:**
  ```json
  { "month": "2026-12", "timezone": "Asia/Jakarta",
    "classroom": {"id": 4, "name": "4A", "grade": "4", "homeroom_teacher_name": "Budi Santoso"},
    "days": [{"date": "2026-12-01", "session_id": 9, "status": "closed",
              "counts": {"hadir": 1, "terlambat": 1, "sakit": 1, "izin": 0, "alpa": 1, "belum": 0}}],
    "items": [{"student_id": 7, "nis": "2024001", "full_name": "Ani Rahma", "is_active": true,
               "statuses": ["hadir", "hadir", "terlambat"],
               "counts": {"hadir": 2, "terlambat": 1, "sakit": 0, "izin": 0, "alpa": 0, "belum": 0},
               "days": 3, "percent": 100.0}],
    "totals": {"hadir": 5, "terlambat": 2, "sakit": 1, "izin": 1, "alpa": 2, "belum": 2,
               "days": 13, "percent": 53.8},
    "has_data": true, "message": null }
  ```
  - `days` = sesi kelas itu di bulan itu.
  - `statuses[i]` = status siswa di sesi ke-i:
    - `belum` = sesi masih dibuka dan siswa aktif belum dipindai;
    - `null` = siswa belum terdaftar di kelas itu saat sesi ditutup (tidak dihitung).
  - Siswa = siswa aktif kelas itu ditambah siswa yang punya catatan di sesi-sesi itu (pindahan/nonaktif).
  - Kode kartu tidak pernah dikirim.
- **Kode error:**
  - 422 `invalid_field` (`classroom_id` kosong; `month` bukan `YYYY-MM`);
  - 404 `classroom_not_found`;
  - 403 `not_homeroom` (Guru, kelas lain).

### API-43 — Unduh rekap siswa
- **Method / path:** `GET /api/reports/students/export?format=xlsx|pdf&month=&classroom_id=`.
- **Response 200:** berkas `rekap-siswa-<kelas>-<YYYY-MM>.xlsx|pdf`, `no-store`.
  - xlsx: sheet **"Rekap Siswa"** (No, NIS, Nama, satu kolom per tanggal sesi dengan kode H/T/S/I/A/-, lalu H, T, S, I, A, Belum, % Kehadiran, baris Jumlah) dan **"Per Hari"**.
  - pdf: matriks yang sama, A4 mendatar, kode A merah, T kuning, S/I biru.
- **Kode error:** sama dengan API-42, ditambah 404 `no_data` dan 422 `format`.
- **Log audit:** `report_downloaded` (`report: "students"`, `format`, `month`, `classroom_id`, `classroom_name`, `rows`, IP, user agent).
- **Kinerja:** kelas 40 siswa (riwayat 1 tahun di database), unduh satu bulan: xlsx ±0,13 detik, pdf ±0,06 detik.

- **Excel aman:** semua teks (nama, NIS) ditulis sebagai teks, sehingga nama seperti `=HYPERLINK(...)` tidak menjadi rumus (formula injection).
- **Kode spesifikasi (API-39..43):** SB9-F-05, SB9-D-08, SB9-NF-07, SDBM-UI-05.
- **Tes:** `backend/tests/test_reports.py` (23 tes; angka dibandingkan dengan perhitungan manual di docstring fixture `data`).

---

## API-44 — Ringkasan dashboard (F-15)

Ringkasan kehadiran satu tanggal untuk layar S05 (C200 Fitur 5 "dashboard terpusat… grafik persentase kehadiran harian"). Satu aturan dipakai untuk kartu ringkasan dan setiap titik tren, sehingga titik tren tanggal itu sama dengan kartunya (`app/services/dashboard.py`). Keputusan: D-49 (melanjutkan D-48).

- **Method / path:** `GET /api/dashboard/summary?date=YYYY-MM-DD`.
- **Peran:** Admin TU, Kepala Sekolah (Tabel 3.7). Guru → 403.
- **Bawaan:** `date` = hari ini (zona sekolah). Tanggal setelah hari ini ditolak.
- **Aturan guru (per tanggal):**
  - dihitung: guru aktif yang akunnya sudah dibuat pada tanggal itu, ditambah guru nonaktif yang punya absen pada tanggal itu;
  - tanpa absen: `belum_absen` bila tanggal itu hari ini dan jam sekarang < `teacher_checkin_end` (`checkin_open: true`); selain itu `alpa`, **hanya pada hari sekolah** (tanggal yang punya absen guru atau sesi kelas);
  - tanggal tanpa kegiatan (bukan hari sekolah, jam absen tidak buka): `school_day: false`, `has_data: false`, `message` "Data presensi tidak ditemukan", semua jumlah 0, `percent: null`.
- **Guru dan karyawan terpisah (D-60):** `teachers` = peran `guru` dan `kepsek`; `employees` = peran `karyawan`. Keduanya memakai aturan di atas. Hari sekolah tetap satu definisi untuk seluruh sekolah.
- **Aturan siswa (per tanggal, per kelas):** sesi tertutup = jumlah catatan per status; sesi terbuka = catatan + siswa aktif kelas itu yang belum dipindai (`belum`); kelas tanpa sesi: hari ini → semua siswa aktif `belum`, tanggal lewat → tidak dihitung (`total: 0`).
- **%** = (hadir + terlambat) / jumlah yang dihitung × 100, satu desimal; `null` bila tidak ada yang dihitung.
- **Response 200** (`Cache-Control: no-store`):
  ```json
  { "date": "2026-12-04", "timezone": "Asia/Jakarta", "is_today": false,
    "checkin_open": false, "checkin_end": "09:00", "school_day": true,
    "has_data": true, "message": null,
    "teachers": { "total": 3, "hadir": 2, "terlambat": 0, "alpa": 1, "belum_absen": 0,
                  "percent": 66.7,
                  "missing": [{"teacher_id": 4, "full_name": "Dewi Lestari", "status": "alpa"}] },
    "employees": { "total": 2, "hadir": 0, "terlambat": 1, "alpa": 1, "belum_absen": 0,
                   "percent": 50.0,
                   "missing": [{"teacher_id": 22, "full_name": "Sinta Maharani", "status": "alpa"}] },
    "students": { "hadir": 1, "terlambat": 1, "sakit": 0, "izin": 0, "alpa": 0, "belum": 2,
                  "total": 4, "percent": 50.0 },
    "sessions": { "classes": 2, "open": 1, "closed": 0, "not_opened": 1 },
    "classes": [ { "id": 1, "name": "4A", "grade": "4", "homeroom_teacher_name": "Budi Santoso",
                   "active_students": 4, "session_id": 12, "session_status": "open",
                   "counts": {"hadir": 1, "terlambat": 1, "sakit": 0, "izin": 0, "alpa": 0, "belum": 2},
                   "total": 4, "percent": 50.0 } ],
    "trend": { "month": "2026-12",
               "days": [ {"date": "2026-12-01", "teachers_percent": 100.0, "employees_percent": 50.0,
                          "students_percent": 60.0},
                         {"date": "2026-12-02", "teachers_percent": 50.0, "employees_percent": 0.0,
                          "students_percent": null} ] } }
  ```
  - `missing`: guru (di `teachers`) atau karyawan (di `employees`) yang belum absen / alpa pada tanggal itu, urut nama. `teacher_id` = id `teacher_profiles`.
  - `employees`: tanpa karyawan yang dihitung → semua 0, `percent: null`, `missing: []`.
  - `classes`: semua kelas, urut tingkat lalu nama; `session_status` `open`/`closed`/`null` (belum dibuka).
  - `trend.days`: hari sekolah bulan itu dari tanggal 1 sampai `date`; `students_percent: null` bila hari itu tidak ada sesi kelas; `employees_percent: null` bila tidak ada karyawan yang dihitung.
- **Kode error:** 422 `invalid_field` `date` ("Gagal: Tanggal harus berformat YYYY-MM-DD, mis. 2026-12-04" atau "Gagal: Tanggal tidak boleh melewati hari ini"); 401; 403 `forbidden` (Guru); 503 `settings_missing`.
- **Log audit:** tidak ada (hanya baca, bukan unduhan).
- **Kinerja:** data satu bulan sekolah (30 guru, 12 kelas × 28 siswa, 22 hari: 660 absen guru, 264 sesi, 7.392 status siswa) ±0,08 detik per permintaan.
- **Kode spesifikasi:** SB9-F-05, SB9-D-08, SB9-NF-04.
- **Tes:** `backend/tests/test_dashboard.py` (19 tes; angka dibandingkan dengan perhitungan manual di docstring fixture `data` dan `staff`).

---

## API-45/46 — Peringkat datang paling awal (F-16)

Peringkat guru, karyawan, atau siswa yang paling sering datang awal dalam satu periode (layar S05, S08 tab "Paling Awal", S02). Kode spesifikasi sementara **SB9-F-10** (D-03). API-45/46 belum ada di C300 Tabel 3.5 (ditambahkan BUILD_PLAN F-16). Keputusan: D-50, D-60. Kode: `app/api/early_arrivals.py`, `app/services/early_arrivals.py`.

**Aturan hitung**
- **Kelompok staf (D-60):** `type=teacher` = peran `guru` dan `kepsek`; `type=employee` = peran `karyawan`.
- **Jam datang guru/karyawan** = `captured_at` (absen tanpa internet: jam di HP) bila ada, selain itu `check_in_at`.
- **Jam datang siswa** = `scanned_at` dengan `method = qr`, yaitu jam guru memindai kartu di kelas, bukan jam tiba di gerbang. Status manual/otomatis tidak punya jam datang dan tidak dihitung.
- **Datang awal** = jam:menit datang ≤ batas terlambat (`teacher_late_after` / `student_late_after` di `school_settings`). Aturannya sama dengan status hadir (D-44), jadi tepat 07.00 masih awal.
- **Hari hadir** = tanggal yang punya jam datang. `early_percent` = hari datang awal / hari hadir × 100 (1 desimal).
- **Peringkat:**
  - diurutkan dari hari datang awal terbanyak;
  - bila seri, rata-rata jam datang (detik) paling pagi di atas;
  - bila masih sama persis, peringkatnya sama (1, 2, 2, 4) dan diurutkan menurut nama.
- Hanya orang **aktif** yang punya minimal 1 hari datang awal yang diperingkat.
- **Periode:**
  - tanggal acuan = hari ini (tanpa `month` atau bulan berjalan), atau tanggal terakhir bulan `month`;
  - `week` = Senin–Minggu yang memuat tanggal acuan;
  - `month` = bulan tanggal acuan;
  - `semester` = Juli–Desember (ganjil) atau Januari–Juni (genap);
  - akhir rentang tidak melewati hari ini.

### API-45 — Peringkat (JSON)
- **Method / path:** `GET /api/reports/early-arrivals?type=teacher|employee|student&period=week|month|semester&month=YYYY-MM&classroom_id=&limit=10`.
- **Peran:**
  - Admin TU dan Kepala Sekolah: semua.
  - Guru + `type=teacher`: `items` kosong, hanya `me` (posisinya sendiri; `rank: null` bila belum pernah datang awal).
  - Karyawan + `type=employee`: sama, posisinya sendiri di peringkat karyawan (D-60).
  - Guru + `type=employee` atau Karyawan + `type=teacher`: 403 `other_group`.
  - Karyawan + `type=student`: 403 `not_homeroom` (bukan wali kelas).
  - Guru + `type=student`: hanya siswa kelas walinya. Kelas wali dipilih otomatis bila hanya satu; bila lebih dari satu, `classroom_id` wajib.
- **Query:** `type` wajib. `period` bawaan `month`. `month` bawaan bulan berjalan dan tidak boleh melewatinya. `classroom_id` hanya untuk `student` (kosong = seluruh sekolah untuk Admin/Kepsek). `limit` 1–100, bawaan 10.
- **Response 200:**
  ```json
  { "type": "teacher", "period": "month", "date_from": "2026-12-01", "date_to": "2026-12-04",
    "timezone": "Asia/Jakarta", "late_after": "07:00", "classroom": null,
    "has_data": true, "message": null, "total_ranked": 5,
    "items": [ { "rank": 1, "id": 2, "full_name": "Budi Santoso", "code": "19000002",
                 "classroom_name": null, "early_days": 3, "present_days": 3,
                 "early_percent": 100.0, "average_arrival": "06.35" } ],
    "me": null }
  ```
  - `code` = NBM (guru/karyawan, kolom `nip`) atau NIS (siswa). `classroom_name` diisi untuk siswa.
  - `classroom` = `{id, name}` bila peringkat satu kelas.
  - `total_ranked` = jumlah semua yang diperingkat (sebelum `limit`).
  - Tanpa data: `has_data: false`, `message` "Data presensi tidak ditemukan", `items: []`.
- **Kode error:**
  - 422 `invalid_field` dengan `field`: `type`, `period`, `month` (format salah atau setelah bulan berjalan), `limit`, `classroom_id` (Guru wali lebih dari satu kelas tanpa memilih);
  - 404 `classroom_not_found`;
  - 403 `not_homeroom` ("Gagal: Anda belum menjadi wali kelas", atau kelas lain);
  - 403 `other_group` ("Gagal: Anda hanya bisa melihat posisi Anda di peringkat guru" / "… peringkat karyawan");
  - 401.
  - Pesan `type` salah: "Gagal: Jenis peringkat harus teacher (guru), employee (karyawan), atau student (siswa)".
- **Log audit:** tidak ada (hanya baca).
- **Kinerja (SB9-NF-11):** 100.000 status siswa + 20.000 absen guru: peringkat siswa satu semester 0,40–0,46 detik, guru 0,08 detik (target ≤ 2 detik). Dihitung di database (GROUP BY) dengan indeks dari migrasi `0002`.

### API-46 — Unduh peringkat
- **Method / path:** `GET /api/reports/early-arrivals/export?type=&format=xlsx|pdf&period=&month=&classroom_id=`.
- **Peran:** Admin TU, Kepala Sekolah; Guru hanya `type=student` kelas walinya. Guru dan Karyawan dengan `type=teacher`/`employee` → 403 `forbidden` ("Gagal: Guru dan karyawan tidak dapat mengunduh peringkat guru atau karyawan").
- **Isi:** semua yang diperingkat (tanpa `limit`), angka sama dengan API-45.
  - Excel: sheet "Paling Awal". Judul "PERINGKAT DATANG PALING AWAL — GURU/KARYAWAN/SISWA", periode, batas datang awal, keterangan jam pindai untuk siswa. Kolom: Peringkat, Nama, NBM/NIS, (Kelas), Hari datang awal, Hari hadir, % datang awal, Rata-rata jam datang.
  - PDF: A4 mendatar, peringkat 1–3 ditandai pink (accent).
- **Nama berkas:** `paling-awal-guru-<dari>_<sampai>.xlsx`, `paling-awal-karyawan-<dari>_<sampai>.xlsx`, `paling-awal-siswa[-<kelas>]-<dari>_<sampai>.pdf`. Header `Cache-Control: no-store`.
- **Kode error:** 422 `format` / isian seperti API-45; 404 `no_data` (tanpa berkas); 403.
- **Log audit:** `report_downloaded` `{report: "early_arrivals", type, format, period, date_from, date_to, classroom_id, rows, ip, user_agent}`.
- **Kinerja (SB9-F-05 ≤ 4 detik):** 500 siswa satu semester (100.000 data): xlsx 0,83 detik, pdf 0,99 detik.
- **Kode spesifikasi:** SB9-F-10 (sementara), SB9-F-05, SB9-NF-11, SDBM-UI-05.
- **Tes:** `backend/tests/test_early_arrivals.py` (25 tes; angka dibandingkan dengan hitungan manual di docstring fixture `data`).

---

## API-47 — Kenaikan kelas / kelulusan siswa (F-22)

- **Method / path:** `POST /api/admin/classes/{classroom_id}/promote` — **Peran:** Admin TU.
- **Request:**
  ```json
  { "target_classroom_id": 12, "student_ids": [31, 32, 33], "confirm_nonempty": false }
  ```
  - `target_classroom_id` kosong/null = siswa terpilih **lulus** (dinonaktifkan, tanpa kelas).
  - `student_ids` wajib 1–500 siswa, semuanya anggota **aktif** kelas asal.
  - `confirm_nonempty` = `true` diperlukan bila kelas tujuan masih berisi siswa aktif (mis. naik dari kelas tertinggi lebih dulu agar dua angkatan tidak tercampur).
- **Response 200:**
  ```json
  { "moved": 3, "graduated": false, "target": {"id": 12, "name": "5A"}, "remaining": 24,
    "message": "Berhasil: 3 siswa naik ke kelas 5A" }
  ```
  `remaining` = siswa aktif yang masih tinggal di kelas asal (tidak dipilih = tinggal kelas).
- **Kode error:** 404 `classroom_not_found` (kelas asal), 422 `invalid_field`:
  - `student_ids`: "Gagal: Pilih minimal satu siswa", "Gagal: Maksimal 500 siswa sekali proses", "Gagal: Ada siswa yang bukan anggota aktif kelas ini";
  - `target_classroom_id`: "Gagal: Kelas tujuan harus berbeda dari kelas asal", "Gagal: Kelas tujuan tidak ditemukan";
  - 403 `forbidden` untuk Kepala Sekolah dan Guru.
- **Kode 409 `target_not_empty`:** "Gagal: Kelas {nama} masih berisi {n} siswa. Naikkan kelas itu dulu (mulai dari kelas tertinggi), atau centang konfirmasi untuk tetap menggabungkan".
- **Log audit:** `students_promoted` (`from_classroom_id`, `from_name`, `to_classroom_id`, `to_name`, `graduated`, `student_ids`, `count`, IP, user agent), satu baris per proses.
- **Kode spesifikasi:** SB9-F-06 (C300 3.2 `students`, Tabel 3.5 Admin TU), C200 Fitur 6.
- **Keputusan:** D-56.
- **Tes:** `backend/tests/test_promotion.py` (naik sebagian, lulus, konfirmasi kelas tujuan berisi, hak akses, validasi).

---

## API-20/21 — Pengaturan sekolah (F-07)

Satu baris `school_settings` (id = 1, dibuat seed). Batas nilai C200 ditulis sekali di `backend/app/core/settings_limits.py` dan dikirim di API-20 (`limits`), sehingga frontend tidak menulis angka sendiri (AGENTS.md 6.2, D-38).

| Kolom | Aturan API-21 | Pesan bila salah (`field`) | Kode |
|---|---|---|---|
| `school_name` | wajib, ≤ 160 karakter | "Gagal: Nama sekolah maksimal 160 karakter" | SB9-D-01 |
| `latitude`, `longitude` | wajib; −90..90 dan −180..180; tidak boleh (0, 0) | "Gagal: Lintang harus antara -90 dan 90" / "Gagal: Bujur harus antara -180 dan 180" / "Gagal: Koordinat 0, 0 bukan lokasi sekolah. Isi titik sekolah yang benar" | SB9-F-01, SB9-C-03 |
| `radius_m` | bilangan bulat **10–100** (C200: ≤ 100 m) | "Gagal: Radius harus antara 10 dan 100 meter" / "Gagal: Radius harus bilangan bulat" | SB9-F-01 |
| `max_accuracy_m` | bilangan bulat 5–100 | "Gagal: Batas akurasi GPS harus antara 5 dan 100 meter" | SB9-F-01 |
| `teacher_checkin_start`, `teacher_checkin_end`, `teacher_late_after`, `student_late_after` | `HH:MM` (00:00–23:59, "7:05" dirapikan "07:05"), waktu sekolah | "Gagal: Format jam harus JJ:MM, mis. 07:00" | SB9-D-08 |
| (urutan jam guru) | buka < tutup; buka ≤ terlambat ≤ tutup | `teacher_checkin_end`: "Gagal: Jam tutup absen guru harus setelah jam buka"; `teacher_late_after`: "Gagal: Batas terlambat guru harus di antara jam buka dan jam tutup absen" | SB9-D-08 |
| `face_threshold` | **0,60–0,99** (C200: ≥ 0,60) | "Gagal: Ambang kemiripan wajah harus antara 0,60 dan 0,99" | SB9-F-02 |
| `liveness_threshold` | **0,50–0,99** (C200: ≥ 0,50) | "Gagal: Ambang liveness harus antara 0,50 dan 0,99" | SB9-F-07 |
| `max_sync_age_hours` | bilangan bulat 1–72 | "Gagal: Batas umur absen offline harus antara 1 dan 72 jam" | SB9-F-03 (F-11) |
| `timezone` | `Asia/Jakarta` (WIB), `Asia/Makassar` (WITA), `Asia/Jayapura` (WIT) | "Gagal: Zona waktu harus WIB, WITA, atau WIT" | SB9-D-05 |
| `session_auto_close_enabled` | `true`/`false` (aktif/mati) | — | F-23 |
| `session_auto_close_time` | `HH:MM` (00:00–23:59), waktu sekolah; dipakai bila penutupan otomatis aktif | "Gagal: Format jam harus JJ:MM, mis. 07:00" | F-23 |

Kolom kosong → "Gagal: Kolom ini wajib diisi". `unscanned_default_status` hanya dibaca (selalu `alpa`, D-38).

### API-20 — Ambil pengaturan
- **Method / path:** `GET /api/admin/settings` — **Peran:** Admin TU, Kepala Sekolah (baca saja, D-27).
- **Response 200:**
  ```json
  {
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.218542, "longitude": 112.783415,
    "radius_m": 100, "max_accuracy_m": 100,
    "teacher_checkin_start": "06:00", "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00", "student_late_after": "07:00",
    "face_threshold": 0.6, "liveness_threshold": 0.5,
    "unscanned_default_status": "alpa", "max_sync_age_hours": 24,
    "timezone": "Asia/Jakarta",
    "session_auto_close_enabled": true, "session_auto_close_time": "17:00",
    "updated_at": "2026-12-09T01:00:00Z",
    "limits": {
      "radius_m": {"min": 10, "max": 100}, "max_accuracy_m": {"min": 5, "max": 100},
      "face_threshold": {"min": 0.6, "max": 0.99}, "liveness_threshold": {"min": 0.5, "max": 0.99},
      "max_sync_age_hours": {"min": 1, "max": 72}
    },
    "timezones": [{"value": "Asia/Jakarta", "label": "WIB (Asia/Jakarta)"}, {"value": "Asia/Makassar", "label": "WITA (Asia/Makassar)"}, {"value": "Asia/Jayapura", "label": "WIT (Asia/Jayapura)"}]
  }
  ```
- **Kode error:** 401, 403 (guru), 404 `settings_not_found` ("Gagal: Pengaturan sekolah belum disiapkan. Hubungi pengelola server") bila seed belum dijalankan.
- **Catatan penutupan otomatis (F-23):** bila `session_auto_close_enabled` aktif, penjadwal di proses API memeriksa sesi terbuka setiap `AUTO_CLOSE_INTERVAL_SECONDS` (bawaan 60 detik, `AUTO_CLOSE_JOB=false` mematikan penjadwal). Sesi hari ini ditutup setelah `session_auto_close_time`; sesi tanggal sebelumnya yang masih terbuka langsung ditutup. Hasilnya sama dengan API-38, pelaku log = sistem (`actor_user_id` kosong). Bawaan kolom: aktif, `17:00` (migrasi `0003`).

### API-21 — Ubah pengaturan
- **Method / path:** `PUT /api/admin/settings` — **Peran:** Admin TU.
- **Request:** **semua** kolom yang bisa diubah (PUT): `school_name`, `latitude`, `longitude`, `radius_m`, `max_accuracy_m`, empat jam, `face_threshold`, `liveness_threshold`, `max_sync_age_hours`, `timezone`, `session_auto_close_enabled`, `session_auto_close_time`. Kolom lain (mis. `unscanned_default_status`) ditolak 422. Dua kolom penutupan otomatis boleh tidak dikirim (tidak diubah) agar klien lama tetap jalan.
- **Response 200:** bentuk sama dengan API-20 (nilai baru, `updated_at` baru).
- **Log audit:** `settings_updated` dengan `changes` = `{kolom: [lama, baru]}`, `ip`, `user_agent`. Bila tidak ada yang berubah, tidak ada log.
- **Kode error:** 422 `invalid_field` (lihat tabel; satu kolom per respons, yaitu kolom salah yang pertama diperiksa), 422 bawaan FastAPI bila angka berupa teks, 404 `settings_not_found`.
- **Catatan:** zona waktu baru langsung dipakai untuk menampilkan waktu di API-22. Simpan di server dev rata-rata 0,015 s (maks. 0,020 s dari 10 kali; target ≤ 1 s).
- **Kode spesifikasi:** SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-07.
- **Tes:** `backend/tests/test_settings.py`.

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

## Matriks hak akses API-02..API-47

Sumber: kolom "Pengguna" Tabel 3.5 C300, disesuaikan dengan Tabel 3.7 C300 dan C200 SB9-F-05 (D-27), ditambah peran Karyawan (D-58). ✔ = boleh, ✘ = 403. Diuji untuk setiap peran × setiap ID di `backend/tests/test_permissions.py`.

| ID | Endpoint (C300) | Admin | Kepsek | Guru | Karyawan | Catatan |
|---|---|---|---|---|---|---|
| API-02, 03 | auth/me, change-password | ✔ | ✔ | ✔ | ✔ | |
| API-04 | GET admin/teachers | ✔ | ✔ | ✘ | ✘ | Kepsek baca saja (Tabel 3.7) |
| API-05..09 | tambah/ubah/hapus guru, wajah guru | ✔ | ✘ | ✘ | ✘ | |
| API-10 | GET admin/classes | ✔ | ✔ | ✘ | ✘ | Kepsek baca saja |
| API-11..14 | tambah/ubah/hapus kelas, PDF kartu QR | ✔ | ✘ | ✘ | ✘ | |
| API-15 | GET admin/students | ✔ | ✔ | ✘ | ✘ | Kepsek baca saja |
| API-16..19 | tambah/ubah/hapus/impor siswa | ✔ | ✘ | ✘ | ✘ | |
| API-20 | GET admin/settings | ✔ | ✔ | ✘ | ✘ | Kepsek baca saja |
| API-21 | PUT admin/settings | ✔ | ✘ | ✘ | ✘ | |
| API-22 | GET admin/audit-logs | ✔ | ✔ | ✘ | ✘ | Tabel 3.7: kepsek melihat log audit |
| API-23..31 | /api/teacher/* (profil, wajah, absen, offline) | ✘ | ✔ kecuali API-24 | ✔ | ✔ kecuali API-24 | Hanya data pemilik akun. Kepala Sekolah (D-56) dan Karyawan (D-58) memakai profil, wajah, dan absen seperti guru; API-24 (kelas untuk pindai kartu) tetap Guru |
| API-32, 34, 37, 38 | daftar/detail sesi, ubah status manual, tutup sesi | ✔ | ✘ | ✔ | ✘ | Guru: kelas mana pun (wali atau pengganti, D-46) |
| API-33, 35, 36 | buka sesi, bundel offline, kirim pindaian | ✘ | ✘ | ✔ | ✘ | D-46: Tabel 3.7 Admin TU hanya R, U; `opened_by_teacher_id` wajib guru |
| API-39 | GET reports/classes | ✔ | ✔ | ✔ | ✘ | Guru: kelas walinya saja (F-14) |
| API-40, 41 | laporan guru (JSON, unduh) | ✔ | ✔ | ✘ | ✘ | |
| API-42, 43 | laporan siswa (JSON, unduh) | ✔ | ✔ | ✔ | ✘ | Guru: kelas walinya saja (C200 SB9-F-05, F-14) |
| API-44 | GET dashboard/summary | ✔ | ✔ | ✘ | ✘ | |
| API-45, 46 | peringkat paling awal (JSON, unduh) | ✔ | ✔ | ✔ | ✔ | Guru: siswa kelas walinya dan posisinya sendiri di peringkat guru; Karyawan: posisinya sendiri di peringkat karyawan; keduanya tidak bisa mengunduh peringkat staf (F-16, D-50, D-58, D-60) |
| API-47 | kenaikan kelas / kelulusan siswa | ✔ | ✘ | ✘ | ✘ | Admin TU saja (F-22, D-56) |

Pembatasan "data miliknya sendiri / kelas walinya" adalah aturan baris yang dicek di masing-masing endpoint saat dibangun; matriks ini hanya mengatur peran.
