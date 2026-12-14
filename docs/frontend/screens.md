# Layar Frontend

Daftar layar S01–S08 (C300) dan layar tambahan. Setiap layar: tujuan, peran, komponen, endpoint, tangkapan layar terang dan gelap (AGENTS.md bagian 2 dan 5).

| Kode | Layar | Path | Peran | Fitur | Status |
|---|---|---|---|---|---|
| S01 | Halaman masuk | `/masuk` | publik | F-03 | **Selesai** |
| — | Akun Saya (profil + ganti kata sandi) | `/akun` | admin, kepsek, guru, karyawan | F-03 | **Selesai** |
| — | Akses ditolak | (rute mana pun di luar menu peran) | semua | F-03 | **Selesai** |
| — | Pratinjau tema dan komponen | `/pratinjau` | publik (data contoh) | F-01 | Selesai (alat pengembang, D-15) |
| S02 | Beranda Guru | `/guru` | guru, karyawan (tanpa kelas wali dan pindai, D-58) | F-10 | **Selesai** |
| S03 | Absensi Guru | `/guru/absen` | guru, kepsek, karyawan | F-10 (online), F-11 (tanpa internet) | **Selesai** |
| — | Absen tanpa internet (tanpa login) | `/absen-offline` | publik (HP yang punya paket offline) | F-11 | **Selesai** |
| S04 | Pindai kartu siswa | `/guru/pindai` (pilih kelas), `/guru/pindai?sesi=<id>` (pindai) | guru | F-12 | **Selesai** |
| — | Riwayat Saya | `/guru/riwayat` | guru, kepsek, karyawan | F-10 | **Selesai** |
| — | Rekap Kelas (kelas wali) | `/guru/rekap` | guru | F-14 | **Selesai** |
| — | Rekam Wajah | `/guru/wajah` | guru, kepsek, karyawan | F-09 | **Selesai** (rekam wajah oleh Admin TU ada di S06 bagian Guru) |
| S05 | Dashboard | `/dashboard` | admin, kepsek | F-15 | **Selesai** (kartu "Paling Awal" di F-16) |
| S06 | Data Master (guru & karyawan, kelas, siswa) | `/data-master` | admin; kepsek baca saja | F-05, F-06 | **Selesai** (Guru F-05; Kelas, Siswa, impor CSV F-06) |
| S07 | Kartu QR | `/kartu-qr` | admin | F-13 | **Selesai** |
| S08 | Laporan | `/laporan` | admin, kepsek | F-14 | **Selesai** |
| — | Log audit | `/log-audit` | admin, kepsek | F-04 | **Selesai** |
| — | Pengaturan sekolah | `/pengaturan` | admin; kepsek baca saja | F-07 | **Selesai** |

"Halaman sementara" = menu dan rute sudah ada, isinya hanya judul, kode layar, dan fitur yang akan membangunnya (`src/pages/PlaceholderPage.tsx`). Sejak F-03 semua halaman kecuali `/masuk` dan `/pratinjau` wajib login, dan peran serta menu sudah dicocokkan dengan Tabel 3.7 C300 (D-14, D-27).

**Beranda setelah login (SB9-F-08):** Admin TU dan Kepala Sekolah → `/dashboard`; Guru → `/guru`.

**Menu per peran** (`src/layout/navigation.ts`, F-03):

| Peran | Menu |
|---|---|
| Admin TU | Dashboard, Data Master, Kartu QR, Laporan, Log Audit, Pengaturan, Akun Saya |
| Kepala Sekolah | Dashboard, Data Master (baca), Laporan, Log Audit, Pengaturan (baca), Akun Saya |
| Guru | Beranda, Absen Masuk, Pindai Kartu, Riwayat Saya, Rekap Kelas, Rekam Wajah, Akun Saya |


---

## Kerangka tampilan (AppShell) dan halaman pratinjau — F-01

- **Tujuan:** kerangka yang dipakai semua layar setelah masuk, dan halaman untuk memeriksa tema serta komponen di mode terang/gelap.
- **Peran:** di halaman pratinjau (`/pratinjau`) peran dipilih manual (Admin TU / Kepala Sekolah / Guru) untuk melihat menu. Mulai F-03 halaman asli memakai peran dari login; menu terbaru ada di tabel di atas.
- **Komponen:** `AppShell` (header: tombol menu HP, `Logo`, nama sekolah, nama peran, `ThemeToggle`; menu per peran dari `navigationFor(role)`), `PreviewPage` (pilihan peran, contoh warna token, `Button`, badge peringkat, tiga `StatusMessage`, `DataTable` 60 baris).
- **Menu per peran** (`src/layout/navigation.ts`):

  Menu awal F-01 (sudah diganti di F-03, lihat tabel di atas). Tidak ada menu absen pulang (AGENTS.md 6.8). Menu hanya menyembunyikan; hak akses tetap dicek server (F-03).
- **Endpoint:** tidak ada.
- **Tes:** `src/layout/AppShell.test.tsx`, `src/App.test.tsx`, `e2e/theme.spec.ts`, `e2e/smoke.spec.ts`.

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f01-kerangka-terang-komputer.png) | ![](img/f01-kerangka-gelap-komputer.png) |
| HP | ![](img/f01-kerangka-terang-hp.png) | ![](img/f01-kerangka-gelap-hp.png) |

---

## S01 — Halaman Masuk — F-03

- **Tujuan:** pengguna masuk dengan **username atau NIP** dan kata sandi, lalu diarahkan ke beranda perannya dalam ≤ 2 detik (SB9-F-08).
- **Peran:** publik. Pengguna yang sudah login langsung diarahkan ke berandanya.
- **Kode spesifikasi:** SB9-F-08, SB9-F-09, SB9-C-01, SDBM-UI-01, SDBM-UI-03.
- **Komponen:** `LoginPage` (`src/pages/LoginPage.tsx`): `ThemeToggle` di pojok kanan atas, kartu `surface` berisi `Logo` (logo resmi sekolah, D-13), nama sekolah, nama sistem, judul "Masuk"; isian "Username atau NBM" (`autocomplete="username"`, tanpa huruf kapital otomatis) dan "Kata sandi" (`autocomplete="current-password"`) dengan tombol mata "Tampilkan/Sembunyikan kata sandi" (48×48 px); `Button` "Masuk" (berubah "Memproses…" dan nonaktif selama menunggu); petunjuk "Lupa kata sandi? Hubungi Admin Tata Usaha."
- **Pesan:**
  - gagal: `StatusMessage` merah berisi pesan server, mis. "Gagal: Username/NIP atau kata sandi salah", "Gagal: Akun Anda tidak aktif, silakan hubungi Admin Tata Usaha", "Gagal: Terlalu banyak percobaan. Coba lagi dalam 15 menit", "Gagal: Tidak dapat terhubung ke server…". Kata sandi dikosongkan, username tetap;
  - sesi berakhir (token habis/ditolak): `StatusMessage` kuning "Sesi berakhir, silakan masuk lagi".
- **Alur:** halaman terkunci tanpa login → `/masuk` (halaman tujuan diingat) → login → kembali ke halaman tujuan bila perannya boleh, selain itu ke beranda peran.
- **Endpoint:** API-01 `POST /api/auth/login`; saat aplikasi dibuka dengan sesi tersimpan: API-02 `GET /api/auth/me`.
- **Penyimpanan:** sesi (`token`, `expiresAt`, `user`) di `localStorage` kunci `sb9-auth` dengan try/catch (`src/auth/session.ts`, D-28). Keluar otomatis saat token habis.
- **Tes:** `src/pages/LoginPage.test.tsx`, `src/auth/*.test.ts(x)`, `src/App.test.tsx`, `e2e/login.spec.ts`, `e2e/login-backend.spec.ts`.
- **Waktu login → beranda:** ±0,83 detik dengan API tiruan berjeda 300 ms; **152 ms rata-rata (maks. 175 ms)** dengan backend + MariaDB asli (target ≤ 2 detik).

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f03-s01-terang-komputer.png) | ![](img/f03-s01-gelap-komputer.png) |
| HP | ![](img/f03-s01-terang-hp.png) | ![](img/f03-s01-gelap-hp.png) |
| Pesan gagal (komputer) | ![](img/f03-s01-gagal-terang-komputer.png) | ![](img/f03-s01-gagal-gelap-komputer.png) |
| Pesan gagal (HP) | ![](img/f03-s01-gagal-terang-hp.png) | ![](img/f03-s01-gagal-gelap-hp.png) |

## Akun Saya — F-03

- **Tujuan:** melihat profil sendiri dan mengganti kata sandi (wajib bagi Admin TU setelah seed, `.env.example`).
- **Peran:** Admin TU, Kepala Sekolah, Guru (`/akun`, menu "Akun Saya").
- **Kode spesifikasi:** SB9-F-08, SB9-NF-08.
- **Komponen:** `AccountPage` (`src/pages/AccountPage.tsx`): kartu profil (Nama, Username, Peran, NBM untuk guru, kepala sekolah, dan karyawan; D-58); formulir "Kata sandi lama", "Kata sandi baru", "Ulangi kata sandi baru", tombol "Simpan kata sandi". Dicek di perangkat dulu (minimal 8 karakter, ulangan sama), lalu server.
- **Pesan:** hijau "Berhasil: Kata sandi sudah diganti"; merah untuk kata sandi lama salah / syarat tidak terpenuhi.
- **Endpoint:** API-03 `POST /api/auth/change-password` (data profil dari API-01/API-02).
- **Tes:** `src/pages/AccountPage.test.tsx`.

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f03-akun-terang-komputer.png) | ![](img/f03-akun-gelap-komputer.png) |
| HP | ![](img/f03-akun-terang-hp.png) | ![](img/f03-akun-gelap-hp.png) |

