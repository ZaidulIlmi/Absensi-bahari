# Deployment Backend

> Status: kerangka (F-00). Langkah server lengkap, backup, dan pindah server ditulis di F-20.

## Target server
- VPS Linux **Ubuntu 22.04 LTS** (SB9-NF-16), Nginx, Let's Encrypt, Docker Compose.
- Spesifikasi dan penyedia **belum diputuskan** — lihat `docs/decisions.md` **D-09** (harga VPS 2 vCPU / 2 GB saat ini ±Rp1,1–1,9 juta/tahun, di atas batas SB9-C-01 Rp725.000/tahun).

## Variabel `.env`

Salin `backend/.env.example` menjadi `backend/.env`. File `.env` tidak boleh di-commit.

| Variabel | Contoh | Keterangan |
|---|---|---|
| `APP_ENV` | `production` | `development` / `test` / `production` |
| `APP_TIMEZONE` | `Asia/Jakarta` | Zona waktu perhitungan hadir/terlambat |
| `DATABASE_URL` | `mysql+pymysql://sb9:***@localhost:3306/sb9` | Koneksi MySQL/MariaDB (mulai F-02) |
| `JWT_SECRET` | string acak ≥ 48 karakter | Penanda tangan token login (F-03). Di `APP_ENV=production` server **menolak jalan** bila kosong/bawaan/< 32 karakter. Mengganti nilai ini = semua pengguna harus masuk lagi |
| `JWT_EXPIRE_MINUTES` | `480` | Masa berlaku sesi login (menit), 5–10080. Bawaan 8 jam (F-03) |
| `LOGIN_MAX_ATTEMPTS` | `5` | Gagal login berturut-turut per (IP, username) sebelum dikunci (F-03) |
| `LOGIN_LOCKOUT_MINUTES` | `15` | Lama kunci login (menit) (F-03) |
| `CORS_ORIGINS` | `https://absen.sekolah.sch.id` | Asal frontend, dipisah koma |
| `SB9_ML_MODELS_DIR` | `/opt/sb9/models` | Opsional; lokasi file ONNX |
| `SCHOOL_LOGO_PATH` | `/opt/sb9/logo-sd-bahari.png` | Opsional (F-13). Logo PNG/JPG di kartu QR siswa, sebaiknya persegi ≥ 256 px dengan latar transparan. Kosong, tidak ada, atau rusak → lingkaran "SD BM9". Salin juga berkas ini saat pindah server |
| `TEST_DATABASE_URL` | `mysql+pymysql://sb9:***@127.0.0.1:3306/sb9_test` | Hanya untuk tes; **jangan diisi di server produksi** |
| `SEED_ADMIN_USERNAME` | `admin` | Akun Admin TU pertama |
| `SEED_ADMIN_FULL_NAME` | `Admin TU` | |
| `SEED_ADMIN_PASSWORD` | ≥ 12 karakter | Dipakai sekali saat seed; **kosongkan setelahnya** |

## Database (F-02)

1. Buat database dan user (lihat `backend/README.md` bagian Database). Server MySQL/MariaDB sebaiknya memakai `default-time-zone = '+00:00'` (aplikasi tetap memaksa UTC per koneksi, D-20).
2. Isi `.env`, lalu jalankan migrasi dan seed:

```bash
alembic upgrade head
python -m app.db.seed            # aman diulang; tidak menimpa data yang sudah ada
```

3. Kosongkan `SEED_ADMIN_PASSWORD` di `.env` setelah seed berhasil.
4. Ganti koordinat sekolah dan jam absen sementara lewat halaman Pengaturan (F-07, D-21).

## Menjalankan (sementara)

```bash
pip install -e ../ml          # F-09: paket wajah sb9_ml
python -m sb9_ml.download     # F-08/F-09: model ONNX (±40,7 MB, SHA-256 dicek) ke ml/models atau SB9_ML_MODELS_DIR
pip install -e .
uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips 127.0.0.1
curl http://localhost:8000/api/health    # harus {"status":"ok",...}
```

Catatan dependensi dan log audit (F-04, F-06):
- **F-09:** isi `FACE_EMBEDDING_KEY` (base64 32 byte acak) di `.env`; produksi menolak jalan tanpa kunci. **Cadangkan kunci terpisah** dari cadangan database: kunci hilang berarti semua guru rekam wajah ulang. Model dimuat sekali saat uvicorn mulai (log "Model wajah belum dimuat" bila file belum diunduh; fitur lain tetap jalan). Nginx: `client_max_body_size 8m;` (sama dengan `MAX_REQUEST_BYTES`).
- Dependensi `tzdata` dipasang otomatis (`pip install -e .`) agar zona waktu sekolah dikenali di server mana pun.
- **F-11 (absen tanpa internet):** Nginx menyajikan berkas statis frontend (`frontend/dist`) dan
  - `location /models/ { alias /opt/sb9/models/; }` — tiga file ONNX yang sama dengan backend (`SB9_ML_MODELS_DIR`), agar HP bisa mengunduh dan mencocokkan SHA-256;
  - `/ort/` sudah ikut di `dist/ort/` (wasm onnxruntime-web);
  - `sw.js` dan `index.html` dengan `Cache-Control: no-cache` agar pembaruan aplikasi cepat sampai;
  - HTTPS wajib (service worker, kamera, dan lokasi hanya jalan di HTTPS).
