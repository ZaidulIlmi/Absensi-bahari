# Database

- Mesin: **MySQL 8 / MariaDB 10.6+**, InnoDB, `utf8mb4` / `utf8mb4_unicode_ci`.
- Model: `backend/app/db/models.py`. Migrasi: `backend/migrations/versions/`.
- Sumber struktur: **C300 3.2** (Template_C300_Sederhana kelompok 1, hal. 18–21). Penyimpangan: `docs/decisions.md` D-16..D-25.
- Tes: `backend/tests/test_schema_c300.py` (model = C300), `test_migrations.py` (naik/turun, model = database), `test_constraints.py` (constraint ditegakkan), `test_seed.py`.

## Migrasi

| File | Revisi | Isi | Fitur |
|---|---|---|---|
| `0001_skema_awal_c300.py` | `0001` | 11 tabel C300 + constraint + indeks | F-02 |
| `0002_indeks_paling_awal.py` | `0002` | Indeks `ix_teacher_attendances_date_check_in_at` (`date`, `check_in_at`) dan `ix_student_attendances_session_scanned_at` (`session_id`, `scanned_at`) untuk peringkat datang paling awal (API-45) | F-16 |
| `0003_tutup_sesi_otomatis.py` | `0003` | `school_settings.session_auto_close_enabled` (bawaan aktif) dan `session_auto_close_time` (bawaan `17:00`) untuk penutupan otomatis sesi absensi siswa | F-23 |
| `0004_peran_karyawan.py` | `0004` | CHECK `ck_users_role` ditambah `karyawan` (tenaga kependidikan: absen masuk seperti guru, tanpa pindai kartu siswa) | F-03, F-05 (D-58) |

```bash
cd backend
alembic upgrade head          # naikkan ke versi terbaru
alembic downgrade -1          # turunkan satu versi
alembic current               # versi yang terpasang
alembic upgrade head --sql    # lihat SQL tanpa menjalankan
python -m app.db.seed         # isi awal: school_settings + akun admin (aman diulang)
```

Membuat migrasi baru: ubah `models.py` → `alembic revision --autogenerate -m "<ringkasan>"` → **tinjau file hasilnya** → tambah tes → jalankan `pytest`.

## Aturan umum

| Aturan | Keterangan | Keputusan |
|---|---|---|
| Waktu | Semua `DATETIME` disimpan **UTC** (koneksi `SET time_zone = '+00:00'`). Kolom `DATE` (`date`) dan jam `HH:MM` di `school_settings` memakai **waktu sekolah** (`school_settings.timezone`, bawaan `Asia/Jakarta`). | D-20 |
| FLOAT | Kolom FLOAT C300 disimpan **DOUBLE** (presisi ganda) agar koordinat GPS tetap teliti. | D-19 |
| Kode & token | Kolom kode (`role`, `status`, `method`, `source`, `unscanned_default_status`) dan token (`qr_token`, `client_event_id`, `nonce`) memakai collation **`utf8mb4_bin`** (peka huruf besar/kecil). | D-22 |
| Hapus data | Bawaan **RESTRICT**: data induk yang masih dipakai tidak bisa dihapus. **CASCADE** hanya untuk `teacher_face_samples` dan `teacher_nonces` (ikut terhapus bersama guru). | D-25 |
| Nama constraint | `pk_<tabel>`, `uq_<tabel>_<kolom>`, `fk_<tabel>_<kolom>_<tabel induk>`, `ck_<tabel>_<nama>`, `ix_<tabel>_<kolom>`. | — |
| Batas C200 | Radius, ambang wajah, dan liveness disimpan di `school_settings` (bukan di kode), AGENTS.md 6.2. | — |

## Relasi

```
users 1──1 teacher_profiles 1──* teacher_face_samples
  │              │  1──* teacher_nonces
  │              │  1──* teacher_attendances
  │              │  1──* classrooms (wali kelas)          classrooms 1──* students
  │              │  1──* student_sessions (pembuka sesi)  classrooms 1──* student_sessions
  │              └─ 1──* student_attendances (pemindai)   student_sessions 1──* student_attendances
  └─ 1──* audit_logs (pelaku)                             students 1──* student_attendances
school_settings (satu baris, id = 1)
```

## Tabel

