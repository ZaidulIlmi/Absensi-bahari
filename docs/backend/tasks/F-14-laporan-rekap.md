# F-14 — Laporan rekap (Backend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-05, SB9-D-08, SB9-NF-07, SDBM-UI-05
- Referensi C300: Tabel 3.5 API-39..43; Tabel 3.7 (laporan: Admin, Kepsek R; Guru "rekap kelas wali"); 3.6 (unduhan laporan dicatat); C200 Fitur 5, UC-05, SB9-D-08

## Tes yang ditulis lebih dulu

`tests/test_reports.py`. Fixture `data` berisi data uji Desember 2026; hasil hitungan manualnya ditulis di docstring fixture.

| Kelompok | Kasus |
|---|---|
| API-39 | Admin dan Kepsek melihat semua kelas (+ wali, jumlah siswa aktif); **Guru hanya kelas walinya** (guru tanpa kelas wali → kosong) |
| API-40 | **angka rekap guru = hitungan manual** (hari efektif 4 dari 5 tanggal, H/T/A, %, rata-rata jam masuk, guru nonaktif dengan absen tampil, guru baru dihitung sejak akun dibuat, total 42,9%); detail harian satu guru; rekap harian satu tanggal; bawaan awal bulan–hari ini; **rentang terbalik → pesan C200**; > 366 hari ditolak; guru tidak ada 404; periode tanpa data → "Data presensi tidak ditemukan"; Guru 403 |
| API-42 | **angka rekap siswa = hitungan manual** (matriks status per sesi, "belum" untuk sesi terbuka, siswa pindahan/nonaktif, total, jumlah per hari, tanpa `qr_token`); **guru wali boleh, kelas lain 403** (JSON dan unduhan); validasi `classroom_id`/`month`/kelas; bulan tanpa sesi |
| API-41/43 | **isi Excel sama dengan JSON** (sheet, kepala kolom, baris, total, matriks H/T/A dan H/T/S/I/A/-); **PDF** A4 mendatar berisi judul, periode, nama, persen; **unduhan tercatat di log audit**; **tanpa data → 404, berkas tidak dibuat, tidak ada log**; format/rentang salah 422; **nama `=HYPERLINK(...)` tetap teks di Excel** |
| Kinerja | **unduh rekap guru 1 tahun** (30 guru × 250 hari) xlsx dan pdf **< 4 detik**; rekap siswa kelas 40 siswa dengan riwayat 1 tahun < 4 detik |

**Hasil pertama dijalankan (sebelum kode): 22 gagal.** Rute belum ada, sehingga server menjawab 404. Satu kesalahan tes ikut diperbaiki: NIS buatan helper `student()` bentrok untuk "Murid 00..39" (IntegrityError).

Ditulis setelah kode: `test_api42_bawaan_bulan_ini_dan_guru_tanpa_profil` (cabang yang belum tercakup).

Saat kode dibuat: semua 22 tes lulus pada percobaan pertama. Setelah itu ditambahkan warna kode status di matriks PDF. Percobaan pertamanya gagal karena tanda tangan fungsi `_table` tidak ikut berubah (NameError), lalu diperbaiki.

## Yang dibangun

- `app/services/reports.py`:
  - `school_days` (hari efektif);
  - `teacher_report` → `TeacherReport`/`TeacherRow` (status per hari, H/T/A, %, rata-rata jam);
  - `student_report` → `StudentReport`/`StudentRow` (status per sesi, "belum", jumlah per hari).
- `app/services/report_files.py`:
  - `teacher_xlsx`, `student_xlsx` (openpyxl; teks dipaksa bertipe teks);
  - `teacher_pdf`, `student_pdf` (ReportLab platypus, A4 mendatar, header biru + garis pink, nomor halaman, kode berwarna).
- `app/api/reports.py`: API-39..43, pemeriksaan rentang/bulan/format/kelas wali, log audit unduhan.
- `app/services/brand.py`: token warna terang untuk berkas cetak (dipakai juga `qr_cards.py`).
- `app/services/audit.py`: aksi `report_downloaded`.

## File yang dibuat / diubah

- Baru:
  - `app/api/reports.py`;
  - `app/services/reports.py`, `app/services/report_files.py`, `app/services/brand.py`;
  - `tests/test_reports.py`.
- Diubah:
  - `app/api/__init__.py`, `app/services/audit.py`, `app/services/qr_cards.py` (warna dari `brand`);
  - `pyproject.toml` (`openpyxl`).
- Dok:
  - `docs/backend/{api,security,CHANGELOG}.md`;
  - `docs/decisions.md` (D-48);
  - `docs/traceability.md`.

## Perubahan database / API / model

- Database: tidak ada. Indeks yang ada sudah cukup: `teacher_attendances.date`, `student_sessions(classroom_id, date)`, FK `student_attendances.session_id`.
- API: API-39..43 baru (`api.md`).
- Model: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
pip install -e ".[dev]"
uvicorn app.main:app --port 8000
curl -H "Authorization: Bearer <token>" "localhost:8000/api/reports/teachers?date_from=2026-12-01&date_to=2026-12-31"
curl -o rekap.xlsx -H "Authorization: Bearer <token>" \
  "localhost:8000/api/reports/students/export?format=xlsx&month=2026-12&classroom_id=1"
```

## Hasil pengujian

- Tes otomatis backend: **605 lulus, 0 gagal** (582 lama + 23 baru). Cakupan total **99%**: `services/reports.py` 100%, `services/report_files.py` 99%, `api/reports.py` 99%. ruff bersih.
- **Angka rekap = hitungan manual:** guru (4 guru, 14 hari-guru, 42,9%) dan siswa (5 siswa, 13 hari-siswa, 53,8%) sama persis. Lihat docstring fixture `data`.
- **SB9-F-05 (≤ 4 detik)**, 3 kali percobaan di komputer pengembang (MariaDB lokal):

  | Unduhan | Data | xlsx | pdf |
  |---|---|---|---|
  | Rekap guru 1 tahun | 30 guru × 250 hari (±6.800 absen) | 0,50–0,60 detik | 0,23–0,29 detik |
  | Rekap siswa 1 bulan | kelas 40 siswa, riwayat 200 sesi (8.000 baris) | 0,12–0,14 detik | 0,05–0,06 detik |

- **Unduhan tercatat:** `report_downloaded` diuji untuk keempat kombinasi (guru/siswa × xlsx/pdf).

## Keputusan dan penyimpangan

- **D-48:**
  - hari efektif dari data (tanpa kalender libur);
  - guru tanpa absen = alpa, dihitung sejak akun dibuat;
  - matriks siswa per tanggal sesi dengan "belum";
  - % = (hadir + terlambat) / hari;
  - rentang maksimal 366 hari;
  - tanpa data: JSON 200 + pesan, unduhan 404;
  - Guru wali membuka rekap siswa kelas walinya.

## Masalah yang diketahui / pekerjaan lanjutan

- Belum ada kalender libur sekolah. Hari yang semua gurunya lupa absen dan tidak ada sesi kelas tidak dihitung sebagai hari efektif.
- Izin/sakit guru belum dicatat sistem (C300 tidak punya tempatnya). Ketidakhadiran guru selalu tampil sebagai alpa.
- Grafik dan ringkasan harian ada di dashboard (F-15, API-44).
