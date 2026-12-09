# F-04 — Log audit (Backend)

- Tanggal: 2026-12-09
- Status: Selesai. Pembatasan hak database per tabel di server produksi disiapkan di F-20 (D-32).
- Kode spesifikasi: SB9-NF-07
- Referensi C300: 3.2 tabel `audit_logs`, Tabel 3.5 API-22 (`?limit=50`, maks. 200 baris), Tabel 3.6 (audit tanpa fitur hapus/ubah), Tabel 3.7 (Admin dan Kepsek melihat log audit)

## Tes yang ditulis lebih dulu

`tests/test_audit.py` (28 tes):

| Kelompok | Kasus |
|---|---|
| Pencatat | `record_audit` menyimpan detail JSON + pelaku + waktu; aksi yang belum terdaftar ditolak; semua aksi F-02/F-03 punya label Indonesia |
| Tidak bisa diubah/dihapus | ubah lewat ORM → `AuditLogImmutableError`; hapus lewat ORM; `update(AuditLog)` massal; `delete(AuditLog)` massal; modul audit tidak punya fungsi ubah/hapus; rute berpath "audit" hanya GET; POST/PUT/PATCH/DELETE ke API-22 → 405 |
| Hak akses | admin 200, kepsek 200, guru 403; tanpa token 401 |
| Isi API-22 | **login berhasil dan gagal terlihat** (lewat API-01 sungguhan) beserta pelaku, alasan, IP; bentuk respons dan urutan terbaru dulu; `created_at` berakhiran Z; limit bawaan 50, 200 boleh, 201/0 → 422; offset halaman berikutnya; filter aksi; filter tanggal di WIB (melewati tengah malam UTC); zona waktu dari `school_settings` (WITA); zona waktu tidak sah → bawaan; rentang terbalik → 422 berpesan; cari nama/username/detail dengan `%`/`_` aman; filter pengguna; detail bukan JSON; aksi lama tanpa label; membaca tidak menambah log |

**Hasil pertama dijalankan (sebelum kode):** file gagal dimuat — `ImportError: cannot import name 'ACTION_LABELS' from 'app.services.audit'`. Sesuai harapan. Tes "zona waktu tidak sah → bawaan" ditambahkan setelah laporan cakupan menunjukkan cabang itu belum teruji (langsung lulus karena kodenya sudah ada).

## Yang dibangun

- `app/api/audit_logs.py`: API-22 dengan filter, `total`, `timezone`, daftar aksi.
- `app/db/models.py`: `AuditLogImmutableError` + event `before_update`, `before_delete` (AuditLog) dan `do_orm_execute` (UPDATE/DELETE massal).
- `app/services/audit.py`: `ACTION_LABELS`, `action_label()`, validasi aksi di `record_audit()`.
- `app/services/school_time.py`: `school_timezone()`, `utc_bounds()`, `as_utc()` (dipakai lagi di F-10, F-14).
- `app/api/__init__.py`: router audit didaftarkan di `API_ROUTERS`.

## File yang dibuat / diubah

- Baru: `app/api/audit_logs.py`, `app/services/school_time.py`, `tests/test_audit.py`
- Diubah: `app/db/models.py`, `app/services/audit.py`, `app/api/__init__.py`, `pyproject.toml` (`tzdata`, ruff `fastapi.Query`)
- Dok: `docs/backend/{api,security,database,deployment,CHANGELOG}.md`, `docs/decisions.md` (D-32, D-33), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema (tanpa migrasi). Perlindungan ubah/hapus di lapisan aplikasi (ORM).
- API: API-22 baru (`docs/backend/api.md`).
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend && pip install -e ".[dev]"     # menambah tzdata
uvicorn app.main:app --port 8000
# login sebagai admin (API-01), lalu:
curl "http://localhost:8000/api/admin/audit-logs?limit=10&action=login_failed" -H "Authorization: Bearer <token>"
```

## Hasil pengujian

- Tes otomatis backend: **231 lulus, 0 gagal** (203 lama + 28 baru), cakupan **99%**; ruff bersih.
- Uji dengan backend + MariaDB dev: API-22 mengembalikan 14 baris audit nyata (login admin dari F-03); `limit=200&q=admin` **66 ms**; `DELETE /api/admin/audit-logs` → **405**.
- SB9-NF-07 (waktu, IP, ID pengguna tercatat, tak terubah): waktu (`created_at`), IP + perangkat (`detail.ip`, `detail.user_agent`), ID pengguna (`actor_user_id`) tercatat; ubah/hapus lewat aplikasi ditolak. "ID pemindai" dicatat saat fitur pindai dibangun (F-12).

## Keputusan dan penyimpangan

- D-32: tidak memakai trigger database (butuh hak SUPER di MySQL 8 dengan binlog, sering tidak tersedia di hosting); dipakai penjaga ORM + rekomendasi hak per tabel.
- D-33: API-22 diberi filter dan amplop respons (`items`, `total`, `timezone`, `actions`) yang tidak dirinci C300.

## Masalah yang diketahui / pekerjaan lanjutan

- SQL mentah (`text("DELETE …")`) atau akses langsung ke database tetap bisa mengubah log; ditutup dengan hak database per tabel di F-20.
- Pencarian `q` memakai `LIKE '%…%'` pada kolom TEXT (tanpa indeks); diuji dengan 100.000 baris di F-18.
- F-05 dst. wajib mendaftarkan aksi baru di `ACTION_LABELS` (perubahan data master, unduhan laporan).