## Akses ditolak — F-03

- **Tujuan:** pengguna membuka alamat halaman yang bukan untuk perannya (mis. guru mengetik `/pengaturan`).
- **Komponen:** `ForbiddenPage` (`src/pages/PlaceholderPage.tsx`) di dalam `AppShell`: judul "Akses ditolak" + `StatusMessage` merah "Gagal: Anda tidak memiliki akses ke halaman ini". Penjaga: `RequireRole` (`src/auth/guards.tsx`).
- **Catatan:** hanya kenyamanan tampilan; data tetap ditolak server (403, `docs/backend/security.md`).
- **Tes:** `src/App.test.tsx`, `e2e/login.spec.ts`.

---

## Log Audit — F-04

- **Tujuan:** melihat riwayat aktivitas sistem (masuk berhasil/gagal/diblokir, ganti kata sandi, dan aktivitas fitur berikutnya) untuk pertanggungjawaban. Hanya baca: tidak ada tombol ubah atau hapus.
- **Peran:** Admin TU dan Kepala Sekolah (`/log-audit`, menu "Log Audit"; Tabel 3.7 C300). Guru → "Akses ditolak".
- **Kode spesifikasi:** SB9-NF-07, SDBM-UI-03, SDBM-UI-05.
- **Komponen:** `AuditLogPage` (`src/pages/AuditLogPage.tsx`):
  - keterangan "Dibuat otomatis dan tidak bisa diubah atau dihapus. Waktu dalam WIB";
  - formulir filter: "Jenis aktivitas" (pilihan dari server + "Semua aktivitas"), "Dari tanggal", "Sampai tanggal", "Cari pengguna atau rincian", tombol "Terapkan filter" / "Hapus filter" (hanya mengosongkan filter). Tanggal awal > akhir ditolak di perangkat dengan pesan merah;
  - `DataTable` 25 baris per halaman dengan halaman dari server (`serverPagination`). Kolom: **Waktu** (zona sekolah, mis. "09/12/2026 07.45.00 WIB"), **Aktivitas** (label Indonesia; aksi gagal/diblokir merah + ikon silang), **Pengguna** (nama, username · peran; "Tidak dikenal" untuk login gagal tanpa akun), **Rincian** (mis. "Username dicoba", "Alasan: kata sandi salah", "IP", "Perangkat" dipotong 60 karakter, teks lengkap di tooltip).
- **Endpoint:** API-22 `GET /api/admin/audit-logs?limit=25&offset=…&action=&date_from=&date_to=&q=`.
- **Tes:** `src/pages/AuditLogPage.test.tsx`, `src/pages/auditFormat.test.ts`, `src/lib/format.test.ts`, `src/components/DataTable.test.tsx`, `src/App.test.tsx`, `e2e/audit.spec.ts`.
- **Catatan HP:** tabel digulir menyamping di dalam kotaknya; kolom Waktu dan Aktivitas terlihat lebih dulu.

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f04-log-audit-terang-komputer.png) | ![](img/f04-log-audit-gelap-komputer.png) |
| HP | ![](img/f04-log-audit-terang-hp.png) | ![](img/f04-log-audit-gelap-hp.png) |

## S06 — Data Master, bagian Guru — F-05

- **Tujuan:** Admin TU mendaftarkan akun guru (nama, NIP, username, kata sandi awal), mengubah nama/NIP/status aktif, mengatur ulang kata sandi, dan menghapus akun yang salah dibuat. Kepala Sekolah melihat daftar saja.
- **Peran:** Admin TU (kelola), Kepala Sekolah (baca saja: tanpa tombol Tambah/Ubah/Hapus, ada keterangan "Mode baca saja"). Guru → "Akses ditolak". Server tetap menolak kepsek/guru (403).
- **Kode spesifikasi:** SB9-F-06, SB9-F-09, SDBM-UI-01, SDBM-UI-03, SDBM-UI-05.
- **Komponen** (`src/pages/DataMasterPage.tsx`, `TeachersSection.tsx`, `components/FormField.tsx`):
  - judul "Data Master" + penanda S06; **tab** "Guru & Karyawan" (sebelum D-58: "Guru"), "Kelas", "Siswa" (pola tab WAI-ARIA, panah kiri/kanan). isi tab Kelas dan Siswa dijelaskan di bagian F-06 di bawah;
  - pencarian "Cari nama, username, atau NBM" + pilihan "Status akun" (Semua/Aktif/Nonaktif) + tombol "Cari";
  - `DataTable` "Daftar guru, urut nama (N guru)", 25 baris per halaman. Kolom: **Nama** (dengan username di bawahnya; penanda pink "Kepala Sekolah" atau biru muda "Karyawan"), **NBM**, **Wali kelas** (nama kelas atau "Bukan wali kelas"), **Wajah** ("Sudah direkam" hijau + ikon centang / "Belum direkam"), **Status** (chip "Aktif" biru muda / "Nonaktif" bergaris abu), **Aksi** (hanya admin: "Ubah" dan "Hapus" merah, label pembaca layar "Ubah <nama>");
  - **formulir Tambah guru atau karyawan** (tombol "Tambah guru atau karyawan"): Nama lengkap, NBM (Nomor Baku Muhammadiyah), Peran (Guru / Kepala Sekolah / Karyawan, dengan petunjuk bahwa karyawan tidak memindai kartu siswa dan tidak bisa menjadi wali kelas), Username, Kata sandi awal (dengan petunjuk). Kolom wajib yang kosong ditandai merah "Kolom ini wajib diisi" (+ ikon) tanpa memanggil server. NBM/username yang sudah dipakai: pesan merah di atas formulir dan di bawah kolomnya, dan **formulir tetap terisi** (C200 UC-06);
  - **formulir Ubah data guru**: username ditampilkan "(tidak bisa diubah)", Nama lengkap, NBM, Peran, Kata sandi baru (boleh kosong), kotak centang "Akun aktif" (bila dicentang lepas, muncul petunjuk kuning "Perhatian: guru yang dinonaktifkan tidak bisa masuk…"). Hanya kolom yang berubah dikirim;
  - **konfirmasi hapus** (`role="alertdialog"`, garis merah): "Hapus guru <nama>?" + "Ya, hapus" / "Batal". Bila server menolak (wali kelas / punya riwayat), pesan merah dari server tampil dan tombol berganti menjadi **"Nonaktifkan saja"**;
  - pesan hijau setelah berhasil: "Berhasil: Guru <nama> ditambahkan", "Berhasil: Data guru <nama> disimpan", "Berhasil: Data guru dihapus", "Berhasil: <nama> dinonaktifkan".
- **Endpoint:** API-04 `GET /api/admin/teachers?q=&is_active=`, API-05 `POST /api/admin/teachers`, API-06 `PATCH /api/admin/teachers/{id}`, API-07 `DELETE /api/admin/teachers/{id}`.
- **Tes:** `src/pages/DataMasterPage.test.tsx` (16 tes), `src/auth/api.test.ts` (`field`), `e2e/teachers.spec.ts` (tambah dengan NIP ganda lalu berhasil, nonaktifkan, kepsek baca saja, guru ditolak, tombol ≥ 48 px di HP 360 px).
- **Catatan HP:** formulir menjadi satu kolom; tabel digulir menyamping di dalam kotaknya (Nama dan NIP terlihat lebih dulu, Aksi di ujung kanan).

Daftar guru:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f05-s06-guru-terang-komputer.png) | ![](img/f05-s06-guru-gelap-komputer.png) |
| HP | ![](img/f05-s06-guru-terang-hp.png) | ![](img/f05-s06-guru-gelap-hp.png) |

Formulir tambah: NIP sudah terdaftar, formulir tetap terisi:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f05-s06-form-terang-komputer.png) | ![](img/f05-s06-form-gelap-komputer.png) |
| HP | ![](img/f05-s06-form-terang-hp.png) | ![](img/f05-s06-form-gelap-hp.png) |

Hapus ditolak karena masih wali kelas, ditawarkan "Nonaktifkan saja":

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f05-s06-hapus-terang-komputer.png) | ![](img/f05-s06-hapus-gelap-komputer.png) |
| HP | ![](img/f05-s06-hapus-terang-hp.png) | ![](img/f05-s06-hapus-gelap-hp.png) |

---

## S06 — Data Master, bagian Kelas dan Siswa — F-06

