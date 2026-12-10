# F-06 — Kelola kelas dan siswa (Backend)

- Tanggal: 2026-12-09
- Status: Selesai. PDF kartu QR (API-14) dibangun di F-13.
- Kode spesifikasi: SB9-F-06, SB9-F-04, SB9-D-02, SB9-D-03 (CSV), SB9-NF-07
- Referensi C300: 3.2 tabel `classrooms`, `students`; Tabel 3.5 API-10..13, API-15..19; Tabel 3.7 (Admin kelola, Kepsek baca); layar S06

## Tes yang ditulis lebih dulu

`tests/test_classes.py` (20 fungsi tes) dan `tests/test_students.py` (31 fungsi tes); dengan parametrisasi totalnya 73 kasus.

| Kelompok | Kasus |
|---|---|
| Hak akses | API-10/15: admin dan kepsek 200, guru 403; API-11..13 dan API-16..19: kepsek dan guru 403 |
| API-10 daftar kelas | wali kelas, jumlah siswa aktif dan total, urut tingkat lalu nama, `total` |
| API-11 tambah kelas | berhasil + log audit; satu guru boleh menjadi wali dua kelas; nama ganda 409 (termasuk beda huruf besar/kecil); isian salah 422 per kolom (nama kosong/terlalu panjang, tingkat kosong/7/huruf, wali kosong); wali harus guru yang ada dan aktif; **simpan ≤ 1 detik** |
| API-12 ubah kelas | ganti nama/tingkat/wali tercatat lama → baru; ganti wali membuat guru lama bisa dihapus; tanpa perubahan tidak dicatat; nama ganda 409, nama sendiri boleh; wali nonaktif ditolak; kelas tidak ada 404 |
| API-13 hapus kelas | kelas kosong terhapus + tercatat; **masih ada siswa (termasuk nonaktif) → 409**; **punya sesi absensi → 409**; tidak ada 404 |
| API-16 tambah siswa | **`qr_token` acak 32 karakter, tidak sama dengan NIS, tidak ada di respons**; 20 siswa → 20 kode berbeda; log audit tanpa kode kartu; NIS ganda 409 "NIS sudah terdaftar dalam basis data"; isian salah 422; **simpan ≤ 1 detik** |
| API-15 daftar siswa | filter kelas, cari nama/NIS, status, halaman (`limit`/`offset`, `total`); siswa tanpa kelas; batas `limit` 1–200 |
| API-17 ubah siswa | ubah nama, pindah kelas, nonaktifkan tercatat; lepas dari kelas (`null`); **buat ulang kode kartu** (kode berubah, log hanya "dibuat ulang"); ubah NIS; NIS ganda 409; tanpa perubahan tidak dicatat; tidak ada 404 |
| API-18 hapus siswa | tanpa riwayat terhapus + tercatat; **punya riwayat absensi → 409**; tidak ada 404 |
| API-19 impor CSV | **180 siswa masuk, semua kode kartu unik, tercatat sekali**; **laporan baris gagal** (NIS/nama/kelas kosong, format NIS, kelas tidak ada, NIS ganda di berkas, NIS sudah terdaftar) dan baris valid tetap masuk; Excel titik koma + BOM + judul kolom lain; berkas ANSI Windows; berkas tidak valid 422 (judul kolom kurang, judul saja, berkas kosong, berkas gambar); nama terlalu panjang; sel raksasa; > 2000 baris; > 1 MB → 413; tanpa berkas 422 |

**Hasil pertama dijalankan (sebelum kode):** 70 gagal, 0 lulus. Semua gagal karena rute belum ada (404). Tiga tes ditambahkan kemudian, setelah laporan cakupan menunjukkan cabang yang belum teruji: ubah NIS (API-17), nama impor terlalu panjang, dan sel raksasa yang membuat modul `csv` menolak berkas (`csv.Error` → 422).

## Yang dibangun

- `app/api/classes.py`: API-10..13 (validasi per kolom, cek wali aktif, cek siswa/sesi sebelum hapus, log audit).
- `app/api/students.py`: API-15..19 (daftar berhalaman, kode kartu otomatis, `reset_qr_token`, cek riwayat absensi, impor CSV dengan laporan baris gagal).
- `app/services/qr_tokens.py`: `new_qr_token`, `new_qr_tokens` (acak 192 bit, dicek unik ke database).
- `app/api/common.py`: validasi dan error bersama (`invalid`, `duplicate`, `clean_text`, `clean_code`, `like_pattern`, `saving()`); `teachers.py` dan `audit_logs.py` dipindah ke bantuan ini tanpa mengubah perilaku (47 tes F-05 tetap lulus).
- `app/services/audit.py`: 7 aksi baru dengan label bahasa Indonesia.
- `app/api/__init__.py`: router kelas dan siswa didaftarkan.
- Tes: fixture `api_client` (`tests/conftest.py`) dan `auth_headers` (`tests/factories.py`).

