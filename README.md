# Sistem Informasi Kehadiran Terintegrasi — SD Bahari Muhammadiyah 9

Presensi guru (GPS + wajah, bisa tanpa internet lalu disinkronkan) dan presensi siswa (pindai kartu QR oleh guru), lewat browser HP dan komputer sekolah.

Aturan kerja: [`AGENTS.md`](AGENTS.md). Daftar fitur dan urutan: [`BUILD_PLAN.md`](BUILD_PLAN.md).

## Struktur

| Folder | Isi | Panduan |
|---|---|---|
| `backend/` | FastAPI, database, API `/api` (Python 3.11) | [backend/README.md](backend/README.md) |
| `frontend/` | React + Vite + TypeScript + Tailwind (PWA) | [frontend/README.md](frontend/README.md) |
| `ml/` | Paket `sb9_ml`: deteksi wajah, liveness, embedding (ONNX) | [ml/README.md](ml/README.md) |
| `docs/` | Dokumentasi per bagian + `decisions.md` + `traceability.md` | — |

## Kebutuhan

- Python 3.11
- Node.js 24 + npm
- MySQL 8 / MariaDB 10.6+ (mulai F-02)

## Mulai cepat (pengembangan)

```bash
# 1. ML
cd ml && python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"
.venv/Scripts/python -m sb9_ml.download --test-data && cd ..   # model ONNX + foto uji (F-08)
# 2. Backend
cd backend && python -m venv .venv && .venv/Scripts/pip install -e ../ml && .venv/Scripts/pip install -e ".[dev]" && cp .env.example .env
# isi DATABASE_URL, TEST_DATABASE_URL, JWT_SECRET, SEED_ADMIN_*, FACE_EMBEDDING_KEY di .env (lihat backend/README.md)
.venv/Scripts/alembic upgrade head && .venv/Scripts/python -m app.db.seed
.venv/Scripts/uvicorn app.main:app --reload --port 8000      # terminal 1
# 3. Frontend
cd frontend && npm install && npm run dev                     # terminal 2 → http://localhost:5173
```

Buka `http://localhost:5173`: aplikasi meminta masuk (S01). Pakai akun Admin TU dari seed (`SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD`), lalu ganti kata sandinya di menu **Akun Saya** dan kosongkan `SEED_ADMIN_PASSWORD` di `.env`. Pratinjau tema tanpa login: `http://localhost:5173/pratinjau`.

Di Linux/macOS ganti `.venv/Scripts/` dengan `.venv/bin/`.

## Menjalankan semua tes

```bash
(cd ml && .venv/Scripts/python -m sb9_ml.parity --write-rgb)   # F-11: piksel foto uji untuk tes pipeline browser
(cd ml && .venv/Scripts/pytest --cov)
(cd backend && .venv/Scripts/pytest --cov)
(cd frontend && npm run coverage && npm run e2e)
```

CI (GitHub Actions, `.github/workflows/ci.yml`) menjalankan ketiganya di setiap push dan pull request.

## Deploy ke server (F-20)

Server: VPS Ubuntu 22.04 dengan layanan systemd, Nginx, Let's Encrypt, MariaDB, dan cadangan harian terenkripsi. Langkah lengkap ada di [`docs/backend/deployment.md`](docs/backend/deployment.md).

```bash
backend/deploy/release.sh                    # komputer pengembang → dist-release/sb9-<versi>.tar.gz
sudo backend/deploy/install.sh --release sb9-<versi>.tar.gz --domain <domain> --email <email>   # di server
sudo /opt/sb9/current/backend/deploy/verify.sh <domain>                                        # cek
```

Cadangan, pemulihan (`restore.sh`), kit pemulihan, dan pindah server ada di deployment.md bagian 4–8.
