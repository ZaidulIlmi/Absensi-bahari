# F-03 — Peran Karyawan dan NIP menjadi NBM (Backend)

- Tanggal: 2026-12-14
- Status: Selesai
- Kode spesifikasi: SB9-C-01, SB9-F-08, SB9-F-09, SB9-F-06, SB9-F-10 (sementara)
- Referensi C300: Tabel 3.5 dan 3.7 (hak akses), 3.2 tabel `users` (CHECK `role`) dan `teacher_profiles` (`nip`), API-01, API-05/06, API-11/12, API-23..46. Keputusan: D-58.

## Tes yang ditulis lebih dulu

Saat pertama dijalankan: **22 gagal**, semuanya karena peran `karyawan` belum ada atau pesan masih "NIP".

| File | Kasus |
|---|---|
| `tests/c300_spec.py` | Peta peran per ID API ditambah `karyawan`: API-02/03, 23, 25–31, 45, 46 boleh; API-39/42/43 hanya Admin, Kepsek, Guru |
| `tests/test_permissions.py` | `ROLES` berisi 4 peran; matriks setiap peran × setiap ID API untuk `karyawan` |
| `tests/test_constraints.py` | `users.role = 'karyawan'` diterima database |
| `tests/test_teachers.py` | Pesan NBM (format, ganda, username = NBM akun lain, tabrakan bersamaan); pesan peran tidak valid; tambah karyawan lalu masuk dengan NBM; karyawan boleh API-23/27/28/31/26, ditolak API-24, sesi kelas, rekap kelas, daftar guru; guru wali kelas tidak bisa diubah menjadi karyawan (409); guru bukan wali bisa (audit `changes.role`) |
| `tests/test_classes.py` | Karyawan ditolak sebagai wali kelas saat tambah (API-11) dan ubah (API-12) |
| `tests/test_early_arrivals.py` | Karyawan ikut peringkat guru dan hanya melihat posisinya (peringkat 6 dari 6); peringkat siswa 403 `not_homeroom`; unduh peringkat guru dan siswa 403; judul kolom Excel "NBM" |
| `tests/test_reports.py` | Judul kolom Excel rekap guru "NBM"; helper `teacher(role=...)` |
| `tests/test_auth.py` | Pesan login "Username/NBM"; karyawan masuk dengan NBM, `/auth/me` mengirim NBM-nya |

## Yang dibangun

- Peran keempat `karyawan` di peta hak akses tunggal (`app/core/permissions.py`). Karyawan memakai jalur profil, wajah, dan absen yang sama dengan guru (API-23, 25–31), tetapi tidak membuka API pindai kartu (API-24), sesi kelas (API-32..38), dan rekap kelas (API-39/42/43).
- `OWN_DATA_ROLES = {guru, karyawan}`: peringkat (`early_arrivals.py`) dan laporan (`reports.py`) membatasi kedua peran ke data miliknya. Sebelumnya pemeriksaan ditulis `role == "guru"`, sehingga peran baru akan jatuh ke cabang Admin/Kepsek (lihat seluruh sekolah). Kini cabang itu tertutup untuk karyawan.
- Aturan wali kelas: karyawan tidak bisa menjadi wali kelas (API-11/12), dan guru yang masih wali kelas tidak bisa diubah menjadi karyawan (API-06).
- NBM: semua pesan dan judul kolom unduhan yang dilihat pengguna memakai "NBM"; kolom database dan API tetap `nip`.

## File yang dibuat / diubah

- Dibuat: `migrations/versions/0004_peran_karyawan.py`.
- Diubah: `app/core/permissions.py`, `app/db/models.py`, `app/api/teachers.py`, `app/api/classes.py`, `app/api/early_arrivals.py`, `app/api/reports.py`, `app/api/auth.py`, `app/services/report_files.py`, `app/services/early_arrivals.py`.
- Tes: `tests/c300_spec.py`, `tests/test_permissions.py`, `tests/test_constraints.py`, `tests/test_teachers.py`, `tests/test_classes.py`, `tests/test_early_arrivals.py`, `tests/test_reports.py`, `tests/test_auth.py`.

## Perubahan database / API / model

