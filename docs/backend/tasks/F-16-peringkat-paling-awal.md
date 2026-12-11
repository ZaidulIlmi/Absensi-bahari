# F-16 — Peringkat datang paling awal (Backend)

- Tanggal: 2026-12-11
- Status: Selesai (bagian backend; layar S05/S08/S02 di laporan frontend)
- Kode spesifikasi: SB9-F-10 (sementara, D-03), SB9-F-05, SB9-NF-11, SDBM-UI-05
- Referensi C300: Tabel 3.5 (API-45/46 baru, setelah API-44); 3.2 tabel `teacher_attendances`, `student_attendances`, `school_settings`; Tabel 3.7 (laporan); layar S05, S08, S02

## Tes yang ditulis lebih dulu

`tests/test_early_arrivals.py` (20 tes). Fixture `data` memakai data uji Desember 2026 dengan batas terlambat 07.00. Hitungan manual setiap orang ditulis di docstring fixture. Jam server: Jumat 4 Desember 2026 10.00 WIB.

| Kelompok | Kasus |
|---|---|
| Hitungan manual 1 bulan | peringkat guru Desember = 1 Budi (3/3, 06.35); **2 Dedi dan 2 Gita (seri penuh)**; 4 Andi (2/3, 66,7%); 5 Citra. Absen tanpa internet Dedi memakai jam HP 06.20, bukan jam sinkron 09.30. Tepat 07.00 masih awal. Guru nonaktif dan guru yang tidak pernah datang awal tidak diperingkat |
| Seri | Dedi dan Gita sama hari dan sama rata-rata jam → peringkat sama (1, 2, 2, 4), urut nama |
| Periode | `limit` memotong daftar tetapi `total_ranked` tetap; minggu 30 Nov–4 Des (Budi 4/4, 06.26); semester ganjil 1 Jul–4 Des; bulan lampau November; semester genap tanpa data → "Data presensi tidak ditemukan" |
| Siswa | sekolah: 1 Cici, 2 Bayu, 3 Ani, 4 Fajar, dengan nama kelas dan NIS. Hanya pindai QR (manual/otomatis tidak dihitung, siswa nonaktif tidak diperingkat). Filter kelas 5B |
| Hak akses | Guru wali 4A tanpa `classroom_id` → otomatis 4A; kelas lain → 403 `not_homeroom`; guru bukan wali → 403 "Gagal: Anda belum menjadi wali kelas"; Guru pada peringkat guru → `items` kosong + posisinya sendiri (`me`), `rank: null` bila belum pernah datang awal |
| Validasi | `type` salah/kosong, `period`, `month` 13 atau setelah bulan berjalan, `limit` 0/101/`abc` → 422 dengan `field`; kelas tidak ada → 404 |
| Unduh | Excel "Paling Awal" = JSON, nama berkas, `no-store`, log audit `report_downloaded`; PDF siswa kelas wali memuat keterangan "jam guru memindai kartu"; tanpa data → 404 tanpa berkas; Guru unduh peringkat guru → 403; `format=csv` → 422 |
| Kinerja | 100.000 status siswa (20 kelas × 25 siswa × 200 sesi) + 20.000 absen guru: API-45 < 2 detik; unduh xlsx/pdf < 4 detik |

Tambahan di tes lama:
- `tests/test_migrations.py`: dua indeks baru.
- `tests/c300_spec.py`: peran API-45/46.

**Hasil pertama dijalankan (sebelum kode): 23 gagal.** Penyebabnya: rute belum ada (404), indeks belum ada, dan peta peran API-45/46 belum ada di `app/core/permissions.py`.

Saat kode dibuat:
- Semua tes lulus pada percobaan pertama setelah API dan berkas unduhan selesai.
- Ditulis setelah kode:
  - kasus `limit=abc`, karena cabang itu belum tercakup;
  - pengukuran waktu unduhan di tes kinerja.

## Yang dibangun

- `app/services/early_arrivals.py`:
  - `period_range` (minggu Senin–Minggu, bulan, semester Juli–Desember / Januari–Juni, dipotong di hari ini);
  - `report(...)`: satu kueri GROUP BY per jenis:
    - jumlah hari hadir, `SUM(CASE jam:menit ≤ batas)`, `AVG(TIME_TO_SEC(jam lokal))`;
    - jam lokal = UTC + selisih zona sekolah;
    - hanya orang aktif;
    - siswa hanya `method = qr`;
  - `_rank`: peringkat kompetisi (seri penuh → nomor sama);
  - `EarlyReport.row_for`: posisi satu guru.
