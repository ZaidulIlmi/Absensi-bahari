# Backend — FastAPI

REST API `/api` untuk Sistem Informasi Kehadiran SD Bahari Muhammadiyah 9. Daftar endpoint ada di [`docs/backend/api.md`](../docs/backend/api.md).

## Setup

```bash
cd backend
python -m venv .venv            # Python 3.11
# Windows: .venv\Scripts\activate   Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env            # lalu isi nilainya
```

## Menjalankan

```bash
uvicorn app.main:app --reload --port 8000
```

- Cek: <http://localhost:8000/api/health> → `{"status":"ok", ...}`
- Dokumentasi interaktif: <http://localhost:8000/api/docs>

## Tes dan linter

```bash
pytest --cov                    # target cakupan ≥ 70% (SB9-NF-17)
ruff check . && ruff format --check .
```
