# Keputusan Teknis

Setiap keputusan teknis atau penyimpangan dari C300/C200 dicatat di sini (AGENTS.md bagian 2). Urutan: terbaru di bawah.

| ID | Tanggal | Status |
|---|---|---|
| D-01 … D-07 | 2026-12-09 | Sudah diputuskan (disalin dari BUILD_PLAN.md bagian D) |
| D-08 | 2026-12-09 | Sudah diputuskan (F-00) |
| D-09 | 2026-12-09 | **Perlu diputuskan**: hosting dan anggaran |
| D-10 | 2026-12-09 | Sebagian terjawab: SB9-UI-01 jelas; SB9-C-05 masih **perlu diputuskan** |
| D-11 | 2026-12-09 | Terjawab di F-02: dokumen ditemukan di folder Downloads |
| D-12 … D-15 | 2026-12-09 | Sudah diputuskan (F-01) |
| D-16 … D-26 | 2026-12-09 | Sudah diputuskan (F-02) |

---

## Sudah diputuskan (dari BUILD_PLAN.md bagian D)

### D-01 — Absen guru hanya absen masuk
Tidak ada absen pulang. Menyimpang dari C300 Tabel 3.7 ("masuk/pulang"); C300 perlu diperbarui.

### D-02 — Absen guru tanpa internet dipakai
Absen offline disimpan di browser lalu disinkronkan otomatis (F-11). Menambah C300 Tabel 2.1.

### D-03 — Peringkat datang paling awal
Fitur peringkat guru dan siswa (F-16) dengan kode sementara **SB9-F-10**; perlu ditambahkan ke C200/C300.

### D-04 — Repo dan dokumentasi dipisah backend / frontend / ML
Lihat struktur di AGENTS.md bagian 1.

### D-05 — Tes dulu, satu fitur sampai selesai
Lihat AGENTS.md bagian 4.

### D-06 — Warna biru, pink, putih dengan mode gelap
Mengikuti logo sekolah; token di AGENTS.md bagian 5. C300 3.4 perlu diperbarui.

### D-07 — Tumpukan teknologi
Mengikuti tabel BUILD_PLAN.md bagian A (FastAPI, MySQL/MariaDB, React + Vite + TS, ONNX Runtime server + onnxruntime-web, dst.).

---

## D-08 — Rincian penyiapan (F-00)

1. **Nama paket Python ML: `sb9_ml`** (di `ml/src/sb9_ml`), bukan `ml`. Alasan: nama `ml` terlalu umum dan mudah bentrok dengan paket lain atau dengan folder `ml/` itu sendiri saat diimpor. Yang dimaksud "paket `ml`" di AGENTS.md adalah paket ini.
2. **Versi Python dikunci 3.11** (`requires-python = ">=3.11,<3.12"`) sesuai BUILD_PLAN.
3. **Prefix API `/api`**, dokumentasi interaktif FastAPI di `/api/docs` agar satu prefix bisa diteruskan Nginx.
4. **`GET /api/health` tanpa login dan tanpa database**, supaya bisa dipakai monitor uptime (SB9-NF-09) dan cek cepat setelah pindah server (SB9-NF-16). Belum punya kode API C300; diberi label `API-00` di `docs/backend/api.md`.
5. **Playwright hanya Chromium di F-00**; Firefox dan WebKit ditambahkan di F-19 (SB9-NF-15) agar CI awal cepat.
6. ~~**Tailwind CSS v4** (plugin `@tailwindcss/vite`)~~ — **diganti oleh D-12** (Tailwind v3.4).
7. **Coverage minimum 70%** dipasang sebagai syarat gagal di ketiga bagian (`fail_under` pytest-cov, `thresholds` Vitest) sesuai SB9-NF-17.

---

## D-09 — Hosting dan anggaran (PERLU DIPUTUSKAN)

**Masalah.** C300 3.7 memakai *web hosting* Rp399.000/tahun, sedangkan C200 SB9-NF-16 menyebut VPS Ubuntu 22.04. FastAPI + ONNX Runtime + MySQL tidak bisa berjalan di web hosting biasa; perlu VPS. Batas biaya SB9-C-01: **≤ Rp725.000/tahun**.

**Hasil cek harga (2026-12-09, dari halaman penyedia; harga promo dan bisa berubah, belum termasuk domain dan pajak):**

| Penyedia | Paket | Per bulan | ± Per tahun |
|---|---|---|---|
| Noctis | Starter 2 GB (shared vCPU) | Rp94.000 | Rp1.130.000 |
| HostingEkspres | VPS Basic 2 vCPU / 2 GB / 40 GB NVMe | Rp99.000 | Rp1.190.000 |
| Host.id | Lite 2.2 (2 vCPU / 2 GB) | Rp125.000 | Rp1.500.000 |
| JetPod | VPS Basic 2 vCPU / 2 GB | Rp157.000 | Rp1.880.000 |
| IDCloudHost | NVME 3 (2 CPU / 2 GB) | Rp270.000 | Rp3.240.000 |
| VPS Indonesia | Basic 2 GB (angka tidak konsisten antarsumber) | Rp40.000–65.000 | Rp480.000–780.000 |

**Kesimpulan sementara.** Spesifikasi yang disarankan (±2 vCPU / 2 GB) umumnya **melebihi** Rp725.000/tahun (±Rp1,1–1,9 juta). Hanya paket sangat murah yang mungkin masuk, dan spesifikasinya perlu dicek ulang.

**Pilihan untuk diputuskan bersama mitra/dosen:**
- A. Cari VPS ≤ Rp725.000/tahun (mis. 1–2 GB RAM), lalu buktikan di F-18 bahwa target kinerja tetap tercapai.
- B. Naikkan anggaran SB9-C-01 (ubah C200).
- C. Pakai server milik sekolah/yayasan yang sudah ada.

Setelah diputuskan: perbarui bagian ini, C300 3.7, dan `docs/backend/deployment.md`.

## D-10 — SB9-C-05 dan SB9-UI-01
Isinya belum jelas di C200 (BUILD_PLAN bagian D).

**Pembaruan F-02 (setelah membaca C200):**
- **SB9-UI-01** muncul di C200 hal. ±40: "Target sentuh tombol minimal 48x48 dp dan rasio kontras tinggi" — isinya sama dengan SDBM-UI-01 dan SB9-NF-14, sudah dipenuhi di F-01.
- **SB9-C-05** hanya dirujuk (asal SB9-NF-05, bersama UU PDP No. 27/2022) tetapi **tidak pernah didefinisikan** di tabel batasan C200 (yang ada hanya SB9-C-01..04). Dugaan: batasan kepatuhan perlindungan data pribadi. **Perlu dikonfirmasi kelompok** lalu ditambahkan ke C200.

## D-11 — Dokumen C200 dan C300 tidak ada di repo
Saat F-00, file `C200_Kelompok1` dan `Template_C300_Sederhana kelompok 1` tidak ada di folder proyek. Daftar kode di `docs/traceability.md` disusun dari BUILD_PLAN.md dan **harus dicocokkan dengan Tabel 1.1 C300**.

**Pembaruan F-02:** kedua dokumen ditemukan di folder Downloads pengguna (`_C200_Kelompok1.pdf`, 67 hal.; `Template_C300_Sederhana kelompok 1.pdf`, 50 hal.) dan dipakai sebagai acuan F-02 (C300 3.2, Tabel 3.7; C200 Tabel 2.11–2.13). Belum disalin ke repo. Disarankan menyalinnya ke `docs/sumber/` agar semua anggota dan CI merujuk versi yang sama.

---

## D-12 — Tailwind CSS v3.4 dan target build Safari 14 (F-01)

**Masalah.** Tailwind v4 (dipasang di F-00) hanya mendukung Safari 16.4+, Chrome 111+, Firefox 128+. C200 SB9-NF-15 meminta **iOS 14+** dan Android 9+. Bawaan Vite juga menghasilkan kode untuk Safari 16+.

**Keputusan.** C200 diikuti:
- Tailwind diturunkan ke **v3.4** (lewat PostCSS + autoprefixer).
- `vite.config.ts`: `build.target` dan `build.cssTarget` = `es2020, chrome87, edge88, firefox78, safari14, ios14`.
- `package.json` `browserslist` disamakan.
- CSS `light-dark()` tidak dipakai (butuh Safari 17.5); mode gelap memakai variabel CSS biasa.

**Dampak.** Konfigurasi Tailwind memakai `tailwind.config.ts` (bukan `@theme` di CSS). Dukungan di perangkat sungguhan dibuktikan di F-19.

## D-13 — Logo pengganti selama file logo belum ada (F-01)
File logo sekolah belum diberikan. `Logo` memuat `src/assets/logo-sd-bahari.png` lewat `import.meta.glob` (tidak gagal bila file tidak ada) dan menampilkan lingkaran bertuliskan "SD BM9" sebagai pengganti. Logo asli tidak digambar ulang atau ditiru. Begitu file ditaruh, logo asli tampil tanpa ubah kode.

**Terjawab 2026-12-11.** Pengguna memberikan logo resmi (oval: tulisan "SD BAHARI Muhammadiyah 9", "Wisata Pendidikan Character Building", lumba-lumba, alamat Jl. Sukolilo Baru 104 Bulak Surabaya). Gambar dipakai apa adanya:
- hanya bagian di luar oval yang dibuat transparan dan ukurannya diperkecil ke 256×384 px (`frontend/src/assets/logo-sd-bahari.png`, 166 KB). Tidak digambar ulang, warna tidak diubah;
- ikon tab peramban `public/favicon.png` (48 px), ikon PWA `icon-192.png`/`icon-512.png` (persegi transparan) dan ikon layar utama iPhone `apple-touch-icon.png` (180 px, latar putih, karena iOS mengisi transparan dengan hitam) dibuat dari berkas yang sama. Manifest PWA dipindah ke `src/pwa/manifest.ts` dan warnanya diambil dari token;
- kartu QR (F-13) memakai `icon-512.png` lewat `SCHOOL_LOGO_PATH`, yang diisi otomatis oleh `install.sh` (`/opt/sb9/current/frontend/dist/icon-512.png`, tidak menimpa logo lain dari admin);
- logo berbentuk oval tegak di dalam kotak persegi (`object-contain`), sehingga di header 48 px tampil ±32×48 px. Tulisan kecil di logo tidak terbaca di ukuran itu; nama sekolah tetap ditulis sebagai teks di sebelahnya;
- pengganti "SD BM9" tetap ada untuk berjaga bila berkas hilang.

## D-14 — Menu per peran disusun dari BUILD_PLAN (F-01)
Tabel 3.7 C300 (hak akses) tidak ada di repo (D-11). Menu disusun dari tabel peran BUILD_PLAN bagian A: Admin TU (Dashboard, Data Master, Kartu QR, Laporan, Log Audit, Pengaturan), Kepala Sekolah (Dashboard, Laporan, Log Audit), Guru (Beranda, Absen Masuk, Pindai Kartu, Rekam Wajah). Menu hanya menyembunyikan halaman; hak akses tetap dicek server. **Cocokkan dengan Tabel 3.7 di F-03.**

**Pembaruan F-02 (Tabel 3.7 C300 sudah dibaca):** perbedaan yang harus disesuaikan di F-03:
- Kepala Sekolah boleh **melihat** (R) daftar guru, kelas, siswa, dan pengaturan sekolah → perlu menu Data Master dan Pengaturan mode baca saja.
- Guru boleh melihat daftar kelas wali, siswa di kelasnya, profil sendiri, riwayat kehadiran pribadi, dan rekap kelas wali.
- Admin TU boleh melihat kehadiran guru dan mengoreksi status izin/sakit siswa (R, U).
- Tabel 3.7 masih menulis "absensi masuk/pulang" untuk guru → tetap **masuk saja** (D-01); C300 perlu diperbarui.

**Pembaruan F-03:** sudah disesuaikan, lihat D-27 (menu frontend dan peta peran backend).

## D-15 — Halaman pratinjau sementara di `/` (F-01)
Sampai S01 (F-03) ada, `/` menampilkan pratinjau tema dan komponen beserta pemilih peran, agar tema bisa dicek di kedua mode dan tangkapan layar bisa dibuat. Dihapus/diganti di F-03.

**Pembaruan F-03:** `/` kini mengarah ke S01 atau beranda peran. Pratinjau dipindah ke **`/pratinjau`** (tanpa login, hanya data contoh, tidak memanggil API) karena masih dipakai tes tema Playwright dan tangkapan layar design system. Boleh dihapus sebelum serah terima (F-21).

