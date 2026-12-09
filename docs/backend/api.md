# API Backend

Semua endpoint ada di bawah `/api`. Format JSON. Autentikasi JWT Bearer mulai F-03. Dokumentasi interaktif (OpenAPI) tersedia di `/api/docs` saat server berjalan.

Kode error umum (berlaku mulai F-03): `401` belum login / token tidak sah, `403` peran tidak berhak, `404` tidak ditemukan, `422` isian tidak valid.

| ID | Method | Path | Peran | Fitur | Kode spesifikasi |
|---|---|---|---|---|---|
| API-00 | GET | `/api/health` | Publik | F-00 | SB9-NF-09, SB9-NF-16 |

API-01..46 (C300) ditambahkan saat fiturnya dibangun.

---

## API-00 — Cek kesehatan server

- **Method / path:** `GET /api/health`
- **Peran:** publik (tanpa token), dipakai monitor uptime dan pengecekan setelah pindah server.
- **Request:** tidak ada.
- **Response 200:**
  ```json
  { "status": "ok", "service": "sb9-backend", "version": "0.1.0" }
  ```
- **Kode error:** tidak ada khusus. Jika server mati, tidak ada respons (monitor menganggap gagal).
- **Catatan:** tidak menyentuh database agar selalu cepat. Bukan bagian dari daftar API C300 (lihat `docs/decisions.md` D-08).
- **Kode spesifikasi:** SB9-NF-09, SB9-NF-16.
- **Tes:** `backend/tests/test_health.py`.