- **Tujuan:** Admin TU mengelola kelas beserta wali kelasnya dan data siswa (tambah, ubah, pindah/lepas kelas, nonaktifkan, buat kartu QR baru, hapus), serta mengimpor ±180 siswa sekaligus dari CSV dengan laporan baris yang gagal. Kepala Sekolah melihat saja.
- **Peran:** Admin TU (kelola), Kepala Sekolah (baca saja: tanpa Tambah/Impor/Ubah/Hapus, ada keterangan "Mode baca saja"). Guru → "Akses ditolak". Server tetap menolak (403).
- **Kode spesifikasi:** SB9-F-06, SB9-F-04, SB9-D-02, SDBM-UI-01, SDBM-UI-03, SDBM-UI-05.
- **Komponen tab Kelas** (`src/pages/ClassesSection.tsx`):
  - keterangan "Setiap kelas punya satu wali kelas. Kelas urut tingkat lalu nama." + tombol "Tambah kelas";
  - `DataTable` "Daftar kelas (N kelas)": **Kelas**, **Tingkat** ("Kelas 4"), **Wali kelas** (wali nonaktif diberi tanda kuning "(nonaktif)"), **Siswa** ("28 siswa aktif" / "dari 30 siswa"), **Aksi** (admin);
  - **formulir Tambah kelas / Ubah data kelas**: Nama kelas (petunjuk "Contoh: 4A. Dipakai juga di kolom kelas berkas CSV siswa."), Tingkat (Kelas 1–6), Wali kelas (guru aktif dari API-04 "Nama (NBM)", tanpa akun karyawan (D-58); saat ubah, wali lama yang sudah nonaktif tetap tampil dengan "(nonaktif)"). Kolom kosong ditandai di perangkat; nama ganda ditandai dari server dan formulir tetap terisi;
  - **konfirmasi hapus** "Hapus kelas 4A?". Bila kelas masih punya siswa/riwayat sesi, pesan merah dari server tampil dan "Ya, hapus" dinonaktifkan.
- **Komponen tab Siswa** (`src/pages/StudentsSection.tsx`, `StudentImportPanel.tsx`):
  - filter "Cari nama atau NIS", "Kelas" (Semua kelas / per kelas), "Status siswa" (Semua/Aktif/Nonaktif) + "Cari"; mengganti filter kembali ke halaman 1;
  - tombol "Tambah siswa" dan "Impor CSV" (admin);
  - `DataTable` "Daftar siswa, urut nama (N siswa)", **25 baris per halaman dari server** (API-15 `limit`/`offset`): **Nama**, **NIS**, **Kelas** (atau "Tanpa kelas"), **Status**, **Aksi**;
  - **formulir Tambah siswa / Ubah data siswa**: NIS, Nama lengkap, Kelas. Saat ubah: pilihan "Tanpa kelas (lulus/pindah)", kotak centang "Siswa aktif" dan "Buat kartu QR baru (kartu hilang atau rusak)"; masing-masing memunculkan petunjuk kuning ("Perhatian: kartu lama tidak bisa dipindai lagi…", "Perhatian: siswa nonaktif tidak muncul di daftar absen kelas."). Kode kartu tidak pernah ditampilkan (D-36). NIS ganda: kolom NIS merah "NIS sudah terdaftar dalam basis data", isian tetap;
  - **konfirmasi hapus** "Hapus siswa <nama>?". Bila siswa punya riwayat absensi, tombol berganti **"Nonaktifkan saja"**;
  - **panel "Impor siswa dari CSV"**: petunjuk (judul kolom nis, nama, kelas; nama kelas sama dengan tab Kelas; Simpan Sebagai CSV dari Excel; koma atau titik koma; baris gagal dilaporkan, maks. 1 MB), tautan **"Unduh contoh CSV"** (`contoh-impor-siswa.csv`), isian "Berkas CSV", tombol "Unggah dan impor" / "Tutup". Tanpa berkas atau > 1 MB ditolak di perangkat. Hasil: hijau "Berhasil: 177 dari 180 baris diimpor", kuning "3 baris gagal diimpor. Perbaiki baris di bawah, lalu unggah ulang baris itu saja.", dan tabel **"Baris yang gagal diimpor"** (Baris, NIS, Nama, Kelas, Alasan merah). Daftar siswa dimuat ulang;
  - pesan hijau: "Berhasil: Kelas 4A ditambahkan", "Berhasil: Siswa <nama> ditambahkan", "Berhasil: Data siswa <nama> disimpan", "Berhasil: <nama> dinonaktifkan", dll.
- **Endpoint:** API-10..13 `/api/admin/classes`, API-15 `GET /api/admin/students?limit=25&offset=&q=&classroom_id=&is_active=`, API-16..18 `/api/admin/students`, API-19 `POST /api/admin/students/import` (multipart), API-04 `GET /api/admin/teachers?is_active=true` (pilihan wali).
- **Tes:** `src/pages/ClassesSection.test.tsx` (10), `src/pages/StudentsSection.test.tsx` (13), `src/pages/DataMasterPage.test.tsx` (tab F-06), `e2e/classes-students.spec.ts` (4).
- **Catatan HP:** filter dan formulir satu kolom; tabel digulir menyamping di dalam kotaknya; halaman tidak melebar (diuji di 360 px).

Tab Kelas:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f06-s06-kelas-terang-komputer.png) | ![](img/f06-s06-kelas-gelap-komputer.png) |
| HP | ![](img/f06-s06-kelas-terang-hp.png) | ![](img/f06-s06-kelas-gelap-hp.png) |

Tab Siswa (halaman 1 dari 7):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f06-s06-siswa-terang-komputer.png) | ![](img/f06-s06-siswa-gelap-komputer.png) |
| HP | ![](img/f06-s06-siswa-terang-hp.png) | ![](img/f06-s06-siswa-gelap-hp.png) |

Hasil impor CSV: 177 dari 180 baris masuk, 3 baris gagal dengan alasannya:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f06-s06-impor-terang-komputer.png) | ![](img/f06-s06-impor-gelap-komputer.png) |
| HP | ![](img/f06-s06-impor-terang-hp.png) | ![](img/f06-s06-impor-gelap-hp.png) |

---

## Pengaturan sekolah — F-07

- **Tujuan:** Admin TU mengatur titik sekolah dan radius absen, batas akurasi GPS, jam absen guru/siswa, zona waktu, ambang kemiripan wajah dan liveness, serta batas umur absen offline. Nilai ini dipakai fitur absen (F-10..F-12). Kepala Sekolah melihat saja.
- **Peran:** Admin TU (ubah), Kepala Sekolah (ringkasan baca saja + "Mode baca saja"), Guru → "Akses ditolak" (server juga 403).
- **Kode spesifikasi:** SB9-F-01, SB9-F-02, SB9-F-07, SDBM-UI-01, SDBM-UI-03.
- **Komponen** (`src/pages/SettingsPage.tsx`):
  - judul "Pengaturan", keterangan, dan "Terakhir diubah: 09/12/2026 08.00.00 WIB";
  - kartu **Lokasi sekolah**: Nama sekolah, Lintang (latitude), Bujur (longitude). Menempel "-7.2185, 112.7834" ke Lintang mengisi kedua kolom. Tombol **"Pakai lokasi saya sekarang"** (ikon penanda lokasi) membaca GPS perangkat: hijau "Lokasi terbaca (akurasi ±12 m)…", kuning bila akurasi lebih buruk dari batas, merah bila izin ditolak/GPS mati/waktu habis/browser tidak mendukung. Tautan **"Lihat di peta (OpenStreetMap, tab baru)"**. Radius absen (meter) dan Batas akurasi GPS (meter);
  - kartu **Jam absen**: Jam buka absen guru, Jam tutup absen guru, Guru terlambat setelah, Siswa terlambat setelah (pemilih jam bawaan perangkat, petunjuk "Waktu sekolah (WIB)"), Zona waktu (WIB/WITA/WIT), keterangan "Siswa yang tidak dipindai saat sesi ditutup dicatat **Alpa**";
  - kartu **Pengenalan wajah dan absen tanpa internet**: Ambang kemiripan wajah (mis. "0,60", koma desimal diterima), Ambang liveness, Batas umur absen offline (jam);
  - setiap kolom angka punya petunjuk rentang **dari server** (API-20 `limits`), mis. "Antara 10 dan 100 meter. Guru hanya bisa absen di dalam radius ini.";
  - tombol **"Simpan pengaturan"** dan **"Kembalikan"** (isi ulang nilai tersimpan). Nilai di luar batas ditandai merah per kolom tanpa memanggil server, dengan pesan merah di atas formulir; error dari server juga ditempel ke kolomnya. Berhasil: hijau "Berhasil: Pengaturan sekolah disimpan".
  - Kepala Sekolah: daftar ringkas (nama, titik, radius, akurasi, jam absen guru "06:00–09:00 WIB", batas terlambat, ambang, umur offline, status siswa tidak dipindai).
- **Endpoint:** API-20 `GET /api/admin/settings`, API-21 `PUT /api/admin/settings` (semua kolom).
- **Tes:** `src/pages/SettingsPage.test.tsx` (22 tes), `e2e/settings.spec.ts` (4 tes: radius 150 dan ambang 0,5 ditolak lalu simpan berhasil, "Pakai lokasi saya sekarang" dengan GPS tiruan, kepsek baca saja, HP 360 px).
- **Catatan:** pemilih jam memakai `<input type="time">`; formatnya mengikuti bahasa perangkat (HP berbahasa Indonesia biasanya menampilkan 24 jam; Chromium di tangkapan layar menampilkan "AM"). Nilai yang dikirim selalu `HH:MM`. Geolocation hanya jalan di HTTPS atau localhost.