---

## Keputusan F-02 (database)

Acuan: C300 3.2 (hal. 18–21). Jika C300 dan C200 berbeda, C200 dan BUILD_PLAN bagian D yang diikuti (AGENTS.md).

### D-16 — Nilai bawaan `school_settings` mengikuti C200
| Kolom | C300 | Dipakai | Alasan |
|---|---|---|---|
| `radius_m` | 200 | **100** | C200 SB9-F-01/SB9-C-03: radius ≤ 100 m; BUILD_PLAN F-02 |
| `face_threshold` | 0,78 | **0,60** | C200 SB9-F-02: cosine ≥ 0,60; BUILD_PLAN F-02 |

Catatan: 0,78 lebih ketat dan tetap memenuhi "≥ 0,60". Mitra boleh menaikkannya lewat Pengaturan (F-07) setelah evaluasi model di F-08. **C300 3.2 perlu diperbarui.**

### D-17 — FK wajib diberi NOT NULL walau C300 tidak menulisnya
C300 hanya menulis "FK ke …" tanpa NOT NULL untuk beberapa kolom. Kolom berikut dikunci NOT NULL karena datanya tidak bermakna tanpa induk dan kamus data C200 (Tabel 2.12–2.13) menandainya *Mandatory*: `teacher_face_samples.teacher_id`, `student_sessions.classroom_id`, `student_sessions.opened_by_teacher_id` (hanya guru yang membuka sesi, Tabel 3.7), `student_attendances.session_id`, `student_attendances.student_id`, `teacher_attendances.teacher_id`, `teacher_nonces.teacher_id`.
Tetap boleh NULL: `students.classroom_id` (siswa lulus/pindah), `student_attendances.scanned_by_teacher_id` (C300: NULL; status `auto`), `audit_logs.actor_user_id` (login gagal tanpa akun).

### D-18 — `teacher_profiles.nip` UNIQUE
C300 hanya menulis NOT NULL; C200 SB9-F-09 dan BUILD_PLAN F-05 mensyaratkan NIP unik.

### D-19 — FLOAT disimpan DOUBLE
FLOAT di MySQL/MariaDB hanya presisi tunggal (±7 digit), sehingga bujur 112.783415 bisa bergeser ±1 m dan ambang 0,60 tersimpan 0,6000000238. Semua kolom FLOAT C300 disimpan sebagai DOUBLE (presisi ganda). Nama dan arti kolom tidak berubah.

### D-20 — DATETIME disimpan UTC
Semua DATETIME (`created_at`, `check_in_at`, `captured_at`, `scanned_at`, dll.) disimpan dalam UTC; koneksi aplikasi dan migrasi memakai `time_zone = '+00:00'`. Kolom `date` dan jam `HH:MM` di `school_settings` memakai waktu sekolah (`school_settings.timezone`). Alasan: server VPS bisa berzona apa pun dan pindah server (SB9-NF-16) tidak boleh menggeser data. Konversi ke WIB dilakukan di API/tampilan.

### D-21 — Nilai awal koordinat dan jam absen SEMENTARA
Kolom `latitude`, `longitude`, dan jam di `school_settings` wajib terisi, tetapi C200/C300 tidak memberi nilai resmi. Seed memakai (disetujui pengguna 2026-12-09):
- koordinat −7.218542, 112.783415 (contoh lokasi di kamus data C200 Tabel 2.12),
- jam absen guru 06:00–09:00, terlambat setelah 07:00 untuk guru dan siswa (C200: "KBM dimulai 07.00 WIB").

**Wajib diganti** lewat halaman Pengaturan (F-07) dengan titik sekolah sebenarnya sebelum uji coba dengan mitra.

### D-22 — Collation biner untuk kode dan token; nilai kode mengikuti C300
`utf8mb4_unicode_ci` tidak membedakan huruf besar/kecil, sehingga CHECK `role IN ('admin', …)` meloloskan 'Admin' dan token 'AbC' dianggap sama dengan 'abc' (ditemukan tes). Kolom kode (`role`, `status`, `method`, `source`, `unscanned_default_status`) dan token (`qr_token`, `client_event_id`, `nonce`) memakai `utf8mb4_bin`. `username` tetap tidak peka huruf (agar 'Admin' dan 'admin' tidak bisa jadi dua akun).
Kamus data C200 memakai contoh nilai lain (`Hadir`, `face_recognition`, `web_byod`, `qr_code`); yang dipakai adalah nilai CHECK di C300 (`hadir`, `face`, `online`/`offline`, `qr`). **C200 Tabel 2.12–2.13 perlu diselaraskan.**

### D-23 — 11 tabel, bukan 12
BUILD_PLAN menulis "12 tabel C300", tetapi C300 3.2 hanya berisi 11: users, teacher_profiles, teacher_face_samples, classrooms, students, student_sessions, student_attendances, teacher_attendances, teacher_nonces, audit_logs, school_settings. Yang dibangun 11. Bila F-03 butuh tabel percobaan login atau token, tabel itu ditambahkan lewat migrasi baru dan dicatat di sini. **F-03: tidak perlu tabel baru** (D-28, D-29).

### D-24 — `argon2-cffi` langsung, bukan passlib
BUILD_PLAN menulis "argon2 (passlib)". passlib tidak lagi dirawat dan bermasalah di Python baru; `argon2-cffi` adalah pustaka yang dipakai passlib di belakangnya. Hasilnya tetap hash argon2id standar (`$argon2id$…`).

### D-25 — Aturan hapus data
Bawaan RESTRICT: user yang punya profil guru atau log audit, guru yang menjadi wali kelas atau punya riwayat, kelas yang masih punya siswa/sesi tidak bisa dihapus di database (sesuai BUILD_PLAN F-05/F-06: "hapus ditolak jika …"; nonaktifkan dengan `is_active`). CASCADE hanya untuk data turunan murni: `teacher_face_samples` dan `teacher_nonces`. Aturan bisnis lengkap tetap dicek di API (F-05, F-06).

### D-26 — Database pengembangan lokal dan CI
- Lokal (komputer pengembang): **MariaDB 10.11.20 portabel** di `C:\Users\<user>\sb9-dev\mariadb`, data di `...\sb9-dev\data`, port **3307**, hanya `127.0.0.1`, zona waktu `+00:00`. Di luar repo; XAMPP (MariaDB 10.4) tidak disentuh. Password ada di `...\sb9-dev\credentials.txt` dan `backend/.env` (keduanya tidak di-commit). Dipilih pengguna 2026-12-09.
- CI: tes backend berjalan di **MySQL 8.0** dan **MariaDB 10.11** (GitHub Actions service container).

---

## D-27 — Matriks hak akses: Tabel 3.5 + Tabel 3.7 C300 + C200 SB9-F-05 (F-03)
Kolom "Pengguna" Tabel 3.5 (per endpoint) dan Tabel 3.7 (per peran) C300 tidak sama. Peta peran backend (`backend/app/core/permissions.py`) memakai Tabel 3.5 sebagai dasar, ditambah:
- **Kepala Sekolah boleh membaca** daftar guru (API-04), kelas (API-10), siswa (API-15), pengaturan (API-20), dan log audit (API-22): Tabel 3.7 memberi R; Tabel 3.5 hanya menulis Admin. Mengubah tetap Admin saja.
- **Guru boleh membuka laporan siswa** API-39, API-42, API-43 untuk **kelas walinya saja**: C200 SB9-F-05 menyebut "Guru (Wali Kelas)" dan Tabel 3.7 memberi R "rekap kelas wali". Pembatasan baris dibuat di F-14.
- Admin "R kehadiran guru" (Tabel 3.7) dipenuhi lewat API-40/41 (laporan), bukan API guru.
- API-32..38 (sesi siswa) tetap Guru + Admin; kepsek memantau siswa lewat laporan/dashboard. **Pembaruan F-12 (D-46):** API-33/35/36 hanya Guru; guru boleh memindai kelas mana pun.

Menu frontend disesuaikan: kepsek + Data Master & Pengaturan (baca saja), guru + Riwayat Saya & Rekap Kelas, semua peran + Akun Saya. **C300 Tabel 3.5 perlu diperbarui** mengikuti matriks di `docs/backend/api.md`.

## D-28 — Token JWT stateless, disimpan di localStorage (F-03)
- Backend: JWT HS256 berlaku 8 jam, tanpa tabel token/daftar cabut (C300 tidak punya tabelnya, D-23). Status aktif dan peran dibaca dari database setiap permintaan, jadi menonaktifkan akun langsung memutus akses. **Keterbatasan:** setelah ganti kata sandi, token lama masih berlaku sampai habis (maks. 8 jam). Bila perlu dicabut seketika: nonaktifkan akun atau ganti `JWT_SECRET`.
- Frontend: token disimpan di `localStorage` (bukan cookie httpOnly) agar guru tetap masuk setelah aplikasi PWA ditutup dan agar absen tanpa internet (F-11) tetap mengenali penggunanya. Risiko pencurian token lewat XSS ditekan dengan React (tanpa `dangerouslySetInnerHTML`) dan CSP di F-17. Token Bearer juga membuat API tidak rawan CSRF.

## D-29 — Pembatas percobaan login di memori proses (F-03)
BUILD_PLAN meminta "pembatasan percobaan login". C300 tidak punya tabelnya, dan menghitung dari `audit_logs` berarti mencari teks JSON. Dipilih pembatas di memori: 5 gagal per (IP, username) dalam 15 menit → kunci 15 menit (dapat diubah di `.env`). Konsekuensi: uvicorn dijalankan **satu worker** (cukup untuk ±50 pengguna bersamaan, diuji di F-18) dan hitungan hilang saat server restart. Bila nanti perlu beberapa worker, pindahkan ke tabel baru lewat migrasi.

## D-30 — Pesan login dan log audit login (F-03)
- C200 Fitur 8 memakai satu pesan gabungan ("…salah, atau akun tidak aktif"), sedangkan C200 UC-01 memisahkan "Username/NIP atau kata sandi salah" (4b) dan "Akun Anda tidak aktif, silakan hubungi Admin Tata Usaha" (4d). Dipakai UC-01, dengan syarat pesan "tidak aktif" **hanya muncul bila kata sandi benar**, agar orang yang menebak tidak tahu akun mana yang ada.
- UC-01 4b meminta percobaan gagal dicatat di log audit, jadi penulisan log login sudah dibuat di F-03 (`app/services/audit.py`). F-04 tetap membangun tampilan/endpoint baca log dan uji "tidak bisa diubah/dihapus".
- Login dengan NIP: cari username dulu, lalu NIP di `teacher_profiles`. F-05 harus mencegah username yang sama dengan NIP guru lain.

## D-31 — Arti SB9-C-01 di C200 tidak konsisten (F-03)
Tabel 2.1 C200 mendefinisikan SB9-C-01 sebagai "Batasan Platform & Hak Akses (Web & RBAC)", tetapi bagian biaya C200 (dan BUILD_PLAN) memakai SB9-C-01 untuk "≤ Rp725.000/tahun". Di `docs/traceability.md` SB9-C-01 kini mencakup keduanya: web responsif + RBAC tiga peran (F-03) dan batas biaya (D-09). **C200 perlu diberi kode terpisah untuk batas biaya.**

## D-32 — Log audit tak terubah: penjaga ORM, bukan trigger database (F-04)
SB9-NF-07 meminta log "tak terubah (immutable)" dan AGENTS.md 6.4 "tidak bisa dihapus/diubah lewat aplikasi". Pilihan:
- **Trigger database** (`BEFORE UPDATE/DELETE … SIGNAL`): paling kuat, tetapi di MySQL 8 dengan binary log (bawaan) membuat trigger butuh hak SUPER atau `log_bin_trust_function_creators=1`, yang umumnya tidak tersedia di hosting/CI. Ditolak.
- **Dipakai:** (1) tidak ada endpoint selain GET; (2) event ORM menolak UPDATE/DELETE `AuditLog`, termasuk `update()`/`delete()` massal (`AuditLogImmutableError`); (3) FK RESTRICT mencegah user ber-log dihapus; (4) di produksi user database aplikasi hanya diberi `SELECT, INSERT` pada `audit_logs` (hak per tabel, disiapkan di F-20).
- Sisa risiko: orang dengan akses langsung ke database (bukan lewat aplikasi) tetap bisa mengubah log; ditekan dengan pemisahan user database dan cadangan harian (F-20).

