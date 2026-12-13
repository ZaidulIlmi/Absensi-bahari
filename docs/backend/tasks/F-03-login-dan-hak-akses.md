# F-03 — Login dan hak akses (Backend)

- Tanggal: 2026-12-09
- Status: Selesai. HTTPS (bagian SB9-NF-08) baru dipasang di F-17/F-20.
- Kode spesifikasi: SB9-F-08, SB9-C-01, SB9-NF-08 (juga SB9-NF-07 untuk log audit login, C200 UC-01)
- Referensi C300: 3.5 Tabel 3.5 (API-01..03, kolom Pengguna API-04..44), 3.6 Tabel 3.6 (kata sandi, sesi dibatasi waktu) dan Tabel 3.7 (hak akses per peran), Tabel 3.4 S01

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `tests/test_auth.py` (35 tes) | Login benar dengan username dan dengan NIP; spasi dibuang; sandi salah → 401 pesan C200; username tidak ada → pesan sama; akun nonaktif → 403 hanya bila sandi benar; isian kosong 422; audit berhasil/gagal (IP, alasan, tanpa kata sandi); kunci setelah 5 gagal (429, `Retry-After`, sandi benar pun ditolak, akun lain tidak ikut); login berhasil mereset hitungan; kunci tidak peka huruf; **waktu login ≤ 2 detik (20 kali)**; `/me` tanpa token 401 + `WWW-Authenticate`; `/me` berisi NIP guru; **token kedaluwarsa 401 `token_expired`**; token rusak 401; akun dinonaktifkan setelah login langsung ditolak; peran dari database bukan token; pengguna terhapus 401; ganti sandi berhasil/lama salah/terlalu pendek/terlalu panjang/sama/kunci 5 kali/perlu login; **D-57: `login_blocked` hanya pada penolakan ke-1 dan ke-10; ganti-ganti username tetap kena kunci per IP (`scope: ip`); login berhasil mengosongkan kunci IP** |
| `tests/test_permissions.py` (9 tes) | Peta peran = salinan Tabel 3.5+3.7 di `tests/c300_spec.py`; ID tidak dikenal ditolak; **setiap peran × setiap API-02..44 → 200/403**; pesan 403; tanpa token 401; setiap rute asli punya `x-api-id` + `require_api`; semua path OpenAPI berasal dari `API_ROUTERS` |
| `tests/test_jwt.py` (11 tes) | Isi token (sub, role, iat, exp); decode; kedaluwarsa; token rusak / rahasia lain / `alg: none` / tanpa sub / sub bukan angka / tanpa exp ditolak; produksi menolak `JWT_SECRET` lemah; nilai bawaan pengaturan login |
| `tests/test_rate_limit.py` (8 tes) | Belum terkunci sebelum batas; terkunci lalu terbuka; kegagalan lama tidak dihitung; reset; kunci lain tidak terpengaruh; memori dibatasi; **D-57: `register_block` menghitung penolakan selama kunci dan mulai dari nol pada kunci baru** |

**Hasil pertama dijalankan (sebelum kode):** keempat file **gagal dimuat** (`ModuleNotFoundError`: `app.api.deps`, `app.core.jwt`, `app.core.rate_limit` belum ada), sesuai harapan. Satu tes (`test_semua_rute_asli_dilindungi`) kemudian gagal lagi karena FastAPI 0.166 tidak lagi menyimpan rute router di `app.routes`; diperbaiki dengan daftar `API_ROUTERS` (bukan API privat FastAPI) dan tes tambahan atas skema OpenAPI.

## Yang dibangun

- `app/api/auth.py`: API-01 (login username/NIP, verifikasi argon2, waktu konstan untuk username tidak ada, pesan C200, audit, pembatas), API-02, API-03.
- `app/api/deps.py`: `get_db` (sesi per permintaan), `get_current_user` (Bearer → pengguna aktif dari database), `require_api(api_id)` (penjaga peran), `get_login_limiter`.
- `app/core/jwt.py`: buat/baca token HS256, `TokenError` (`token_expired` / `invalid_token`).
- `app/core/permissions.py`: peta peran API-02..44 dan `PUBLIC_APIS`.
- `app/core/rate_limit.py`: `LoginAttemptLimiter` (memori, thread-safe, maks. 10.000 kunci).
- `app/core/errors.py`: `api_error()` bentuk error seragam.
- `app/services/audit.py`: `record_audit()`, `request_info()` (IP, user agent).
- `app/core/security.py`: `MIN/MAX_PASSWORD_LENGTH`, `needs_rehash`.
- `app/core/config.py`: `JWT_EXPIRE_MINUTES`, `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCKOUT_MINUTES`, validasi `JWT_SECRET` di produksi.

