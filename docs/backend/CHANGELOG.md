# CHANGELOG — Backend

## 2026-12-09 — F-00 Penyiapan proyek
- Kerangka FastAPI (`app/main.py`, `create_app()`), prefix `/api`, CORS dari `.env`.
- Konfigurasi `.env` lewat pydantic-settings (`app/core/config.py`) + `.env.example`.
- Endpoint `GET /api/health` (API-00).
- pytest + httpx + pytest-cov (minimal 70%), ruff (lint + format).
- Laporan: [tasks/F-00-penyiapan-proyek.md](tasks/F-00-penyiapan-proyek.md)

## 2026-12-09 — F-02 Database dan migrasi
- 11 tabel C300 3.2 sebagai model SQLAlchemy 2 (`app/db/models.py`) dan migrasi Alembic `0001_skema_awal_c300.py`.
- Constraint UNIQUE/CHECK/FK/NOT NULL sesuai C300 + keputusan D-16..D-25 (bawaan C200 untuk radius/ambang, NIP unik, DOUBLE, collation biner untuk kode/token, RESTRICT/CASCADE).
- Seed idempoten `python -m app.db.seed`: satu baris `school_settings` (nilai sementara) dan akun Admin TU (argon2id).
- `app/core/security.py`: `hash_password`, `verify_password` (argon2id).
- Perbaikan `migrations/env.py`: versi skema kini tercatat (commit setelah `SET time_zone`).
- CI: tes backend di MySQL 8.0 dan MariaDB 10.11.
- Laporan: [tasks/F-02-database-dan-migrasi.md](tasks/F-02-database-dan-migrasi.md)
