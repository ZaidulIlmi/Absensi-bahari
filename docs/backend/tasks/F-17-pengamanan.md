# F-17 — Pengamanan (Backend)

- Tanggal: 2026-12-11
- Status: Selesai (bagian backend). CSP frontend ada di laporan frontend. Sertifikat dan uji TLS di server sekolah masuk F-20.
- Kode spesifikasi: SB9-NF-08 (utama), SB9-NF-05, SB9-NF-06, SB9-NF-07 (dijaga, tidak diubah), SB9-C-01, SDBM-UI-03
- Referensi C300: 3.6 (keamanan), Tabel 3.5 (semua API-00..46), Tabel 3.7 (hak akses per peran)

## Tes yang ditulis lebih dulu

`tests/test_security.py`: 24 kasus F-17. Lima tes hash password F-02 tetap ada di file yang sama.

| Kelompok | Kasus |
|---|---|
| Header | Jawaban 200/401/404 membawa nosniff, `DENY`, `no-referrer`, CORP, CSP API, `no-store`. Tanpa HSTS lewat HTTP; HSTS 1 tahun lewat HTTPS |
| HTTPS dan host (produksi) | HTTP biasa → 403 `https_required`, `/api/health` tetap 200. Lewat proxy tepercaya dengan `X-Forwarded-Proto: https` → lolos; header yang sama dari klien biasa tidak dipercaya. Host lain → 400 |
| Dokumentasi | Produksi: `/api/docs` dan `/api/openapi.json` → 404. Pengembangan: ada, tanpa CSP API |
| Konfigurasi produksi | `REQUIRE_HTTPS=false`, `ALLOWED_HOSTS` kosong atau `*`, `CORS_ORIGINS` http → server menolak mulai (ValueError menyebut variabelnya) |
| Error seragam | Kolom wajib kosong → `invalid_field` + `field: username`; JSON rusak → `invalid_json`; `/teachers/abc` dan `offset=x` → "Isian harus berupa angka" + nama kolom; teks terlalu panjang → "Isian terlalu panjang (maks. N karakter)"; 404/405 seragam; galat tak terduga → 500 `server_error` tanpa teks galat asli |
| Cek ulang hak akses | Semua rute asli (dibaca dari aplikasi): tanpa token, token palsu, token kedaluwarsa → 401. Admin TU, Kepala Sekolah, Guru → 403 `forbidden` **tepat** di rute yang tidak diizinkan Tabel 3.7, dan tidak pernah 403 `forbidden` di rute yang diizinkan |
| Batas isian | Skema OpenAPI: setiap string permintaan punya `maxLength`, setiap array punya `maxItems` |
| Isian acak | Semua endpoint × (contoh benar, teks sepanjang batas, karakter berbahaya SQL/HTML/emoji/byte nol, tipe salah, JSON rusak, ID jalur bukan angka): tidak pernah 5xx selain 503, dan setiap error berbentuk `{"detail": {"code", "message"}}` |
| 413 | Badan terlalu besar → 413 seragam dan tetap membawa header keamanan |
| Nginx | `deploy/nginx/sb9.conf.example`: port 80 → `return 301 https://$host$request_uri;`, `ssl_protocols TLSv1.3;`, HSTS, CSP, `X-Forwarded-Proto $scheme`, `client_max_body_size 8m;` |

**Hasil pertama dijalankan (sebelum kode): 22 gagal, 2 lulus.**
- Yang lulus: dua tes cek ulang hak akses. Peta peran F-03 (D-27) ternyata sudah sesuai Tabel 3.7 di semua rute, jadi tidak ada temuan.
- Yang gagal: header, HTTPS, host, docs, konfigurasi produksi, error seragam, batas isian, dan Nginx belum ada.

Temuan dari uji isian acak sebelum kode:
- tidak ada galat 500;
- masalahnya hanya 422 bawaan FastAPI yang tidak seragam (daftar berbahasa Inggris yang memuat ulang isian pengguna);
- sekitar 30 isian teks/daftar belum punya batas.

## Yang dibangun

- `app/core/http_security.py` (baru):
  - `SecurityHeaders` (ASGI murni, lapisan terluar): header keamanan di setiap jawaban, `no-store` bila endpoint tidak memasang `Cache-Control`, HSTS bila HTTPS; galat tak terduga → 500 seragam, dicatat di log `sb9.security`;
  - `HttpsOnly`: tolak HTTP biasa kecuali `/api/health`;
  - `validation_error` / `http_error` / `install_error_handlers`: 422/404/405/lainnya seragam berbahasa Indonesia; `api_error(...)` lama tidak berubah.