Formulir Admin TU setelah "Pakai lokasi saya sekarang":

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f07-pengaturan-terang-komputer.png) | ![](img/f07-pengaturan-gelap-komputer.png) |
| HP | ![](img/f07-pengaturan-terang-hp.png) | ![](img/f07-pengaturan-gelap-hp.png) |

Radius 150 m dan ambang wajah 0,5 ditolak (batas C200):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f07-pengaturan-salah-terang-komputer.png) | ![](img/f07-pengaturan-salah-gelap-komputer.png) |
| HP | ![](img/f07-pengaturan-salah-terang-hp.png) | ![](img/f07-pengaturan-salah-gelap-hp.png) |

Kepala Sekolah (baca saja):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f07-pengaturan-kepsek-terang-komputer.png) | ![](img/f07-pengaturan-kepsek-gelap-komputer.png) |
| HP | ![](img/f07-pengaturan-kepsek-terang-hp.png) | ![](img/f07-pengaturan-kepsek-gelap-hp.png) |

---

## Rekam Wajah (guru) dan rekam/reset wajah di S06 Guru — F-09

- **Tujuan:** guru merekam sampel wajah awal sebelum absen masuk (C200 Fitur 9). Admin TU bisa merekam ulang atau mereset wajah guru dari Data Master.
- **Peran:** Guru (halaman `/guru/wajah`, wajahnya sendiri); Admin TU (tombol "Rekam"/"Reset" di kolom Wajah tabel guru S06); Kepala Sekolah hanya melihat status wajah.
- **Kode spesifikasi:** SB9-F-09, SB9-F-02, SB9-NF-05, SDBM-UI-04, SDBM-UI-01, SDBM-UI-03.
- **Komponen** (`src/pages/FaceEnrollPage.tsx`, `src/components/FaceCapture.tsx`, `src/pages/TeachersSection.tsx`):
  - judul "Rekam Wajah" dan keterangan "Yang disimpan hanya kode wajah terenkripsi, bukan foto";
  - status dari API-02: kuning "Wajah Anda belum direkam. Rekam wajah sebelum absen masuk." atau hijau "Wajah sudah direkam pada … WIB";
  - **kotak kamera** (`role="region"`, "Kotak kamera") setinggi **62vh** (≥ 60% tinggi layar, SDBM-UI-04) dengan gambar kamera depan dicerminkan dan **bingkai oval** garis putus-putus pink (penanda) berbingkai tipis warna latar agar terlihat di gambar terang maupun gelap;
  - petunjuk: "Posisikan wajah di dalam oval, lihat lurus ke kamera, pastikan cahaya dari depan, dan hanya Anda yang terlihat. Lepas masker dan kacamata hitam.";
  - tombol "Nyalakan kamera" → "Ambil 3 foto" + "Matikan kamera". Saat mengambil: "Foto 2 dari 3 — tahan posisi", lalu "Memeriksa dan menyimpan wajah…". Foto diambil tiap 0,7 detik sebagai JPEG;
  - hasil: hijau "Berhasil: Data wajah tersimpan" (kamera dimatikan), atau merah dengan pesan server (mis. "Gagal: Foto 2: Wajah terindikasi foto atau layar…", "Gagal: Wajah ini sudah terdaftar untuk guru lain…") dan kamera tetap menyala untuk mengulang;
  - pesan kamera: izin ditolak, kamera tidak ditemukan, kamera dipakai aplikasi lain, tanpa HTTPS;
  - guru yang sudah merekam: tombol merah "Hapus data wajah saya" → konfirmasi "Hapus data wajah Anda?";
  - S06 Guru (Admin TU): di kolom Wajah ada tombol "Rekam" (label pembaca layar "Rekam wajah <nama>") yang membuka panel "Rekam wajah <nama>" dengan komponen kamera yang sama, dan "Reset" (hanya bila sudah direkam) → konfirmasi "Reset data wajah <nama>?".
- **Endpoint:** API-02 `GET /api/auth/me` (status), API-25 `POST /api/teacher/face/enroll`, API-26 `DELETE /api/teacher/face`, API-08 `POST /api/admin/teachers/{id}/face`, API-09 `DELETE /api/admin/teachers/{id}/face`.
- **Tes:** `src/components/FaceCapture.test.tsx` (9), `src/pages/FaceEnrollPage.test.tsx` (3), `src/pages/TeachersFace.test.tsx` (3), `e2e/face.spec.ts` (2: kamera tiruan Chromium mengirim 3 JPEG sungguhan; HP 390×844 kotak kamera ≥ 60% tinggi layar, oval di tengah, tombol ≥ 48 px, tidak melebar).
- **Catatan:** kamera hanya jalan di HTTPS atau localhost. Tangkapan layar memakai kamera tiruan Chromium (pola hijau), bukan wajah orang.

Sebelum kamera dinyalakan (belum direkam):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f09-wajah-awal-terang-komputer.png) | ![](img/f09-wajah-awal-gelap-komputer.png) |
| HP | ![](img/f09-wajah-awal-terang-hp.png) | ![](img/f09-wajah-awal-gelap-hp.png) |

Kamera menyala dengan bingkai oval:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f09-wajah-kamera-terang-komputer.png) | ![](img/f09-wajah-kamera-gelap-komputer.png) |
| HP | ![](img/f09-wajah-kamera-terang-hp.png) | ![](img/f09-wajah-kamera-gelap-hp.png) |

Ditolak server (foto cetak/layar):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f09-wajah-ditolak-terang-komputer.png) | ![](img/f09-wajah-ditolak-gelap-komputer.png) |
| HP | ![](img/f09-wajah-ditolak-terang-hp.png) | ![](img/f09-wajah-ditolak-gelap-hp.png) |

---

## S02 Beranda Guru, S03 Absensi Guru, Riwayat Saya — F-10

- **Tujuan:** guru melihat status absen hari ini dan absen masuk dengan GPS + wajah dalam **≤ 3 langkah** dari beranda (SDBM-UI-02). Hanya absen masuk.
- **Peran:** Guru dan Karyawan (S02 Beranda); S03 dan Riwayat Saya juga Kepala Sekolah. Admin tidak punya menu ini (server 403).
- **Karyawan (D-58):** menu Beranda, Absen Masuk, Riwayat Saya, Rekam Wajah, Akun Saya. Beranda karyawan sama dengan guru **tanpa** kartu "Kelas wali" dan **tanpa** tombol "Pindai Kartu Siswa" (menu cepat dua kolom: Riwayat Saya, Rekam Wajah). Tangkapan layar di bawah adalah tampilan guru; tampilan karyawan hanya mengurangi dua bagian itu.
- **Kode spesifikasi:** SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SB9-F-05, SDBM-UI-02, SDBM-UI-03, SDBM-UI-04.
- **Alur (2 klik):** S02 **"Absen Masuk"** → S03 membaca lokasi otomatis → bila valid kamera depan menyala otomatis → **"Ambil Foto"** → hasil. Diuji Playwright (klik dihitung, lokasi valid ≤ 2 detik setelah klik).
- **Komponen S02** (`src/pages/TeacherHomePage.tsx`, API-23):
  - judul "Beranda" + S02, "Selamat datang, <nama> · Jumat, 11 Desember 2026";
  - kartu "Absen masuk hari ini": belum absen → tombol besar biru **"Absen Masuk"** (tautan ke S03) + "Absen dibuka 06.00–09.00 WIB, terlambat setelah 07.00."; sudah absen → hijau "Sudah absen masuk pukul 06.45 WIB (Hadir)" atau kuning "(Terlambat)"; wajah belum direkam → kuning + tombol "Rekam Wajah sekarang";
  - kartu "Kelas wali" (chip nama kelas atau "Bukan wali kelas.");
  - menu cepat: Pindai Kartu Siswa, Riwayat Saya, Rekam Wajah.
- **Komponen S03** (`src/pages/TeacherCheckInPage.tsx`, API-27 + API-29):
  - "1. Lokasi": "Mencari lokasi Anda…", lalu hijau "Lokasi valid: 30 m dari sekolah (batas 100 m)", atau merah: di luar radius (pesan C200 + jarak), GPS kurang akurat, izin lokasi ditolak, GPS mati, waktu habis — dengan tombol **"Ambil Lokasi Lagi"**; kamera tidak dibuka selama lokasi belum valid (C200 UC-02 6b);
  - "2. Foto wajah": komponen `FaceCapture` mode absen (1 foto, kamera menyala otomatis, tombol **"Ambil Foto"**, kotak 62vh + oval);
  - hasil: hijau "Berhasil: Absen masuk tercatat pukul 06.45 WIB (Hadir)" + "Kembali ke Beranda"; merah dari server (wajah tidak cocok, anti-spoofing, nonce, jam) dengan kamera tetap menyala dan **nonce baru diambil otomatis** untuk mencoba lagi;
  - sudah absen → layar terkunci dengan jam absen (C200 UC-02 2a); wajah belum direkam → arahkan ke Rekam Wajah.