Kolom "Constraint" memakai: PK, NN = NOT NULL, UQ = UNIQUE, FK, CK = CHECK, DF = nilai bawaan.

### users — SB9-D-01, SB9-F-09, SB9-C-01
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK, auto increment | SB9-D-01 |
| username | VARCHAR(80) | NN, UQ `uq_users_username` | SB9-F-09 |
| password_hash | VARCHAR(255) | NN (argon2id) | SB9-F-06 |
| full_name | VARCHAR(120) | NN | SB9-D-01 |
| role | VARCHAR(20) bin | NN, CK `ck_users_role`: `admin`, `guru`, `kepsek`, `karyawan` (D-58, migrasi `0004`) | SB9-C-01 |
| is_active | BOOLEAN | NN, DF 1 | SB9-F-06 |
| created_at | DATETIME | NN, DF CURRENT_TIMESTAMP | SB9-D-01 |

### teacher_profiles — SB9-F-09
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-D-01 |
| user_id | INT | NN, UQ, FK → users.id (RESTRICT) | SB9-F-09 |
| nip | VARCHAR(40) | NN, **UQ** (C200, D-18) | SB9-F-09 |
| face_enrolled | BOOLEAN | NN, DF 0 | SB9-F-09 |
| face_enrolled_at | DATETIME | NULL | SB9-F-09 |
| created_at | DATETIME | NN, DF | SB9-D-01 |

Aturan tambahan di API (F-05, tanpa perubahan skema): `users.username` tidak boleh sama dengan `teacher_profiles.nip` mana pun dan sebaliknya (D-30); hapus guru ditolak bila masih wali kelas atau punya baris di `teacher_attendances`, `student_sessions.opened_by_teacher_id`, `student_attendances.scanned_by_teacher_id`, atau `audit_logs.actor_user_id` (D-34). Guru dihapus bersama baris `users`-nya.

### teacher_face_samples — SB9-NF-05, SB9-D-07
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-D-01 |
| teacher_id | INT | NN (D-17), FK → teacher_profiles.id (**CASCADE**) | SB9-F-09 |
| embedding | TEXT | NN; vektor wajah terenkripsi AES-256, tanpa foto mentah | SB9-NF-05, SB9-D-07 |
| created_at | DATETIME | NN, DF | SB9-F-09 |

Isi di F-09 (D-43): satu baris per foto rekam (3–5), `embedding` = `"v1:" + base64(nonce ‖ ciphertext ‖ tag)` dari `sb9_ml.encrypt_embedding` (723 karakter untuk 128 angka), terikat ke `teacher:<teacher_id>`. Rekam ulang menghapus baris lama lalu menulis yang baru; reset (API-09/26) menghapus semua baris guru. `teacher_profiles.face_enrolled` / `face_enrolled_at` diperbarui bersamaan. Tidak ada perubahan skema.

### classrooms — SB9-D-04
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-D-01 |
| name | VARCHAR(80) | NN, UQ | SB9-D-04 |
| grade | VARCHAR(20) | NN | SB9-D-04 |
| homeroom_teacher_id | INT | NN, FK → teacher_profiles.id (RESTRICT) | SB9-F-06 |
| created_at | DATETIME | NN, DF | SB9-D-01 |

Aturan di API (F-06, D-36): `grade` diisi `"1"`..`"6"`; wali kelas harus guru aktif (satu guru boleh wali beberapa kelas); kelas yang masih punya siswa (aktif maupun nonaktif) atau sesi absensi tidak bisa dihapus (API-13).

### students — SB9-D-01, SB9-F-03, SB9-F-04
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-D-01 |
| nis | VARCHAR(40) | NN, UQ | SB9-D-01 |
| full_name | VARCHAR(120) | NN | SB9-D-01 |
| classroom_id | INT | NULL, FK → classrooms.id (RESTRICT) | SB9-F-06 |
| qr_token | VARCHAR(80) bin | NN, UQ; isi kode QR kartu | SB9-F-03, SB9-F-04 |
| is_active | BOOLEAN | NN, DF 1 | SB9-D-05 |
| created_at | DATETIME | NN, DF | SB9-D-01 |