## File yang dibuat / diubah

- Baru: `app/api/classes.py`, `app/api/students.py`, `app/api/common.py`, `app/services/qr_tokens.py`, `tests/test_classes.py`, `tests/test_students.py`
- Diubah: `app/api/__init__.py`, `app/api/teachers.py`, `app/api/audit_logs.py`, `app/services/audit.py`, `tests/conftest.py`, `tests/factories.py`, `pyproject.toml` (`python-multipart`, `fastapi.File` di daftar ruff)
- Dok: `docs/backend/{api,security,database,deployment,CHANGELOG}.md`, `docs/decisions.md` (D-36, D-37), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema (tanpa migrasi).
- API: API-10..13 dan API-15..19 baru; kode error baru `classroom_not_found`, `classroom_has_students`, `classroom_has_history`, `student_not_found`, `student_has_history`, `invalid_csv`, `file_too_large` (413).
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
pip install -e ".[dev]"          # memasang python-multipart
uvicorn app.main:app --port 8000
# login sebagai admin (API-01), lalu:
curl -X POST http://localhost:8000/api/admin/classes -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"name":"4A","grade":"4","homeroom_teacher_id":1}'
curl -X POST http://localhost:8000/api/admin/students/import -H "Authorization: Bearer <token>" \
  -F "file=@siswa.csv"
curl "http://localhost:8000/api/admin/students?q=ahmad&limit=25" -H "Authorization: Bearer <token>"
```

## Hasil pengujian

- Tes otomatis backend: **351 lulus, 0 gagal** (278 lama + 73 baru). Cakupan total **99%**: `classes.py` 99%, `students.py` 99%, `common.py` 100%, `qr_tokens.py` 100%, `teachers.py` 100%. ruff bersih.
- Tes ML (tidak tersentuh): 3 lulus.
- **SB9-F-06 (simpan ≤ 1 detik):**
  - Tes otomatis (MariaDB tes): tambah kelas 6 kali dan tambah siswa 10 kali, masing-masing di bawah 1 detik; impor 180 siswa 0,074 s.
  - Server asli (uvicorn + MariaDB dev): tambah/ubah kelas maks. 0,021 s; tambah siswa 10 kali rata-rata 0,008 s (maks. 0,016 s); ubah + kartu baru 10 kali maks. 0,010 s; **impor 183 baris 0,021 s** (180 masuk, 3 dilaporkan: NIS ganda di berkas, NIS kosong, kelas "9Z" tidak ada); daftar 190 siswa 0,010 s; NIS ganda → 409 `field: nis`.
  - Data uji di server asli lalu dihapus (190 siswa, 2 kelas, 1 guru); log audit tetap menyimpan jejaknya.
- **SB9-F-04 (kode kartu):** kode acak 32 karakter, unik untuk 180 siswa sekaligus, tidak pernah ada di respons atau log audit.

## Keputusan dan penyimpangan

- D-36: aturan isian kelas/siswa: tingkat 1–6, NIS (bukan NISN) unik, wali harus guru aktif, siswa boleh tanpa kelas (hanya lewat ubah), kode kartu tidak pernah dikirim, `reset_qr_token`, aturan hapus.
- D-37: impor CSV sebagian (baris valid tetap disimpan) dengan laporan baris gagal; hanya CSV (XLSX belum); NIS yang sudah ada tidak diperbarui; batas 1 MB / 2000 baris.

## Masalah yang diketahui / pekerjaan lanjutan

- XLSX belum diterima di impor (SB9-D-03 menyebut CSV/XLSX). Pengguna menyimpan dari Excel sebagai CSV (petunjuk ada di S06).
- Impor tidak memperbarui siswa lama (mis. naik kelas massal). Kenaikan kelas tahunan dilakukan per siswa lewat API-17; bila perlu, fitur naik kelas massal dibahas terpisah.
- API-14 (PDF kartu QR) di F-13; pemindaian kode di F-12.