## D-33 — Isi API-22 melebihi rincian C300 (F-04)
C300 hanya menulis "Lihat log aktivitas sistem (?limit=50, maks. 200 baris)". Ditambahkan, tanpa mengubah path/method/peran: `offset` (halaman 25 baris, SDBM-UI-05), filter `action`, `actor_user_id`, `q`, `date_from`/`date_to` (tanggal di zona waktu sekolah), dan amplop respons `{items, total, limit, offset, timezone, actions}` agar frontend bisa menampilkan jumlah halaman, waktu WIB, dan pilihan filter tanpa endpoint tambahan. Waktu dikirim UTC berakhiran `Z` (D-20).

## D-34 — Guru yang punya riwayat dinonaktifkan, tidak dihapus (F-05)
C300 API-07: "Hapus data guru (ditolak jika masih wali kelas atau punya riwayat absen)". Arti "riwayat" diperluas menjadi: absen masuk (`teacher_attendances`), sesi kelas yang dibuka (`student_sessions.opened_by_teacher_id`), pindaian kartu siswa (`student_attendances.scanned_by_teacher_id`), **dan log audit akun guru** (`audit_logs.actor_user_id`, mis. pernah login).
- Alasan untuk log audit: FK `audit_logs.actor_user_id` RESTRICT (D-25) dan log tidak boleh diubah (D-32). Menghapus user ber-log berarti mengubah atau menghapus log.
- Ditolak dengan 409 dan pesan yang menyarankan "nonaktifkan guru" (`is_active = false`, API-06). Frontend langsung menawarkan tombol "Nonaktifkan saja".
- Akibatnya, hapus hanya bisa untuk akun yang salah dibuat dan belum pernah dipakai. Sampel wajah dan nonce ikut terhapus (CASCADE). Baris `users` ikut dihapus.

## D-35 — Aturan isian guru yang tidak dirinci C300 (F-05)
- **Username dan NIP dicek silang:** username tidak boleh sama dengan NIP guru mana pun, dan NIP tidak boleh sama dengan username akun lain. Ini melanjutkan D-30, karena login mencari username lalu NIP. Perbandingan mengikuti kolasi database `utf8mb4_unicode_ci`, jadi tidak membedakan huruf besar/kecil, sama seperti login.
- **Username tidak bisa diubah** (API-06 C300 hanya menyebut nama, NIP, status aktif, kata sandi). Bila salah ketik, buat akun baru lalu hapus atau nonaktifkan yang lama.
- **Format:** username 3–80 karakter `A-Z a-z 0-9 . _ -`. NIP 1–40 karakter `A-Z a-z 0-9 . -`; huruf boleh, untuk guru honorer tanpa NIP resmi, mis. nomor pegawai yayasan. Nama ≤ 120 karakter. Kata sandi 8–128 karakter (sama dengan F-03).
- **Validasi di endpoint, bukan di skema Pydantic,** agar error per kolom berbentuk `{"code": "invalid_field", "message": "Gagal: …", "field": "nip"}` berbahasa Indonesia (C200 UC-06: kolom wajib kosong → "Kolom ini wajib diisi"). Kolom yang hilang atau kolom asing tetap memakai 422 bawaan FastAPI.
- **API-04 ditambah** filter `is_active`, isian `homeroom_classes`, `face_enrolled`, dan amplop `{items, total}`, tanpa halaman di server.

## D-36 — Aturan isian kelas dan siswa yang tidak dirinci C300 (F-06)
- **Tingkat kelas `"1"`..`"6"`.** Kolom `classrooms.grade` VARCHAR(20) di C300 tidak membatasi isi; sekolah ini SD dengan 6 kelas (SB9-D-04). Nilai lain ditolak 422.
- **Wali kelas wajib dan harus guru aktif** (kolom NN di C300). Satu guru boleh menjadi wali lebih dari satu kelas, karena C300 tidak memberi UNIQUE dan sekolah kecil kadang merangkap.
- **NIS, bukan NISN.** C200 Fitur 6 menulis "NISN sudah terdaftar dalam basis data", sedangkan kolom C300 bernama `nis`. Dipakai `nis` (C300) dan pesan "Gagal: NIS sudah terdaftar dalam basis data". Judul kolom CSV `nisn` tetap diterima. Format 1–40 karakter `A-Z a-z 0-9 . -`, sama dengan NIP (D-35). Keunikan mengikuti kolasi database (tidak membedakan huruf besar/kecil).
- **Siswa boleh tanpa kelas** (`classroom_id` NULL, D-17), tetapi hanya lewat ubah (API-17, mis. lulus atau pindah sekolah). Tambah siswa (API-16) dan impor wajib berkelas.
- **Kode kartu tidak pernah dikirim.** `qr_token` dibuat server (`secrets.token_urlsafe(24)`, 192 bit) dan tidak ada di respons API-15..19 maupun log audit; kode hanya keluar di PDF kartu (API-14, F-13). Alasannya: siapa pun yang tahu kode bisa membuat kartu palsu (SB9-F-04). API-17 ditambah isian `reset_qr_token` untuk kartu hilang/rusak (C300 tidak menyebut cara mengganti kartu).
- **Aturan hapus** (melanjutkan D-25): kelas ditolak dihapus bila masih punya siswa (aktif maupun nonaktif) atau sesi absensi; siswa ditolak dihapus bila punya riwayat absensi. Frontend menawarkan "Nonaktifkan saja" untuk siswa.
- **API-15 ditambah** `q` (nama/NIS), `is_active`, `limit`/`offset`, dan amplop `{items, total, limit, offset}` (±180 siswa, tabel 25 baris per halaman, SDBM-UI-05). API-10 ditambah jumlah siswa aktif/total per kelas.

## D-37 — Impor siswa: CSV saja, sebagian, dengan laporan baris gagal (F-06)
- **Sebagian, bukan semua-atau-tidak-sama-sekali.** Baris yang valid langsung disimpan dan baris yang salah dilaporkan (nomor baris, isi, alasan), sesuai BUILD_PLAN F-06 "impor 180 siswa dengan laporan baris gagal". Admin cukup memperbaiki dan mengunggah ulang baris yang gagal; baris yang sudah masuk akan dilaporkan "NIS sudah terdaftar", tidak tergandakan. Kesalahan tingkat berkas (judul kolom salah, bukan CSV, terlalu besar) menolak seluruh berkas.
- **CSV saja.** SB9-D-02/D-03 menyebut impor Excel/CSV (XLSX). Untuk F-06 dipilih CSV agar tidak menambah dependensi pembaca XLSX dan permukaan serangan berkas Office; petunjuk di S06 menjelaskan "Simpan Sebagai → CSV" dari Excel, dan contoh CSV bisa diunduh. Pemisah `,` atau `;` (Excel berbahasa Indonesia memakai titik koma) serta encoding UTF-8/ANSI Windows diterima. **XLSX dicatat sebagai pekerjaan lanjutan.**
- **NIS yang sudah ada tidak diperbarui.** Impor hanya menambah siswa baru; mengubah data lama (mis. pindah kelas) lewat API-17, agar impor tidak diam-diam menimpa data.
- **Batas:** 1 MB dan 2000 baris per berkas (±11 kali jumlah siswa sekolah, SB9-D-04), untuk mencegah unggahan raksasa membebani server. Berkas dibaca di memori dan tidak disimpan.

## D-38 — Batas isian pengaturan sekolah (F-07)
C200 hanya memberi batas satu arah (radius ≤ 100 m, kemiripan wajah ≥ 0,60, liveness ≥ 0,50). API-21 memakai rentang tertutup agar nilai yang tidak masuk akal juga ditolak:

| Kolom | Rentang | Alasan batas tambahan |
|---|---|---|
| `radius_m` | 10–100 m | < 10 m lebih kecil dari ketelitian GPS HP (±5–10 m), guru di dalam sekolah bisa tertolak |
| `max_accuracy_m` | 5–100 m | C200 hanya "accuracy > 0"; tidak lebih longgar dari radius maksimum |
| `face_threshold` | 0,60–0,99 | 1,00 berarti wajah harus identik sempurna; tidak pernah lolos |
| `liveness_threshold` | 0,50–0,99 | sama |
| `max_sync_age_hours` | 1–72 jam | absen offline (F-11) dikirim paling lambat 3 hari |
| `timezone` | WIB, WITA, WIT | zona waktu Indonesia (SB9-D-05) |

- Jam guru: buka < tutup dan buka ≤ batas terlambat ≤ tutup. Jam siswa hanya dicek formatnya.
- Koordinat (0, 0) ditolak karena itu nilai kosong, bukan lokasi sekolah.
- Angka batas ditulis sekali di `backend/app/core/settings_limits.py` dan dikirim di API-20 (`limits`); frontend menampilkannya sebagai petunjuk dan memeriksa dengan angka itu (AGENTS.md 6.2).
- **PUT wajib semua kolom yang bisa diubah** (sesuai arti PUT); kolom yang tidak dikirim dijawab "Kolom ini wajib diisi".
- **`unscanned_default_status` belum bisa diubah** (tetap `alpa`, bawaan C300). Status lain (hadir/izin/sakit) sebagai bawaan siswa yang tidak dipindai akan merusak arti rekap; bila mitra butuh, dibahas di F-12.
- Bila baris `school_settings` belum ada (seed belum dijalankan), API-20/21 menjawab 404 `settings_not_found`, bukan membuat baris baru dengan nilai tebakan.

## D-39 — Titik sekolah lewat isian, tempel dari peta, atau GPS perangkat; tanpa peta di dalam aplikasi (F-07)
BUILD_PLAN F-07 menulis "koordinat sekolah lewat peta/isian". Dipilih pengguna (2026-12-10): **isian + "Pakai lokasi saya sekarang"**, bukan peta interaktif.
- Isian lintang/bujur; menempel "-7.2185, 112.7834" (salinan Google Maps/OpenStreetMap) ke kolom Lintang mengisi kedua kolom.
- Tombol "Pakai lokasi saya sekarang" memakai Geolocation API browser (akurasi tinggi, 6 angka desimal ≈ 0,1 m). Bila akurasi lebih buruk dari batas akurasi GPS, koordinat tetap diisi dengan peringatan kuning.
- Tautan "Lihat di peta" membuka OpenStreetMap di tab baru untuk memeriksa titik.
- Alasan: tanpa dependensi baru (Leaflet) dan tanpa memuat ubin peta pihak ketiga di dalam aplikasi (IP admin tidak terkirim ke server peta, CSP F-17 tetap ketat). Peta interaktif bisa ditambahkan nanti bila Admin TU kesulitan.

## D-40 — Model wajah: OpenCV Zoo YuNet + SFace dan MiniFASNetV2, bukan InsightFace (F-08)
BUILD_PLAN bagian A menyebut InsightFace (deteksi SCRFD + embedding MobileFaceNet). Bobot resmi InsightFace (termasuk paket buffalo_s/buffalo_l) **hanya untuk riset non-komersial**; pemakaian nyata di sekolah butuh izin InsightFace. Dipilih pengguna (2026-12-10):

| Fungsi | Model | Lisensi |
|---|---|---|
| Deteksi + 5 titik | YuNet 2023mar (OpenCV Zoo) | MIT |
| Embedding 128-d | SFace 2021dec fp32 (OpenCV Zoo) | Apache-2.0 |
| Liveness pasif | MiniFASNetV2 (Minivision Silent-Face, ekspor ONNX yakhyo) | Apache-2.0 |

- Akibat: model embedding 37 MB (InsightFace MBF ±13 MB) harus diunduh HP sekali untuk absen offline (F-11). Versi int8 (±10 MB) tidak dipakai agar angka server dan browser tetap sama.
- Ambang cosine tetap **0,60** (C200), lebih ketat dari ambang rekomendasi SFace (0,363). Data uji menunjukkan orang sama 0,73–0,83 dan orang beda ≤ 0,30.
- File dikunci versi (URL dengan commit/rilis) dan SHA-256 di `ml/src/sb9_ml/assets.py`. **BUILD_PLAN bagian A dan C300 3.1 perlu diperbarui.**

## D-41 — Data uji ML publik, tidak di-commit; lolos palsu ≤ 2% menunggu data tim (F-08)
Dipilih pengguna (2026-12-10). Tes otomatis memakai potret resmi domain publik (Wikimedia Commons, karya pemerintah AS: 3 orang × 2 foto + 2 orang lain) dan contoh asli/palsu Silent-Face-Anti-Spoofing (Apache-2.0). Foto diunduh `python -m sb9_ml.download --test-data` dengan cek SHA-256 ke `ml/tests/data/` (diabaikan git), bukan di-commit, agar repo tidak menyebarkan foto wajah. CI mengunduhnya (dengan cache).
- Target C200 SB9-F-07 "lolos palsu ≤ 2%" **belum terbukti**: hanya 2 contoh serangan. Protokol 300 percobaan serangan + 200 percobaan asli oleh tim (dengan izin relawan, foto dihapus setelahnya) ditulis di `docs/ml/evaluation.md` dan dijadwalkan sebelum uji coba mitra (F-18/F-21).