Aturan di API (F-06, D-36): `qr_token` diisi server (`app/services/qr_tokens.py`, 32 karakter acak `secrets.token_urlsafe(24)`, dicek unik) saat siswa ditambah/diimpor atau saat kartu dibuat ulang; tidak pernah dikirim ke klien. `classroom_id` wajib saat tambah, boleh dikosongkan saat ubah (lulus/pindah, D-17). Siswa yang punya baris di `student_attendances` tidak bisa dihapus (API-18), hanya dinonaktifkan (`is_active = 0`).

### student_sessions — SB9-F-03
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-D-01 |
| classroom_id | INT | NN (D-17), FK → classrooms.id; UQ bersama `date` | SB9-F-03 |
| date | DATE | NN; tanggal sekolah; indeks `ix_student_sessions_date` | SB9-D-05 |
| status | VARCHAR(20) bin | NN, CK: `open`, `closed` | SB9-F-03 |
| opened_by_teacher_id | INT | NN (D-17), FK → teacher_profiles.id | SB9-C-02 |
| opened_at | DATETIME | NN | SB9-F-03 |
| closed_at | DATETIME | NULL | SB9-F-03 |
| created_at | DATETIME | NN, DF | SB9-D-01 |

### student_attendances — SB9-F-03, SB9-D-08, SB9-NF-11
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-NF-11 |
| session_id | INT | NN (D-17), FK → student_sessions.id; UQ bersama `student_id` | SB9-F-03 |
| student_id | INT | NN (D-17), FK → students.id | SB9-D-01 |
| status | VARCHAR(20) bin | NN, CK: `hadir`, `terlambat`, `sakit`, `izin`, `alpa` | SB9-D-08 |
| method | VARCHAR(20) bin | NN, CK: `qr`, `manual`, `auto` | SB9-C-02, SB9-F-03 |
| scanned_at | DATETIME | NULL; indeks `ix_student_attendances_session_scanned_at` (`session_id`, `scanned_at`, F-16) | SB9-F-03, SB9-NF-11 |
| scanned_by_teacher_id | INT | NULL, FK → teacher_profiles.id | SB9-D-01, SB9-NF-07 |
| client_event_id | VARCHAR(80) bin | NN, UQ; id kejadian dari perangkat (cegah data ganda saat sinkron) | SB9-F-03 |
| device_info | VARCHAR(255) | NULL | SB9-NF-07 |
| note | VARCHAR(255) | NULL | SB9-D-01 |
| synced_at | DATETIME | NULL; waktu diterima server | SB9-F-03 |
| synced_late | BOOLEAN | NN, DF 0 | SB9-F-03 |
| created_at | DATETIME | NN, DF | SB9-D-01 |

Aturan di API (F-12, D-46, tanpa perubahan skema):
- Satu sesi per kelas per tanggal sekolah; dibuka guru (`opened_by_teacher_id`); `closed_at` diisi saat ditutup.
- `method`: `qr` (pindai, API-36), `manual` (API-37), `auto` (tutup sesi, API-38, status dari `school_settings.unscanned_default_status`).
- `client_event_id`: dari HP untuk `qr` (UUID); `manual-<hex>` untuk ubah manual; `auto-<sesi>-<siswa>` untuk status otomatis.
- `scanned_at`: waktu pindai di HP (kosong untuk `auto` dan baris manual baru); `synced_at`: waktu diterima server; `synced_late = 1` bila diterima setelah sesi ditutup atau setelah tanggal sesi.
- `scanned_by_teacher_id`: guru pemindai/pengubah; kosong untuk `auto` dan perubahan oleh Admin TU pada baris baru.