- **Riwayat Saya** (`src/pages/TeacherHistoryPage.tsx`, API-28): filter "Dari tanggal" / "Sampai tanggal" + "Tampilkan", rentang yang ditampilkan, tabel "Riwayat absen masuk" (Tanggal, Jam masuk WIB, Status hijau/kuning bertulisan, Jarak, Cara Online/Tanpa internet), 25 baris per halaman.
- **Endpoint:** API-23 `GET /api/teacher/me`, API-27 `GET /api/teacher/attendance/today`, API-29 `POST /api/teacher/attendance/check-in`, API-28 `GET /api/teacher/attendance/history`.
- **Tes:** `src/pages/TeacherHomePage.test.tsx` (4), `TeacherCheckInPage.test.tsx` (8), `TeacherHistoryPage.test.tsx` (2), `src/lib/geo.test.ts` (3), `e2e/checkin.spec.ts` (3: alur 2 klik + lokasi ≤ 2 s, luar radius tanpa kamera, HP 390×844).
- **Catatan:** jarak di layar dihitung perangkat (haversine yang sama dengan server); keputusan akhir tetap di server. Lokasi dan kamera hanya jalan di HTTPS atau localhost. Tangkapan layar memakai GPS dan kamera tiruan Chromium.

S02 Beranda Guru (belum absen):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f10-s02-beranda-terang-komputer.png) | ![](img/f10-s02-beranda-gelap-komputer.png) |
| HP | ![](img/f10-s02-beranda-terang-hp.png) | ![](img/f10-s02-beranda-gelap-hp.png) |

S03 lokasi valid, kamera menyala:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f10-s03-kamera-terang-komputer.png) | ![](img/f10-s03-kamera-gelap-komputer.png) |
| HP | ![](img/f10-s03-kamera-terang-hp.png) | ![](img/f10-s03-kamera-gelap-hp.png) |

S03 di luar radius:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f10-s03-luar-radius-terang-komputer.png) | ![](img/f10-s03-luar-radius-gelap-komputer.png) |
| HP | ![](img/f10-s03-luar-radius-terang-hp.png) | ![](img/f10-s03-luar-radius-gelap-hp.png) |

Riwayat Saya:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f10-riwayat-terang-komputer.png) | ![](img/f10-riwayat-gelap-komputer.png) |
| HP | ![](img/f10-riwayat-terang-hp.png) | ![](img/f10-riwayat-gelap-hp.png) |

---

## Absen tanpa internet: S03 offline, S02, S01, `/absen-offline` — F-11

- **Tujuan:** guru tetap bisa absen masuk saat internet sekolah mati; absen disimpan di HP (pesan **kuning**) lalu dikirim otomatis saat online, dan hasilnya tampil di Beranda. Rincian teknis: `docs/frontend/offline.md`.
- **Peran:** Guru. `/absen-offline` bisa dibuka tanpa login oleh guru yang pernah masuk di HP itu (sesi habis saat tidak ada internet).
- **Kode spesifikasi:** SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05, SB9-NF-07, SDBM-UI-02, SDBM-UI-03, SDBM-UI-04.
- **S03 mode tanpa internet** (`src/pages/OfflineCheckIn.tsx`, dipakai di S03 dan `/absen-offline`):
  - banner kuning "Tidak ada internet. Absen dicek di HP, disimpan sementara, lalu dikirim otomatis saat online." dan masa berlaku data offline;
  - langkah sama dengan online (lokasi otomatis, kamera otomatis, "Ambil Foto"); wajah dicek di HP;
  - berhasil: kuning "Tersimpan di HP pukul 06.45 WIB. Absen akan dikirim otomatis saat ada internet." + "Kembali ke Beranda"; layar tetap di mode ini walau koneksi kembali;
  - ditolak di HP: merah dengan pesan C200 (wajah tidak cocok, anti-spoofing, di luar radius, dll.), tidak disimpan;
  - diblok: belum ada data offline, data kedaluwarsa, sudah ada absen offline hari ini (kuning), di luar jam absen, data tidak mencakup hari ini;
  - dipakai otomatis bila HP offline; bila online tetapi server tidak terjangkau, S03 menampilkan tombol "Absen tanpa internet".
- **S02 Beranda:** kartu **"Absen tanpa internet"** (`src/offline/OfflineStatusCard.tsx`): "Menyiapkan… (±41 MB, sekali saja)", hijau "Siap dipakai tanpa internet sampai <tanggal>.", kuning "N absen tanpa internet menunggu dikirim.", hasil sinkron terakhir (hijau diterima / merah "Absen tanpa internet <tanggal> ditolak: <alasan>"). Tanpa internet (API-23 gagal) Beranda tetap menampilkan kuning "Tidak ada internet. Anda tetap bisa absen tanpa internet." dan tombol "Absen Masuk".
- **S01:** bila HP menyimpan paket offline, di bawah formulir ada "Tidak ada internet? Guru yang pernah masuk di HP ini tetap bisa absen." + tombol **"Absen tanpa internet"** (`/absen-offline`).
- **Keluar:** mencoba mengirim antrean, lalu menghapus paket, antrean, dan pemberitahuan dari HP.
- **Endpoint:** API-31 (paket), API-30 (sinkron); tidak memanggil API saat offline.
- **Tes:** `src/pages/OfflineCheckIn.test.tsx` (10), `src/offline/OfflineProvider.test.tsx` (10), `src/offline/offline.test.ts` (11), `src/ml/engine.test.ts` (10), `src/ml/image.test.ts` (6), `e2e/offline.spec.ts` (2: mode pesawat → tersimpan kuning → tersinkron otomatis dengan mesin wajah browser sungguhan; PWA halaman masuk terbuka tanpa internet).
- **Catatan:** tangkapan layar memakai kamera tiruan yang memutar potret resmi domain publik dan jam browser 06.45 WIB.

S02 siap dipakai tanpa internet:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f11-s02-siap-terang-komputer.png) | ![](img/f11-s02-siap-gelap-komputer.png) |
| HP | ![](img/f11-s02-siap-terang-hp.png) | ![](img/f11-s02-siap-gelap-hp.png) |

S03 tersimpan di HP (kuning):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f11-s03-tersimpan-terang-komputer.png) | ![](img/f11-s03-tersimpan-gelap-komputer.png) |
| HP | ![](img/f11-s03-tersimpan-terang-hp.png) | ![](img/f11-s03-tersimpan-gelap-hp.png) |

S02 tanpa internet, 1 absen menunggu dikirim:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f11-s02-tanpa-internet-terang-komputer.png) | ![](img/f11-s02-tanpa-internet-gelap-komputer.png) |
| HP | ![](img/f11-s02-tanpa-internet-terang-hp.png) | ![](img/f11-s02-tanpa-internet-gelap-hp.png) |

S01 dengan tombol "Absen tanpa internet":

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f11-s01-tautan-terang-komputer.png) | ![](img/f11-s01-tautan-gelap-komputer.png) |
| HP | ![](img/f11-s01-tautan-terang-hp.png) | ![](img/f11-s01-tautan-gelap-hp.png) |

## S04 Pindai Kartu Siswa — F-12

- **Tujuan:** guru (wali kelas atau guru pengganti) mencatat kehadiran siswa dengan memindai kartu QR memakai kamera HP (SB9-F-03, SB9-C-02, C200 UC-03).
- **Peran:** guru. Admin TU tidak membuka sesi atau memindai (D-46).
- **Alur (2 klik dari Beranda, SDBM-UI-02):** S02 **"Pindai Kartu Siswa"** → pilih kelas **"Mulai Pindai"** → kamera belakang menyala otomatis dan setiap kartu langsung tercatat. Diuji Playwright (klik dihitung).
- **Pilih kelas** (`src/pages/StudentScanPage.tsx`, API-24 + API-33):
  - kartu per kelas: nama, badge pink **"Kelas wali"**, jumlah siswa, "Wali kelas: …" untuk kelas lain, status sesi hari ini;
  - tombol **"Mulai Pindai"** / "Lanjutkan Pindai", atau **"Lihat hasil"** bila sesi sudah ditutup;
  - tanpa internet: kuning "Tidak ada internet…" dan tombol **"Lanjutkan pindai <kelas>"** untuk sesi hari ini yang sudah tersimpan di HP.
- **Sesi pindai** (`src/pages/ScanSession.tsx`, API-35/36/37/38):
  - judul "Pindai Kartu Siswa — 4A" + S04, tanggal, pembuka sesi;
  - ringkasan berwarna: Hadir (hijau), Terlambat (kuning), Sakit/Izin (biru), Alpa (merah), Belum;
  - **pesan hasil pindai** di atas kamera (warna + ikon + teks, SDBM-UI-03):
    - hijau "Berhasil: Ahmad Fauzi (4A) tercatat Hadir pukul 06.50 WIB" + bunyi bip + getar;
    - merah "Gagal: Kode barcode tidak valid atau tidak terdaftar" (C200 Fitur 3) + nada rendah, tidak dicatat;
    - kuning "Peringatan: … sudah tercatat Hadir" (UC-03 6e–6f) + dua bip;
    - tanpa internet: kuning "Tersimpan di HP: … Dikirim otomatis saat ada internet.";
  - **kotak kamera** `QrScanner` 62vh (≥ 60% tinggi layar, SDBM-UI-04) dengan **bingkai persegi** pink putus-putus, teks "Arahkan kartu ke dalam kotak, jarak 10–30 cm";
  - "N pindaian menunggu internet" (kuning) bila antrean belum terkirim;
  - daftar **"Sudah dipindai"** (terbaru di atas, jam pindai);
  - **"Daftar siswa"** dengan pilihan status per siswa (ubah manual, API-37; butuh internet);
  - **"Tutup Sesi"** → panel konfirmasi "N siswa belum dipindai akan ditandai Alpa…" → **"Ya, tutup sesi"** (API-38). Setelah ditutup kamera hilang, status masih bisa diubah.
