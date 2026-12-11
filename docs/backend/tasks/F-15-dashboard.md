# F-15 — Dashboard Admin/Kepala Sekolah (Backend)

- Tanggal: 2026-12-11
- Status: Selesai
- Kode spesifikasi: SB9-F-05, SB9-D-08, SB9-NF-04 (sebagian, uji beban di F-18)
- Referensi C300: Tabel 3.5 API-44; Tabel 3.7 (dashboard: Admin, Kepsek); layar S05 (mockup Gambar 3.5); C200 Fitur 5

## Tes yang ditulis lebih dulu

`tests/test_dashboard.py`. Fixture `data` memakai data uji Desember 2026 yang sama dengan F-14; hasil hitungan manualnya ditulis di docstring fixture. Jam server diganti per tes (fixture `clock`).

| Kelompok | Kasus |
|---|---|
| Angka | **ringkasan 4 Desember = hitungan manual** (guru 3 dihitung: H2 A1 66,7%, daftar belum absen; siswa 4A sesi buka H1 T1 belum 2 = 50,0%; kelas 5B tanpa sesi tidak dihitung; sesi 2/1/0/1); **tren harian Desember = hitungan manual** (100,0/60,0; 50,0/null; 0,0/60,0; 66,7/50,0); **titik tren terakhir = kartu** |
| Hari ini | jam absen masih buka (07.30) → **belum absen, bukan alpa**, kelas tanpa sesi → siswa "belum", tanpa `?date=` = hari ini; tepat 09.00 → alpa; pagi sebelum ada kegiatan → semua guru belum absen, semua siswa belum |
| Tanpa data | tanggal tanpa kegiatan → bukan hari sekolah, "Data presensi tidak ditemukan", tanpa alpa, % null, tren tetap tampil; sekolah tanpa guru dan kelas |
| Validasi, akses | tanggal setelah hari ini, format salah (`04-12-2026`, `2026-02-30`, `20261204`) → 422 `date`; Admin boleh, Guru 403, tanpa token 401; `Cache-Control: no-store` |
| Kinerja | data satu bulan sekolah (30 guru, 336 siswa, 22 hari) **< 0,5 detik** per permintaan |

**Hasil pertama dijalankan (sebelum kode): 14 gagal.** Rute belum ada, sehingga server menjawab 404.

Saat kode dibuat:
- 13 dari 14 langsung lulus. Yang gagal: persen guru pada tanggal tanpa kegiatan masih 0,0, seharusnya `null`. Diperbaiki dengan tanda `counted` di `TeacherDay`.
- Ditulis setelah kode: kasus `20261204` (Python menerima format ISO ringkas; cabang pemeriksa panjang belum tercakup).

## Yang dibangun

- `app/services/dashboard.py`:
  - `summary(db, settings, day, now)` → `Summary` (kartu guru, kelas, siswa, sesi, tren);
  - satu fungsi per tanggal (`teacher_day`, `class_days`) dipakai untuk kartu dan setiap titik tren;
  - kueri dikelompokkan per bulan (guru, absen, kelas, siswa aktif per kelas, sesi, jumlah status per sesi, siswa aktif yang sudah dipindai di sesi terbuka), tanpa kueri per orang atau per hari.
- `app/api/dashboard.py`: API-44 `GET /api/dashboard/summary`, validasi `date` berbahasa Indonesia, `no-store`.
- `app/api/__init__.py`: router dashboard.

## File yang dibuat / diubah

- Baru: `app/services/dashboard.py`, `app/api/dashboard.py`, `tests/test_dashboard.py`.
- Diubah: `app/api/__init__.py`.
- Dok: `docs/backend/{api,security,CHANGELOG}.md`, `docs/backend/tasks/F-15-dashboard.md`, `docs/decisions.md` (D-49), `docs/traceability.md`.

## Perubahan database / API / model

- Database: tidak ada.
- API: API-44 baru (lihat `docs/backend/api.md`). Peran sudah ada di `app/core/permissions.py` sejak F-03.
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
./.venv/Scripts/python.exe -m pytest tests/test_dashboard.py -q -s   # -s menampilkan waktu
uvicorn app.main:app --port 8000
# GET http://localhost:8000/api/dashboard/summary?date=2026-12-04  (token Admin/Kepsek)
```

## Hasil pengujian

- **Tes otomatis:** 620 lulus, 0 gagal (15 baru). Cakupan backend 99%; `app/api/dashboard.py` dan `app/services/dashboard.py` 100%.
- **Uji terhadap target:**
  - ringkasan harian sesuai data uji (target BUILD_PLAN F-15): lulus, angka sama dengan hitungan manual;
  - SB9-NF-04: satu permintaan dashboard rata-rata 0,077 detik, terlama 0,082 detik (5 percobaan, data satu bulan sekolah). Uji beban 50 pengguna bersamaan (Locust) di F-18.

## Keputusan dan penyimpangan

- **D-49:** API-44 ditambah tren harian bulan itu; satu aturan untuk kartu dan tren; "belum absen" selama jam absen buka; kelas yang hari ini belum membuka sesi dihitung "belum".
- Tidak dicatat di log audit (hanya baca).

## Masalah yang diketahui / pekerjaan lanjutan

- Belum ada kalender libur sekolah (D-48): hari tanpa kegiatan tidak dihitung, bukan ditandai libur.
- Kartu "5 Guru/Siswa Paling Awal" di S05 dibangun di F-16.
- Uji beban 50 pengguna bersamaan di F-18.