## File yang dibuat / diubah

- Baru: `app/api/{auth,deps}.py`, `app/core/{jwt,permissions,rate_limit,errors}.py`, `app/services/{__init__,audit}.py`, `tests/test_{auth,permissions,jwt,rate_limit}.py`
- Diubah: `app/api/__init__.py` (`API_ROUTERS`), `app/api/health.py` (`x-api-id`), `app/main.py`, `app/core/{config,security}.py`, `pyproject.toml` (`pyjwt`, ruff bugbear untuk `Depends`), `.env.example`, `tests/c300_spec.py` (matriks peran)
- Dok: `docs/backend/{api,security,deployment,CHANGELOG}.md`, `docs/decisions.md` (D-27..D-30), `docs/traceability.md`

## Perubahan database / API / model

- Database: **tidak ada** (tidak perlu tabel baru; pembatas di memori, D-29).
- API: API-01, API-02, API-03 (`docs/backend/api.md`). Semua rute kini membawa `x-api-id` di OpenAPI.
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
pip install -e ".[dev]"            # menambah pyjwt
uvicorn app.main:app --port 8000
curl -X POST http://localhost:8000/api/auth/login -H "Content-Type: application/json" \
     -d '{"username":"admin","password":"<SEED_ADMIN_PASSWORD>"}'
curl http://localhost:8000/api/auth/me -H "Authorization: Bearer <access_token>"
```

Atau buka `http://localhost:8000/api/docs`.

## Hasil pengujian

- Tes otomatis backend: **203 lulus, 0 gagal** (145 lama + 58 baru), cakupan **98,6%** (MariaDB 10.11 lokal). `ruff check` dan `ruff format --check` bersih.
- SB9-F-08 (≤ 2 detik), tes otomatis 20 login: rata-rata **0,096 detik**, maks. **0,122 detik**.
- SB9-F-08 dari ujung ke ujung (Playwright → vite preview → FastAPI → MariaDB dev, akun admin seed, 10 kali): rata-rata **152 ms**, maks. **175 ms** sampai Dashboard tampil (`frontend/e2e/login-backend.spec.ts`).
- SB9-C-01: 3 peran × 43 ID API = 129 pemeriksaan peran sesuai matriks, semuanya cocok.
- Uji manual: `/api/auth/me` tanpa token → 401; login sandi salah → 401 dengan pesan C200; log audit dev berisi `login_success` dan `login_failed`.

## Keputusan dan penyimpangan

- D-27: matriks peran mengikuti Tabel 3.5, ditambah hak baca kepsek (Tabel 3.7) dan rekap kelas wali untuk guru (C200 SB9-F-05).
- D-28: token stateless tanpa daftar cabut; token tetap berlaku setelah ganti kata sandi sampai habis.
- D-29: pembatas login di memori, satu worker uvicorn.
- D-30: pesan "akun tidak aktif" hanya bila kata sandi benar; log audit login sudah ditulis di F-03 (tampilannya F-04).
- **D-57 (2026-12-14, perbaikan setelah F-03):** ditambahkan kunci kedua per alamat IP saja (100 gagal / 5 menit, semua username) dan `login_blocked` hanya ditulis pada penolakan ke-1, 10, 100, 1.000, … dengan `scope` + `attempts`. Alasannya: kunci per (IP, username) bisa dilewati dengan mengganti username, dan jalur "terkunci" menulis satu baris audit per permintaan tanpa memverifikasi sandi — keduanya bisa menggemukkan `audit_logs` yang tidak boleh dihapus lewat aplikasi (D-32).

## Masalah yang diketahui / pekerjaan lanjutan

- F-04: endpoint baca log audit (API-22) dan tes "tidak bisa dihapus".
- F-05: pastikan username guru baru tidak sama dengan NIP guru lain (login mencari username dulu, lalu NIP).
- F-17/F-20: HTTPS wajib (SB9-NF-08), header keamanan.
- Peringatan `StarletteDeprecationWarning` (httpx di TestClient) masih ada; tidak memengaruhi hasil.
