# F-02 — Database dan migrasi (Backend)

- Tanggal: 2026-12-09
- Status: Selesai. Nilai awal koordinat dan jam absen masih **sementara** (D-21), diganti lewat Pengaturan di F-07.
- Kode spesifikasi: SB9-D-01..08, SB9-NF-11 (juga SB9-F-06/09 untuk seed admin, SB9-NF-06 untuk hash password)
- Referensi C300: 3.2 Desain Data (11 tabel, hal. 18–21), Tabel 3.7 (peran), C200 Tabel 2.11–2.13 (kebutuhan data, kamus data)

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `tests/c300_spec.py` | Salinan struktur C300 3.2 (kolom, tipe, NULL, UNIQUE, FK, CHECK) sebagai acuan |
| `tests/test_schema_c300.py` | Tepat 11 tabel; nama/urutan/tipe/NULL kolom = C300; PK `id`; UNIQUE tunggal & gabungan; FK (dan tidak ada FK lain); CHECK; FLOAT presisi ganda; tidak ada kolom absen pulang |
| `tests/test_migrations.py` | `upgrade head` membuat 11 tabel; `downgrade base` menghapus semua lalu naik lagi; database hasil migrasi = model (`compare_metadata`); semua tabel InnoDB + utf8mb4; indeks tanggal untuk rekap |
| `tests/test_constraints.py` | UNIQUE (username, NIP, satu profil per user, nama kelas, NIS, qr_token, sesi per kelas per hari, siswa sekali per sesi, absen guru sekali per hari, client_event_id, nonce); CHECK (role, status, method, source, satu baris pengaturan); FK induk harus ada; RESTRICT (user berprofil/berlog, wali kelas, kelas bersiswa); CASCADE (sampel wajah); NOT NULL; nilai bawaan C200; koordinat 6 desimal |
| `tests/test_seed.py` | Seed membuat satu baris pengaturan (nilai C200) dan admin argon2id; idempoten; tidak menimpa pengaturan/password; tolak password < 12; catat audit; perintah `main()` membaca `.env`; gagal jelas bila password kosong |
| `tests/test_security.py` | Hash argon2id, verifikasi benar/salah, hash rusak, hash berbeda tiap kali |
| `tests/test_config.py` (tambahan) | `TEST_DATABASE_URL` dan `SEED_ADMIN_*` opsional dengan bawaan |

**Hasil pertama dijalankan (sebelum kode):** 1 gagal (`test_config`: field baru belum ada), **60 error** (56 tes constraint: belum ada `alembic.ini`/migrasi; 4 file tidak bisa dimuat: `app.db.models`, `app.core.security`, `app.db.seed` belum ada), 6 tes lama lulus.

**Tes yang ditambahkan di tengah pengerjaan** (setelah tes pertama menemukan masalah collation): `test_student_qr_token_case_sensitive`, `test_client_event_id_case_sensitive`, status `Hadir`/`ALPA` dan method `Face`/`face_recognition` ditolak. Saat pertama dijalankan: **6 gagal**, sesuai harapan.

## Yang dibangun

- Model SQLAlchemy 2 untuk 11 tabel C300 (`app/db/models.py`) dengan konvensi nama constraint (`app/db/base.py`).
- Migrasi Alembic `0001_skema_awal_c300.py` (dibuat otomatis dari model lalu ditinjau), `alembic.ini`, `migrations/env.py` (URL dari `.env`, sesi UTC).
- Koneksi (`app/db/session.py`): `pool_pre_ping`, `time_zone = '+00:00'`.
- Hash password argon2id (`app/core/security.py`).
- Seed idempoten `python -m app.db.seed` (`app/db/seed.py`).
- CI: tes backend dijalankan di **MySQL 8.0 dan MariaDB 10.11**.

## File yang dibuat / diubah

- Baru: `app/db/{__init__,base,models,session,seed}.py`, `app/core/security.py`, `alembic.ini`, `migrations/{env.py,script.py.mako}`, `migrations/versions/0001_skema_awal_c300.py`, `tests/{__init__,c300_spec,factories,conftest,test_schema_c300,test_migrations,test_constraints,test_seed,test_security}.py`
- Diubah: `app/core/config.py`, `pyproject.toml` (dependensi, `pythonpath`, ruff), `.env.example`, `README.md` (backend), `tests/test_config.py`, `.github/workflows/ci.yml`
- Dok: `docs/backend/{database,deployment,CHANGELOG}.md`, `docs/decisions.md`, `docs/traceability.md`, `BUILD_PLAN.md`

## Perubahan database / API / model

- Database: 11 tabel baru (migrasi `0001`). Rincian di `docs/backend/database.md`.
- API: tidak ada.
- Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd backend
pip install -e ".[dev]"
# isi DATABASE_URL, TEST_DATABASE_URL, SEED_ADMIN_* di .env
alembic upgrade head
python -m app.db.seed
pytest --cov
```

## Hasil pengujian

- Tes otomatis: **145 lulus, 0 gagal**, cakupan **99%** (264 statement; yang belum tercakup hanya cabang `SeedError` di `main()`).
- ruff check dan ruff format: bersih.
- Database uji lokal: MariaDB 10.11.20. MySQL 8.0 diuji lewat CI (belum dijalankan; repo belum di-push).
- Pemeriksaan langsung di database pengembangan: `alembic upgrade head` → `0001 (head)`; seed dijalankan 2× → pengaturan dan admin dibuat sekali; nilai `radius_m=100`, `face_threshold=0.6`, `liveness_threshold=0.5`, hash `$argon2id$`.
- Uji terhadap target C200: SB9-D-04 volume ±42.900 baris/tahun < target SB9-NF-11 100.000; indeks tanggal tersedia; uji 100.000 baris di F-18.

## Keputusan dan penyimpangan

Lihat `docs/decisions.md`:
- D-16 bawaan radius 100 m dan ambang wajah 0,60 (C200), bukan 200 m dan 0,78 (C300)
- D-17 FK wajib diberi NOT NULL walau C300 tidak menulisnya
- D-18 NIP UNIQUE (C200 SB9-F-09)
- D-19 FLOAT → DOUBLE
- D-20 DATETIME UTC, DATE/jam memakai waktu sekolah
- D-21 nilai awal koordinat dan jam sementara
- D-22 collation biner untuk kode dan token; nilai kode mengikuti C300, bukan contoh di kamus data C200
- D-23 11 tabel, bukan 12
- D-24 argon2-cffi langsung, bukan passlib
- D-25 aturan hapus RESTRICT/CASCADE
- D-26 database pengembangan lokal dan CI

**Bug yang ditemukan tes dan diperbaiki:** `migrations/env.py` menjalankan `SET time_zone` yang membuka transaksi otomatis sehingga baris `alembic_version` ikut dibatalkan; akibatnya versi skema tidak tercatat dan downgrade tidak berjalan. Diperbaiki dengan `connection.commit()` setelah `SET`.

## Masalah yang diketahui / pekerjaan lanjutan

- Nilai koordinat sekolah dan jam absen masih sementara → F-07.
- Tes MySQL 8 baru akan berjalan di CI setelah repo di-push ke GitHub.
- Larangan ubah/hapus `audit_logs` lewat aplikasi (dan mungkin trigger database) → F-04.
- Indeks peringkat → F-16. Uji 100.000 baris → F-18.
- Peringatan Starlette tentang `httpx` (dari F-00) masih ada.