- **Endpoint:** API-24, API-33, API-35, API-36, API-37, API-38.
- **Tes:**
  - `src/pages/StudentScanPage.test.tsx` (11);
  - `src/components/QrScanner.test.tsx` (5);
  - `src/scan/scan.test.ts` (11), `decoder.test.ts` (6), `feedback.test.ts` (2);
  - `e2e/scan.spec.ts` (4), dengan kamera tiruan berisi kartu QR dan dekoder sungguhan:
    - ≤ 3 langkah, hijau/merah/kuning;
    - kotak ≥ 60% layar HP;
    - tanpa internet → kuning → terkirim otomatis;
    - ubah manual dan tutup sesi.
- **Catatan:** tangkapan layar memakai kartu QR uji (bukan data siswa asli) dan jam browser 06.50 WIB.

Pilih kelas:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f12-s04-kelas-terang-komputer.png) | ![](img/f12-s04-kelas-gelap-komputer.png) |
| HP | ![](img/f12-s04-kelas-terang-hp.png) | ![](img/f12-s04-kelas-gelap-hp.png) |

Memindai (2 kartu tercatat):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f12-s04-pindai-terang-komputer.png) | ![](img/f12-s04-pindai-gelap-komputer.png) |
| HP | ![](img/f12-s04-pindai-terang-hp.png) | ![](img/f12-s04-pindai-gelap-hp.png) |

Sesi ditutup (yang belum dipindai menjadi Alpa):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f12-s04-ditutup-terang-komputer.png) | ![](img/f12-s04-ditutup-gelap-komputer.png) |
| HP | ![](img/f12-s04-ditutup-terang-hp.png) | ![](img/f12-s04-ditutup-gelap-hp.png) |

## S07 Kartu QR Siswa — F-13

- **Tujuan:** Admin TU mencetak kartu presensi siswa: PDF A4, 8 kartu ukuran KTP per lembar, berisi kode QR yang dipindai di S04 (SB9-F-04, C200 Fitur 4, UC-04).
- **Peran:** Admin TU saja (Tabel 3.7). Kepala Sekolah dan Guru tidak punya menu ini, dan `/kartu-qr` menampilkan "Akses ditolak".
- **Komponen** (`src/pages/QrCardsPage.tsx`):
  - pilihan **Kelas** berisi "4A (10 siswa aktif)" (API-10);
  - **contoh kartu** `StudentCardPreview`:
    - meniru PDF: header biru dengan logo, garis pink, nama, NIS, badge pink "Kelas 4A", dan QR contoh;
    - **selalu warna cetak**, juga di mode gelap (kelas `.print-light`);
    - kode QR asli tidak pernah dikirim ke peramban (D-36);
  - keterangan "10 kartu = 2 lembar A4";
  - tombol **"Cetak Kartu Kelas (PDF)"** dan **"Cetak Kartu Terpilih (N)"**;
  - daftar siswa aktif dengan kotak centang dan **"Pilih semua"**, untuk kartu pengganti setelah "Buat kartu QR baru" di S06.
- **Setelah cetak:**
  - PDF langsung diunduh (`kartu-qr-4A.pdf` / `kartu-qr-4A-2-siswa.pdf`);
  - pesan hijau "Berhasil: 10 kartu (2 lembar A4) siap dicetak. Berkas … diunduh.";
  - **Pratinjau PDF** dalam bingkai, tombol **"Unduh lagi"**, dan petunjuk cetak skala 100%.
  - Saat PDF dibuat, tombol menampilkan "Membuat PDF…" dan tidak bisa ditekan.
- **Kelas tanpa siswa aktif (UC-04 2a–2b):** muncul "Perhatian: Belum ada data siswa pada kelas ini…" dan tombol cetak tidak aktif. Bila server tetap menolak, pesan merah dari server tampil ("Gagal: Tidak ada data siswa pada kelas yang dipilih").
- **Endpoint:** API-10, API-15 (`classroom_id`, `is_active=true`, `limit=200`), API-14 (lewat `apiDownload` / `useAuth().download`).
- **Tes:**
  - `src/pages/QrCardsPage.test.tsx` (8);
  - `src/auth/api.test.ts` (`apiDownload`, `filenameFrom`: 4);
  - `src/lib/download.test.ts` (1);
  - `src/theme/tokens.test.ts` (`.print-light`);
  - `src/auth/AuthProvider.test.tsx` (download 401);
  - `e2e/qr-cards.spec.ts` (5), dengan PDF contoh dari backend:
    - unduhan dengan nama berkas, berkas diawali `%PDF-`;
    - siswa terpilih;
    - kelas kosong;
    - Kepala Sekolah ditolak;
    - HP 360 px tanpa geser samping.
- **Catatan tangkapan layar:** Chromium headless tidak punya penampil PDF, jadi bingkai pratinjau kosong di gambar. Chrome dan Edge biasa menampilkan PDF di bingkai itu. Gambar lembar PDF asli ada di bawah (dibuat dari `e2e/fixtures/kartu-qr-contoh-4A.pdf`, kode contoh, bukan kartu siswa asli).

Pilih kelas dan siswa:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f13-s07-pilih-terang-komputer.png) | ![](img/f13-s07-pilih-gelap-komputer.png) |
| HP | ![](img/f13-s07-pilih-terang-hp.png) | ![](img/f13-s07-pilih-gelap-hp.png) |

PDF dibuat dan diunduh:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f13-s07-unduh-terang-komputer.png) | ![](img/f13-s07-unduh-gelap-komputer.png) |
| HP | ![](img/f13-s07-unduh-terang-hp.png) | ![](img/f13-s07-unduh-gelap-hp.png) |

Kelas tanpa siswa aktif:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f13-s07-kosong-terang-komputer.png) | ![](img/f13-s07-kosong-gelap-komputer.png) |
| HP | ![](img/f13-s07-kosong-terang-hp.png) | ![](img/f13-s07-kosong-gelap-hp.png) |

Hasil PDF (lembar 1, 8 kartu):

![Lembar PDF kartu QR](img/f13-pdf-kartu-lembar1.png)

---

## S08 Laporan Rekap Kehadiran dan Rekap Kelas (guru wali) — F-14

- **Tujuan:** melihat dan mengunduh rekap kehadiran guru dan siswa sebagai Excel atau PDF (SB9-F-05, SB9-D-08, C200 Fitur 5, UC-05). Unduh **≤ 2 klik** dari menu (SDBM-UI-05): rekap langsung tampil dengan periode bawaan, jadi cukup klik menu lalu "Unduh Excel"/"Unduh PDF".
- **Peran (Tabel 3.7):**
  - S08 `/laporan`: Admin TU (lihat, unduh, koreksi status siswa) dan Kepala Sekolah (lihat dan unduh, tanpa tombol koreksi);
  - Rekap Kelas `/guru/rekap`: guru, hanya kelas yang diwalikannya (API-39 hanya mengembalikan kelas wali; server menolak kelas lain dengan 403). Guru bukan wali melihat "Anda belum menjadi wali kelas…". Guru membuka `/laporan` → "Akses ditolak".
