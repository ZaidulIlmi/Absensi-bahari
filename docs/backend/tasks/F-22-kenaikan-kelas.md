# F-22 — Akun Kepala Sekolah dan kenaikan kelas (Backend)

- Tanggal: 2026-12-11 (laporan disusun 2026-12-13)
- Status: Selesai — catatan: dokumentasi ini terlambat, baru dibuat setelah kode di-commit (`4d7047b`)
- Kode spesifikasi: SB9-F-06 (data siswa/kelas), SB9-C-01 (RBAC), SB9-F-09, SB9-F-10 (kepsek memakai fitur guru)
- Referensi C300: 3.2 `users`, `teacher_profiles`, `classrooms`, `students`; Tabel 3.5 dan 3.7; API-05, 06, 23, 25–31. API-47 tidak ada di C300 (fitur tambahan, D-56)

## Tes yang ditulis lebih dulu

Laporan ini disusun setelah fitur selesai. Dari riwayat git, kode dan tes masuk dalam satu commit
(`4d7047b`), jadi urutan "tes gagal dulu" tidak bisa dibuktikan. Tes yang ada:

- `backend/tests/test_promotion.py` (6): hanya Admin TU; naik sebagian (sisanya tinggal); lulus tanpa
  kelas tujuan; kelas tujuan berisi perlu `confirm_nonempty`; isian tidak valid per kolom; kelas asal
  tidak ada → 404.
- `backend/tests/test_teachers.py` (+71 baris): peran `kepsek` pada API-05/06, tampil di API-04,
  tercatat di log audit.
- `backend/tests/test_auth.py` (ditambahkan 2026-12-13): `/auth/me` dan login kepsek membawa NIP serta
  status wajah.

## Yang dibangun

- **Akun Kepala Sekolah.** API-05/06 menerima peran `guru` atau `kepsek` (bawaan `guru`); peran tampil
  di API-04. Kepala Sekolah boleh API-23, 25–31 (profil, rekam/hapus wajah sendiri, status hari ini,
  riwayat, absen online/offline). API-24 (daftar kelas untuk pindai kartu) dan API-32..38 tetap Guru.
  Kepala Sekolah dianggap guru untuk data profilnya (D-56).
- **API-47 `POST /api/admin/classes/{classroom_id}/promote`.** Siswa terpilih pindah ke kelas tujuan,
  atau lulus (nonaktif, tanpa kelas); siswa yang tidak dipilih tinggal di kelas asal. Maksimal 500
  siswa sekali proses. Kelas tujuan yang masih berisi siswa aktif menolak 409 `target_not_empty`
  sampai `confirm_nonempty: true`. Satu baris log audit `students_promoted` per proses.
- **Perbaikan 2026-12-13.** `app/api/auth.py: _profile_of` tidak lagi membatasi peran: admin tanpa
  profil tetap `null`, guru dan kepsek mendapat `nip`, `face_enrolled`, `face_enrolled_at`. Sebelumnya
  halaman Rekam Wajah kepsek selalu menampilkan "belum direkam".

## File yang dibuat / diubah

- `backend/app/api/classes.py` — API-47 (`PromoteIn`, `PromoteOut`, `promote_students`), batas 500.
- `backend/app/api/teachers.py` — peran akun `guru`/`kepsek`, tampil di API-04.
- `backend/app/core/permissions.py` — API-23, 25–31 untuk kepsek; komentar alasan.
- `backend/app/services/audit.py` — label `students_promoted`.
- `backend/app/api/auth.py` — `_profile_of` tanpa syarat peran (perbaikan 2026-12-13).
- `backend/tests/test_promotion.py` (baru), `test_teachers.py`, `test_checkin.py`, `test_faces.py`,
  `test_offline.py`, `test_qr_cards.py`, `test_auth.py`, `test_permissions.py`, `tests/c300_spec.py`.

## Perubahan database / API / model

- Tidak ada perubahan skema untuk kenaikan kelas (memakai kolom `students.classroom_id` dan
  `students.is_active` yang sudah ada).
- API baru: **API-47** (lihat `docs/backend/api.md`).
- Matriks hak akses: API-23, 25–31 kini juga Kepala Sekolah; API-47 hanya Admin TU.

## Cara menjalankan dan mencoba

```bash
cd backend
python -m pytest tests/test_promotion.py tests/test_teachers.py tests/test_auth.py -q
```

Contoh API-47:

```bash
curl -X POST http://127.0.0.1:8000/api/admin/classes/4/promote \
  -H "Authorization: Bearer <token-admin>" -H "Content-Type: application/json" \
  -d '{"target_classroom_id": 5, "student_ids": [31, 32]}'
```

## Hasil pengujian

- Verifikasi ulang 2026-12-13 (MySQL/MariaDB, Python 3.11): `test_promotion.py`,
  `test_auto_close.py`, `test_settings.py`, `test_sessions.py`, `test_auth.py`,
  `test_permissions.py` → **156 lulus, 0 gagal**.
- Angka dari commit aslinya: 729 lulus, cakupan 99% (tidak dihitung ulang di laporan ini).
- Seluruh suite tidak dijalankan ulang pada 2026-12-13 karena foto uji ML belum diunduh
  (`ml/tests/data/obama_2005.jpg`), sehingga `test_faces.py` gagal karena lingkungan, bukan kode.
- Target C200: API-47 tidak ada di C200; tidak ada target waktu khusus (operasi satu transaksi,
  maksimal 500 siswa).

## Keputusan dan penyimpangan

- D-56: Kepala Sekolah memakai akun guru (NIP + profil) dan dianggap guru untuk API-23/25–31;
  pindai kartu dan sesi kelas tetap Guru. API-47 ditambahkan di luar C300 atas kebutuhan mitra
  (kenaikan kelas/kelulusan) dan dicatat di BUILD_PLAN F-22.

## Masalah yang diketahui / pekerjaan lanjutan

- Dokumentasi API-47, peran kepsek, dan laporan ini baru dilengkapi 2026-12-13; `docs/frontend`
  untuk layar kenaikan kelas dan mode kepsek belum diperiksa dalam pekerjaan ini.
- `test_faces.py` memerlukan data uji ML; jalankan `python -m sb9_ml.download --test-data` di `ml/`
  sebelum menjalankan seluruh suite.
