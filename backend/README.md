# Backend — FastAPI

REST API `/api` untuk Sistem Informasi Kehadiran SD Bahari Muhammadiyah 9. Daftar endpoint ada di [`docs/backend/api.md`](../docs/backend/api.md).

## Setup

```bash
cd backend
python -m venv .venv            # Python 3.11
# Windows: .venv\Scripts\activate   Linux/macOS: source .venv/bin/activate
pip install -e ../ml            # F-09: paket wajah (sb9_ml), lihat docs/ml/interface.md
pip install -e ".[dev]"
python -m sb9_ml.download --test-data   # model ONNX + foto uji (tes wajah butuh keduanya)
cp .env.example .env            # lalu isi nilainya, termasuk FACE_EMBEDDING_KEY (F-09)
```

## Database

Butuh **MySQL 8 atau MariaDB 10.6+** dengan dua database: satu untuk aplikasi (mis. `sb9`) dan satu untuk tes yang namanya **berakhiran `_test`** (mis. `sb9_test`; tes menghapus semua tabelnya).

```sql
CREATE DATABASE sb9 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE sb9_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'sb9'@'127.0.0.1' IDENTIFIED BY '<password>';
GRANT ALL PRIVILEGES ON sb9.* TO 'sb9'@'127.0.0.1';
GRANT ALL PRIVILEGES ON sb9_test.* TO 'sb9'@'127.0.0.1';
```

Isi `DATABASE_URL`, `TEST_DATABASE_URL`, dan `SEED_ADMIN_*` di `.env`, lalu:

```bash
alembic upgrade head        # buat/naikkan tabel
python -m app.db.seed       # pengaturan sekolah + akun admin pertama (aman diulang)
```

Struktur tabel: [`docs/backend/database.md`](../docs/backend/database.md).

## Login dan hak akses (F-03)

Isi `JWT_SECRET` di `.env` dengan string acak (`python -c "import secrets; print(secrets.token_urlsafe(48))"`). Coba login:

```bash
curl -X POST http://localhost:8000/api/auth/login -H "Content-Type: application/json"      -d '{"username":"admin","password":"<SEED_ADMIN_PASSWORD>"}'
```

Endpoint baru wajib memakai `Depends(require_api("API-xx"))` dan `openapi_extra={"x-api-id": "API-xx"}`, serta didaftarkan di `app/api/__init__.py: API_ROUTERS`; `tests/test_permissions.py` gagal bila lupa. Detail: [`docs/backend/security.md`](../docs/backend/security.md), [`docs/backend/api.md`](../docs/backend/api.md).

**Tanpa MySQL terpasang (Windows):** unduh MariaDB 10.11 versi zip dari mariadb.org, ekstrak ke folder di luar repo, lalu:

```bash
bin/mariadb-install-db.exe --datadir=<folder-data> --port=3307 --password=<root-password>
bin/mariadbd.exe --defaults-file=<folder-data>/my.ini --console
```

Tambahkan `bind-address=127.0.0.1` dan `default-time-zone=+00:00` di bagian `[mysqld]` pada `my.ini`.

## Menjalankan

```bash
uvicorn app.main:app --reload --port 8000
```

- Cek: <http://localhost:8000/api/health> → `{"status":"ok", ...}`
- Dokumentasi interaktif: <http://localhost:8000/api/docs>

## Tes dan linter

```bash
pytest --cov                    # target cakupan ≥ 70% (SB9-NF-17); tes database butuh TEST_DATABASE_URL
ruff check . && ruff format --check .
```

## Uji kinerja dan kapasitas (F-18)

Alat di `perf/` (bukan bagian aplikasi). Pasang Locust: `pip install -e ".[perf]"`.

```bash
python -m perf.seed                     # isi TEST_DATABASE_URL (atau PERF_DATABASE_URL, nama *_test/*_perf):
                                        # 137.000 data presensi satu tahun ajaran + akun uji → perf/out/manifest.json
DATABASE_URL=<url sb9_test> uvicorn app.main:app --port 8001 --workers 1   # server uji
PERF_PIMPINAN=1 PERF_ACCOUNTS=1-3,26-45 locust -f perf/locustfile.py --headless -u 2 -r 2 --run-time 6m \
  -H http://127.0.0.1:8001 --csv perf/out/ringan                           # beban ringan (pembanding)
python -m perf.seed --reset-today       # hapus absen/sesi hari ini saja
locust -f perf/locustfile.py --headless -u 50 -r 5 --run-time 4m -H http://127.0.0.1:8001 --csv perf/out/beban
python -m perf.report perf/out/ringan_stats.csv perf/out/beban_stats.csv  # SB9-NF-04
python -m perf.bench_queries penuh      # SB9-NF-11 (bandingkan dengan data --days 20: --compare)
```

Menjalankan `pytest` menghapus semua tabel `sb9_test`, termasuk data uji beban; jalankan `python -m perf.seed` lagi sesudahnya. Hasil dan cara membaca: `docs/backend/tasks/F-18-uji-kinerja-dan-kapasitas.md`.
