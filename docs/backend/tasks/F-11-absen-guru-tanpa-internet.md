# F-11 — Absen guru tanpa internet + sinkronisasi (Backend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05, SB9-NF-06, SB9-NF-07
- Referensi C300: Tabel 3.5 API-30, API-31; 3.2 `teacher_attendances` (`source`, `synced_at`, `synced_late`), `teacher_nonces`; 3.6 (nonce sekali pakai, validasi ulang di server)

## Tes yang ditulis lebih dulu

`tests/test_offline.py` (31 kasus saat pertama ditulis; jam lewat `get_now`, embedding dari model ML asli):

| Kelompok | Kasus |
|---|---|
| Hak akses | API-30/31: admin dan kepsek 403 |
| API-31 | **embedding terenkripsi** dengan kunci paket (bisa dibuka dengan data terkait guru itu saja), 7 nonce `off-` (satu per tanggal) tersimpan, pengaturan, 3 model + SHA-256 + URL, masa berlaku 7 hari, log tanpa kunci; unduh ulang memakai nonce yang sama dengan kunci baru; tanpa wajah 409 |
| API-30 diterima | `source = offline`, **status dari `captured_at`** (hadir 06.45, terlambat 07.20), `check_in_at` = `captured_at`, `synced_at`, nonce terpakai, log; **sinkron 10.00 untuk absen 06.50 → tetap hadir, `synced_late = 1`**; **kiriman ganda (dalam satu permintaan dan permintaan berikutnya) tanpa data ganda**; beberapa kejadian diproses sendiri-sendiri |
| API-30 ditolak (alasan tercatat) | **luar radius**, **lebih dari 24 jam**, waktu di masa depan, **nonce bekas**, nonce tanggal lain / nonce online, liveness rendah, wajah tidak cocok, **salinan embedding terdaftar**, sudah absen online hari itu, di luar jam absen, GPS kurang akurat, isian kejadian rusak (6), wajah belum direkam, jumlah kejadian 0/21 → 422, id kejadian milik guru lain |

**Hasil pertama dijalankan (sebelum kode):** **31 gagal, 0 lulus** (rute belum ada).

Saat kode dibuat, 1 tes gagal karena kesalahan tes. Tes "beberapa kejadian" memakai jam server 07.00 esok hari, sehingga kejadian kemarin (06.40) sudah lebih dari 24 jam dan benar ditolak `too_old`. Jam di tes diperbaiki.

Ditambahkan setelah laporan cakupan (langsung lulus):
- kejadian tanpa isian;
- sampel rusak dilewati di paket;
- semua sampel rusak;
- kunci belum diatur;
- bentrok UNIQUE saat menyimpan.

Total 36.

## Yang dibangun

- `app/services/offline.py`: `build_pack` (enkripsi ulang embedding, nonce offline per tanggal, pengaturan, model), `OfflineSync` (cek ulang per kejadian, simpan `source = offline`, log setiap kejadian), `REPLAY_SIMILARITY = 0,995`.
- `app/api/teacher.py`: API-31 `GET /teacher/offline-pack`, API-30 `POST /teacher/attendance/sync`.
- `app/services/audit.py`: aksi `offline_pack_issued`.

## File yang dibuat / diubah

- Baru: `app/services/offline.py`, `tests/test_offline.py`
- Diubah: `app/api/teacher.py`, `app/services/audit.py`
- Dok: `docs/backend/{api,security,database,deployment,CHANGELOG}.md`, `docs/decisions.md` (D-45), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema; `teacher_nonces` kini juga berisi nonce offline (`off-`), `teacher_attendances` berisi `source = offline` dengan `synced_at`/`synced_late`.
- API: API-30, API-31 baru (`api.md`).
- Model: memakai `sb9_ml.best_similarity`, `decrypt_embedding`.

## Cara menjalankan dan mencoba

```bash
cd backend
uvicorn app.main:app --port 8000
curl http://localhost:8000/api/teacher/offline-pack -H "Authorization: Bearer <token guru>"
curl -X POST http://localhost:8000/api/teacher/attendance/sync -H "Authorization: Bearer <token guru>" \
  -H "Content-Type: application/json" -d '{"events": [ … ]}'
```

## Hasil pengujian

- Tes otomatis backend: **522 lulus, 0 gagal** (486 lama + 36 baru). Cakupan total **99%**: `services/offline.py` 100%. ruff bersih.
- Tes ML: 99 lulus. Frontend: Vitest 414, Playwright 46 (laporan frontend F-11).
- **Target BUILD_PLAN F-11:** kiriman ganda tanpa data ganda; nonce bekas, luar radius, dan > 24 jam ditolak dengan alasan tercatat; status dihitung dari `captured_at`. Semuanya diuji di `test_offline.py`. Alur ujung ke ujung (mode pesawat → tersimpan kuning → tersinkron otomatis) diuji di `frontend/e2e/offline.spec.ts`.

## Keputusan dan penyimpangan

- D-45:
  - embedding dikirim ke HP terenkripsi dengan kunci paket (bukan kunci server);
  - nonce offline per tanggal;
  - HP mengirim embedding + skor, bukan foto;
  - server mengecek ulang semuanya dan menolak salinan sampel;
  - arti `synced_late`;
  - `check_in_at` = `captured_at` untuk offline.

## Masalah yang diketahui / pekerjaan lanjutan

- Liveness offline dihitung HP (server hanya memeriksa ambang skor yang dikirim). Absen online tetap jalur utama; kejadian offline ditandai dan tercatat untuk diperiksa Admin TU.
- Belum ada layar Admin untuk meninjau absen offline yang ditolak; tersedia di log audit (F-04) dan laporan (F-14).
