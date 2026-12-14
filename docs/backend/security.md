# Keamanan Backend

Ringkasan cara backend melindungi akun, data, dan hak akses. Acuan: C300 3.6 (Tabel 3.6 dan 3.7), C200 SB9-NF-05..08, SB9-C-01, UU PDP No. 27/2022. Diperbarui setiap fitur yang menyentuh keamanan.

## 1. Kata sandi (F-02, F-03)

- Disimpan hanya sebagai hash **argon2id** (`argon2-cffi`, parameter bawaan RFC 9106 profil memori rendah) di `users.password_hash`. Teks asli tidak pernah disimpan atau dicatat (`app/core/security.py`).
- Hash dengan parameter lama otomatis diperbarui saat login berhasil (`needs_rehash`).
- Syarat kata sandi baru (API-03): 8–128 karakter dan berbeda dari kata sandi lama. Akun Admin TU pertama (seed) minimal 12 karakter.
- Username yang tidak ada tetap menjalankan verifikasi argon2 tiruan, agar waktu respons tidak membedakan "akun tidak ada" dan "sandi salah".

## 2. Autentikasi: token JWT (F-03)

| Hal | Nilai |
|---|---|
| Pustaka | PyJWT |
| Algoritma | HS256 saja (`alg: none` dan algoritma lain ditolak) |
| Rahasia | `JWT_SECRET` di `.env`; di produksi wajib ≥ 32 karakter dan bukan nilai bawaan (aplikasi menolak jalan) |
| Isi token | `sub` (id pengguna), `role`, `iat`, `exp` — tanpa data pribadi lain |
| Masa berlaku | `JWT_EXPIRE_MINUTES`, bawaan 480 menit (8 jam = satu hari sekolah) |
| Pengiriman | Header `Authorization: Bearer …`; bukan cookie, sehingga tidak rawan CSRF |

Pada **setiap** permintaan, server membaca ulang pengguna dari database (`get_current_user` di `app/api/deps.py`):
- pengguna tidak ada → 401 `invalid_token`;
- akun dinonaktifkan → 401 `account_inactive` (langsung berlaku, tanpa menunggu token habis);
- peran diambil dari database, bukan dari token (perubahan peran langsung berlaku).

Keterbatasan (D-28): tidak ada daftar token yang dicabut. Setelah ganti kata sandi, token lama tetap berlaku sampai `exp`. Untuk memutus semua sesi seketika: nonaktifkan akun, atau ganti `JWT_SECRET` (semua pengguna keluar).

## 3. Pembatasan percobaan login (F-03)

- Kunci per **(alamat IP, username)**: 5 kali gagal dalam 15 menit → dikunci 15 menit (`LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCKOUT_MINUTES`). Selama terkunci, kata sandi benar pun ditolak (429 + `Retry-After`).
- Per (IP, username), bukan per username saja, agar orang luar tidak bisa mengunci akun guru dari jaringan lain; bukan per IP saja, karena guru satu sekolah memakai Wi-Fi (IP) yang sama.
- **Kunci kedua per alamat IP saja** (D-57): 100 gagal dalam 5 menit untuk **semua** username → IP itu dikunci 5 menit (`LOGIN_IP_MAX_ATTEMPTS`, `LOGIN_IP_LOCKOUT_MINUTES`). Tanpa ini, orang luar bisa mengganti-ganti username dan menyuruh server menulis baris `audit_logs` tanpa batas. Batasnya sengaja jauh lebih longgar daripada batas per akun, dan login berhasil mengosongkan keduanya.
- Login berhasil mengosongkan hitungan. Ganti kata sandi punya kunci sendiri per pengguna (5 kali sandi lama salah).
- Disimpan di memori proses (`app/core/rate_limit.py`, maks. 10.000 kunci) → jalankan uvicorn **satu worker** dan di belakang Nginx dengan `--proxy-headers` (D-29, `deployment.md`).

## 4. Hak akses per peran (F-03) — SB9-C-01, Tabel 3.7 C300