- **Komponen:**
  - `src/pages/ReportsPage.tsx`: judul + badge S08, tab **Guru**/**Karyawan**/**Siswa**/**Paling Awal** (pola tab WAI-ARIA, panah kiri/kanan). Panel yang sudah dibuka tetap terpasang agar filter tidak hilang saat berganti tab; rekap karyawan dan daftar kelas baru dimuat saat tabnya pertama dibuka.
  - **Tab Karyawan (D-59):** `TeacherReportPanel group="karyawan"`, isi dan perilaku sama dengan tab Guru, tetapi hanya akun karyawan: filter "Filter rekap karyawan", pilihan **Karyawan** ("Semua karyawan"), ringkasan "Ringkasan karyawan", tabel "Rekap kehadiran karyawan (N karyawan)", unduhan `rekap-karyawan-….xlsx/pdf` (API-40/41 `group=karyawan`). Tab Guru berisi guru dan Kepala Sekolah saja.
  - `src/pages/TeacherReportPanel.tsx` (tab Guru):
    - isian **Dari tanggal**/**Sampai tanggal** + tombol **Tampilkan** (bawaan: tanggal 1 bulan ini s.d. hari ini, diisi dari jawaban server);
    - rentang terbalik ditolak di peramban dengan pesan C200 "Gagal: Rentang tanggal awal tidak boleh melebihi tanggal akhir" (merah di bawah isian), tanpa memanggil server, dan tombol unduh tidak aktif;
    - pilihan **Guru** ("Semua guru" atau satu guru, langsung diterapkan) → tabel **Kehadiran harian <nama>** (tanggal, status berwarna + teks, jam masuk, cara absen Online/Tanpa internet);
    - periode panjang "1 Desember 2026 – 5 Desember 2026", "Hari efektif: N hari" dan penjelasan hari efektif (D-48);
    - chip ringkasan (Hadir, Terlambat, Alpa, Kehadiran %) dengan warna token + teks;
    - tabel **Rekap kehadiran guru** (25 baris per halaman): nama + badge pink "nonaktif", NBM, hari, hadir, terlambat, alpa, % (format "75,0%"), rata-rata jam masuk ("06.52").
  - `src/components/StudentReportPanel.tsx` (tab Siswa dan Rekap Kelas):
    - pilihan **Kelas** "4A (4 siswa aktif)" (otomatis terpilih bila hanya satu kelas, misalnya guru wali) dan **Bulan** (`<input type="month">`, langsung diterapkan);
    - "Desember 2026 · Wali kelas: …", rumus kehadiran, chip ringkasan enam status + %;
    - tabel **Rekap kehadiran siswa kelas 4A** (jumlah per status, hari, %);
    - tabel **Kehadiran per tanggal sesi**: tanggal, sesi Ditutup/"Masih dibuka" (kuning), tombol **Koreksi** (Admin TU dan guru; kolom ini di depan agar terlihat tanpa geser samping di HP), jumlah per status.
  - `src/components/SessionCorrection.tsx`: panel **Koreksi status dd/mm/yyyy** (muncul di bawah tabel, digulir ke layar dan judulnya mendapat fokus): satu pilihan **Status <nama siswa>** per siswa (API-34), perubahan langsung disimpan (API-37) dan dicatat di log audit oleh server, pesan hijau "Berhasil: Status … diubah menjadi Sakit", rekap dimuat ulang. Bila gagal: pesan merah dari server dan pilihan kembali ke status lama. Tombol **Tutup koreksi**. Ini menyelesaikan layar koreksi status Admin TU yang dijanjikan di F-12.
  - `src/components/ReportDownloads.tsx`: tombol **Unduh Excel** (utama) dan **Unduh PDF** (sekunder), teks "Menyiapkan Excel…" saat berjalan, pesan hijau "Berhasil: <nama berkas> diunduh" atau merah dari server; `SummaryChips`.
  - `src/lib/useFileDownload.ts` (unduh lewat `useAuth().download`, simpan dengan `saveFile`), `src/lib/reports.ts` (tipe, `percentText`, `monthLabel`, `shortDate`, pembentuk alamat API).
- **Data kosong (UC-05 4a–4b):** server menjawab `has_data: false` → pesan kuning "Data presensi tidak ditemukan pada periode ini…", tombol unduh tidak aktif. Bila server menolak unduhan (404 `no_data`), pesan merah tampil dan tidak ada berkas.
- **Unduhan** memakai periode/kelas/bulan yang **sedang tampil** (dari jawaban server), bukan isian yang belum diterapkan.
- **Endpoint:** API-39 (kelas), API-40/41 (guru, unduh), API-42/43 (siswa, unduh), API-34 dan API-37 (koreksi).
- **Tes:**
  - `src/pages/ReportsPage.test.tsx` (12), `src/pages/ClassRecapPage.test.tsx` (3), `src/lib/reports.test.ts` (3);
  - `e2e/reports.spec.ts` (6): unduh Excel 2 klik dari menu (berkas zip `PK`), rentang terbalik + detail harian, rekap siswa + unduh PDF + koreksi, bulan tanpa data, guru wali (dan ditolak di S08), HP 360 px tanpa geser samping + tombol ≥ 48 px.

Tab Guru (Kepala Sekolah) setelah unduh Excel:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f14-s08-guru-terang-komputer.png) | ![](img/f14-s08-guru-gelap-komputer.png) |
| HP | ![](img/f14-s08-guru-terang-hp.png) | ![](img/f14-s08-guru-gelap-hp.png) |

Tab Siswa (Admin TU) dengan panel koreksi:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f14-s08-siswa-terang-komputer.png) | ![](img/f14-s08-siswa-gelap-komputer.png) |
| HP | ![](img/f14-s08-siswa-terang-hp.png) | ![](img/f14-s08-siswa-gelap-hp.png) |

Rekap Kelas (guru wali):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f14-rekap-kelas-terang-komputer.png) | ![](img/f14-rekap-kelas-gelap-komputer.png) |
| HP | ![](img/f14-rekap-kelas-terang-hp.png) | ![](img/f14-rekap-kelas-gelap-hp.png) |

---

## S05 Dashboard — F-15

- **Tujuan:** Admin TU dan Kepala Sekolah memantau kehadiran hari ini (atau tanggal lain) dalam satu layar: guru, siswa per kelas, sesi kelas, dan tren % kehadiran harian bulan itu (SB9-F-05, C200 Fitur 5, mockup C300 Gambar 3.5 S05). Beranda setelah masuk untuk kedua peran.
- **Peran (Tabel 3.7):** Admin TU dan Kepala Sekolah; Guru tidak punya menu ini ("Akses ditolak").
- **Komponen** (`src/pages/DashboardPage.tsx`):
  - judul + badge S05, tanggal panjang "Jumat, 4 Desember 2026", keterangan "Data hari ini, diperbarui pukul 07.40 WIB (otomatis tiap menit)";
  - isian **Tanggal** (maks. hari ini), tombol **Hari ini** (saat melihat tanggal lain) dan **Muat ulang**. Saat melihat hari ini, data dimuat ulang otomatis tiap 60 detik;
  - keterangan saat jam absen masih buka: "Jam absen guru dibuka sampai 09.00. Guru dan karyawan yang belum absen belum dihitung Alpa.";
  - angka "guru" hanya guru dan Kepala Sekolah; karyawan dihitung terpisah (D-60);
  - **4 kartu ringkasan** (ikon pink, angka besar, keterangan):
    - **Guru hadir** "2/3", "0 terlambat · 66,7%";
    - **Guru belum absen hari ini** (selama jam absen buka) atau **Guru alpa**, "dari 3 guru";
    - **Siswa hadir** "2/5", "3 belum dipindai · 40,0%";
    - **Sesi kelas ditutup** "0/2", "1 masih dibuka · 1 belum dibuka";
  - **Progres per kelas**: kartu per kelas (nama, wali, status sesi Ditutup hijau / Masih dibuka kuning / Belum dibuka / Tidak ada sesi, bilah hijau % hadir, jumlah per status "1 hadir · 1 terlambat · 2 belum");
  - **Ringkasan siswa**: Hadir, Terlambat, Sakit, Izin, Alpa, Belum dipindai (titik warna + teks + angka);
  - **Guru belum absen**: nama + status (Belum absen kuning / Alpa merah, dengan ikon);
  - **Karyawan** (D-60): "Hadir 1/2 · 1 terlambat · 50,0%" lalu daftar karyawan yang belum absen/alpa dengan tampilan yang sama (`MissingList`). Tanpa karyawan yang dihitung: "Belum ada karyawan yang dihitung pada tanggal ini.";
  - **Tren kehadiran <bulan>** (`src/components/TrendChart.tsx`, Recharts, dimuat terpisah): garis Guru (primary, utuh), Karyawan (text-muted, titik-titik, hanya bila ada datanya; D-60), dan Siswa (accent, putus-putus), sumbu 0–100%, tooltip persen, tanpa animasi. Hari tanpa sesi kelas = celah pada garis siswa. **"Lihat angka per hari"** membuka tabel "Tren kehadiran harian" dengan kolom Tanggal, Guru, Karyawan, Siswa (pengganti grafik untuk pembaca layar);
  - **Aksi cepat** (navigasi): Admin TU → Data Master, Kartu QR, Laporan, Pengaturan; Kepala Sekolah → Laporan, Log Audit, Data Master.
- **Tanpa kegiatan pada tanggal itu:** pesan kuning "Data presensi tidak ditemukan pada tanggal ini…", kartu bernilai 0, kelas "Tidak ada sesi".
- **Endpoint:** API-44 `GET /api/dashboard/summary[?date=]`.
- **Tes:** `src/pages/DashboardPage.test.tsx` (15), `src/lib/dashboard.test.ts` (1, warna grafik dari token), `e2e/dashboard.spec.ts` (6: beranda setelah masuk, warna 3 garis = token terang dan gelap + tooltip, tanggal tanpa data + Hari ini, aksi cepat, HP 360 px).
- **Tangkapan layar** di bawah dibuat sebelum D-60 (belum ada panel Karyawan dan garis Karyawan).

Hari ini (jam absen masih buka):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f15-s05-hari-ini-terang-komputer.png) | ![](img/f15-s05-hari-ini-gelap-komputer.png) |
| HP | ![](img/f15-s05-hari-ini-terang-hp.png) | ![](img/f15-s05-hari-ini-gelap-hp.png) |

Tanggal tanpa kegiatan:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f15-s05-tanpa-data-terang-komputer.png) | ![](img/f15-s05-tanpa-data-gelap-komputer.png) |
| HP | ![](img/f15-s05-tanpa-data-terang-hp.png) | ![](img/f15-s05-tanpa-data-gelap-hp.png) |