- `app/api/early_arrivals.py`: API-45 dan API-46. Berisi validasi berbahasa Indonesia, aturan kelas wali, `me` untuk Guru, log audit unduhan, dan nama berkas.
- `app/services/report_files.py`: `early_xlsx` (sheet "Paling Awal") dan `early_pdf` (tabel bertema, peringkat 1–3 pink). Keduanya menulis keterangan batas datang awal, dan untuk siswa keterangan jam pindai.
- `app/db/models.py` + migrasi `0002_indeks_paling_awal.py`: `ix_teacher_attendances_date_check_in_at`, `ix_student_attendances_session_scanned_at`.
- `app/core/permissions.py`: API-45/46 untuk semua peran; batas baris dicek di endpoint.

## File yang dibuat / diubah

- Baru:
  - `app/services/early_arrivals.py`, `app/api/early_arrivals.py`;
  - `migrations/versions/0002_indeks_paling_awal.py`;
  - `tests/test_early_arrivals.py`.
- Diubah:
  - `app/api/__init__.py`, `app/core/permissions.py`, `app/db/models.py`, `app/services/report_files.py`;
  - `tests/c300_spec.py`, `tests/test_migrations.py`.
- Dok:
  - `docs/backend/{api,database,security,CHANGELOG}.md`;
  - laporan ini;
  - `docs/decisions.md` (D-50), `docs/traceability.md`.

## Perubahan database / API / model

- Database: migrasi `0002`, berisi dua indeks gabungan (lihat `docs/backend/database.md`). Tidak ada tabel atau kolom baru.
- API: API-45 dan API-46 baru (lihat `docs/backend/api.md`).
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
alembic upgrade head                                   # memasang indeks 0002
./.venv/Scripts/python.exe -m pytest tests/test_early_arrivals.py -q -s   # -s menampilkan waktu
uvicorn app.main:app --port 8000
# GET /api/reports/early-arrivals?type=teacher&period=month          (token Admin/Kepsek)
# GET /api/reports/early-arrivals/export?type=student&format=pdf     (token Guru wali)
```

## Hasil pengujian

- **Tes otomatis:** 640 lulus, 0 gagal (20 baru). Cakupan backend 99%:
  - `app/services/early_arrivals.py`: 100%;
  - `app/api/early_arrivals.py`: 95%. Yang belum tercakup: Guru wali lebih dari satu kelas, dan kelas tidak ada yang diminta Guru.
- **Uji terhadap target:**
  - hasil sama dengan hitungan manual data uji 1 bulan, seri dipecah benar, guru tidak bisa melihat kelas lain: lulus;
  - API-45 ≤ 2 detik pada 100.000 data (SB9-NF-11): siswa semester 0,40 dan 0,46 detik, guru semester 0,08 detik;
  - unduh ≤ 4 detik (SB9-F-05), 500 siswa diperingkat: xlsx 0,83 detik, pdf 0,99 detik.

## Keputusan dan penyimpangan

- **D-50:**
  - datang awal = ≤ batas terlambat (sama dengan status hadir);
  - hari hadir siswa hanya dari pindai QR;
  - seri memakai rata-rata detik, lalu peringkat sama;
  - minggu Senin–Minggu dan semester Juli–Desember / Januari–Juni;
  - Guru hanya posisinya sendiri pada peringkat guru dan tidak bisa mengunduhnya;
  - hitungan dilakukan di database.
- API-45/46 belum ada di C300 Tabel 3.5; C200/C300 perlu ditambah SB9-F-10 (D-03).

## Masalah yang diketahui / pekerjaan lanjutan

- Jam siswa adalah jam guru memindai kartu di kelas, bukan jam tiba di sekolah. Keterangan ini ditulis di berkas unduhan dan akan ditulis di layar.
- Selisih zona dihitung sekali per periode. Ini benar untuk WIB/WITA/WIT yang tanpa musim panas; zona lain tidak didukung (`school_settings.timezone` hanya zona Indonesia).
- Layar S05 (kartu 5 teratas), S08 (tab "Paling Awal"), dan S02 (peringkat kelas wali) dibangun di bagian frontend F-16.