### teacher_attendances — SB9-F-01, SB9-F-02, SB9-F-07, SB9-D-08 (hanya absen masuk)
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-NF-11 |
| teacher_id | INT | NN (D-17), FK → teacher_profiles.id; UQ bersama `date` (satu absen per hari) | SB9-D-01 |
| date | DATE | NN; tanggal sekolah; indeks `ix_teacher_attendances_date` dan `ix_teacher_attendances_date_check_in_at` (`date`, `check_in_at`, F-16) | SB9-D-05, SB9-NF-11 |
| check_in_at | DATETIME | NN | SB9-D-01 |
| captured_at | DATETIME | NULL; waktu foto diambil di perangkat | SB9-F-02 |
| latitude, longitude | DOUBLE | NULL | SB9-F-01 |
| accuracy_m | DOUBLE | NULL; akurasi GPS (m) | SB9-F-01 |
| distance_m | DOUBLE | NULL; jarak ke sekolah (m) | SB9-C-03, SB9-F-01 |
| status | VARCHAR(20) bin | NN, CK: `hadir`, `terlambat` | SB9-C-03, SB9-D-08 |
| liveness_score | DOUBLE | NULL | SB9-F-07 |
| method | VARCHAR(20) bin | NN, CK: hanya `face` | SB9-F-02 |
| source | VARCHAR(20) bin | NN, CK: `online`, `offline` | SB9-F-03 |
| client_event_id | VARCHAR(80) bin | NN, UQ | SB9-F-03 |
| device_info | VARCHAR(255) | NULL | SB9-NF-07 |
| note | VARCHAR(255) | NULL | SB9-D-01 |
| synced_at | DATETIME | NULL | SB9-F-03 |
| synced_late | BOOLEAN | NN, DF 0 | SB9-F-03 |
| created_at | DATETIME | NN, DF | SB9-D-01 |

Isi di F-10 (API-29, online): `date` = tanggal sekolah, `check_in_at` = waktu server (UTC), `captured_at` = waktu foto dari perangkat (keterangan), `distance_m` dihitung server (haversine, 1 desimal), `liveness_score` 4 desimal, `method = face`, `source = online`, `client_event_id` dari perangkat (UUID, kunci kiriman ulang), `device_info` = user agent (255 karakter). F-11 (API-30, `source = offline`): `check_in_at` = `captured_at` = waktu foto di HP, status dari `captured_at`, `synced_at` = waktu server menerima, `synced_late = 1` bila diterima setelah `teacher_checkin_end` tanggal itu. Kemiripan wajah tidak punya kolom; dicatat di log audit `teacher_checkin`.

### teacher_nonces — SB9-F-07
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-D-01 |
| teacher_id | INT | NN (D-17), FK → teacher_profiles.id (**CASCADE**) | SB9-F-07 |
| date | DATE | NN | SB9-F-07 |
| nonce | VARCHAR(120) bin | NN, UQ | SB9-F-07 |
| used_at | DATETIME | NULL; terisi saat nonce dipakai | SB9-F-07 |
| created_at | DATETIME | NN, DF | SB9-F-07 |

Isi di F-10: satu baris per panggilan API-27 (guru sudah merekam wajah dan belum absen). `nonce` = `secrets.token_urlsafe(32)`, `created_at` diisi waktu server saat dibuat (dasar kedaluwarsa 15 menit), `used_at` diisi pada percobaan absen pertama. Nonce tanggal sebelumnya milik guru itu dihapus saat nonce baru dibuat. F-11: nonce **offline** berawalan `off-`, satu per tanggal (hari ini + 6) dari API-31, tanpa batas 15 menit tetapi hanya sah untuk tanggalnya; yang tidak terpakai dan lebih tua dari 2 hari dihapus. Tidak ada perubahan skema.

### audit_logs — SB9-NF-07
| Kolom | Tipe | Constraint | Kode |
|---|---|---|---|
| id | INT | PK | SB9-NF-07 |
| actor_user_id | INT | NULL (login gagal tanpa akun), FK → users.id (RESTRICT) | SB9-NF-07 |
| action | VARCHAR(80) | NN | SB9-NF-07 |
| detail | TEXT | NULL (JSON) | SB9-NF-07 |
| created_at | DATETIME | NN, DF; indeks `ix_audit_logs_created_at` | SB9-NF-07 |

Larangan ubah/hapus lewat aplikasi (F-04): event ORM di `app/db/models.py` menolak UPDATE/DELETE baris `audit_logs` (per objek maupun massal) dengan `AuditLogImmutableError`; tidak ada endpoint selain GET (API-22). Rekomendasi produksi: user database aplikasi hanya diberi `SELECT, INSERT` pada tabel ini (`docs/backend/deployment.md`, D-32). Isi `action` harus terdaftar di `app/services/audit.py: ACTION_LABELS`.