## Peringkat datang paling awal: S05, S08 tab "Paling Awal", S02 — F-16

- **Tujuan:** menampilkan guru, karyawan (terpisah dari guru, D-60), dan siswa yang paling sering datang awal per minggu/bulan/semester. Kode spesifikasi sementara SB9-F-10 (D-03), aturan hitung D-50.
  - Datang awal = absen paling lambat batas terlambat.
  - Bila jumlah hari datang awal sama, rata-rata jam datang paling pagi di atas.
  - Bila masih sama persis, nomor peringkatnya sama.
- **Peran (Tabel 3.7, D-50):**
  - Admin TU dan Kepala Sekolah: S05 dan S08.
  - Guru: S02, berisi posisinya sendiri dan siswa kelas walinya. Nama guru lain tidak pernah ditampilkan.
  - Karyawan: S02, berisi posisinya sendiri di peringkat karyawan saja.
- **Komponen bersama** (`src/components/EarlyRank.tsx`):
  - `RankBadge`: nomor peringkat dalam lingkaran pink (`accent-soft`/`accent`), garis tepi `accent` untuk peringkat 1–3, `aria-label` "Peringkat 1";
  - `EarlyRankList`: daftar bernomor berisi nama, (kelas), dan "3/3 hari datang awal (100,0%) · rata-rata 06.35".

### S05 Dashboard — kartu "5 Guru Paling Awal", "5 Karyawan Paling Awal", dan "5 Siswa Paling Awal"
- Tiga panel di bawah tren (`EarlyPanel` di `src/pages/DashboardPage.tsx`; 2 kolom di layar sedang, 3 kolom di layar lebar), berisi bulan tanggal yang dilihat ("Desember 2026") dan lima teratas. Panel karyawan ditambahkan di D-60; tangkapan layar di bawah dibuat sebelumnya.
- Panel siswa memuat keterangan "Jam siswa = jam guru memindai kartu di kelas, bukan jam siswa tiba di sekolah."
- Tautan **"Lihat semua peringkat"** → `/laporan?tab=paling-awal`.
- Tanpa data: "Belum ada yang datang awal pada periode ini." Gagal dimuat: pesan merah di panel itu saja.
- **Endpoint:** API-45 `?type=teacher|employee|student&limit=5[&month=]`. `month` hanya dikirim bila tanggal yang dilihat ada di bulan lain.

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f16-s05-paling-awal-terang-komputer.png) | ![](img/f16-s05-paling-awal-gelap-komputer.png) |
| HP | ![](img/f16-s05-paling-awal-terang-hp.png) | ![](img/f16-s05-paling-awal-gelap-hp.png) |

### S08 Laporan — tab "Paling Awal"
- Tab ketiga di `src/pages/ReportsPage.tsx`. Bisa dibuka langsung lewat `?tab=paling-awal`. Panah kiri/kanan berpindah tab (berputar).
- Panel `src/components/EarlyArrivalsPanel.tsx`:
  - **filter:** Jenis peringkat (Guru/Karyawan/Siswa; Karyawan = `type=employee`, D-60), Periode (Mingguan/Bulanan/Semester), Bulan (maks. bulan berjalan), Kelas (khusus siswa: "Semua kelas" atau satu kelas). Data dimuat ulang setiap kali filter berubah;
  - rentang tanggal "1 Desember 2026 – 4 Desember 2026" dan aturan "Datang awal = absen paling lambat pukul 07.00 WIB (batas terlambat)…". Untuk siswa ditambah keterangan jam pindai;
  - **Unduh Excel / Unduh PDF** (API-46): semua yang diperingkat, ≤ 2 klik dari menu;
  - **grafik batang** 10 teratas (`src/components/EarlyChart.tsx`, Recharts, dimuat terpisah): hari datang awal per orang, angka di ujung batang, peringkat 1–3 pink;
  - **tabel**: Peringkat (badge), Nama, NBM/NIS, (Kelas), Hari datang awal, Hari hadir, % datang awal, Rata-rata jam datang; 25 baris per halaman, maks. 100 baris. Bila lebih: "Unduh Excel untuk daftar lengkap".
- Tanpa data: pesan kuning "Data presensi tidak ditemukan pada periode ini…", tombol unduh tidak aktif, tanpa grafik.
- **Endpoint:** API-39 (kelas), API-45 `limit=100`, API-46.

Peringkat guru:

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f16-s08-paling-awal-guru-terang-komputer.png) | ![](img/f16-s08-paling-awal-guru-gelap-komputer.png) |
| HP | ![](img/f16-s08-paling-awal-guru-terang-hp.png) | ![](img/f16-s08-paling-awal-guru-gelap-hp.png) |

Peringkat siswa (semua kelas):

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f16-s08-paling-awal-siswa-terang-komputer.png) | ![](img/f16-s08-paling-awal-siswa-gelap-komputer.png) |
| HP | ![](img/f16-s08-paling-awal-siswa-terang-hp.png) | ![](img/f16-s08-paling-awal-siswa-gelap-hp.png) |

### S02 Beranda Guru — "Datang paling awal bulan ini"
- Bagian baru di `src/pages/TeacherHomePage.tsx`:
  - **posisi sendiri:** "Peringkat 2 dari 5 guru" (karyawan: "Peringkat 1 dari 1 karyawan", D-60) + ringkasan, atau "Belum masuk peringkat…", atau "Belum ada absen masuk pada periode ini";
  - **per kelas wali:** "Kelas 4A: 5 siswa paling awal" + daftar, dan keterangan "Jam siswa = jam Anda memindai kartu di kelas…". Bukan wali kelas → hanya posisi sendiri.
- **Endpoint:** API-45 `?type=teacher` (karyawan: `?type=employee`; server hanya mengirim `me`) dan `?type=student&classroom_id=<kelas wali>&limit=5`.

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f16-s02-paling-awal-terang-komputer.png) | ![](img/f16-s02-paling-awal-gelap-komputer.png) |
| HP | ![](img/f16-s02-paling-awal-terang-hp.png) | ![](img/f16-s02-paling-awal-gelap-hp.png) |

- **Tes:**
  - `src/pages/ReportsEarly.test.tsx` (7), `DashboardPage.test.tsx` (+4), `TeacherHomePage.test.tsx` (+4), `src/lib/earlyArrivals.test.ts` (3);
  - `e2e/early-arrivals.spec.ts` (7): S05 (termasuk kartu dan panel karyawan) → S08, warna batang dan badge = token terang/gelap, siswa per kelas + unduh PDF, bulan tanpa data, HP 360 px, S02 guru wali;
  - tangkapan layar `e2e/screenshots-early.spec.ts`.

---

## Uji peramban dan aksesibilitas semua layar — F-19

Tidak ada layar baru. Semua layar di atas diperiksa ulang di **5 proyek Playwright**: Chromium, Firefox, WebKit (Safari), Pixel 5 (Android) dan iPhone 12 (iOS). Daftar tampilan dan backend tiruannya ada di `frontend/e2e/screens.ts`; pemeriksaannya di `frontend/e2e/accessibility.spec.ts` dan `camera.spec.ts`.

| Tampilan yang diuji | Path | Peran |
|---|---|---|
| S01 Halaman Masuk, dan dengan pesan gagal | `/masuk` | publik |
| S05 Dashboard | `/dashboard` | kepsek |
| S06 Data Master: Guru (30 guru, 2 halaman), formulir Tambah guru, Kelas, Siswa (172 siswa, 25 per halaman) | `/data-master` | admin |
| S07 Kartu QR | `/kartu-qr` | admin |
| S08 Laporan | `/laporan` | admin |
| Log Audit (60 baris, 25 per halaman) | `/log-audit` | kepsek |
| Pengaturan | `/pengaturan` | admin |
| Akun Saya | `/akun` | guru |
| S02 Beranda Guru | `/guru` | guru |
| S03 Absensi Guru (lokasi dalam radius) | `/guru/absen` | guru |
| S04 Pindai Kartu (pilih kelas), dan kotak bidik kamera | `/guru/pindai` | guru |
| Riwayat Saya, Rekap Kelas, Rekam Wajah (dan kotak bidik kamera) | `/guru/riwayat`, `/guru/rekap`, `/guru/wajah` | guru |
| Absen tanpa internet | `/absen-offline` | publik |
| Halaman tidak ditemukan | rute lain | admin |

Setiap tampilan diperiksa dengan:
- axe-core WCAG 2.1 AA di **mode terang dan gelap** (`data-theme` dicek sesuai mode);
- huruf ≥ 16 px;
- target sentuh ≥ 48×48 px dengan jarak ≥ 8 px;
- tanpa gulir samping di 360, 768 dan 1366 px (di proyek HP: lebar layarnya sendiri);
- tabel ≤ 25 baris.

Perubahan tampilan dari F-19 (kecil, tangkapan layar lama tetap mewakili):
- jarak antar menu samping 4 → 8 px;
- bingkai persegi S04 tetap persegi di layar lebar;
- wadah tabel yang bisa digeser kini menampilkan garis fokus saat dipilih dengan Tab;
- S02 menampilkan pesan kuning "HP ini belum bisa absen tanpa internet …" di HP tanpa WebAssembly SIMD (iOS < 16.4).
