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
| `JWT_SECRET` | string acak ≥ 48 karakter | Penanda tangan token login (mulai F-03) |
| `CORS_ORIGINS` | `https://absen.sekolah.sch.id` | Asal frontend, dipisah koma |
| `SB9_ML_MODELS_DIR` | `/opt/sb9/models` | Opsional; lokasi file ONNX |

## Menjalankan (sementara)

```bash
pip install -e .
uvicorn app.main:app --host 0.0.0.0 --port 8000
curl http://localhost:8000/api/health    # harus {"status":"ok",...}
```

## Cek setelah pindah server (SB9-NF-16)
1. `GET /api/health` → 200.
2. (Langkah lain ditambahkan di F-20: pulihkan database, salin model ONNX dan cek hash, cek HTTPS.)
