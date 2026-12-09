# CHANGELOG — Backend

## 2026-12-09 — F-00 Penyiapan proyek
- Kerangka FastAPI (`app/main.py`, `create_app()`), prefix `/api`, CORS dari `.env`.
- Konfigurasi `.env` lewat pydantic-settings (`app/core/config.py`) + `.env.example`.
- Endpoint `GET /api/health` (API-00).
- pytest + httpx + pytest-cov (minimal 70%), ruff (lint + format).
- Laporan: [tasks/F-00-penyiapan-proyek.md](tasks/F-00-penyiapan-proyek.md)