- Database: CHECK `ck_users_role` menjadi `role IN ('admin', 'guru', 'kepsek', 'karyawan')` (migrasi `0004`). Tidak ada kolom baru. `downgrade` gagal bila masih ada akun karyawan.
- API: nilai `role` baru `karyawan` di API-05/06 dan API-02; matriks hak akses (lihat `docs/backend/api.md`). Teks pesan galat berubah dari NIP ke NBM; kode galat (`code`, `field`) tidak berubah.
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
.venv/Scripts/alembic upgrade head          # wajib di database yang sudah ada: menambah peran karyawan
.venv/Scripts/python -m pytest tests/test_teachers.py tests/test_permissions.py -q
```

Coba manual: Admin TU → Data Master → "Tambah guru atau karyawan" → Peran **Karyawan** → masuk dengan NBM atau username karyawan itu → menu hanya Beranda, Absen Masuk, Riwayat Saya, Rekam Wajah, Akun Saya.

## Hasil pengujian

- Tes otomatis backend: seluruh suite lulus (MariaDB lokal), cakupan **98,49%** (batas 70%). `ruff check` dan `ruff format --check` bersih. Tes kecepatan `test_unduh_rekap_guru_1_tahun_maksimal_4_detik` sempat gagal saat dijalankan bersamaan dengan tes frontend (mesin terbebani), lalu lulus saat diulang sendiri.
- Target C200: tidak ada target waktu baru. Aturan keunikan NBM/username (SB9-F-09) dan RBAC (SB9-C-01) diuji ulang untuk peran baru.

## Keputusan dan penyimpangan

- D-58: NBM hanya di tampilan; nama kolom `nip` tetap mengikuti C300 (AGENTS.md 6.1).
- D-58: karyawan tidak boleh menjadi wali kelas, karena tidak punya akses rekap kelas dan tidak memindai kartu.

## Masalah yang diketahui / pekerjaan lanjutan

- Rekap (D-59), dashboard, dan peringkat (D-60) guru dan karyawan sudah dipisah; lihat bagian lanjutan di bawah.
- C200/C300 belum menyebut peran Karyawan; perlu dicatat di revisi dokumen spesifikasi.

## Lanjutan 2026-12-14 — Rekap karyawan terpisah (F-14, D-59)

- Tes ditulis lebih dulu di `tests/test_reports.py` (5 kasus, semuanya gagal saat pertama dijalankan):
  - rekap guru tanpa karyawan (Kepala Sekolah tetap ikut);
  - rekap karyawan sendiri, dengan angka yang dihitung manual (H1 T1 A2, 50,0%, rata-rata 06.50);
  - `teacher_id` di luar kelompoknya → 404;
  - `group` tidak valid → 422 di API-40 dan API-41;
  - unduhan Excel/PDF karyawan (nama berkas, sheet, judul, audit `group`).
- Dibangun: parameter `group` di API-40/41 (bawaan `guru`), `REPORT_GROUPS` di `app/services/reports.py`, dan judul berkas mengikuti kelompok.
- Hasil: seluruh suite backend **760 lulus**, cakupan **98,50%**.

## Lanjutan 2026-12-14 — Dashboard dan peringkat karyawan terpisah (F-15, F-16, D-60)

- Tes ditulis lebih dulu. Ada 9 gagal saat pertama dijalankan:
  - `tests/test_dashboard.py` (fixture `staff`: karyawan Rudi 01 H, 04 T dan Sinta tanpa absen):
    - `teachers` tidak berubah oleh karyawan, `employees` = H0 T1 A1, 50,0%, belum absen Sinta;
    - tren `employees_percent` 50,0 / 0,0 / 0,0 / 50,0 (hitungan manual di docstring);
    - saat jam absen buka Sinta "belum_absen";
    - sekolah tanpa karyawan → `employees` nol, `percent: null`;
    - tren lama ikut memeriksa `employees_percent`.
  - `tests/test_early_arrivals.py` (fixture `staff`: Rudi 06.05, Sinta 07.20, Kepala Sekolah ber-profil 06.10):
    - `type=teacher` tanpa karyawan, Kepala Sekolah ikut;
    - `type=employee` hanya Rudi;
    - karyawan hanya posisinya di peringkat karyawan, `type=teacher` → 403 `other_group`, tanpa unduhan;
    - guru membuka `type=employee` → 403;
    - unduh Excel/PDF karyawan (nama berkas, judul, NBM, audit `type`).
- Dibangun:
  - `app/services/dashboard.py`: `teacher_day(..., group)` memakai `REPORT_GROUPS`, `Summary.employees`, `TrendPoint`.
  - `app/api/dashboard.py`: `employees`, `employees_percent`, helper `_staff`.
  - `app/services/early_arrivals.py`: `TYPES` + `employee`, `STAFF_GROUPS`, filter peran.
  - `app/api/early_arrivals.py`: `_check_own_group`, pesan `MSG_TYPE`/`MSG_TEACHER_EXPORT` baru, nama berkas `paling-awal-karyawan-…`.
  - `app/services/report_files.py`: judul "KARYAWAN", kolom NBM untuk semua jenis staf.
- Hasil: `test_dashboard.py` 19 lulus, `test_early_arrivals.py` 25 lulus; seluruh suite backend **768 lulus**, cakupan **98,51%**; `ruff check` dan `ruff format --check` bersih.
