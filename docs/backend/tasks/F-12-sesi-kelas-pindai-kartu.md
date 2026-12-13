# F-12 — Sesi kelas dan pindai kartu siswa (Backend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-03, SB9-F-05, SB9-F-06, SB9-NF-03, SB9-NF-07, SB9-C-02
- Referensi C300: Tabel 3.5 API-24, API-32..38; Tabel 3.7 (hak akses kehadiran siswa); 3.2 `student_sessions`, `student_attendances`, `school_settings.unscanned_default_status` / `student_late_after`

## Tes yang ditulis lebih dulu

`tests/test_sessions.py` (42 kasus; jam lewat `get_now`):

| Kelompok | Kasus |
|---|---|
| API-24 | kelas wali di atas, semua kelas tampil (guru pengganti), jumlah siswa aktif, sesi hari ini; admin/kepsek 403 |
| API-33 buka | sesi hari ini + log; **buka dua kali → sesi yang sama (200)**; guru pengganti membuka kelas lain; sesi tertutup → 409; kelas tidak ada 404; `classroom_id` kosong 422; **Admin tidak bisa membuka/memindai/mengunduh bundel (403)**; kepsek 403 |
| API-36 pindai | tercatat `hadir` dengan **ID pemindai** dan perangkat; **terlambat setelah `student_late_after`** (07.00.59 masih hadir); **kode tidak terdaftar → pesan C200** "Gagal: Kode barcode tidak valid atau tidak terdaftar"; siswa nonaktif; siswa kelas lain; **siswa sama dua kali → "sudah tercatat"**; kiriman ulang id sama → idempoten; **20 pindaian offline (kirim 12, putus, kirim ulang 20) → 20/20 tanpa duplikat**, status dari waktu pindai; **≤ 1 detik per kartu**; waktu di masa depan / tanggal lain; isian rusak per kejadian; jumlah 0/101 → 422; satu log per kiriman; sesi tidak ada 404 |
| API-35 bundel | **hash kode kartu per sesi, kode asli tidak ada di respons**, tanpa siswa nonaktif; status terkini |
| API-32/34 | daftar per tanggal (bawaan hari ini) dan kelas; detail daftar siswa + jumlah per status + pemindai, tanpa `qr_token`; 404 |
| API-37 manual | baris baru `manual` + **log status lama/baru**; Admin mengoreksi hasil pindai; status/keterangan tidak sah 422; siswa bukan anggota sesi 404 |
| API-38 tutup | **yang belum dipindai jadi `alpa` (metode `auto`)**, hasil pindai dan manual tetap; status dari `unscanned_default_status`; tutup dua kali 409; **pindaian offline sebelum tutup mengganti `alpa` otomatis** (`synced_late`); pindaian setelah tutup ditolak; status manual tidak ditimpa; kode tidak menulis "alpa" langsung |

**Hasil pertama dijalankan (sebelum kode):** **41 gagal/error, 1 lulus**. Yang lulus, `test_session_detail_404`, lulus kebetulan karena rute belum ada sehingga server menjawab 404.

Saat kode dibuat:
- **Kesalahan kode yang ditemukan tes:** tanggal pindai dihitung dari datetime naif, yang dibaca sebagai jam lokal komputer, bukan UTC. Akibatnya semua pindaian dianggap `wrong_date`. Diperbaiki dengan `as_aware()`.
- **Dua kesalahan tes:** jam uji 06.50 dengan pindaian 07.01 dan 07.05, sehingga pindaian dianggap "di masa depan". Jam uji dimajukan ke 07.10.

## Yang dibangun

- `app/services/sessions.py`:
  - `open_session` (dipakai bersama, aman terhadap bentrok UNIQUE);
  - `close_session` (status bawaan dari pengaturan);
  - `set_status`;
  - `ScanSync`: cek ulang per kejadian dalam savepoint, satu log per kiriman;
  - `roster`, `counts`, `summary`, `token_hash`, `scan_status`.
- `app/api/sessions.py`: API-32..38.
- `app/api/teacher.py`: API-24.
- `app/core/permissions.py`: API-33/35/36 hanya Guru (D-46); `tests/c300_spec.py` disesuaikan.
- `app/services/audit.py`: 4 aksi baru.

## File yang dibuat / diubah

- Baru: `app/services/sessions.py`, `app/api/sessions.py`, `tests/test_sessions.py`
- Diubah: `app/api/__init__.py`, `app/api/teacher.py`, `app/core/permissions.py`, `app/services/audit.py`, `tests/c300_spec.py`
- Dok: `docs/backend/{api,security,database,CHANGELOG}.md`, `docs/decisions.md` (D-46, catatan D-27), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema. Arti kolom `method`, `client_event_id`, `synced_late` untuk siswa ditulis di `database.md`.
- API: API-24, API-32..38 baru (`api.md`); matriks hak akses diperbarui.
- Model: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
uvicorn app.main:app --port 8000
# token guru
curl -X POST localhost:8000/api/student-sessions/open -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"classroom_id": 1}'
curl -X POST localhost:8000/api/student-sessions/1/sync -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"events": [{"client_event_id": "6f1c…", "qr_token": "<isi QR>", "scanned_at": "2026-12-10T23:51:00Z"}]}'
curl -X POST localhost:8000/api/student-sessions/1/close -H "Authorization: Bearer <token>"
```

## Hasil pengujian

- Tes otomatis backend: **564 lulus, 0 gagal** (522 lama + 42 baru). Cakupan total **99%**: `api/sessions.py` 99%, `services/sessions.py` 96%. Yang tidak tercakup adalah cabang bentrok bersamaan dan pengaturan sekolah yang belum ada. ruff bersih.
- **Target BUILD_PLAN F-12:**
  - buka/tutup sesi;
  - tutup sesi → yang belum dipindai jadi `alpa`;
  - 20 pindaian offline → 20/20 tanpa duplikat;
  - ubah status manual tercatat.

  Semua diuji di `test_sessions.py`.
- **SB9-NF-03:** satu kartu dicatat server < 1 detik (`test_sync_performance_one_second_per_card`, MariaDB lokal). Waktu dekode kamera diukur di frontend.

## Keputusan dan penyimpangan

- **D-46:**
  - guru memindai kelas mana pun (C200 lintas kelas);
  - Admin TU tidak membuka sesi atau memindai (Tabel 3.7);
  - bundel berisi hash kode kartu, bukan kode asli;
  - satu jalur kirim untuk online dan offline;
  - status dihitung dari waktu pindai;
  - sesi terbuka dipakai bersama, tanpa buka ulang;
  - pindaian offline sebelum tutup mengganti status otomatis.
- D-27: catatan "Guru: kelas walinya (dibatasi di F-12)" diganti oleh D-46.

## Masalah yang diketahui / pekerjaan lanjutan

- **Selesai di F-23:** sesi yang lupa ditutup guru kini ditutup otomatis oleh penjadwal server pada jam dari Pengaturan (`session_auto_close_enabled`, `session_auto_close_time`; bawaan aktif `17:00` waktu sekolah). Sesi tanggal sebelumnya yang masih terbuka langsung ditutup. Lihat `docs/backend/tasks/F-23-tutup-sesi-otomatis.md` dan D-56.
- Kepala Sekolah memantau kehadiran siswa lewat laporan dan dashboard (F-14, F-15), bukan API sesi.