### school_settings — SB9-F-01, SB9-F-02, SB9-F-07, SB9-D-08
| Kolom | Tipe | Constraint / bawaan | Kode |
|---|---|---|---|
| id | INT | PK, CK `ck_school_settings_single_row`: id = 1 (satu baris) | SB9-F-06 |
| school_name | VARCHAR(160) | NN | SB9-D-01 |
| latitude, longitude | DOUBLE | NN; titik sekolah | SB9-C-03, SB9-F-01 |
| radius_m | INT | NN, DF **100** (C200; C300 menulis 200, D-16) | SB9-C-03, SB9-F-01 |
| max_accuracy_m | INT | NN, DF 100 | SB9-F-01 |
| teacher_checkin_start | VARCHAR(5) | NN, `HH:MM` | SB9-D-08 |
| teacher_checkin_end | VARCHAR(5) | NN | SB9-D-08 |
| teacher_late_after | VARCHAR(5) | NN | SB9-D-08 |
| student_late_after | VARCHAR(5) | NN | SB9-D-08 |
| face_threshold | DOUBLE | NN, DF **0,60** (C200; C300 menulis 0,78, D-16) | SB9-F-02 |
| liveness_threshold | DOUBLE | NN, DF 0,50 | SB9-F-07 |
| unscanned_default_status | VARCHAR(20) bin | NN, DF `alpa` | SB9-D-08 |
| max_sync_age_hours | INT | NN, DF 24 | SB9-F-03 |
| timezone | VARCHAR(60) | NN, DF `Asia/Jakarta` | SB9-D-05 |
| session_auto_close_enabled | BOOLEAN | NN, DF `1` (aktif) | F-23 |
| session_auto_close_time | VARCHAR(5) | NN, DF `17:00`, `HH:MM` waktu sekolah | F-23 |
| updated_at | DATETIME | NN, DF CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | SB9-F-06 |

Validasi rentang nilai dilakukan di API-21 (F-07, D-38): radius 10–100 m, akurasi GPS 5–100 m, ambang wajah 0,60–0,99, liveness 0,50–0,99, umur absen offline 1–72 jam, jam `HH:MM` dengan buka < tutup dan buka ≤ terlambat guru ≤ tutup, zona waktu WIB/WITA/WIT. Batasnya ada di `app/core/settings_limits.py`. `unscanned_default_status` belum bisa diubah lewat API (tetap `alpa`). Tidak ada perubahan skema di F-07.

Dua kolom penutupan otomatis sesi (F-23, migrasi `0003`) dipakai penjadwal di proses API: `session_auto_close_enabled` mematikan/menghidupkan, `session_auto_close_time` menentukan jam tutup dalam waktu sekolah. Sesi hari ini ditutup setelah jam itu lewat; sesi tanggal sebelumnya yang masih terbuka langsung ditutup (D-56).

## Seed (`python -m app.db.seed`)

| Data | Isi | Sumber |
|---|---|---|
| `school_settings` id = 1 | nama sekolah; **koordinat SEMENTARA** −7.218542, 112.783415 (contoh kamus data C200); jam absen guru 06:00–09:00; terlambat setelah 07:00 (guru dan siswa); radius/ambang dari nilai bawaan kolom | D-21 |
| Akun admin | `SEED_ADMIN_USERNAME` / `SEED_ADMIN_FULL_NAME` / `SEED_ADMIN_PASSWORD` (≥ 12 karakter) dari `.env`, peran `admin`, hash argon2id | SB9-F-06 |
| `audit_logs` | `seed_settings_created`, `seed_admin_created` | SB9-NF-07 |

Seed tidak menimpa data yang sudah ada (pengaturan yang sudah diubah dan password admin yang sudah ada tetap).

## Kapasitas (SB9-NF-11)

C200 SB9-D-04: ±183–195 presensi/hari × ±220 hari ≈ 42.900 baris/tahun (target ≥ 100.000/tahun). Indeks tanggal di `teacher_attendances` dan `student_sessions` serta indeks `created_at` di `audit_logs` disiapkan untuk rekap harian dan filter log. Indeks peringkat (`date, check_in_at` dan `session_id, scanned_at`) ditambahkan di F-16 (migrasi `0002`). Peringkat datang paling awal diuji pada 100.000 status siswa + 20.000 absen guru: ≤ 0,46 detik (`tests/test_early_arrivals.py`). Uji kapasitas menyeluruh di F-18.

## Database pengembangan lokal

Lihat `backend/README.md` bagian "Database". Di komputer pengembang saat ini dipakai MariaDB 10.11 portabel di `127.0.0.1:3307` (di luar repo, D-26).