## D-42 — Pra-pemrosesan wajah tanpa OpenCV; format enkripsi embedding (F-08)
- **Tanpa OpenCV:** baca foto, skala, dekode YuNet, potongan liveness, dan pelurusan wajah ditulis dengan numpy + Pillow (`ml/src/sb9_ml/engine.py`). Alasannya: langkah yang sama harus ditulis ulang di browser (F-11), dan OpenCV menyembunyikan rincian (mis. dekode YuNet di C++). Paket server juga lebih ringan.
- Angka tetap: gambar diperkecil ke sisi terpanjang 1280 px; skor deteksi ≥ 0,9 dan NMS 0,3 (bawaan demo OpenCV Zoo); tinggi wajah minimal 64 px ("Wajah terlalu jauh"); lebih dari satu wajah ditolak (mencegah absen titip).
- **Kesamaan server ↔ browser** diuji per model dengan masukan tetap (`ml/tests/fixtures/parity.json` + `frontend/src/ml/parity.test.ts`, toleransi 0,001). Pra-pemrosesan browser diuji di F-11.
- **Enkripsi embedding (SB9-NF-05):** AES-256-GCM (`cryptography`), teks `v1:` + base64(nonce 12 ‖ ciphertext 512 ‖ tag 16) untuk kolom TEXT `teacher_face_samples.embedding`. `associated_data` (mis. `teacher:7`) diautentikasi sehingga embedding tidak bisa dipindah ke guru lain. Kunci 32 byte disimpan di `.env` backend (F-09); awalan versi memungkinkan ganti format/kunci nanti.

## D-43 — Rekam wajah: foto dikirim ke server, embedding dihitung di server (F-09)
C300 API-25 menulis "Daftarkan data wajah sendiri (embedding dari kamera browser)". Dimaknai **kamera di browser**, bukan embedding dihitung browser:
- Browser mengambil **3 foto JPEG** (kamera depan, jeda 0,7 detik) dan mengirim **base64 di JSON** ke API-25/API-08. Server menjalankan `sb9_ml.enroll_samples` (satu wajah, liveness ≥ ambang Pengaturan, semua foto orang yang sama), mengenkripsi embedding, lalu membuang foto. Alasannya: embedding kiriman browser bisa dipalsukan dan liveness bisa dilewati. JSON dipakai, bukan multipart, karena parser multipart Starlette menulis unggahan > 1 MB ke file sementara; JSON tetap di memori ("foto tidak tersimpan di disk", BUILD_PLAN F-09).
- **3–5 sampel per guru** (C300 tabel `teacher_face_samples` memang satu-ke-banyak). Absen (F-10) memakai kemiripan tertinggi terhadap semua sampel. Rekam ulang mengganti semua sampel.
- **Satu wajah, satu akun:** wajah yang mirip (≥ ambang) dengan sampel guru lain ditolak 409 dan dicatat `matched_teacher_id`. Ini mencegah satu orang mendaftarkan wajahnya di dua akun untuk absen titip. Tidak diminta C200, tetapi sejalan dengan tujuan SB9-F-02.
- **Status wajah di API-02** (`face_enrolled`, `face_enrolled_at` untuk guru): halaman Rekam Wajah butuh status sebelum API-23 (profil guru) dibangun di F-10.
- **Kunci `FACE_EMBEDDING_KEY`** di `.env` (base64 32 byte), wajib di produksi; tanpa kunci fitur wajah menjawab 503. Batas badan permintaan 8 MB (413), foto ≤ 1 MB.
- **Kotak kamera 62vh** (C200 SDBM-UI-04: ≥ 60% tinggi layar). Dengan `60vh` tepat, tinggi terukur 506,39 px dari target 506,4 px di layar 844 px (pembulatan piksel), jadi diberi cadangan 2%.
- Admin TU juga bisa merekam wajah guru dari S06 (API-08) dengan komponen kamera yang sama, misalnya untuk guru yang HP-nya bermasalah.

## D-44 — Absen masuk guru online: nonce, urutan pemeriksaan, jam, dan alur ≤ 3 langkah (F-10)
- **Nonce dari API-27.** C300 punya tabel `teacher_nonces` dan menyebut "nonce sekali pakai" (3.6), tetapi tidak menulis endpoint pembuat nonce untuk absen online. API-27 (status hari ini) memberikan nonce baru setiap dipanggil bila guru sudah merekam wajah dan belum absen. Nonce berlaku **15 menit**, untuk tanggal sekolah itu, dan **ditandai terpakai pada percobaan pertama** (berhasil atau gagal), sehingga permintaan yang direkam lalu dikirim ulang ditolak. Setelah gagal, S03 otomatis mengambil nonce baru.
- **Urutan pemeriksaan API-29:** kiriman ulang (`client_event_id`) → wajah terekam → jam absen → belum absen → isian → nonce → akurasi GPS → jarak haversine di server → liveness → kemiripan → status. Pemeriksaan keadaan dijalankan sebelum isian, agar guru yang sudah absen mendapat pesan "sudah absen" (bukan error isian).
- **Jam absen ditegakkan:** absen hanya antara `teacher_checkin_start` dan `teacher_checkin_end` (per menit, inklusif), dari jam **server**. Di luar itu ditolak 409. Status C300 hanya `hadir`/`terlambat`; guru yang tidak absen dihitung "tidak hadir" di laporan (F-14).
- **Terlambat** bila jam:menit sekolah **lebih dari** `teacher_late_after` (batas 07:00 → 07.00.59 masih hadir, 07.01 terlambat).
- **Pesan C200 dipakai apa adanya** untuk luar radius (Fitur 1, ditambah "Jarak Anda N m" sesuai UC-02 6b dan radius dari Pengaturan), wajah tidak cocok (Fitur 2), dan anti-spoofing (Fitur 7).
- **Kiriman ulang idempoten:** `client_event_id` yang sama dijawab 200 dengan data yang sama (koneksi putus setelah tersimpan), selain UNIQUE (`teacher_id`, `date`).
- **Alur ≤ 3 langkah (SDBM-UI-02):** C200 UC-02 menulis tombol "Ambil Lokasi" dan "Buka Kamera". Keduanya diganti langkah otomatis: S03 membaca lokasi saat dibuka dan menyalakan kamera bila lokasi valid. Hasilnya 2 klik dari Beranda ("Absen Masuk", "Ambil Foto"). Tombol "Ambil Lokasi Lagi" muncul bila lokasi gagal.
- **API-23** berisi titik dan jam absen sekolah (subset `school_settings`) agar Beranda/S03 bisa menampilkan jam absen dan jarak tanpa memberi guru akses ke API-20.
- **Jam di tes** dikendalikan lewat dependency `get_now` (`app/core/clock.py`).
- **Server asli tidak diuji untuk absen berhasil:** baris kehadiran dan log audit tidak bisa dihapus lewat aplikasi, jadi guru uji tidak bisa dibersihkan dari database pengembangan. Tes otomatis memakai MariaDB dan model ML asli.

## D-45 — Absen guru tanpa internet: paket terenkripsi, wajah dicek di HP, server mengecek ulang (F-11)
- **Isi paket offline (API-31):** embedding guru dienkripsi ulang dengan **kunci paket acak per unduhan** (AES-256-GCM, data terkait `teacher:<id>`), bukan kunci server; 7 nonce offline (`off-`, satu per tanggal sekolah); pengaturan absen; daftar model + SHA-256. Di HP kunci paket disimpan sebagai CryptoKey **tidak bisa diekspor** (IndexedDB) dan embedding hanya dibuka di memori. Ini mengikuti C300 ("embedding wajah + nonce + pengaturan") sambil menjaga SB9-NF-05 sejauh yang bisa dilakukan browser.
- **Yang dikirim HP saat sinkron (API-30): embedding + skor liveness, bukan foto.** AGENTS.md 6.3 melarang menyimpan foto mentah, termasuk di HP selama menunggu internet. Akibatnya server tidak bisa menghitung ulang liveness. Mitigasinya: nonce sekali pakai **per tanggal**; embedding yang sama persis dengan sampel terdaftar (cosine ≥ 0,995) ditolak sebagai salinan; umur ≤ `max_sync_age_hours` (24 jam); waktu tidak di masa depan (toleransi 5 menit); jam absen dan satu absen per tanggal; akurasi GPS dan jarak haversine dihitung ulang; kemiripan dicek terhadap sampel terenkripsi di server. Semua kejadian ditandai `source = offline` dan tercatat. Absen online (API-29) tetap jalur utama.
- **Waktu dan status:** `check_in_at` = `captured_at` = waktu foto di HP (zona sekolah); status hadir/terlambat dihitung dari `captured_at` (BUILD_PLAN F-11). `synced_late = 1` bila diterima server setelah `teacher_checkin_end` tanggal itu (C200: "sinkronisasi terhambat/terlambat").
- **Sesi habis ≠ keluar:** token 8 jam (D-28) bisa habis sebelum absen pagi. Sesi yang habis **tidak** menghapus data offline. S01 menampilkan tombol "Absen tanpa internet" (`/absen-offline`, tanpa login) bila HP punya paket. Antrean dikirim setelah guru masuk lagi. "Keluar" (sengaja) menghapus paket, antrean, dan pemberitahuan. Akun lain yang masuk di HP itu juga menghapus data akun sebelumnya.
- **Pipeline browser meniru Pillow** (`frontend/src/ml/image.ts`) agar embedding HP dan server bisa dibandingkan; diuji pada piksel yang sama (`python -m sb9_ml.parity --write-rgb`).
- **PWA:** vite-plugin-pwa (Workbox) mem-precache cangkang aplikasi dan wasm onnxruntime-web (`/ort/`, 11 MB). Model ONNX disimpan aplikasi sendiri di Cache Storage setelah SHA-256 cocok. Mesin wajah dipanaskan selagi online, agar saat internet putus kode, wasm, dan model sudah siap.
- **S03 tetap di mode tanpa internet** setelah absen tersimpan, walau koneksi kembali, agar pesan "tersimpan di HP" tidak hilang. Hasil sinkron tampil di Beranda.
- **Batas:** 1–20 kejadian per sinkron; paket berlaku 7 hari, diperbarui sekali sehari saat online atau bila tersisa < 2 hari.