- Empat peran: `admin` (Admin TU), `kepsek` (Kepala Sekolah), `guru`, `karyawan` (tenaga kependidikan, D-58). Siswa tidak punya akun (SB9-C-02).
- Satu peta peran per ID API di `app/core/permissions.py`; setiap rute memakai `Depends(require_api("API-xx"))`. ID yang tidak dikenal gagal saat aplikasi dibuat.
- Tes pengaman (`tests/test_permissions.py`):
  - peta = matriks C300 yang disalin di `tests/c300_spec.py`;
  - setiap peran × setiap ID API-02..44 → 200 atau 403 sesuai matriks;
  - **setiap rute** di `app/api` wajib punya `x-api-id` dan dijaga tepat satu `require_api` dengan ID yang sama (kecuali API-00/01) — endpoint baru tanpa penjaga membuat tes gagal;
  - semua path di OpenAPI berasal dari `API_ROUTERS`.
- Matriks lengkap: [`api.md` → Matriks hak akses](api.md#matriks-hak-akses-api-02api-44). Pembatasan baris (data guru sendiri, kelas wali) dicek di endpoint masing-masing (F-10, F-14). Sesi siswa (F-12) sengaja lintas kelas untuk guru pengganti (D-46).
- Frontend juga menyembunyikan menu dan menampilkan "Akses ditolak", tetapi itu hanya kenyamanan; keputusan akhir di server.

## 5. Log audit (F-03 menulis, F-04 menampilkan) — SB9-NF-07

- Hanya fungsi tambah (`app/services/audit.py: record_audit`); tidak ada fungsi/endpoint ubah atau hapus.
- **Tidak bisa diubah/dihapus lewat aplikasi (F-04, D-32):**
  - event ORM `before_update`/`before_delete` pada `AuditLog` dan `do_orm_execute` (untuk `update()`/`delete()` massal) menimbulkan `AuditLogImmutableError`;
  - satu-satunya endpoint log adalah API-22 (GET); metode lain → 405. Tes `test_tidak_ada_endpoint_ubah_atau_hapus_log` gagal bila ada rute non-GET berpath "audit";
  - user di database tidak bisa dihapus selama punya log (FK RESTRICT);
  - lapisan tambahan di server produksi (F-20): user database aplikasi `sb9_app` hanya `SELECT, INSERT` pada `audit_logs` (`app/db/grants.py`, dipasang `install.sh`/`restore.sh`, dicek `verify.sh`: UPDATE/DELETE ditolak error 1142).
- **Pembaca:** Admin TU dan Kepala Sekolah (API-22). Membaca log tidak menambah baris log.
- Setiap `action` wajib didaftarkan di `ACTION_LABELS` beserta label bahasa Indonesia; `record_audit` menolak aksi yang belum terdaftar.
- Dicatat sejak F-03:

  | `action` | Pelaku | Detail |
  |---|---|---|
  | `login_success` | pengguna | IP, user agent |
  | `login_failed` | pengguna bila akunnya ada, selain itu kosong | username yang dicoba, `reason` (`unknown_user` / `wrong_password` / `inactive`), IP, user agent |
  | `login_blocked` | — | username, `scope` (`account` = kunci per akun, `ip` = kunci per alamat IP), `attempts` (penolakan ke berapa), IP, user agent. **Tidak** ditulis untuk setiap permintaan: hanya penolakan ke-1, 10, 100, 1.000, … (D-57) |
  | `password_changed` | pengguna | IP, user agent |
  | `password_change_failed` | pengguna | IP, user agent |
  | `teacher_created` (F-05) | Admin TU | `teacher_id`, `user_id`, username, NIP, nama, IP, user agent |
  | `teacher_updated` (F-05) | Admin TU | `teacher_id`, username, `changes` = `{kolom: [lama, baru]}`; kata sandi hanya `"diatur ulang"`, IP, user agent |
  | `teacher_deleted` (F-05) | Admin TU | `teacher_id`, `user_id`, username, NIP, nama, IP, user agent |
  | `classroom_created` / `classroom_deleted` (F-06) | Admin TU | `classroom_id`, nama, tingkat, `homeroom_teacher_id`, IP, user agent |
  | `classroom_updated` (F-06) | Admin TU | `classroom_id`, nama, `changes` = `{kolom: [lama, baru]}`, IP, user agent |
  | `student_created` / `student_deleted` (F-06) | Admin TU | `student_id`, NIS, nama, nama kelas, IP, user agent (**tanpa kode kartu**) |
  | `student_updated` (F-06) | Admin TU | `student_id`, NIS, `changes`; kartu baru hanya ditulis `"qr_token": "dibuat ulang"`, IP, user agent |
  | `students_imported` (F-06) | Admin TU | nama berkas, jumlah baris, berhasil, gagal, IP, user agent |
  | `settings_updated` (F-07) | Admin TU | `changes` = `{kolom: [lama, baru]}` (radius, ambang wajah/liveness, koordinat, jam, dll.), IP, user agent |
  | `face_enrolled` (F-09) | guru sendiri / Admin TU | `teacher_id`, `by`, jumlah sampel, skor liveness per foto, IP, user agent (**tanpa embedding**) |
  | `face_enroll_failed` (F-09) | guru sendiri / Admin TU | `teacher_id`, `by`, `reason` (mis. `liveness_failed`, `face_registered_elsewhere`), nomor foto atau `matched_teacher_id`, IP, user agent |
  | `face_deleted` (F-09) | guru sendiri / Admin TU | `teacher_id`, `by`, jumlah sampel dihapus, IP, user agent |
  | `teacher_checkin` (F-10, F-11 `source = offline`) | guru | `attendance_id`, status, jarak, akurasi GPS, skor liveness dan kemiripan, IP, user agent (**tanpa foto**) |
  | `teacher_checkin_failed` (F-10) | guru | `reason` (mis. `outside_radius`, `gps_inaccurate`, `nonce_used`, `liveness_failed`, `face_mismatch`, `outside_checkin_hours`, `already_checked_in`), jarak/skor yang sudah dihitung, IP, user agent |
  | `offline_pack_issued` (F-11) | guru | jumlah sampel dan nonce, `expires_at`, IP, user agent (**tanpa kunci paket**) |

- Kata sandi (benar maupun salah) tidak pernah masuk log.

## 6. Akun guru dikelola Admin TU (F-05) — SB9-F-09

- Hanya Admin TU yang menambah/mengubah/menghapus guru (API-05..07); Kepala Sekolah hanya membaca (API-04).
- **Akun Kepala Sekolah = akun guru dengan peran `kepsek`** (D-56): dibuat Admin TU lewat API-05, punya NIP dan profil, boleh merekam wajah serta absen masuk seperti guru (API-23/25–31); pindai kartu (API-24) dan sesi kelas (API-32..38) tetap guru.
- **Akun Karyawan** (D-58): dibuat Admin TU lewat API-05 dengan peran `karyawan`, punya NBM dan profil, boleh API-23/25–31 seperti guru dan API-45/46 untuk posisinya sendiri. Ditolak (403) untuk API-24, API-32..38, dan rekap kelas API-39/42/43. Karyawan tidak bisa dijadikan wali kelas (API-11/12 → 422), dan guru yang masih wali kelas tidak bisa diubah menjadi karyawan (API-06 → 409). Laporan dan peringkat membatasi `guru` dan `karyawan` ke data miliknya lewat `OWN_DATA_ROLES`.
- Kata sandi awal dan atur ulang kata sandi disimpan sebagai hash argon2id (8–128 karakter); tidak pernah dikirim balik atau dicatat.
- Username tidak boleh sama dengan NIP guru lain dan sebaliknya, agar login "username atau NIP" tidak bisa mengarah ke akun orang lain (D-30). Username tidak bisa diubah.
- Menonaktifkan guru langsung memutus aksesnya: login ditolak (403) dan token yang masih berlaku ditolak di permintaan berikutnya (401 `account_inactive`), karena status dibaca ulang dari database (D-28).
- Guru yang sudah punya riwayat (absen, sesi, pindaian, log audit) tidak bisa dihapus, hanya dinonaktifkan, agar laporan dan log audit tetap utuh (D-34).

## 7. Data siswa dan kode kartu (F-06) — SB9-F-04, SB9-F-06

- Hanya Admin TU yang menambah/mengubah/menghapus/mengimpor kelas dan siswa (API-11..13, 16..19); Kepala Sekolah hanya membaca (API-10, 15).
- **Kode kartu (`students.qr_token`)** dibuat server dari `secrets.token_urlsafe(24)` (192 bit acak), tidak diturunkan dari NIS atau nama, sehingga kartu tidak bisa ditebak atau dibuat dari data siswa. Kode dicek unik terhadap database (`app/services/qr_tokens.py`).
- Kode kartu **tidak pernah dikirim** di respons API-15..19 dan tidak ditulis di log audit; kode hanya keluar sebagai isi QR di PDF kartu (API-14, F-13). Isian `qr_token` dari klien ditolak (422).
- Kartu hilang atau rusak: API-17 `reset_qr_token: true` membuat kode baru; kartu lama langsung tidak berlaku saat dipindai (F-12).
- Impor CSV (API-19) dibatasi 1 MB dan 2000 baris, dibaca dengan modul `csv` Python (tanpa evaluasi rumus atau makro), dan tidak pernah disimpan ke disk.
- Siswa yang punya riwayat absensi dan kelas yang punya siswa/sesi tidak bisa dihapus, agar laporan tetap utuh (D-36).
- **Kenaikan kelas / kelulusan (API-47, F-22):** hanya Admin TU. Siswa yang dipilih harus anggota aktif kelas asal; kelas tujuan yang masih berisi siswa perlu `confirm_nonempty`, agar dua angkatan tidak tercampur bila urutan pengolahan salah. Seluruh perubahan (kelas asal, kelas tujuan/kelulusan, daftar siswa) tercatat satu baris log audit `students_promoted`.

## 8. Pengaturan sekolah dan batas C200 (F-07) — SB9-F-01, SB9-F-02, SB9-F-07

- Hanya Admin TU yang mengubah pengaturan (API-21); Kepala Sekolah hanya membaca (API-20). Guru tidak membuka API-20/21; nilai yang guru butuhkan untuk absen dikirim lewat API-23/API-31 (F-10, F-11).
- Batas keamanan presensi **dicek di server**, bukan hanya di formulir: radius ≤ 100 m, ambang kemiripan wajah ≥ 0,60, ambang liveness ≥ 0,50 (`app/core/settings_limits.py`). Admin bisa memperketat (radius lebih kecil, ambang lebih tinggi), tetapi tidak bisa melonggarkan di bawah C200.
- Setiap perubahan tercatat dengan nilai lama dan baru, sehingga pelonggaran/pengetatan bisa ditelusuri (SB9-NF-07).

## 9. Data biometrik wajah (F-08, F-09) — SB9-NF-05, SB9-NF-06, SB9-D-07

- **Foto tidak pernah disimpan.** Foto dikirim sebagai base64 di badan JSON (API-25/08), diproses di memori oleh `sb9_ml`, lalu dibuang. Tidak ada multipart, sehingga parser unggahan tidak menulis file sementara. Tes `test_api25_foto_tidak_tersimpan_di_disk_maupun_database` gagal bila ada file yang dibuka untuk ditulis selama permintaan.
- **Yang disimpan hanya embedding terenkripsi** AES-256-GCM (`sb9_ml.encrypt_embedding`) di `teacher_face_samples.embedding`. Kunci 32 byte di `.env` (`FACE_EMBEDDING_KEY`, base64), **wajib di produksi** (aplikasi menolak jalan tanpa kunci); di pengembangan tanpa kunci fitur wajah menjawab 503.
- **Embedding terikat ke guru:** data terkait GCM `teacher:<id>`; embedding yang disalin ke baris guru lain gagal didekripsi.
- **Satu wajah, satu akun:** saat rekam, wajah dibandingkan dengan sampel semua guru lain; mirip ≥ ambang → ditolak 409 dan dicatat (`matched_teacher_id`) agar Admin TU bisa memeriksa.
- **Liveness saat rekam:** foto cetak/layar ditolak (ambang dari Pengaturan), sehingga sampel acuan berasal dari wajah asli.
- **Kunci hilang = data wajah tidak bisa dibaca.** Simpan cadangan kunci terpisah dari cadangan database. Mengganti kunci berarti semua guru rekam ulang (awalan `v1:` disiapkan untuk rotasi kunci nanti).
- Hak akses: guru (dan Kepala Sekolah, yang dianggap guru untuk data profilnya — D-56) hanya merekam/menghapus wajahnya sendiri (API-25/26); Admin TU untuk semua guru (API-08/09).
- Batas badan permintaan 8 MB (`MAX_REQUEST_BYTES`) ditolak sebelum dibaca (413); Nginx juga dibatasi (`deployment.md`).

## 10. Absen masuk guru (F-10) — SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-07

- **Lokasi dicek ulang di server:** jarak haversine dari koordinat kiriman ke titik `school_settings` (jarak dari perangkat tidak dipakai) dan akurasi GPS ≤ batas. Keterbatasan: aplikasi GPS palsu di HP tetap bisa mengirim koordinat palsu; risiko ditekan oleh verifikasi wajah + liveness (orangnya harus ada), batas akurasi, dan log audit setiap percobaan (C300 3.6).
- **Nonce sekali pakai** (`teacher_nonces`, API-27): acak 256 bit, milik satu guru, satu tanggal, berlaku 15 menit, dan ditandai terpakai pada percobaan pertama (berhasil maupun gagal). Permintaan yang direkam lalu dikirim ulang (replay) ditolak `nonce_used`.
- **Wajah:** liveness ≥ ambang lalu kemiripan tertinggi terhadap sampel terenkripsi milik guru itu ≥ ambang. Ambang hanya bisa diperketat Admin TU (F-07). Foto tidak disimpan.
- **Satu absen per hari** dijaga dua lapis: cek di API dan constraint UNIQUE (`teacher_id`, `date`); kiriman ulang dengan `client_event_id` yang sama mengembalikan data yang sudah ada.
- **Jam absen dari server**, bukan dari perangkat: jam HP yang diubah tidak memengaruhi status hadir/terlambat (`captured_at` hanya keterangan).
- Setiap percobaan (berhasil dan gagal, termasuk alasan dan skor) tercatat di log audit (SB9-NF-07, C200 UC-02 6b/12b/12d).

## 11. Absen tanpa internet (F-11) — SB9-NF-05, SB9-NF-06, SB9-NF-07, D-45

- **Paket offline:** embedding guru dienkripsi ulang dengan kunci paket acak per unduhan (AES-256-GCM, terikat `teacher:<id>`); `FACE_EMBEDDING_KEY` server tidak pernah dikirim. Di HP kunci paket disimpan sebagai CryptoKey **tidak bisa diekspor** di IndexedDB; embedding hanya dibuka di memori saat mencocokkan. Paket berlaku 7 hari dan dihapus saat "Keluar" atau saat akun lain masuk.
- **Foto tetap tidak disimpan** di HP maupun server; antrean hanya berisi embedding, skor, lokasi, dan waktu.
- **Server tidak percaya HP:** setiap kejadian dicek ulang (nonce offline sekali pakai untuk tanggal kejadian, umur ≤ 24 jam, waktu tidak di masa depan, jam absen, satu absen per tanggal, akurasi, jarak haversine, ambang liveness, kemiripan embedding terhadap sampel terenkripsi di server).
- **Risiko yang tersisa:** klien yang dimodifikasi bisa mengirim embedding hasil kamera orang yang sama yang diambil di tempat lain, atau skor liveness palsu. Batasannya: satu nonce per tanggal; embedding yang sama persis dengan sampel terdaftar ditolak (`embedding_replayed`, ambang 0,995); lokasi dan waktu tetap dicek; semua kejadian ditandai `source = offline` dan tercatat di log audit untuk pemeriksaan Admin TU. Absen online (API-29) tetap jalur utama karena wajah dan liveness dihitung di server.
- **Model yang diunduh HP** dicek SHA-256-nya sebelum dipakai, sehingga model yang ditukar di perjalanan ditolak.

## 12. Sesi kelas dan pindai kartu siswa (F-12) — SB9-F-03, SB9-NF-07, SB9-C-02

- Siswa tidak punya akun; kehadiran siswa hanya tercatat lewat akun guru (pindai atau ubah manual) atau otomatis saat sesi ditutup (SB9-C-02).
- **Hak akses (D-46):** Guru membuka sesi, mengunduh bundel, dan mengirim pindaian (API-33/35/36) untuk kelas mana pun (guru pengganti, C200 UC-03). Guru dan Admin TU melihat, mengubah status manual, dan menutup sesi (API-32/34/37/38). Kepala Sekolah tidak membuka API sesi; ia memantau lewat laporan (F-14).
- **Kode kartu tetap rahasia:** API-34 tidak pernah mengirim `qr_token`. Bundel offline (API-35) hanya berisi `sha256("sb9-session:<id>:<qr_token>")`. Hash ini berbeda per sesi, sehingga tidak bisa dipakai untuk membuat kartu atau dipakai di sesi lain. Server tetap mencocokkan kode asli saat sinkron.
- **Cek ulang di server:** setiap pindaian (online atau offline) diperiksa di server: kode terdaftar dan siswa aktif, siswa dari kelas sesi itu, tanggal sesi, waktu tidak di masa depan, sesi belum ditutup, dan siswa belum tercatat. HP hanya mempercepat umpan balik.
- **Akuntabilitas (SB9-NF-07):** setiap baris `student_attendances` menyimpan guru pemindai, perangkat (`device_info` atau user agent), waktu pindai, dan waktu diterima server. Log audit `student_session_opened`, `student_scan_synced` (satu per kiriman, berisi pindaian yang ditolak), `student_attendance_updated` (status lama dan baru), dan `student_session_closed`.
- Kiriman ulang dengan `client_event_id` yang sama tidak membuat data ganda (UNIQUE). Satu kiriman dibatasi 100 pindaian.
- **Penutupan otomatis (F-23):** sesi yang lupa ditutup guru ditutup penjadwal server pada `session_auto_close_time` (bawaan `17:00` waktu sekolah, bisa dimatikan di API-21). Pelaku log = sistem (`actor_user_id` kosong) dan detail log menandai `auto_closed: true`, sehingga penutupan oleh mesin bisa dibedakan dari penutupan manual.

## 13. Kartu QR siswa (F-13) — SB9-F-04, SB9-NF-07

- Hanya Admin TU yang mencetak kartu (API-14, Tabel 3.7). Kepala Sekolah dan Guru mendapat 403.
- API-14 adalah satu-satunya tempat kode kartu keluar dari server, dan hanya sebagai gambar QR di PDF. Kode tidak ditulis sebagai teks di kartu, tidak ada di nama berkas atau header, dan tidak dicatat di log audit (D-36).
- Respons diberi `Cache-Control: no-store` agar PDF tidak tersimpan di cache peramban atau proxy. Server tidak menyimpan PDF; PDF dibuat di memori setiap kali diminta.
- Setiap cetak tercatat di log audit `qr_cards_printed` (pelaku, kelas, jumlah kartu, siswa terpilih).
- Kartu hilang atau bocor: buat kode baru lewat API-17 (`reset_qr_token`), lalu cetak kartu pengganti dengan `student_id`. Kartu lama ditolak saat dipindai.
- Berkas logo (`SCHOOL_LOGO_PATH`) dibaca dari disk server yang diatur admin server, bukan diunggah pengguna. Berkas yang rusak diabaikan dan diganti logo pengganti.

## 14. Laporan rekap (F-14) — SB9-F-05, SB9-NF-07

- Hak akses dicek di server:
  - Admin TU dan Kepala Sekolah membuka semua laporan (Tabel 3.7 "R, lihat & unduh").
  - Guru hanya membuka laporan siswa kelas walinya (403 `not_homeroom` untuk kelas lain) dan tidak membuka laporan guru.
- Setiap unduhan (xlsx/pdf) tercatat di log audit `report_downloaded`, berisi pelaku, jenis laporan, periode, kelas, dan jumlah baris (C300 3.6 "unduhan laporan dicatat permanen").
- Berkas dibuat di memori, tidak disimpan di server, dan dikirim dengan `Cache-Control: no-store`.
- Excel: teks dari pengguna selalu bertipe teks, sehingga tidak ada rumus dari data (mencegah formula/CSV injection). PDF: teks di-escape sebelum masuk ke Paragraph ReportLab.
- Laporan tidak memuat kode kartu siswa, koordinat GPS, maupun data wajah. Isinya hanya nama, NIP/NIS, status, dan jam masuk.

## 15. Dashboard (F-15) — SB9-F-05

- API-44 hanya untuk Admin TU dan Kepala Sekolah (dicek di server, Guru dan Karyawan → 403). Angka karyawan dipisah dari guru (D-60).
- Hanya baca dan tidak dicatat di log audit, karena tidak mengubah data dan tidak mengunduh berkas. Jawaban dikirim dengan `Cache-Control: no-store`.
- Isinya hanya jumlah, persen, nama kelas/wali, dan nama guru yang belum absen. Tidak ada kode kartu siswa, koordinat GPS, jam absen per orang, maupun data wajah.

## 16. Peringkat datang paling awal (F-16) — SB9-F-10 (sementara), SB9-F-05

- Hak akses dicek di server (API-45/46):
  - Admin TU dan Kepala Sekolah melihat dan mengunduh semua peringkat.
  - Guru hanya melihat peringkat siswa kelas walinya. Kelas lain → 403 `not_homeroom`; bukan wali → 403 "Gagal: Anda belum menjadi wali kelas".
  - Pada peringkat guru, Guru hanya menerima posisinya sendiri (`me`). Nama, NIP, dan jam guru lain tidak dikirim (`items` kosong), dan Guru tidak bisa mengunduh peringkat guru (403). Alasannya: laporan guru di Tabel 3.7 hanya untuk Admin TU dan Kepala Sekolah (D-50).
  - Karyawan sama, tetapi di peringkat karyawan (`type=employee`). Guru tidak bisa membuka peringkat karyawan dan karyawan tidak bisa membuka peringkat guru (403 `other_group`). Keduanya tidak bisa mengunduh peringkat staf (D-58, D-60).
- Unduhan tercatat di log audit `report_downloaded` (`report: "early_arrivals"`, jenis, periode, kelas, jumlah baris). Berkas dibuat di memori dan dikirim dengan `no-store`.
- Excel: teks dari pengguna selalu bertipe teks (tanpa rumus). PDF: nama di-escape.
- Isi hanya nama, NIP/NIS, kelas, jumlah hari, persen, dan rata-rata jam. Tidak ada kode kartu, koordinat GPS, atau data wajah.

## 17. Jalur data dan pengamanan HTTP (F-17) — SB9-NF-08, SB9-NF-05..07, C300 3.6

**HTTPS wajib (SB9-NF-08).** Token Bearer, foto wajah, dan koordinat GPS tidak boleh lewat HTTP biasa.
- Nginx (`backend/deploy/nginx/sb9.conf.example`):
  - port 80 hanya mengalihkan ke HTTPS (301);
  - port 443 hanya TLS 1.3 (`ssl_protocols TLSv1.3;`);
  - meneruskan `X-Forwarded-Proto $scheme` dan `X-Forwarded-For` ke uvicorn.
- Backend juga menjaga sendiri (`app/core/http_security.py`: `HttpsOnly`):
  - di produksi, permintaan yang bukan HTTPS ditolak 403 `https_required`, kecuali `GET /api/health` untuk pemantau di server sendiri;
  - scheme dibaca uvicorn dari `X-Forwarded-Proto` **hanya** dari proxy tepercaya (`--proxy-headers --forwarded-allow-ips 127.0.0.1`). Header itu dari klien biasa diabaikan.
- `TrustedHostMiddleware`: hanya nama domain di `ALLOWED_HOSTS` yang dilayani (400 untuk host lain, mencegah serangan header Host).
- **Server produksi menolak jalan** bila konfigurasinya tidak aman:
  - `REQUIRE_HTTPS=false`;
  - `ALLOWED_HOSTS` kosong atau `*`;
  - `CORS_ORIGINS` tanpa `https://`;
  - serta aturan lama: `JWT_SECRET` lemah, `FACE_EMBEDDING_KEY` kosong.

**Header keamanan** di setiap jawaban API, termasuk 401/403/404/413/422/500 (daftar lengkap di [api.md](api.md#header-keamanan-mulai-f-17--sb9-nf-08-c300-36)):
- CSP ketat `default-src 'none'`, `nosniff`, `X-Frame-Options: DENY`, `no-referrer`, `Permissions-Policy` mematikan kamera/lokasi;
- `Cache-Control: no-store` bawaan;
- HSTS 1 tahun bila HTTPS.

Frontend punya CSP sendiri (lihat `docs/frontend/design-system.md` bagian 9). Nilainya dari satu sumber `frontend/src/security/headers.ts` dan sama dengan contoh Nginx. F-19 (D-53): halaman frontend memakai `frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN`, karena Safari memblokir iframe `blob:` pratinjau PDF S07 bila `'none'`. Situs lain tetap tidak bisa membingkai aplikasi. Header **API** tetap `'none'`/`DENY`.

**Validasi input.**
- Semua teks, token, foto, dan daftar di badan permintaan dan query punya batas panjang (`app/api/schemas.py`).
- Tes statis memeriksa skema OpenAPI: setiap string punya `maxLength` dan setiap array punya `maxItems`. Endpoint baru tanpa batas langsung gagal tes.
- Error isian seragam `{"detail": {"code": "invalid_field", "message", "field"}}` berbahasa Indonesia (tidak lagi daftar mentah FastAPI yang memuat isian pengguna).
- Galat tak terduga dijawab 500 `server_error` tanpa jejak program; rinciannya hanya di log server (`sb9.security`).

**Dokumentasi API** (`/api/docs`, `/api/openapi.json`) mati di produksi. Daftar endpoint tidak dibuka untuk umum.

**Cek ulang hak akses semua endpoint** (`tests/test_security.py`). Tes membaca semua rute nyata dari aplikasi, bukan daftar yang ditulis tangan:
- tanpa token, token palsu (tanda tangan lain), dan token kedaluwarsa → 401 di setiap rute kecuali API-00/01;
- setiap peran (Admin TU, Kepala Sekolah, Guru) → 403 `forbidden` tepat di rute yang tidak diizinkan Tabel 3.7 C300, dan tidak pernah 403 di rute yang diizinkan.
- Hasil: semua rute sesuai matriks; tidak ada temuan.

**Uji isian acak** (fuzz) ke semua endpoint dengan token peran yang berhak:
- variasi: contoh benar, teks sepanjang batas, karakter aneh (SQL, HTML, emoji, byte nol), tipe salah, JSON rusak, ID jalur bukan angka;
- syarat lulus: tidak pernah 5xx (kecuali 503 layanan wajah belum siap), dan semua error berbentuk seragam.
- Hasil: tidak ditemukan galat server.

**SB9-NF-05/06/07 tetap seperti sebelumnya:**
- embedding AES-256-GCM, tanpa foto mentah (F-09/F-11);
- argon2id (F-02);
- log audit hanya tambah dengan waktu, IP, akun, dan perangkat (F-03/F-04/F-12).
- F-17 tidak mengubahnya. Header di atas melindungi jalurnya.

## 18. Rahasia

Semua rahasia di `backend/.env` (tidak di-commit): `DATABASE_URL`, `JWT_SECRET`, `SEED_ADMIN_PASSWORD`, `FACE_EMBEDDING_KEY` (F-09). Contoh tanpa nilai asli di `backend/.env.example`.

Di server (F-20): `/etc/sb9/sb9.env` (root:sb9 640, dibaca systemd), `/etc/sb9/admin.env` dan `/etc/sb9/backup.pass` (root 600). Rahasia dibuat acak oleh `install.sh` (`secrets` Python) dan tidak pernah ditimpa saat pasang ulang. Kata sandi Admin TU pertama dibuat acak, dicetak sekali, dan tidak ditulis ke berkas.

## 19. Server, cadangan, dan pindah server (F-20) — SB9-NF-07, SB9-NF-08, SB9-NF-10, SB9-NF-16

- **Hak database:** dua user. `sb9_app` (aplikasi) mendapat `SELECT, INSERT, UPDATE, DELETE` per tabel, kecuali `audit_logs` yang hanya `SELECT, INSERT`; tidak ada hak `sb9.*`, `CREATE`, `DROP`, atau `ALTER`. `sb9_migrate` (hak penuh atas `sb9`) hanya dipakai `alembic` oleh root. MariaDB hanya mendengar `127.0.0.1`.
- **Proses:** API jalan sebagai user sistem `sb9` tanpa shell, `NoNewPrivileges`, `ProtectSystem=full`, `ProtectHome`, `PrivateTmp`; hanya di `127.0.0.1:8000` di belakang Nginx.
- **Jaringan:** ufw hanya membuka SSH, 80 (dialihkan ke HTTPS + ACME), 443. TLS 1.3 saja, sertifikat Let's Encrypt diperpanjang otomatis.
- **Cadangan terenkripsi:** `gpg --symmetric --cipher-algo AES256` dengan kata sandi acak 32 byte di `/etc/sb9/backup.pass`. Dump dialirkan langsung (tidak ada `.sql` polos di disk); folder cadangan root 700. gpg (MDC) dan `.sha256` menolak berkas yang diubah. Salinan di luar server (rclone) tetap terenkripsi.
- **Kunci terpisah dari data:** cadangan database berisi embedding wajah terenkripsi, tetapi **tidak** berisi `FACE_EMBEDDING_KEY`. Kunci ada di kit pemulihan (`backup.sh --kit`) yang disimpan offline oleh sekolah. Bocornya cadangan saja tidak membuka data wajah atau isi database.
- **Pemulihan aman:** `restore.sh` mengecek checksum dan kata sandi sebelum menyentuh database, meminta konfirmasi `PULIHKAN`, dan mencadangkan data yang ada (`sebelum-pulih`) sebelum menimpa.
- **Log audit setelah pulih/pindah:** baris lama ikut dipulihkan apa adanya (dump penuh); hak per tabel dipasang ulang setelah impor.

## Belum dikerjakan

- Gladi pemasangan di VPS sungguhan: sertifikat, ufw, uji TLS dari luar, nilai SSL Labs (F-20 sisa, menunggu hosting D-09).
