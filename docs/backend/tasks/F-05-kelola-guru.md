# F-05 — Kelola guru (Backend)

- Tanggal: 2026-12-09
- Status: Selesai. Rekam wajah guru (API-08/09) dibangun di F-09.
- Kode spesifikasi: SB9-F-06, SB9-F-09, SB9-NF-07
- Referensi C300: 3.2 tabel `users`, `teacher_profiles`, `classrooms`; Tabel 3.5 API-04..07; Tabel 3.7 (Admin kelola, Kepsek baca); layar S06

## Tes yang ditulis lebih dulu

`tests/test_teachers.py` (47 tes, termasuk parametrisasi):

| Kelompok | Kasus |
|---|---|
| Hak akses | API-04: admin 200, kepsek 200, guru 403; API-05..07: kepsek dan guru 403 |
| API-04 daftar | isi lengkap (NIP, wali kelas, status wajah, `created_at` berakhiran Z), urut nama, akun non-guru tidak ikut; cari nama/username/NIP; filter `is_active` |
| API-05 tambah | berhasil + kata sandi hanya hash argon2id; guru baru bisa login dengan NIP; tercatat di log audit tanpa kata sandi; **username/NIP ganda → 409** (termasuk beda huruf besar/kecil, username = NIP guru lain, NIP = username akun lain, username milik admin); 11 kasus format/kolom wajib → 422 dengan `field` dan pesan Indonesia; kolom hilang → 422; **simpan ≤ 1 detik** (10 kali) |
| API-06 ubah | ubah nama + NIP tercatat (`changes` lama → baru); tanpa perubahan tidak dicatat; nonaktifkan → login 403 dan token lama 401; atur ulang kata sandi (tidak masuk log); NIP ganda 409; NIP sendiri boleh disimpan ulang; username tidak bisa diubah; nama kosong 422; guru tidak ada 404 |
| API-07 hapus | guru yang belum dipakai terhapus (akun ikut) + tercatat; sampel wajah ikut terhapus; **wali kelas → 409**; **punya riwayat absen / pernah membuka sesi / akun pernah login → 409**; guru tidak ada 404 |

**Hasil pertama dijalankan (sebelum kode):** 45 gagal, 1 lulus. Semua gagal karena rute belum ada (404). Yang lulus, `test_api07_guru_tidak_ada_404`, lulus karena alasan yang salah (rute yang belum ada juga 404). Tes itu lalu diperketat agar memeriksa `code == "teacher_not_found"`. Tes `test_api05_tabrakan_bersamaan_tetap_409` ditambahkan setelah laporan cakupan menunjukkan cabang `IntegrityError` belum teruji. Tes itu gagal dulu (500, karena tabrakan terjadi saat `flush`, bukan saat `commit`), lalu kodenya diperbaiki.

## Yang dibangun

- `app/api/teachers.py`: API-04..07, validasi per kolom (`field`), cek keunikan username/NIP silang, cek riwayat sebelum hapus, log audit, dan penangkap `IntegrityError` → 409.
- `app/api/schemas.py`: tipe `UtcDateTime` bersama (dipindah dari `audit_logs.py`).
- `app/core/errors.py`: `api_error(..., field=...)`.
- `app/services/audit.py`: aksi `teacher_created`, `teacher_updated`, `teacher_deleted`.
- `app/api/__init__.py`: router guru didaftarkan di `API_ROUTERS`.

## File yang dibuat / diubah

- Baru: `app/api/teachers.py`, `app/api/schemas.py`, `tests/test_teachers.py`
- Diubah: `app/api/__init__.py`, `app/api/audit_logs.py`, `app/core/errors.py`, `app/services/audit.py`
- Dok: `docs/backend/{api,security,database,CHANGELOG}.md`, `docs/decisions.md` (D-34, D-35), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada perubahan skema (tanpa migrasi).
- API: API-04..07 baru; error boleh membawa `field` (`docs/backend/api.md`).
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
uvicorn app.main:app --port 8000
# login sebagai admin (API-01), lalu:
curl -X POST http://localhost:8000/api/admin/teachers -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"full_name":"Budi Santoso","nip":"198701012010011001","username":"pak.budi","password":"SandiAwal-2026"}'
curl "http://localhost:8000/api/admin/teachers?q=budi" -H "Authorization: Bearer <token>"
```

## Hasil pengujian

- Tes otomatis backend: **278 lulus, 0 gagal** (231 lama + 47 baru). Cakupan total **99%**, `app/api/teachers.py` **100%**. ruff bersih.
- Tes ML (tidak tersentuh): 3 lulus.
- **SB9-F-06 (simpan ≤ 1 detik):**
  - Tes otomatis: 10 kali tambah guru, rata-rata 0,052 s, maksimal 0,059 s.
  - Server asli (uvicorn + MariaDB dev): tambah 0,107 s (termasuk hash argon2id); ubah 10 kali, rata-rata 0,007 s, maksimal 0,011 s.
- **SB9-F-09 (NIP/username unik):** di server asli, NIP ganda → 409 `field: nip`, dan username yang sama dengan NIP guru lain → 409. Guru uji lalu dihapus, dan log audit mencatat 1 `teacher_created`, 10 `teacher_updated`, 1 `teacher_deleted`.

## Keputusan dan penyimpangan

- D-34: guru yang punya riwayat, **termasuk log audit akunnya** (mis. pernah login), tidak bisa dihapus, hanya dinonaktifkan. Alasannya FK `audit_logs.actor_user_id` RESTRICT dan log audit yang tak terubah.
- D-35: username tidak bisa diubah; username dan NIP dicek silang; API-04 diberi filter `is_active` dan isian `homeroom_classes`; validasi format dilakukan di endpoint agar pesan per kolom berbahasa Indonesia.

## Masalah yang diketahui / pekerjaan lanjutan

- API-04 tidak berhalaman di server (jumlah guru puluhan). Bila sampai ratusan, tambahkan `limit`/`offset` seperti API-22.
- Guru yang hanya "pernah login" sudah dianggap punya riwayat. Akun yang salah dibuat dan sempat dipakai login harus dinonaktifkan, tidak bisa dihapus.
- Ganti wali kelas dibangun di F-06 (API-12). Sampai saat itu, guru yang menjadi wali kelas hanya bisa dinonaktifkan.
