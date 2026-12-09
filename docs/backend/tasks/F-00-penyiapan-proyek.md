# F-00 — Penyiapan proyek (Backend)

- Tanggal: 2026-12-09
- Status: Selesai. Kerangka, tes, linter, coverage, CI, dan cek harga hosting selesai. **Keputusan** hosting masih terbuka (D-09, BUILD_PLAN bagian D butir 1) karena anggaran perlu diputuskan mitra/dosen; wajib selesai sebelum F-20.
- Kode spesifikasi: SB9-NF-16, SB9-NF-17 (juga menyentuh SB9-NF-09)
- Referensi C300: 3.1 (Server Aplikasi Web, REST API `/api`), 3.7 (hosting)

## Tes yang ditulis lebih dulu
| File | Kasus | Hasil pertama |
|---|---|---|
| `backend/tests/test_health.py` | `GET /api/health` → 200 dengan `status`, `service`, `version`; tanpa token tetap 200; path tak dikenal di `/api` → 404 | **Gagal** — `ModuleNotFoundError: No module named 'app.main'` |
| `backend/tests/test_config.py` | nilai dibaca dari environment; zona waktu bawaan `Asia/Jakarta`; `CORS_ORIGINS` dipisah koma jadi list | **Gagal** — `ModuleNotFoundError: No module named 'app.core.config'` |

## Yang dibangun
- Kerangka FastAPI dengan pabrik `create_app()` (mudah dites), prefix `/api`, OpenAPI di `/api/docs`.
- Pengaturan dari `.env` (pydantic-settings), termasuk `CORS_ORIGINS` berformat dipisah koma.
- Endpoint kesehatan `GET /api/health` (API-00).
- Alat kualitas: ruff (lint + format), pytest + httpx, pytest-cov dengan batas minimal 70%.

## File yang dibuat / diubah
- `backend/pyproject.toml`, `backend/.env.example`, `backend/README.md`
- `backend/app/__init__.py`, `backend/app/main.py`
- `backend/app/core/__init__.py`, `backend/app/core/config.py`
- `backend/app/api/__init__.py`, `backend/app/api/health.py`
- `backend/tests/test_health.py`, `backend/tests/test_config.py`
- `docs/backend/CHANGELOG.md`, `docs/backend/api.md`, `docs/backend/deployment.md`

## Perubahan database / API / model
- Database: tidak ada (mulai F-02).
- API: `GET /api/health` (API-00).
- Model: tidak ada.

## Cara menjalankan dan mencoba
```bash
cd backend
python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"
cp .env.example .env
.venv/Scripts/uvicorn app.main:app --reload --port 8000
# buka http://localhost:8000/api/health
.venv/Scripts/pytest --cov
.venv/Scripts/ruff check . && .venv/Scripts/ruff format --check .
```

## Hasil pengujian
- Tes otomatis: **6 lulus, 0 gagal, cakupan 100%** (45 statement, 2 cabang).
- ruff check: bersih. ruff format: bersih.
- Uji terhadap target C200: SB9-NF-17 (cakupan ≥ 70%) terpenuhi. SB9-NF-16 baru sebagian: semua nilai per-server di `.env` dan ada endpoint cek; uji pindah server ≤ 4 jam di F-20.

## Keputusan dan penyimpangan
- `/api/health` diberi label API-00 karena tidak ada di daftar API C300 (D-08 butir 4).
- Python dikunci 3.11 (D-08 butir 2).
- Hosting: VPS 2 vCPU / 2 GB ±Rp1,1–1,9 juta/tahun, di atas batas SB9-C-01 (D-09, perlu diputuskan).

## Masalah yang diketahui / pekerjaan lanjutan
- Starlette memberi peringatan bahwa `TestClient` berbasis `httpx` sudah usang dan menyarankan `httpx2`. Tes tetap lulus; tinjau saat menaikkan versi FastAPI.
- Saat `pip install -e .` muncul peringatan setuptools tentang instal editable; tidak berpengaruh.
- Keputusan hosting (D-09) harus selesai sebelum F-20.
