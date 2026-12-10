# F-10 — Absen masuk guru online (Backend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SB9-NF-02, SB9-NF-07 (juga SB9-F-05, SB9-F-08, SB9-C-03)
- Referensi C300: Tabel 3.5 API-23, API-27, API-28, API-29; 3.2 `teacher_attendances`, `teacher_nonces`; 3.6 (validasi ulang jarak di server, nonce sekali pakai); C200 UC-02

## Tes yang ditulis lebih dulu

`tests/test_checkin.py` (37 kasus saat pertama ditulis; jam dikendalikan lewat `get_now`, model ML asli):

| Kelompok | Kasus |
|---|---|
| Jarak | haversine: 0 m, ±30 m, ±250 m, Monas–Bundaran HI ±2,2 km |
| Hak akses | API-23/27/28/29: admin dan kepsek 403 |
| API-27 | status belum absen + titik/jam sekolah + **nonce sekali pakai** tersimpan (berbeda tiap panggilan); tanpa wajah → tanpa nonce; tanggal mengikuti zona sekolah |
| API-29 berhasil | hadir pukul 06.45 (data tersimpan lengkap, nonce terpakai, log dengan skor); **status hadir/terlambat** di batas 06.00, 07.00.59, 07.01, 08.59; **≤ 3 detik**; kiriman ulang id sama → tanpa data ganda |
| API-29 ditolak | **satu absen per hari** (hari berikutnya boleh); **luar radius** (pesan C200 + jarak, tercatat); **akurasi GPS buruk**; radius/akurasi dari pengaturan; wajah tidak cocok; foto cetak (liveness); tanpa wajah; **nonce bekas** (replay); nonce tidak dikenal/milik guru lain; nonce kedaluwarsa; nonce kemarin; di luar jam absen (05.59, 09.01); wajah belum direkam; isian salah (4); **semua percobaan tercatat**; foto tidak disimpan |
| API-28 | 30 hari terakhir, terbaru dulu, hanya milik sendiri, filter tanggal; rentang terbalik / > 366 hari ditolak |
| API-23 | profil, kelas wali, status hari ini (tanpa nonce), pengaturan; akun guru tanpa profil 404 |

**Hasil pertama dijalankan (sebelum kode):** file gagal dikumpulkan (`ModuleNotFoundError: app.core.clock`), 0 tes jalan.

Saat kode dibuat, 2 tes gagal:
- **Absen kedua di hari yang sama dijawab 422, bukan 409.** API-27 tidak memberi nonce setelah absen, dan pemeriksaan isian berjalan sebelum cek "sudah absen". Kode diperbaiki: cek keadaan (wajah, jam, sudah absen) dipisah ke `precheck()` dan dijalankan sebelum pemeriksaan isian.
- Tes riwayat membuat tanggal 0 (kesalahan data tes); tes diperbaiki.

Ditambahkan setelah laporan cakupan (langsung lulus): `get_now`, isian lain (3), pengaturan sekolah belum ada, kunci belum diatur, sampel rusak, model hilang, dua permintaan bersamaan (UNIQUE `teacher_id`+`date`). Total 46.

## Yang dibangun

- `app/api/teacher.py`: API-23, API-27, API-28, API-29.
- `app/services/attendance.py`: `CheckIn` (`precheck` → `run`: nonce, GPS, jarak, `sb9_ml.verify`, status, simpan, log setiap percobaan), `issue_nonce`, pesan C200, format jam "06.45 WIB".
- `app/services/geo.py`: `distance_m` (haversine, jari-jari bumi 6.371.008,8 m).
- `app/core/clock.py`: `get_now` (dependency waktu server).
- `app/services/audit.py`: aksi `teacher_checkin`, `teacher_checkin_failed`.

## File yang dibuat / diubah

- Baru: `app/api/teacher.py`, `app/services/attendance.py`, `app/services/geo.py`, `app/core/clock.py`, `tests/test_checkin.py`
- Diubah: `app/api/__init__.py`, `app/services/audit.py`
- Dok: `docs/backend/{api,security,database,CHANGELOG}.md`, `docs/decisions.md` (D-44), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema; `teacher_attendances` dan `teacher_nonces` mulai diisi.
- API: API-23, 27, 28, 29 baru (rincian dan kode error di `api.md`).
- Model: memakai `sb9_ml.verify` (ML F-10).

## Cara menjalankan dan mencoba

```bash
cd backend
uvicorn app.main:app --port 8000
# sebagai guru yang sudah merekam wajah, dalam jam absen:
curl http://localhost:8000/api/teacher/attendance/today -H "Authorization: Bearer <token guru>"   # ambil nonce
curl -X POST http://localhost:8000/api/teacher/attendance/check-in -H "Authorization: Bearer <token guru>" \
  -H "Content-Type: application/json" -d @absen.json   # {nonce, latitude, longitude, accuracy_m, photo, client_event_id}
```

## Hasil pengujian

- Tes otomatis backend: **486 lulus, 0 gagal** (440 lama + 46 baru). Cakupan total **99%**: `api/teacher.py`, `services/attendance.py`, `services/geo.py`, `core/clock.py` 100%. ruff bersih.
- Tes ML: 95 lulus (laporan ML F-10).
- **Target C200:**
  - SB9-F-01: 250 m → ditolak dengan pesan C200 + jarak; ±30 m → diterima; akurasi > batas ditolak; radius/akurasi dari Pengaturan.
  - SB9-F-02 / F-07: wajah orang lain → "Wajah tidak cocok…"; foto cetak → "Anti-spoofing Triggered".
  - SB9-NF-02: ambil nonce + absen dengan model asli dan MariaDB 0,42–0,55 s (tes otomatis; target ≤ 3 s).
  - SB9-NF-07: setiap percobaan tercatat dengan alasan dan skor.
- **Server asli (uvicorn) tidak diuji kali ini.** Absen yang berhasil meninggalkan baris kehadiran dan log audit yang memang tidak bisa dihapus lewat aplikasi, sehingga guru uji tidak bisa dibersihkan dari database pengembangan. Tes otomatis sudah memakai MariaDB dan model ML asli lewat aplikasi FastAPI yang sama.

## Keputusan dan penyimpangan

- D-44: nonce dari API-27 (15 menit, terpakai pada percobaan pertama); jam absen ditegakkan; aturan terlambat per menit; urutan pemeriksaan; pesan C200 ditambah jarak; API-23 berisi titik/jam sekolah untuk S02/S03; kiriman ulang idempoten.

## Masalah yang diketahui / pekerjaan lanjutan

- Guru yang datang setelah `teacher_checkin_end` tidak bisa absen (status hanya `hadir`/`terlambat` di C300); rekap "tidak hadir" dihitung di laporan (F-14).
- GPS palsu tidak bisa dideteksi sepenuhnya oleh web; mitigasi lewat wajah + liveness + log.
- Absen tanpa internet (`source = offline`, API-30/31) di F-11.