- Dependensi `python-multipart` (F-06) dipasang otomatis; dibutuhkan FastAPI untuk unggah berkas CSV siswa (API-19). Bila Nginx dipakai, `client_max_body_size` minimal `2m` (batas aplikasi 1 MB).
- **Disarankan:** pisahkan user database untuk migrasi (hak penuh, dipakai `alembic upgrade head`) dan untuk aplikasi (`DATABASE_URL`). Hak tingkat database tidak bisa dikecualikan per tabel, jadi user aplikasi diberi hak **per tabel**:

  ```sql
  -- 10 tabel lain: baca, tambah, ubah, hapus (ulangi untuk setiap tabel)
  GRANT SELECT, INSERT, UPDATE, DELETE ON sb9.users TO 'sb9_app'@'localhost';
  -- log audit: hanya baca dan tambah (SB9-NF-07)
  GRANT SELECT, INSERT ON sb9.audit_logs TO 'sb9_app'@'localhost';
  ```

  Daftar perintah lengkap dan uji coba disiapkan di F-20.

Catatan F-19: di `deploy/nginx/sb9.conf.example` bagian frontend (`location /`), `frame-ancestors 'none'` diganti `'self'` dan `X-Frame-Options "DENY"` diganti `"SAMEORIGIN"` (pratinjau PDF kartu QR di Safari, D-53). Server yang sudah memakai contoh F-17 perlu menyalin dua baris itu, lalu `nginx -t && systemctl reload nginx`.

Catatan F-17 (HTTPS wajib dan header keamanan, SB9-NF-08):
- Isi `.env` produksi:

  ```ini
  APP_ENV=production
  ALLOWED_HOSTS=kehadiran.sdbahari9.sch.id          # domain sekolah, dipisah koma bila lebih dari satu
  CORS_ORIGINS=https://kehadiran.sdbahari9.sch.id   # wajib https:// di produksi
  # REQUIRE_HTTPS tidak perlu diisi (bawaan: aktif di produksi; false ditolak)
  # HSTS_MAX_AGE=31536000
  ```

  Server **menolak mulai** bila `ALLOWED_HOSTS` kosong/`*`, `CORS_ORIGINS` memakai `http://`, atau `REQUIRE_HTTPS=false` di produksi.
- Nginx: salin [`backend/deploy/nginx/sb9.conf.example`](../../backend/deploy/nginx/sb9.conf.example) ke `/etc/nginx/sites-available/sb9.conf`, ganti nama domain dan lokasi sertifikat, lalu `nginx -t && systemctl reload nginx`. Isinya:
  - port 80 → 301 ke HTTPS (kecuali `/.well-known/acme-challenge/` untuk certbot);
  - hanya TLS 1.3;
  - `client_max_body_size 8m`;
  - `/api/` diteruskan ke uvicorn dengan `X-Forwarded-Proto` dan `X-Forwarded-For`;
  - `/models/` dari `/opt/sb9/models/`;
  - frontend dari `/opt/sb9/frontend/dist` dengan CSP dan header keamanan. `index.html` dan `sw.js` tanpa cache.
- uvicorn **wajib** `--proxy-headers --forwarded-allow-ips 127.0.0.1`. Tanpa itu semua permintaan dianggap HTTP dan ditolak 403 `https_required`.
- Cek setelah pasang:
  - `curl -I http://<domain>/` → 301 ke `https://`;
  - `curl -I https://<domain>/api/health` → ada `strict-transport-security`;
  - `curl -I https://<domain>/` → ada `content-security-policy`;
  - `openssl s_client -connect <domain>:443 -tls1_2` → gagal (hanya TLS 1.3).
- `/api/docs` mati di produksi (404). Untuk melihat daftar endpoint, jalankan salinan pengembangan atau baca `docs/backend/api.md`.
- Sertifikat sungguhan (certbot), firewall, dan uji di server sekolah: F-20.

Catatan F-18 (kinerja, SB9-NF-01..04, SB9-NF-11):
- Tetap `--workers 1`. Uji beban 50 pengguna di 1 worker memenuhi target C200 (`docs/backend/tasks/F-18-uji-kinerja-dan-kapasitas.md`).
- `SB9_ML_THREADS` (bawaan 2): thread per verifikasi wajah. Untuk VPS 1–2 inti coba `1`, lalu ukur ulang dengan `perf/` (F-20).
- Setelah server sekolah siap, ulangi uji beban dari komputer lain di jaringan sekolah: `locust … -H https://<domain>`, dengan akun uji di database terpisah berakhiran `_perf`, **bukan** database produksi.

Catatan F-03 (login):
- **Satu worker** (`--workers 1`): pembatas percobaan login disimpan di memori proses (D-29). Dengan beberapa worker, batas 5 kali berlaku per worker.
- **Di belakang Nginx** wajib `--proxy-headers --forwarded-allow-ips 127.0.0.1` dan Nginx mengirim `X-Forwarded-For`, agar IP di log audit dan kunci login adalah IP pengguna, bukan 127.0.0.1. Contoh Nginx + HTTPS di F-17 (di atas); pemasangan di server sekolah di F-20.
- Server me-restart = hitungan gagal login kembali nol (tidak memengaruhi sesi yang sudah login).

## Cek setelah pindah server (SB9-NF-16)
1. `GET /api/health` → 200.
2. `alembic current` menunjukkan versi `(head)` yang sama dengan server lama.
3. (Langkah lain ditambahkan di F-20: pulihkan database, salin model ONNX dan cek hash, cek HTTPS.)