## D-46 — Sesi kelas dan pindai kartu siswa: akses lintas kelas, hash kode kartu, satu jalur sinkron (F-12)
- **Guru boleh memindai kelas mana pun.** C200 SB9-F-03 dan UC-03 menulis pemindaian "lintas kelas" agar presensi tetap jalan saat wali kelas berhalangan, oleh akun "Scanner". Sistem hanya punya tiga peran (SB9-C-01), jadi semua akun guru mendapat hak ini. API-24 menampilkan kelas wali di atas, lalu kelas lain. Setiap pindaian menyimpan guru pemindai (`scanned_by_teacher_id`), perangkat, dan waktu (SB9-NF-07). Ini menggantikan catatan D-27 "Guru: kelas walinya (dibatasi di F-12)".
- **Admin TU: lihat, koreksi, tutup; tidak membuka sesi atau memindai.** Tabel 3.7 C300 memberi Admin TU "R, U (lihat & koreksi status izin/sakit siswa)" dan Guru "C, R, U (buka sesi, pindai, tutup)". `student_sessions.opened_by_teacher_id` wajib berisi guru (D-17). Karena itu API-33, 35, 36 hanya Guru, sedangkan API-32, 34, 37, 38 Guru + Admin. **C300 Tabel 3.5 perlu diperbarui.**
- **Bundel offline berisi hash, bukan kode kartu.** C300 API-35 menulis "roster + QR token". Kode kartu tidak pernah dikirim ke klien (D-36), jadi bundel berisi `sha256("sb9-session:<session_id>:<qr_token>")`. HP menghitung hash yang sama dari isi QR dengan Web Crypto untuk menampilkan nama siswa tanpa internet. Hash berbeda setiap sesi. Server tetap mencocokkan kode asli saat sinkron.
- **Satu jalur kirim (API-36) untuk online dan offline.** Online mengirim satu kejadian per kartu, offline mengirim isi antrean (1–100). Setiap kejadian dicek ulang dan disimpan dalam savepoint sendiri. Hasil per kejadian: `recorded`, `duplicate` (id kejadian sama atau siswa sudah tercatat), atau `rejected`. `client_event_id` UNIQUE mencegah data ganda saat kirim ulang.
- **Waktu dan status:** status dihitung dari `scanned_at` (waktu pindai di HP), bukan waktu sinkron. `terlambat` bila jam:menit > `student_late_after`, aturan yang sama dengan guru (D-44). Pindaian ditolak bila waktunya lebih dari 5 menit di depan jam server atau bertanggal lain dari sesi. `synced_late = 1` bila diterima setelah sesi ditutup atau setelah tanggal sesi.
- **Buka sesi bersama dan tanpa buka ulang:** membuka kelas yang sesinya masih terbuka mengembalikan sesi yang sama (200), sehingga dua HP bisa memindai kelas yang sama. Sesi yang sudah ditutup tidak dibuka ulang (409); perbaikan dilakukan lewat ubah status manual (API-37), yang juga boleh setelah sesi ditutup.
- **Pindaian offline yang tiba setelah sesi ditutup** diterima bila `scanned_at` ≤ `closed_at` dan siswa itu hanya berstatus otomatis (`auto`). Status manual tidak pernah ditimpa pindaian.
- **Log audit:** buka, tutup, dan ubah manual tercatat per aksi; kiriman pindaian dicatat satu baris per kiriman (jumlah tercatat/ganda dan daftar yang ditolak). Jejak per siswa ada di baris `student_attendances`.
- **Frontend: cocokkan di HP dulu, kirim kemudian.** Setiap kartu dicocokkan dengan bundel di HP lebih dulu, sehingga nama, centang, dan bunyi muncul tanpa menunggu jaringan (SB9-NF-03). Pindaian lalu masuk antrean Dexie dan langsung dikirim bila online. Online dan offline memakai jalur yang sama, jadi tidak ada dua logika. Bila server menolak, status di HP dibatalkan dan pesan merah dari server ditampilkan.
- **Dekoder QR:** `BarcodeDetector` bawaan peramban bila mendukung `qr_code` (Chrome Android), selain itu **jsQR** (Apache-2.0, JavaScript murni, tanpa wasm). Yang didekode hanya bagian di dalam bingkai persegi, ±8 kali per detik. Kode yang sama diabaikan 2,5 detik agar kartu yang masih ditahan tidak dipindai berulang. Dekode satu bingkai 480×480 ±20 ms di komputer pengembang.
- **Bunyi tanpa berkas:** nada dibuat Web Audio (bip tinggi = tercatat, dua bip = peringatan, nada rendah = gagal), ditambah getar bila HP mendukung. Peramban HP baru mengizinkan suara setelah sentuhan, jadi suara diaktifkan saat guru menekan "Mulai Pindai".
- **Admin TU belum punya layar sesi siswa.** API-37/38 untuk Admin sudah ada di server. Layar koreksi status untuk Admin dibuat bersama laporan siswa (F-14, S08).


## D-47 — Kartu QR siswa: PDF di server, QR vektor, tata letak KTP, cetak per siswa (F-13)
- **PDF dibuat di server dengan ReportLab, QR dengan segno** (keduanya BSD, Python murni). QR digambar sebagai **kotak-kotak vektor**, bukan gambar. Hasilnya tetap tajam di printer mana pun, berkas kecil (±15 KB per lembar), dan teks PDF tidak memuat kode kartu. Koreksi galat **Q** (±25% rusak masih terbaca) karena kartu dipegang anak SD dan bisa lecek atau tergores; zona tenang 4 modul.
- **Tata letak:** A4 tegak, 2 × 4 kartu ukuran KTP (85,6 × 54 mm, ISO/IEC 7810 ID-1), jarak 8 mm dan 6 mm, di tengah halaman. Ukuran ini muat di dompet atau tali kartu dan di sampul laminasi yang umum dijual. QR ±33 mm: terbaca kamera HP di dalam bingkai S04 dan di render 100 dpi (setara foto kamera ±30 cm).
- **Tema dan logo:** tema mengikuti token warna mode terang AGENTS.md bagian 5:
  - header biru bahari;
  - garis dan badge kelas pink;
  - badan kartu putih;
  - QR selalu hitam di atas putih agar kontras terbaik untuk kamera.

  Logo diambil dari `SCHOOL_LOGO_PATH` di server, karena logo asli belum ada di repo (D-13). Tanpa logo, atau bila berkasnya rusak, dipakai lingkaran bertulisan "SD BM9" dan kartu tetap tercetak.
- **Cetak per siswa:** C200 Fitur 4 menyebut cetak "per rombongan dan per orangan", sedangkan C300 API-14 hanya "per kelas". API-14 ditambah query `student_id` (boleh berulang, maks. 200) untuk kartu pengganti setelah kode dibuat ulang (API-17). Siswa terpilih harus siswa aktif kelas itu.
- **Siswa nonaktif tidak dicetak**, karena kodenya akan ditolak saat dipindai (F-12). Kelas tanpa siswa aktif → 422 dengan pesan C200 "Gagal: Tidak ada data siswa pada kelas yang dipilih".
- **Nama panjang:** 11 pt maksimal 2 baris, dikecilkan sampai 8 pt maksimal 3 baris. Bila masih lebih, baris ketiga diakhiri "...". Nama maksimal 120 karakter (`students.full_name`). Huruf Helvetica bawaan PDF memuat huruf Latin termasuk aksen, tetapi tidak aksara non-Latin. Nama siswa di sekolah ini memakai huruf Latin.
- **Keamanan:** `Cache-Control: no-store`, PDF tidak disimpan di server, dan setiap cetak dicatat di log audit tanpa kode kartu.

## D-48 — Laporan rekap: hari efektif dari data, alpa guru, matriks siswa per sesi (F-14)
- **Hari efektif guru = tanggal yang punya minimal satu absen guru atau satu sesi kelas.** Sistem belum punya kalender libur sekolah (tidak ada di C300). Menghitung semua hari kerja akan membuat libur nasional dan hari tanpa kegiatan tercatat sebagai alpa. Bila kelak dibutuhkan, tabel kalender bisa ditambah tanpa mengubah API.
- **Guru tanpa absen pada hari efektif = alpa.** Guru hanya absen masuk (AGENTS.md 6.8) dan sistem tidak punya data izin/sakit guru. SB9-D-08 untuk guru menjadi Hadir/Terlambat/Alpa, sesuai C300 API-44 ("guru hadir/terlambat/alpa"). Hari dihitung mulai tanggal akun guru dibuat. Guru nonaktif tampil bila punya absen di rentang itu.
- **Rekap siswa per bulan per kelas, kolom = tanggal sesi** (sesuai format rekap bulanan sekolah: H/T/S/I/A per tanggal):
  - status diambil dari `student_attendances`;
  - sesi yang masih dibuka: siswa aktif yang belum dipindai = "belum" (`-`);
  - sesi tertutup tanpa catatan: siswa belum terdaftar di kelas itu, sehingga tidak dihitung. Penutupan sesi selalu mengisi status bawaan untuk seluruh daftar (F-12).
- **% kehadiran = (hadir + terlambat) / hari yang dihitung × 100**, satu desimal. Terlambat tetap dihitung hadir; jumlah terlambat ditampilkan terpisah.
- **Rentang guru maksimal 366 hari** (target C200: unduh data 1 tahun ≤ 4 detik). Matriks harian di PDF hanya untuk ≤ 31 hari efektif; Excel selalu memuat sheet "Harian".
- **Tanpa data:** JSON menjawab 200 dengan `has_data: false` dan pesan "Data presensi tidak ditemukan", sedangkan unduhan menjawab 404 `no_data` tanpa membuat berkas (C200 UC-05 4a–4b).
- **Guru (wali kelas) membuka rekap siswa kelas walinya** (C200 SB9-F-05 "Guru (Wali Kelas)", Tabel 3.7). C300 Tabel 3.5 hanya menulis Admin, Kepsek; D-27 sudah mencatat perbedaan ini.
- **Format berkas:** xlsx dengan openpyxl (MIT) dan PDF dengan ReportLab (sudah dipakai F-13). Tema mengikuti token terang (`app/services/brand.py`, dipakai bersama kartu QR).

## D-49 — Dashboard: satu aturan untuk kartu dan tren, "belum absen" selama jam absen buka (F-15)
- **API-44 diperluas dengan tren harian.** C300 menulis API-44 sebagai "ringkasan kehadiran harian (?date=)", sedangkan C200 Fitur 5 meminta "grafik persentase kehadiran harian/bulanan". Jawaban API-44 ditambah `trend.days` (% guru dan % siswa per hari sekolah, tanggal 1 s.d. tanggal yang dilihat), supaya S05 cukup memanggil satu endpoint. Rekap bulanan lengkap tetap di S08 (API-40/42).
- **Satu aturan per tanggal untuk kartu dan setiap titik tren**, mengikuti D-48: hari sekolah = tanggal yang punya absen guru atau sesi kelas; guru dihitung sejak akunnya dibuat; guru nonaktif dihitung hanya pada tanggal ia punya absen.
  - Ini berbeda sedikit dengan rekap rentang F-14: di sana guru nonaktif yang punya absen di **rentang** itu dihitung alpa pada hari lain dalam rentang. Untuk satu tanggal (`date_from` = `date_to`) hasil keduanya sama.
- **"Belum absen" bukan alpa selama jam absen hari ini masih buka** (`teacher_checkin_end` di `school_settings`). Setelah jam itu lewat, guru tanpa absen menjadi alpa. Kepala Sekolah bisa memantau sejak pagi tanpa melihat alpa palsu.
- **Siswa:** sesi terbuka → siswa aktif yang belum dipindai = "belum" (sama dengan F-14). Kelas yang **hari ini** belum membuka sesi → semua siswa aktifnya "belum" (sesuai mockup S05 "57 belum discan"); pada tanggal lewat, kelas tanpa sesi tidak dihitung.
- **Tidak dicatat di log audit**: hanya baca. Unduhan tetap dicatat di S08 (D-48).
- **SB9-NF-04 (50 permintaan bersamaan):** di F-15 hanya diukur waktu satu permintaan dashboard (±0,08 detik untuk data satu bulan sekolah). Uji beban 50 pengguna bersamaan dengan server dan jumlah worker produksi dilakukan di F-18/F-20.

## D-50 — Peringkat datang paling awal: aturan hitung, periode, dan batas yang dilihat Guru (F-16)
- **API-45/46 adalah ID baru** (C300 Tabel 3.5 berakhir di API-44). Kode spesifikasi sementara SB9-F-10 (D-03). C200/C300 perlu ditambah fitur ini.
- **Datang awal = jam:menit datang ≤ batas terlambat.** BUILD_PLAN menulis "sebelum batas terlambat". Yang dipakai sama dengan aturan status hadir (D-44: terlambat bila jam:menit > batas), supaya orang berstatus "hadir" selalu dihitung datang awal. Tepat 07.00 = awal.
- **Hari hadir** = tanggal yang punya jam datang:
  - guru: setiap absen masuk;
  - siswa: hanya pindai QR. Status manual (hadir/sakit/izin) dan otomatis (alpa) tidak punya jam, jadi tidak masuk hitungan maupun penyebut persen.
- **Seri:** setelah jumlah hari datang awal, dipakai rata-rata jam datang dalam detik (bukan menit yang dibulatkan). Bila masih sama persis, dipakai peringkat kompetisi (1, 2, 2, 4) dan nama hanya menentukan urutan tampil.
- **Yang diperingkat:** hanya orang aktif dengan minimal 1 hari datang awal. Orang yang belum pernah datang awal tidak diberi nomor; guru tersebut tetap melihat angkanya sendiri di `me` dengan `rank: null`.
- **Periode:**
  - minggu = Senin–Minggu yang memuat tanggal acuan;
  - semester ganjil = Juli–Desember, genap = Januari–Juni;
  - tanggal acuan = hari ini atau tanggal terakhir bulan yang dipilih; bulan setelah bulan berjalan ditolak;
  - akhir rentang tidak melewati hari ini.
