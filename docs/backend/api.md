# API Backend

Semua endpoint ada di bawah `/api`. Format JSON. Dokumentasi interaktif (OpenAPI) tersedia di `/api/docs` saat server berjalan.

## Aturan umum (mulai F-03)

- **Autentikasi:** header `Authorization: Bearer <access_token>` dari API-01. Wajib untuk semua endpoint **kecuali** API-00 (`/api/health`) dan API-01 (`/api/auth/login`) (C300 3.5).
- **Hak akses:** setiap endpoint dijaga `require_api("API-xx")` (`backend/app/api/deps.py`) dengan peta peran tunggal di `backend/app/core/permissions.py` (lihat [Matriks hak akses](#matriks-hak-akses-api-02api-44)). Peran dan status aktif dibaca ulang dari database di setiap permintaan.
- **Bentuk error:** semua error buatan aplikasi berbentuk

  ```json
  { "detail": { "code": "invalid_credentials", "message": "Gagal: Username/NIP atau kata sandi salah" } }
  ```

  `message` berbahasa Indonesia dan boleh ditampilkan apa adanya (SDBM-UI-03). Satu pengecualian: isian yang salah bentuk (field hilang, tipe salah) dijawab `422` bawaan FastAPI dengan `detail` berupa daftar; frontend menampilkannya sebagai "Gagal: Data yang diisi belum lengkap atau belum benar".

| Status | `code` | Arti |
|---|---|---|
| 401 | `not_authenticated` | Tanpa token / bukan `Bearer` |
| 401 | `token_expired` | Token habis masa berlakunya ("Gagal: Sesi berakhir, silakan masuk lagi") |
| 401 | `invalid_token` | Token rusak, palsu, atau penggunanya sudah tidak ada |
| 401 | `account_inactive` | Akun dinonaktifkan setelah token dibuat |
| 403 | `forbidden` | Peran tidak berhak ("Gagal: Anda tidak memiliki akses ke fitur ini") |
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
| API-22 | GET | `/api/admin/audit-logs` | Admin, Kepsek | F-04 | SB9-NF-07 |

API-04..21 dan API-23..44 (C300 Tabel 3.5) ditambahkan saat fiturnya dibangun; perannya sudah ditetapkan di matriks di bawah.

---|---|---|---|---|---|
| API-00 | GET | `/api/health` | Publik | F-00 | SB9-NF-09, SB9-NF-16 |

API-01..46 (C300) ditambahkan saat fiturnya dibangun.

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