- `app/core/config.py`:
  - `ALLOWED_HOSTS` (koma), `REQUIRE_HTTPS` (bawaan ikut `APP_ENV`), `HSTS_MAX_AGE`;
  - `is_production`, `https_required`;
  - pemeriksaan produksi gagal-cepat.
- `app/main.py`:
  - `create_app(settings=None)`;
  - docs mati di produksi;
  - urutan lapisan dari luar: header → host tepercaya → HTTPS → batas ukuran → CORS → API.
- `app/api/schemas.py`: tipe `Text` (1.000), `Token` (200), `Photo` (8 MB), batas `PHOTOS_MAX` 10, `EMBEDDING_MAX` 2.048, `QUERY_CAP` 40. Dipakai di `teachers`, `classes`, `students`, `settings`, `faces`, `teacher`, `sessions`, `reports`, `early_arrivals`, `dashboard`.
- `deploy/nginx/sb9.conf.example` (baru).

## File yang dibuat / diubah

- Baru:
  - `backend/app/core/http_security.py`
  - `backend/deploy/nginx/sb9.conf.example`
- Diubah:
  - `backend/app/core/config.py`, `backend/app/main.py`, `backend/app/api/schemas.py`
  - `backend/app/api/{teachers,classes,students,settings,faces,teacher,sessions,reports,early_arrivals,dashboard}.py`
  - `backend/.env.example`
- Tes:
  - `backend/tests/test_security.py` (24 kasus F-17 + 5 kasus F-02 lama)
  - `backend/tests/test_jwt.py`: contoh konfigurasi produksi yang sah kini memakai `ALLOWED_HOSTS` + CORS https
- Dokumen: `docs/backend/{api,security,deployment,CHANGELOG}.md`, `docs/decisions.md` (D-51), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada.
- API:
  - tidak ada endpoint baru;
  - **bentuk 422 berubah** dari daftar FastAPI menjadi `{"detail": {"code": "invalid_field" | "invalid_json", "message", "field"?}}`;
  - 404/405/500 kini juga seragam;
  - header keamanan di semua jawaban;
  - isian yang melebihi batas → 422;
  - produksi: HTTP biasa → 403 `https_required`, host lain → 400, docs → 404.
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
./.venv/Scripts/python.exe -m pytest tests/test_security.py -s   # -s menampilkan temuan uji isian acak bila ada
# coba manual (pengembangan):
curl -i http://localhost:8000/api/health                       # header nosniff, CSP, no-store
curl -i -X POST http://localhost:8000/api/auth/login -H "Content-Type: application/json" -d "{}"
#   → 422 {"detail":{"code":"invalid_field","message":"Gagal: Kolom ini wajib diisi","field":"username"}}
```

Produksi: lihat `docs/backend/deployment.md` bagian "Catatan F-17".

## Hasil pengujian

- Tes otomatis backend: **664 lulus, 0 gagal**, cakupan **99%**:
  - `app/core/http_security.py` 95%;
  - `app/core/config.py` dan `app/main.py` 100%.
- Ruff format + check bersih.
- Tes ML: 99 lulus (tidak tersentuh).
- Uji terhadap target C200:
  - SB9-NF-08: HTTP biasa ditolak di aplikasi dan dialihkan di Nginx; contoh Nginx hanya TLS 1.3 (dicek tes). Uji TLS sungguhan (`openssl s_client`) menunggu server dan sertifikat (F-20);
  - SB9-NF-07: tidak ada rute ubah/hapus log audit, dan semua rute dicek ulang hak aksesnya;
  - SB9-NF-05/06: tidak berubah; tes F-08/F-09/F-11 tetap lulus.

## Keputusan dan penyimpangan

D-51:
- HTTPS dijaga di Nginx dan aplikasi; `/api/health` dikecualikan;
- produksi gagal-cepat;
- docs mati di produksi;
- batas isian luar di atas batas kolom C300;
- 422 seragam menggantikan pengecualian F-03;
- contoh Nginx di `backend/deploy/`.

## Masalah yang diketahui / pekerjaan lanjutan

- Sertifikat Let's Encrypt, firewall, dan uji TLS 1.3 di server sekolah: F-20.
- `--forwarded-allow-ips` wajib 127.0.0.1 (Nginx di mesin yang sama). Bila Nginx dipisah, isi dengan IP Nginx, jangan `*`.
- Batas percobaan login tetap per worker (D-29), tidak berubah.