- **Guru dan peringkat guru:** BUILD_PLAN memberi Guru "posisinya sendiri". API-45 mengirim `me` dan daftar kosong. Nama dan jam guru lain tidak dikirim, karena laporan guru (Tabel 3.7) hanya untuk Admin TU dan Kepala Sekolah. Guru juga tidak bisa mengunduh peringkat guru. Peringkat siswa untuk Guru hanya kelas walinya, sama dengan F-14.
- **Hitung di database**, bukan di Python:
  - GROUP BY dengan `COUNT`, `SUM(CASE…)`, `AVG(TIME_TO_SEC(…))` atas jam lokal = UTC + selisih zona sekolah;
  - zona Indonesia (WIB/WITA/WIT) tidak punya musim panas, jadi selisihnya tetap;
  - indeks baru di migrasi `0002`;
  - 100.000 data: ≤ 0,46 detik (target 2 detik).
- **Unduhan memuat semua yang diperingkat** (bukan hanya `limit`). Tercatat di log audit seperti laporan F-14. Melihat peringkat tidak dicatat.

## D-51 — Pengamanan: HTTPS ganda, produksi gagal-cepat, batas isian luar, error seragam (F-17)
- **HTTPS dijaga di dua lapis.** Nginx mengalihkan HTTP ke HTTPS dan hanya membuka TLS 1.3 (SB9-NF-08). Backend juga menolak HTTP biasa di produksi (403 `https_required`), supaya salah pasang Nginx tidak diam-diam membuka jalur tanpa enkripsi.
  - `/api/health` dikecualikan: pemantau di server sendiri boleh memanggil `http://127.0.0.1:8000/api/health`. Isinya hanya status dan versi.
  - Scheme hanya dipercaya dari `X-Forwarded-Proto` yang dibaca uvicorn dari proxy di `--forwarded-allow-ips`. Header itu dari klien lain diabaikan (ada tesnya).
- **Produksi gagal-cepat:** server tidak mau mulai bila `REQUIRE_HTTPS=false`, `ALLOWED_HOSTS` kosong/`*`, atau `CORS_ORIGINS` tanpa `https://`. Lebih baik gagal saat dipasang daripada berjalan tidak aman. Pengembangan tetap bebas (`*`, `http://localhost`).
- **Dokumentasi OpenAPI mati di produksi.** Daftar endpoint tidak dibutuhkan pengguna sekolah dan memudahkan pemindaian. `docs/backend/api.md` tetap jadi acuan. Saat pengembangan `/api/docs` tidak diberi CSP API karena Swagger memuat skrip dari CDN.
- **Batas isian di atas batas kolom.** Batas luar (teks 1.000, token 200, foto 8 MB × 10, embedding 2.048, query 40) dipasang di semua model permintaan, meski kolom C300 lebih pendek.
  - Batas kolom yang tepat tetap dicek per endpoint dengan pesan khusus yang sudah ada (mis. "NIS maksimal 30 karakter").
  - Batas luar hanya menjamin teks raksasa ditolak 422 sebelum sampai ke database.
  - Tes membaca skema OpenAPI, sehingga endpoint baru tanpa batas langsung ketahuan.
- **422 seragam.** Ini mengganti pengecualian F-03 ("422 bawaan FastAPI berupa daftar"). Alasannya:
  - daftar bawaan memuat ulang isian pengguna (bisa berisi data pribadi atau teks raksasa) dan berbahasa Inggris;
  - kini bentuknya `{"detail": {"code": "invalid_field", "message", "field"}}` dan yang dilaporkan hanya kesalahan pertama.
  - Frontend lama tetap jalan: `message` kini langsung ditampilkan.
- **500 tanpa jejak program**, rincian hanya di log server. Header keamanan tetap terpasang pada jawaban 500.
- **Contoh Nginx disimpan di `backend/deploy/nginx/`** (bukan folder baru di akar) agar tetap mengikuti pembagian repo di AGENTS.md bagian 1. Tes backend memeriksa isinya. Nilai CSP frontend di dalamnya disamakan dengan `frontend/src/security/headers.ts` oleh tes frontend.
- Header API: CSP `default-src 'none'` karena API tidak pernah menyajikan halaman; `Cache-Control: no-store` bawaan karena hampir semua jawaban berisi data pribadi. Endpoint yang memasang `Cache-Control` sendiri tidak ditimpa.
- **CSP frontend dari satu sumber** (`frontend/src/security/headers.ts`), dipasang di tiga tempat: `<meta>` di `index.html` hasil build, header `vite preview`, dan header Nginx produksi (disalin, dicek tes).
  - `<meta>` tetap dipasang walau Nginx mengirim header, supaya halaman dari cache service worker (tanpa internet) tetap terlindungi.
  - `frame-ancestors` hanya di header (browser mengabaikannya di `<meta>`).
  - Tanpa `'unsafe-inline'` dan `'unsafe-eval'`. Yang diizinkan hanya `'wasm-unsafe-eval'` untuk onnxruntime-web (F-11), `blob:` untuk pratinjau PDF kartu (S07) dan gambar kamera, serta `data:` untuk gambar QR.
  - `Permissions-Policy` memberi kamera dan lokasi hanya untuk domain sendiri, karena S03 dan pindai kartu membutuhkannya.
  - Server pengembangan (`npm run dev`) tanpa CSP karena HMR memakai skrip sebaris. Penjaganya: semua tes e2e (build + preview) gagal bila ada pelanggaran CSP.


## D-52 — Uji kinerja: skenario "pagi sibuk", cara menilai SB9-NF-04, thread ONNX, dan perbaikan deadlock nonce (F-18)
- **Data:** satu tahun ajaran rekaan:
  - 200 hari sekolah × (25 kelas × 25 siswa + 60 guru) = **137.000 data presensi** (SB9-NF-11 ≥ 100.000);
  - jumlah kelas mendekati batas atas SD (4–5 rombel per tingkat); guru 60 (2× ukuran sekolah) supaya ada akun untuk 45 guru serentak.
- **Database uji beban = `sb9_test`**, bukan database baru. User `sb9` hanya punya hak di `sb9` dan `sb9_test`, dan `sb9_test` memang dikosongkan setiap `pytest`. `perf.seed` menolak database yang tidak berakhiran `_test`/`_perf`.
- **Skenario "pagi sibuk" (Locust, 50 pengguna dalam 10 detik, 4 menit):**
  - **45 guru:** login → beranda → nonce → jeda kamera 2–4 s → absen masuk dengan foto sungguhan (verifikasi ONNX di server) → riwayat. Wali kelas lalu memindai 25 kartu satu per satu (jeda 1–3 s) dan menutup sesi; setelah itu "guru berikutnya datang" dengan akun baru.
  - **5 pimpinan:** dashboard, rekap, peringkat, log audit, unduh Excel.
  - Ini jauh lebih padat daripada pagi sesungguhnya (±30 guru dalam satu jam).
- **Pembanding beban ringan:** skenario yang sama dengan 1 guru + 1 pimpinan selama 6 menit (19 absen masuk, 75 pindaian).
- **Cara menilai SB9-NF-04.** C200 menulis "50 **permintaan presensi** bersamaan tanpa penurunan waktu respons melebihi 20%". Karena itu:
  - **rasio ≤ 1,20** dinilai pada permintaan presensi: API-27 nonce, API-29 absen masuk, API-33 buka sesi, API-36 pindai kartu;
  - kenaikan ≤ 20 ms juga dianggap lulus, karena di bawah resolusi ukur (jitter jaringan 4G/Wi-Fi sendiri puluhan ms; mis. 15 → 23 ms = 1,5× tetapi tak terasa);
  - **semua permintaan** wajib gagal ≤ 1% dan p95 ≤ batas mutlak C200: login ≤ 2 s (SB9-F-08), absen masuk ≤ 2 s (SB9-NF-01, 95%), pindai ≤ 1 s (SB9-NF-03), lihat ≤ 2 s dan unduh ≤ 4 s (SB9-F-05);
  - rasio permintaan lain tetap dicatat sebagai informasi.
- **SB9-NF-11 "tanpa penurunan performa query":** dinilai pada kueri berlingkup bulan berjalan. Isi bulan itu sama pada data 20 hari dan 200 hari, jadi waktunya tidak boleh naik > 20% (atau > 20 ms) hanya karena tabel membesar. Kueri semester memang membaca lebih banyak data dan dinilai terhadap batas mutlak.
- **Thread ONNX Runtime: 2 per inferensi, tanpa spinning** (`SB9_ML_THREADS`).
  - Bawaan ONNX (thread = jumlah inti) membuat absen masuk melambat 79% dan permintaan ringan lain hingga 12× saat 50 pengguna.
  - Dengan 2 thread: 1 foto 230 → 90 ms; 8 bersamaan 550 → 155 ms.
- **Tetap 1 worker uvicorn** (D-29). Setelah dua perbaikan di butir ini dan berikutnya, 1 worker sudah memenuhi target, jadi pembatas login di memori tidak perlu dipindah.
- **Perbaikan deadlock nonce (API-27).**
  - Gejala: 4 galat 500 (MariaDB 1213) saat 45 guru meminta nonce bersamaan.
  - Penyebab: `DELETE … WHERE teacher_id = ? AND date < ?` yang tidak menemukan baris tetap memasang *gap lock* (REPEATABLE READ), lalu INSERT nonce guru lain terkunci silang.
  - Perbaikan: id nonce lama dicari dengan baca biasa, lalu dihapus per id (kunci baris saja). Tidak memakai READ COMMITTED untuk seluruh aplikasi, karena perubahan sekecil ini cukup dan tidak menggeser perilaku kueri lain.
  - Tes `tests/test_concurrency.py`: 30 guru × 3 putaran. Sebelum perbaikan 15/90 gagal, sesudahnya 0.
- **Yang tidak bisa diukur di komputer pengembang** dan ditandai untuk uji lapangan (F-20/F-21):
  - kamera HP asli 10–30 cm (SB9-NF-03);
  - GPS di jaringan 4G sesungguhnya (SB9-NF-01).
  - Untuk SB9-NF-01, waktu kirim foto ±275 KB pada 10 Mbps (±0,22 s) + RTT dihitung dan ditambahkan ke p95 server.

## D-53 — Uji peramban dan aksesibilitas: cara menguji, batas versi lama, dan CSP `frame-ancestors 'self'` (F-19)

- **Lima proyek Playwright** mewakili SB9-NF-15: `chromium` (Chrome/Edge), `firefox`, `webkit` (mesin Safari), `android` (emulasi Pixel 5, Chromium) dan `iphone` (emulasi iPhone 12, WebKit).
  - Proyek HP menjalankan uji aksesibilitas, kamera, tema, keamanan dan *smoke*.
  - Spesifikasi yang butuh video kamera tiruan dari berkas `.y4m` (absen masuk, rekam wajah, absen tanpa internet, pindai kartu) hanya bisa di Chromium. Logikanya tidak bergantung pada peramban; kamera di Firefox/WebKit dicek `e2e/camera.spec.ts`.
  - `login.spec.ts` tidak dijalankan di proyek HP karena memeriksa menu samping komputer; S01 di HP dicek `accessibility.spec.ts`.
- **WCAG 2.1 AA diukur dengan axe-core** (`@axe-core/playwright`, tag `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) pada 20 tampilan, mode terang dan gelap, di kelima proyek. Ukuran yang tidak dicek axe diukur langsung di halaman:
  - huruf ≥ 16 px;
  - target sentuh ≥ 48×48 px dengan jarak ≥ 8 px (SDBM-UI-01). Tautan di dalam kalimat dikecualikan sesuai WCAG 2.5.5 "inline";
  - tanpa gulir samping di 360/768/1366 px (SDBM-UI-05);
  - tabel ≤ 25 baris.
- **Mesin terbaru saja.** Playwright hanya membawa versi terbaru tiap mesin, jadi Chrome 100, Firefox 100, Safari 15 dan iOS 14 tidak bisa dijalankan di sini. Kesesuaiannya dijaga dengan tiga cara:
  1. target build Safari 14 / iOS 14 (D-12);
  2. tes statis `src/test/legacy-browsers.test.ts` yang melarang API yang belum ada di Safari 14/15.0;
  3. protokol uji di HP sungguhan (laporan F-19), dijalankan bersama uji lapangan F-20/F-21.
- **Batas versi yang ternyata ada:**
  - **`crypto.randomUUID`** baru ada di Safari 15.4. S04 memanggilnya tanpa cadangan, jadi pindai kartu akan gagal di iOS 14–15.3. Kini memakai `eventId()` dengan cadangan `getRandomValues`.
  - **Absen tanpa internet butuh WebAssembly SIMD** (onnxruntime-web 1.20 hanya membawa versi SIMD): Chrome 91+, Firefox 89+, **Safari/iOS 16.4+**.
    - HP yang belum mendukung (mis. iPhone 6s/7 yang mentok di iOS 15) tidak mengunduh paket offline dan melihat pesan kuning. Absen online (wajah dicek di server) tetap jalan.
    - Ini penyimpangan dari SB9-NF-15 **hanya untuk fitur offline**. Paket `onnxruntime-web` 1.20 hanya membawa `ort-wasm-simd-threaded*.wasm` (tidak ada versi tanpa SIMD). Alternatifnya, membangun sendiri onnxruntime-web tanpa SIMD, tidak dipilih: perlu rantai build Emscripten sendiri dan tidak terukur kecepatannya di HP lama. Bisa ditinjau ulang bila uji lapangan menemukan guru dengan HP iOS < 16.4.
  - **`aspect-ratio`** (Safari 15) dipakai panduan oval dan kotak di kotak bidik kamera. Untuk Safari/iOS 14 ada cadangan `@supports not (aspect-ratio: 1 / 1)` dengan ukuran `vh`/`vw`.
  - **`gap` pada flexbox dan `inset`** baru ada di Safari 14.1. iOS 14.0–14.4 akan menampilkan jarak antar tombol 0 px. Tidak diberi cadangan karena setiap iPhone ber-iOS 14 bisa diperbarui ke 14.8 (bahkan iOS 15/16). Protokol uji HP meminta iOS ≥ 14.5.
- **CSP halaman `frame-ancestors 'self'` (bukan `'none'`), `X-Frame-Options: SAMEORIGIN` (bukan `DENY`).**
  - Safari menerapkan `frame-ancestors` halaman juga ke iframe `blob:` buatan halaman itu sendiri. Akibatnya pratinjau PDF kartu QR (S07) diblokir: tertangkap `qr-cards.spec.ts` di WebKit.
  - Dengan `'self'`, situs lain tetap tidak bisa membingkai aplikasi (perlindungan *clickjacking* SB9-NF-08 tetap).
  - Header API backend tetap `frame-ancestors 'none'` / `DENY`, karena JSON tidak pernah dibingkai.
  - Contoh Nginx diperbarui sama persis (dicek `headers.test.ts`).
- **Grafik Recharts disembunyikan dari pembaca layar** (angka yang sama ada di teks/tabel). `accessibilityLayer` dimatikan agar tidak ada elemen yang bisa difokus di dalam `aria-hidden` (WCAG 4.1.2).
- **Wadah tabel yang bisa digeser ke samping** di HP diberi `role="region"`, nama dari judul tabel, dan `tabIndex=0` agar bisa digeser dengan papan ketik (WCAG 2.1.1).

## D-54 — Deploy: systemd tanpa Docker, cadangan gpg + kit pemulihan, dua user database, gladi Linux ditunda (F-20)

- **systemd langsung, bukan Docker Compose** (BUILD_PLAN bagian A menyebut Docker Compose).
  - Satu aplikasi di satu VPS ±2 GB RAM. Docker menambah daemon, image ±1 GB (Python + onnxruntime), dan lapisan jaringan, tanpa manfaat isolasi yang dibutuhkan di sini.
  - Model ONNX dipakai bersama oleh backend dan Nginx (`/models/` untuk absen offline, F-11), cukup satu folder `/opt/sb9/models`.
  - Kemudahan pindah server (SB9-NF-16) dicapai dengan `install.sh` yang aman diulang + kit pemulihan, sama mudahnya dengan `docker compose up`, dan Ubuntu 22.04 sudah ditetapkan C200.
  - systemd juga memberi restart otomatis, timer cadangan, dan hardening (`ProtectSystem`, `NoNewPrivileges`) tanpa alat tambahan.
  - **Python 3.11 dari PPA deadsnakes**, karena Ubuntu 22.04 membawa 3.10 sedangkan proyek memakai 3.11 (`requires-python >=3.11,<3.12`, F-00).
  - BUILD_PLAN bagian A diperbarui.
- **Cadangan `mysqldump | gzip | gpg --symmetric AES256`**, harian 01.30 WIB, simpan 14 hari, salinan rclone di luar server.
  - Memenuhi RPO ≤ 24 jam (SB9-NF-10).
  - Database berisi data pribadi siswa/guru, jadi cadangan dienkripsi agar aman disimpan di Drive/penyimpanan pihak ketiga.
  - gpg dipilih karena terpasang bawaan Ubuntu, formatnya terbuka, dan memeriksa keutuhan (MDC).
  - Dump dialirkan langsung sehingga tidak ada berkas `.sql` polos di disk.
- **Kit pemulihan terpisah dari cadangan.** `FACE_EMBEDDING_KEY`, `JWT_SECRET`, dan `backup.pass` tidak pernah masuk cadangan database.
  - Kit (`backup.sh --kit`) disimpan offline oleh sekolah di dua tempat.
  - Tanpa kit, cadangan tidak berguna. Sebaliknya, cadangan yang bocor tidak membuka data.
- **Dua user database:** `sb9_app` (hak per tabel, `audit_logs` hanya `SELECT, INSERT`) dan `sb9_migrate` (penuh, hanya untuk alembic).
  - Menutup catatan F-04 (D-32): log audit kini juga tidak bisa diubah di tingkat database oleh aplikasi.
  - Hak dibuat dari model (`app/db/grants.py`), jadi tabel baru ikut otomatis.
- **Nginx 1.18:** `listen 443 ssl http2;`, bukan `http2 on;` (baru ada di 1.25.1). Contoh F-17 tidak lulus `nginx -t` di Ubuntu 22.04.
- **Gladi Linux ditunda (keputusan pengguna 2026-12-11: "Tanpa gladi Linux dulu").**
  - Hosting belum diputuskan (D-09), dan WSL di laptop pengembang tidak bisa dipakai (Virtual Machine Platform mati, WSL1 belum aktif).
  - Yang sudah diukur: cadangan → pulih 137.000 data di MariaDB lokal Windows, **16 detik**, jumlah data sama.
  - Yang belum: `install.sh` di Ubuntu, sertifikat, pindah server ≤ 4 jam, uptime. Protokol gladinya ada di laporan F-20.
  - SB9-NF-08/09/10/16 tetap **Sebagian** sampai gladi itu dijalankan.

## D-55 — Tampilan baru: font Plus Jakarta Sans, warna pendukung bahari, motif gelombang

- Tanggal: 2026-12-12. Pilihan pengguna: aturan Anti-Slop diterapkan selama perombakan, font Plus Jakarta Sans, nuansa "seimbang, bernuansa bahari", warna pendukung pasir hangat.
- **Font:** Plus Jakarta Sans (OFL-1.1, paket `@fontsource-variable/plus-jakarta-sans`). Dipilih karena dirancang di Indonesia dan angkanya jelas untuk jam/tanggal absen. Berkas font disimpan di aplikasi (CSP `font-src 'self'`), tidak pernah disisipkan sebagai `data:` (`assetsInlineLimit`), dan huruf Latin ikut di-cache PWA.
- **Warna:** biru `primary` dan pink `accent` tidak berubah. Token baru: `brand`/`on-brand` (pita header; di mode gelap biru laut dalam agar tidak silau), `sand` (catatan keterangan, supaya tidak tertukar dengan warna status), `line` (garis tipis). Semua pasangan teks–latar baru masuk `CONTRAST_PAIRS` (≥ 4,5:1).
- **Motif:** gelombang dari logo (ombak di bawah lumba-lumba) di tepi header, tepi panel sekolah di halaman Masuk, dan tanda kecil pink di bawah judul halaman (`.page-title`). Pink juga menandai menu yang sedang dibuka.
- **Komposisi:** ringkasan Dashboard menjadi satu pita angka (bukan empat kartu berikon seragam); panel "Absen masuk hari ini" di Beranda guru menjadi satu-satunya panel berbingkai biru tebal; garis panel dari 2 px menjadi 1 px.
- **Dial Anti-Slop:** ENERGY 2 / RHYTHM 2 / MOTION 1 (hanya transisi hover/tekan, mati bila `prefers-reduced-motion`).
- **Ombak di halaman Masuk (permintaan pengguna 2026-12-12):** tiga lapis ombak tidak beraturan (titik dari bilangan acak berbenih, jadi bentuknya sama setiap muat) yang mengalir pelan dan maju-mundur. Hanya halaman ini yang bergerak (MOTION 2 di halaman Masuk). Ombak diam bila perangkat meminta gerak dikurangi. **Penyimpangan disengaja:** tombol "Hentikan gerak ombak" (WCAG 2.2.2, gerak > 5 detik) sempat dibuat lalu dihapus atas permintaan pengguna (2026-12-12: "hilangkan tombol pause ... karna mengganggu banget"). Ombak hanya hiasan di tepi panel, tidak di atas isian. Kalimat deskripsi di panel sekolah dihapus.
- Teks berisi tanda pisah panjang (—) di layar diganti (judul tab, nama PWA, judul layar pindai, petunjuk rekam wajah).


## D-56 — Kepala Sekolah memakai akun guru, kenaikan kelas, dan penutupan sesi otomatis (F-22, F-23)

- Tanggal: 2026-12-11 (fitur), 2026-12-13 (keputusan "kepsek dianggap guru" dan dokumentasi).
- **Kepala Sekolah adalah akun guru dengan peran `kepsek`.** Akun dibuat Admin TU lewat API-05 (peran `guru` atau `kepsek`, bawaan `guru`), punya NIP dan `teacher_profiles`, sehingga boleh API-23, 25, 26, 27, 28, 29, 30, 31 (profil, rekam/hapus wajah sendiri, status, riwayat, absen online/offline). Profil itu juga dipakai API-01/02 (`nip`, `face_enrolled`) — sebelumnya `_profile_of` membatasi peran dan membuat halaman Rekam Wajah kepsek selalu "belum direkam" (diperbaiki 2026-12-13).
  - Alasan: Kepala Sekolah ikut absen pagi dan perlu rekam wajah; memisahkan tabel profil untuk kepsek hanya menggandakan data yang sudah ada (C200 SB9-F-01/02/07 tidak membatasi peran).
  - **Batas:** API-24 (daftar kelas untuk pindai kartu) dan API-32..38 (sesi kelas) tetap Guru. Pindai kartu adalah tugas kelas; Tabel 3.7 tidak memberi Kepala Sekolah wewenang memindai/menutup sesi, dan `opened_by_teacher_id`/`scanned_by_teacher_id` tetap terisi guru kelas. Kepala Sekolah memantau lewat laporan/dashboard (F-14/F-15).
- **API-47 kenaikan kelas / kelulusan siswa** (tidak ada di C300). Ditambahkan karena setiap tahun ajaran siswa harus pindah kelas atau lulus; tanpa endpoint ini Admin TU mengubah satu per satu lewat API-17. Aturan:
  - Admin TU saja; siswa terpilih harus anggota aktif kelas asal (maks. 500 sekali proses);
  - `target_classroom_id` kosong = lulus (nonaktif, tanpa kelas);
  - kelas tujuan yang masih berisi siswa aktif menolak 409 sampai `confirm_nonempty: true`, agar dua angkatan tidak tercampur bila urutan pengolahan salah (naikkan dari kelas tertinggi dulu);
  - satu baris log audit `students_promoted` per proses; riwayat absensi lama tidak diubah.
- **Penutupan otomatis sesi absensi siswa** (tidak ada di C300). Penjadwal berjalan di proses API (satu worker, D-29) dan memakai jalur yang sama dengan API-38:
  - aktif secara bawaan, jam `17:00` waktu sekolah; dapat diubah/dimatikan Admin TU di API-21 (migrasi `0003`);
  - sesi hari ini ditutup setelah jam itu; sesi tanggal sebelumnya yang masih terbuka langsung ditutup (mis. server mati saat jam tutup);
  - pelaku log `actor_user_id = null`, detail `auto_closed: true` dan `reason`, sehingga penutupan mesin bisa dibedakan dari manual;
  - **konsekuensi:** beberapa worker akan menjalankan penjadwal ganda; deployment tetap `--workers 1`. Bila kelak perlu multi-worker, penjadwal harus dipindah ke proses terpisah atau dilindungi kunci database.
- **Dokumentasi terlambat.** Kedua fitur di-commit 2026-12-11 tanpa `docs/`; API-47, kolom `session_auto_close_*`, peran kepsek, laporan F-22/F-23, dan D-56 ini dilengkapi 2026-12-13. Ke depan, dokumentasi ikut commit yang sama (AGENTS.md 2/4).

## D-57 — Batas login per alamat IP dan `login_blocked` yang tidak menulis tiap permintaan (F-03)

- Tanggal: 2026-12-14.
- **Masalah.** D-29 hanya mengunci per **(IP, username)**. Karena kuncinya menyertakan username, siapa pun bisa mengganti-ganti username dan tetap mendapat kunci baru, sehingga API-01 (tanpa login) bisa dipakai menyuruh server menulis baris `audit_logs` tanpa batas. Selain itu, selama sebuah kunci masih berlaku, **setiap** permintaan menulis satu baris `login_blocked` lalu `commit()`; jalur itu tidak memverifikasi kata sandi, jadi permintaannya murah. Keduanya membuat tabel audit bisa digemukkan (dan setiap dump cadangan ikut membesar), padahal `audit_logs` tidak boleh dihapus lewat aplikasi (D-32) dan belum ada kebijakan retensi.
- **Keputusan 1 — kunci kedua per IP saja.** Ditambahkan `LoginAttemptLimiter` kedua dengan kunci `ip|<alamat>`: 100 gagal dalam 5 menit untuk semua username → IP dikunci 5 menit (`LOGIN_IP_MAX_ATTEMPTS`, `LOGIN_IP_LOCKOUT_MINUTES`). Batasnya sengaja 20× lebih longgar daripada batas per akun, karena satu sekolah memakai satu IP publik yang sama; guru yang salah sandi beberapa kali lalu berhasil akan mengosongkan kunci IP itu (`reset` saat login berhasil). Tidak dijadikan pengganti kunci per akun: kunci per (IP, username) tetap yang menahan tebak kata sandi per akun, dan tetap mencegah orang luar mengunci akun guru dari jaringan lain (alasan D-29 dipertahankan).
- **Keputusan 2 — `login_blocked` ditulis berjenjang, bukan tiap permintaan.** Baris audit hanya ditulis pada penolakan ke-1, 10, 100, 1.000, … (`_BLOCK_LOG_STEPS` di `app/api/auth.py`), dengan `attempts` berisi urutan penolakan dan `scope` berisi `account` atau `ip`. Jadi besarnya banjir tetap terlihat di halaman Log Audit, tetapi tabelnya tidak bisa digemukkan. Penolakan tetap dicatat di memori pembatas, hanya penulisan baris auditnya yang berjenjang.
- **Konsekuensi.** Bila lebih dari ±100 salah sandi per 5 menit terjadi di satu jaringan (mis. awal tahun ajaran saat banyak guru lupa sandi), seluruh sekolah tertahan maksimal 5 menit; angka batasnya dapat dinaikkan lewat `.env`. Karena masih di memori proses, batasan D-29 (satu worker, hitungan hilang saat restart) berlaku untuk kedua pembatas.
- **Sisa risiko (tidak dikerjakan).** `login_failed` tetap ditulis untuk setiap kegagalan yang belum terkunci — maksimal 100 baris per 5 menit per IP, jadi lajunya terbatas, tetapi totalnya masih tumbuh terus. Retensi/arsip `audit_logs` tetap pekerjaan operasional yang belum ada (lihat `docs/backend/security.md` bagian log audit).

## D-58 — NIP ditampilkan sebagai NBM, dan peran baru Karyawan (F-03, F-05)

- Tanggal: 2026-12-14 (permintaan pengguna: "untuk menu NIP ganti dengan NBM, dan tambah lagi aktor karyawan sesuai dengan fitur guru kecuali tidak bisa scan barcode murid").
- **NIP → NBM (Nomor Baku Muhammadiyah), hanya di tampilan.** Semua teks yang dilihat pengguna memakai "NBM":
  - label S01 "Username atau NBM", kolom dan formulir Data Master, Akun Saya, kolom rekap guru dan peringkat (layar, Excel, PDF), label rincian Log Audit;
  - pesan galat server ("Gagal: NBM sudah terdaftar", "Gagal: Username/NBM atau kata sandi salah", dan lainnya).
  - **Penyimpangan disengaja:** nama kolom `teacher_profiles.nip` dan kunci JSON `nip` di API tetap, karena AGENTS.md 6.1 mewajibkan nama tabel/kolom/endpoint sama dengan C300. Aturan isi (unik, boleh huruf/angka/titik/minus, maks. 40) tidak berubah.
- **Peran `karyawan` (tenaga kependidikan).** Akun dibuat Admin TU lewat API-05/06 (peran `guru`, `kepsek`, atau `karyawan`), punya profil NBM di `teacher_profiles` seperti guru. Migrasi `0004_peran_karyawan.py` mengganti CHECK `ck_users_role`.
  - **Sama dengan guru:** absen masuk GPS + wajah, absen tanpa internet, rekam/hapus wajah sendiri, riwayat sendiri, profil beranda (API-23, 25–31). Karyawan ikut peringkat datang paling awal guru dan hanya melihat posisinya sendiri (API-45), seperti guru (D-50).
  - **Berbeda dari guru:**
    - tidak memindai kartu siswa dan tidak membuka sesi kelas (API-24, 32–38 → 403);
    - tidak membuka rekap kelas wali (API-39, 42, 43 → 403);
    - tidak bisa menjadi wali kelas: API-11/12 menolak dengan pesan "Gagal: Wali kelas harus guru, bukan karyawan", dan API-06 menolak mengubah guru yang masih wali kelas menjadi karyawan (409 `teacher_is_homeroom`).
  - Alasan menolak wali kelas: wali kelas memantau rekap siswa kelasnya, sedangkan karyawan tidak punya akses rekap kelas dan tidak memindai kartu. Mengizinkannya akan membuat kelas tanpa pemantau yang punya akses.
  - Pembatasan "data milik sendiri" di laporan dan peringkat ditulis sekali sebagai `OWN_DATA_ROLES = {guru, karyawan}` di `app/core/permissions.py`, agar peran baru tidak jatuh ke cabang "seluruh sekolah" milik Admin TU/Kepala Sekolah.
  - Frontend: menu karyawan Beranda, Absen Masuk, Riwayat Saya, Rekam Wajah, Akun Saya. Beranda tanpa bagian "Kelas wali" dan tanpa tombol "Pindai Kartu Siswa". Tab Data Master menjadi "Guru & Karyawan"; karyawan tidak muncul di pilihan wali kelas.
- **Konsekuensi.** Awalnya dashboard (API-44), rekap, dan peringkat guru menghitung semua pemilik profil NBM, jadi karyawan ikut dihitung sebagai "guru". Rekap dipisah di D-59; dashboard dan peringkat dipisah di D-60.

## D-59 — Rekap karyawan dipisah dari rekap guru (F-14)

- Tanggal: 2026-12-14 (permintaan pengguna: "pisahkan saja untuk rekap karyawan").
- **Keputusan.** API-40/41 mendapat parameter `group`:
  - `guru` (bawaan) = akun peran `guru` dan `kepsek`. Kepala Sekolah tetap di rekap guru karena ia pendidik (D-56).
  - `karyawan` = akun peran `karyawan` saja.
  - Tanpa `group` hasilnya rekap guru, jadi pemanggil lama tidak berubah.
- `teacher_id` harus anggota `group` yang diminta; bila bukan → 404 `teacher_not_found`. Dengan begitu detail harian karyawan tidak bisa dibuka lewat rekap guru.
- Berkas unduhan: `rekap-karyawan-<dari>_<sampai>.xlsx/pdf`, sheet "Rekap Karyawan", judul "REKAP KEHADIRAN KARYAWAN". Log audit `report_downloaded` mencatat `group`.
- Frontend S08: tab baru **Karyawan** setelah tab Guru, memakai `TeacherReportPanel` yang sama dengan `group="karyawan"`.
- **Hari efektif tetap satu definisi** (D-48: tanggal yang punya absen guru/karyawan atau sesi kelas). Karyawan yang tidak absen pada hari efektif dihitung Alpa, sama seperti guru.
- **Tidak diubah saat itu:** dashboard (API-44) dan peringkat datang paling awal masih menggabungkan guru dan karyawan. Keduanya dipisah kemudian di D-60.

## D-60 — Dashboard dan peringkat karyawan dipisah dari guru (F-15, F-16)

- Tanggal: 2026-12-14 (permintaan pengguna: "pisahkan juga dashboard dan peringkat karyawan").
- **Kelompok sama dengan D-59:** guru = peran `guru` dan `kepsek`; karyawan = peran `karyawan`. Kelompok ini ditulis sekali di `REPORT_GROUPS` (`app/services/reports.py`) dan dipakai rekap, dashboard, dan peringkat.
- **Dashboard (API-44).** Tambahan yang tidak mengubah kunci lama:
  - `teachers` sekarang hanya guru dan Kepala Sekolah.
  - Blok baru `employees` dengan bentuk dan aturan yang sama: dihitung, belum absen/alpa, hari sekolah (D-48, D-49).
  - `trend.days[].employees_percent` baru, dengan aturan yang sama dengan kartunya.
  - Hari sekolah tetap satu definisi untuk seluruh sekolah, jadi absen karyawan juga menjadikan tanggal itu hari sekolah.
- **Peringkat (API-45/46).**
  - `type` sekarang `teacher` (guru dan Kepala Sekolah), `employee` (karyawan), atau `student`.
  - Nama nilai `employee` mengikuti gaya bahasa Inggris nilai yang sudah ada (`teacher`, `student`).
  - Guru hanya boleh membuka `type=teacher`, karyawan hanya `type=employee`. Bila meminta kelompok lain → 403 `other_group` ("Gagal: Anda hanya bisa melihat posisi Anda di peringkat guru/karyawan"). Alasannya: posisi `me` hanya bermakna di kelompoknya sendiri; tanpa aturan ini karyawan yang membuka peringkat guru akan melihat dirinya "belum pernah hadir".
  - Guru dan karyawan tetap tidak boleh mengunduh peringkat guru maupun karyawan (403, D-50).
  - Berkas unduhan: `paling-awal-karyawan-<dari>_<sampai>.xlsx/pdf`, judul "PERINGKAT DATANG PALING AWAL — KARYAWAN".
- **Frontend.**
  - S05: panel **Karyawan** (hadir/terlambat/% dan daftar yang belum absen/alpa), kolom Karyawan di tabel tren, garis Karyawan di grafik tren, dan kartu "5 Karyawan Paling Awal".
  - Garis karyawan memakai token `text-muted` dengan pola titik-titik, agar tidak hanya dibedakan warna. Garis itu tidak ditampilkan bila bulan itu tidak ada karyawan yang dihitung.
  - S08 tab Paling Awal: pilihan jenis "Karyawan".
  - S02 karyawan: posisinya di peringkat karyawan ("Peringkat 1 dari 1 karyawan").
- **Penyimpangan dari C300:** kunci `employees`/`employees_percent` dan nilai `type=employee` tidak ada di C300 (C300 belum mengenal karyawan, D-58). Penambahan ini tidak mengubah kunci yang sudah ada.

## D-61 — File model ONNX ikut di-commit (F-08)

- Tanggal: 2026-12-14 (permintaan pengguna: "commit kan langsung" atas ketiga file model).
- **Yang berubah:** `.gitignore` tidak lagi mengabaikan `ml/models/*.onnx`. Ketiga model masuk repo: `face_detection_yunet_2023mar.onnx` 232.589 byte, `face_recognition_sface_2021dec.onnx` 38.696.353 byte, `MiniFASNetV2.onnx` 1.743.581 byte (total ±40,7 MB).
- **Alasan:** komputer baru, CI, dan reviewer bisa menjalankan tes ML tanpa mengunduh dari server pihak ketiga; hash tetap diperiksa `sb9_ml.assets.verify_file` saat model dimuat, jadi file rusak atau tertukar tetap ditolak.
- **Tetap berlaku:** sumber, versi, lisensi, ukuran, dan SHA-256 dicatat di `docs/ml/models.md` (D-40); `python -m sb9_ml.download --verify` untuk memeriksa dan `python -m sb9_ml.download` untuk mengunduh ulang bila file hilang. Foto uji `ml/tests/data/` tetap tidak di-commit (D-41).
- **Penyimpangan dari F-00:** rencana awal "file `*.onnx` tidak di-commit jika besar" dibatalkan untuk tiga model ini. Bila kelak model bertambah besar (mis. model embedding baru), pilihan berikutnya Git LFS atau kewajiban unduh.
- **Deployment (D-54) tidak berubah:** `install.sh` tetap menyalin dari kit (`--models-from`) atau mengunduh ke `/opt/sb9/models` lewat `sb9_ml.download`; isi repo hanya menambah sumber salinan lokal.
