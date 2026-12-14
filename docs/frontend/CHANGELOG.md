# CHANGELOG — Frontend

## 2026-12-09 — F-00 Penyiapan proyek
- Kerangka React 19 + Vite 8 + TypeScript (strict) + Tailwind CSS v4.
- Halaman sementara (`src/App.tsx`), `index.html` berbahasa Indonesia (`lang="id"`), huruf dasar 16 px.
- Proxy `/api` ke backend saat `npm run dev`; `.env.example`.
- Vitest + Testing Library + coverage v8 (minimal 70%); Playwright (Chromium).
- Laporan: [tasks/F-00-penyiapan-proyek.md](tasks/F-00-penyiapan-proyek.md)

## 2026-12-09 — F-01 Tema dan kerangka tampilan
- Token warna biru–pink–putih terang/gelap (`src/theme/tokens.ts` + variabel CSS); Tailwind hanya punya warna token; `text-xs`/`text-sm` dihapus.
- Mode gelap: ikut perangkat, tombol ganti manual, tersimpan di localStorage (try/catch), `public/theme-init.js` anti-kedip.
- Komponen `ThemeToggle`, `StatusMessage` (hijau/kuning/merah + ikon), `Button`, `DataTable` (maks. 25 baris), `Logo` (dengan pengganti), `Icon`.
- `AppShell` responsif dengan menu per peran; React Router; halaman sementara untuk semua menu; halaman pratinjau tema di `/`.
- **Tailwind diturunkan dari v4 ke v3.4** dan target build Safari 14 / iOS 14 (SB9-NF-15).
- Tes otomatis kontras, token, larangan warna langsung, ukuran huruf; Playwright untuk warna nyata, ukuran sentuh, dan tampilan HP; `npm run screenshots`.
- Laporan: [tasks/F-01-tema-dan-kerangka-tampilan.md](tasks/F-01-tema-dan-kerangka-tampilan.md)

## 2026-12-09 — F-03 Login dan hak akses
- Layar **S01 Halaman Masuk** (`/masuk`): logo, tombol tema, username/NIP + kata sandi (tombol tampilkan), pesan gagal merah dari server, pemberitahuan sesi berakhir kuning.
- `AuthProvider` (`src/auth/`): sesi disimpan di localStorage (try/catch), diperiksa ulang ke `/api/auth/me`, keluar otomatis saat token habis atau ditolak; `apiRequest` dengan pesan error bahasa Indonesia dan batas waktu 15 detik.
- Semua halaman wajib login (`RequireAuth`); beranda per peran (admin/kepsek → Dashboard, guru → Beranda); halaman di luar menu peran → "Akses ditolak" (`RequireRole`).
- Menu disesuaikan dengan Tabel 3.7 C300: kepsek + Data Master & Pengaturan (baca), guru + Riwayat Saya & Rekap Kelas, semua + **Akun Saya** (ganti kata sandi, API-03). Nama pengguna dan tombol **Keluar** di menu.
- Halaman pratinjau tema dipindah dari `/` ke `/pratinjau`.
- `StatusMessage` tidak menggandakan label "Gagal:" untuk pesan server; ikon baru `eye`, `eye-off`, `logout`.
- Laporan: [tasks/F-03-login-dan-hak-akses.md](tasks/F-03-login-dan-hak-akses.md)

## 2026-12-09 — F-04 Log audit
- Halaman **Log Audit** (`/log-audit`, Admin TU dan Kepala Sekolah): tabel 25 baris dari API-22, filter jenis aktivitas / tanggal / pencarian, waktu dalam WIB, aksi gagal ditandai merah + ikon, rincian berbahasa Indonesia, tanpa tombol ubah/hapus.
- `DataTable` mendukung halaman dari server (`serverPagination`).
- `src/lib/format.ts`: `formatDateTime`, `timeZoneLabel` (WIB/WITA/WIT).
- Playwright memakai locale `id-ID` dan zona `Asia/Jakarta`.
- Perbaikan: sisa tabel layar lama yang terduplikasi di `docs/frontend/screens.md` dihapus.
- Laporan: [tasks/F-04-log-audit.md](tasks/F-04-log-audit.md)

## 2026-12-09 — F-05 Kelola guru (S06 bagian Guru)
- Layar **S06 Data Master** (`/data-master`) dengan tab Guru / Kelas / Siswa. Bagian Guru selesai; Kelas dan Siswa dibangun di F-06.
- Daftar guru (API-04): cari nama/username/NIP, filter status, kolom NIP, wali kelas, status wajah, status akun; 25 baris per halaman.
- Admin TU: tambah guru (API-05), ubah nama/NIP/status/kata sandi (API-06, hanya kolom yang berubah dikirim), hapus dengan konfirmasi (API-07). Bila hapus ditolak, tersedia tombol "Nonaktifkan saja". Kepala Sekolah: baca saja.
- Komponen baru `FormField` (pesan salah per kolom: merah + ikon + teks, `aria-invalid`, `aria-describedby`) dan `Button variant="danger"`.
- `ApiError.field`: kolom yang disebut server ditandai, formulir tetap terisi (C200 UC-06).
- Tangkapan layar terang/gelap `docs/frontend/img/f05-s06-*`.
- Laporan: [tasks/F-05-kelola-guru.md](tasks/F-05-kelola-guru.md)

## 2026-12-09 — F-06 Kelola kelas dan siswa (S06 bagian Kelas dan Siswa)
- Tab **Kelas** (API-10..13): tabel kelas urut tingkat lalu nama dengan wali kelas dan jumlah siswa aktif/total; tambah/ubah (Nama kelas, Tingkat 1–6, Wali kelas dari guru aktif); hapus dengan konfirmasi (ditolak bila masih ada siswa/riwayat).
- Tab **Siswa** (API-15..18): daftar 25 baris per halaman dari server, filter cari nama/NIS, kelas, status; tambah/ubah (pindah atau lepas kelas, nonaktifkan, "Buat kartu QR baru"); hapus dengan "Nonaktifkan saja" bila siswa punya riwayat. Kode kartu tidak pernah ditampilkan.
- Panel **Impor siswa dari CSV** (API-19): petunjuk, contoh CSV yang bisa diunduh, pemeriksaan berkas di perangkat (wajib, maks. 1 MB), hasil "Berhasil: X dari Y baris diimpor" dan tabel baris yang gagal beserta alasannya.
- Komponen bersama baru: `DeleteDialog`, `SelectField`, `MasterData` (`ActiveBadge`, `RowActions`, `ReadOnlyNote`, `CheckboxField`, `WarningHint`), `useApiResource`, `lib/forms.ts`; `TeachersSection` dipindah ke komponen ini tanpa mengubah perilaku.
- `request()` mengirim `FormData` tanpa `Content-Type` JSON (unggah berkas).
- Tangkapan layar terang/gelap `docs/frontend/img/f06-s06-*`.
- Laporan: [tasks/F-06-kelola-kelas-dan-siswa.md](tasks/F-06-kelola-kelas-dan-siswa.md)

## 2026-12-10 — F-07 Pengaturan sekolah
- Halaman **Pengaturan** (`/pengaturan`): titik sekolah (isian, tempel "lintang, bujur" dari peta, tombol "Pakai lokasi saya sekarang" dengan GPS perangkat, tautan "Lihat di peta" OpenStreetMap), radius, batas akurasi GPS, jam absen guru/siswa, zona waktu, ambang wajah dan liveness, batas umur absen offline.
- Pemeriksaan di perangkat memakai batas dari server (API-20 `limits`); nilai di luar batas C200 ditandai merah per kolom; error server ditempel ke kolomnya. Kepala Sekolah melihat ringkasan baca saja.
- Ikon baru `location`.
- Tangkapan layar terang/gelap `docs/frontend/img/f07-pengaturan-*`.
- Laporan: [tasks/F-07-pengaturan-sekolah.md](tasks/F-07-pengaturan-sekolah.md)

## 2026-12-10 — F-08 Mesin pengenalan wajah (tes kesamaan)
- Dependensi `onnxruntime-web` 1.20.1 (versi sama dengan ONNX Runtime Python), disiapkan untuk absen offline F-11. Belum diimpor aplikasi, jadi ukuran bundel tidak berubah.
- Tes `src/ml/parity.test.ts` (lingkungan Node): onnxruntime-web menghasilkan angka yang sama dengan ONNX Runtime Python untuk YuNet, SFace, dan MiniFASNetV2 (toleransi 0,001; terukur ≤ 3×10⁻⁶).
- `src/test/setup.ts` dilewati untuk tes tanpa DOM.
- CI frontend mengunduh model ONNX (`python -m sb9_ml.download`) sebelum tes.
- Laporan: [tasks/F-08-mesin-pengenalan-wajah.md](tasks/F-08-mesin-pengenalan-wajah.md)

## 2026-12-10 — F-09 Pendaftaran wajah guru
- Halaman **Rekam Wajah** (`/guru/wajah`): status dari API-02, kotak kamera 62vh dengan bingkai oval (SDBM-UI-04), ambil 3 foto JPEG dan kirim ke API-25, pesan hasil/penolakan dari server, hapus data wajah sendiri (API-26).
- Komponen `FaceCapture` (dipakai guru dan Admin TU) dan ikon `camera`.
- S06 Guru: tombol "Rekam" (API-08) dan "Reset" (API-09) di kolom Wajah untuk Admin TU.
- Tangkapan layar terang/gelap `docs/frontend/img/f09-wajah-*` (kamera tiruan Chromium).
- Laporan: [tasks/F-09-pendaftaran-wajah-guru.md](tasks/F-09-pendaftaran-wajah-guru.md)

## 2026-12-10 — F-10 Absen masuk guru online (S02, S03, Riwayat Saya)
- **S02 Beranda Guru** (`/guru`, API-23): status absen hari ini, tombol besar "Absen Masuk", jam absen, kelas wali, menu cepat.
- **S03 Absensi Guru** (`/guru/absen`, API-27/29): lokasi dibaca otomatis (jarak haversine di perangkat), kamera otomatis bila lokasi valid, "Ambil Foto" → hasil hijau/merah; nonce baru otomatis setelah gagal; layar terkunci bila sudah absen. Absen ≤ 3 langkah (2 klik) dari Beranda.
- **Riwayat Saya** (`/guru/riwayat`, API-28): 30 hari terakhir, filter tanggal.
- `FaceCapture` mendukung `count` dan `autoStart`; `ButtonLink`; `formatTime`, `formatLongDate`, `hhmm`; `lib/geo.ts`.
- Tangkapan layar terang/gelap `docs/frontend/img/f10-*`.
- Laporan: [tasks/F-10-absen-masuk-guru-online.md](tasks/F-10-absen-masuk-guru-online.md)

## 2026-12-10 — F-11 Absen guru tanpa internet + sinkronisasi
- **PWA** (vite-plugin-pwa/Workbox): aplikasi tetap terbuka tanpa internet; wasm onnxruntime-web di `/ort/` ikut di-cache; model ONNX di Cache Storage setelah SHA-256 cocok.
- **Mesin wajah di browser** (`src/ml/image.ts`, `engine.ts`): deteksi, liveness, embedding, pencocokan dengan model ONNX yang sama, hasil sama dengan Python.
- **Dexie** (`src/offline/`): paket offline (kunci AES tidak bisa diekspor), antrean absen, hasil sinkron; `OfflineProvider` mengirim antrean dan memperbarui paket saat online (juga saat koneksi kembali dan tiap menit); "Keluar" menghapus data offline.
- **S03 tanpa internet** (pesan kuning, layar tetap di mode offline), **S02** kartu "Absen tanpa internet" dan Beranda tanpa internet, **S01** tombol "Absen tanpa internet", rute publik `/absen-offline`.
- Langkah lokasi dipindah ke `src/pages/checkinLocation.tsx` (dipakai online dan offline).
- Perbaikan tes lama yang membaca tabel sebelum data tiba (`AuditLogPage.test.tsx`, `TeacherHistoryPage.test.tsx`).
- Dokumen baru `docs/frontend/offline.md`; tangkapan layar `docs/frontend/img/f11-*`.
- Laporan: [tasks/F-11-absen-guru-tanpa-internet.md](tasks/F-11-absen-guru-tanpa-internet.md)

## 2026-12-10 — F-12 Sesi kelas dan pindai kartu siswa (S04)
- **S04** `/guru/pindai`:
  - pilih kelas (kelas wali di atas, guru pengganti bisa memilih kelas lain);
  - "Mulai Pindai" membuka sesi, lalu kamera belakang langsung menyala (2 klik dari Beranda).
- **`QrScanner`**:
  - kotak 62vh dengan bingkai persegi;
  - dekode QR dengan BarcodeDetector bila ada, selain itu **jsQR 1.4.0** (Apache-2.0);
  - kartu yang masih ditahan tidak dipindai dua kali.
- **Umpan balik:** hijau + bip + getar (tercatat), merah (kode tidak terdaftar, pesan C200), kuning (sudah tercatat / tersimpan di HP); bunyi Web Audio (`src/scan/feedback.ts`).
- **Tanpa internet:**
  - bundel sesi (hash kode kartu) dan antrean pindai di Dexie versi 2 (`scanBundles`, `scanQueue`);
  - dikirim otomatis saat online, berurutan dengan `OfflineProvider`.
- Ubah status manual per siswa dan "Tutup Sesi" dengan konfirmasi.
- Pesan kamera dipindah ke `src/lib/camera.ts` (dipakai `FaceCapture` dan `QrScanner`).
- `qrcode` 1.5.4 (devDependency) untuk membuat kartu QR di tes dan video kamera tiruan e2e.
- Tangkapan layar terang/gelap `docs/frontend/img/f12-*`.
- Laporan: [tasks/F-12-sesi-kelas-pindai-kartu.md](tasks/F-12-sesi-kelas-pindai-kartu.md)

## 2026-12-10 — F-13 Cetak kartu QR siswa
- Layar **S07 Kartu QR Siswa** (`/kartu-qr`, Admin TU), di `src/pages/QrCardsPage.tsx`:
  - pilih kelas;
  - contoh kartu;
  - daftar siswa aktif dengan pilihan "Pilih semua";
  - "Cetak Kartu Kelas (PDF)" dan "Cetak Kartu Terpilih (N)";
  - unduhan otomatis, pratinjau PDF, dan "Unduh lagi";
  - kelas tanpa siswa → tombol tidak aktif (UC-04 2a).
- `StudentCardPreview`: contoh kartu yang selalu berwarna cetak (`.print-light` di `src/index.css`).
- `apiDownload` + `filenameFrom` (`src/auth/api.ts`, bagian kirim dipakai bersama `apiRequest`); `useAuth().download` (401 → keluar); `saveFile` (`src/lib/download.ts`).
- `fetchMock` tes menerima isi mentah (`raw`).
- E2E `e2e/qr-cards.spec.ts` dengan PDF contoh `e2e/fixtures/kartu-qr-contoh-4A.pdf`.
- Tangkapan layar terang/gelap `docs/frontend/img/f13-*`.
- Laporan: [tasks/F-13-cetak-kartu-qr-siswa.md](tasks/F-13-cetak-kartu-qr-siswa.md)

## 2026-12-11 — F-14 Laporan rekap
- Layar **S08 Laporan Rekap Kehadiran** (`/laporan`, Admin TU dan Kepala Sekolah), `src/pages/ReportsPage.tsx`, tab Guru dan Siswa:
  - tab Guru (`TeacherReportPanel.tsx`): rentang tanggal (bawaan bulan ini), validasi rentang terbalik dengan pesan C200, pilihan guru → kehadiran harian, ringkasan, tabel 25 baris, unduh Excel/PDF (API-40/41);
  - tab Siswa (`StudentReportPanel.tsx`): kelas + bulan, rekap per siswa dan per tanggal sesi, unduh Excel/PDF (API-39/42/43).
- **Koreksi status siswa** per tanggal sesi (`SessionCorrection.tsx`, API-34 + API-37) untuk Admin TU dan guru; Kepala Sekolah hanya melihat. Menyelesaikan catatan F-12.
- Layar **Rekap Kelas** guru wali (`/guru/rekap`, `ClassRecapPage.tsx`): kelas wali langsung dipilih, unduh 2 klik dari menu.
- Komponen `ReportDownloads` + `SummaryChips`, hook `useFileDownload`, `src/lib/reports.ts`.
- Unduh ≤ 2 klik dari menu (SDBM-UI-05); data kosong → pesan kuning, tombol unduh tidak aktif (UC-05).
- Perbaikan tes lama: `App.test.tsx` (judul `/laporan` kini "Laporan Rekap Kehadiran"); `OfflineProvider.test.tsx` tidak lagi bergantung pada jam asli (gagal bila dijalankan tepat 11-12-2026).
- E2E `e2e/reports.spec.ts` dengan berkas contoh sintetis `e2e/fixtures/rekap-guru-contoh.xlsx`, `rekap-siswa-contoh.pdf`; tangkapan layar `docs/frontend/img/f14-*`.
- Laporan: [tasks/F-14-laporan-rekap.md](tasks/F-14-laporan-rekap.md)

## 2026-12-11 — F-15 Dashboard Admin/Kepala Sekolah
- Layar **S05 Dashboard** (`/dashboard`, Admin TU dan Kepala Sekolah), `src/pages/DashboardPage.tsx`, dari API-44:
  - 4 kartu ringkasan (guru hadir, guru belum absen/alpa, siswa hadir, sesi kelas ditutup);
  - progres per kelas, ringkasan siswa, daftar guru yang belum absen;
  - grafik tren % kehadiran harian guru dan siswa bulan itu (`TrendChart.tsx`, Recharts, warna dari token, dimuat terpisah) + tabel angka per hari;
  - aksi cepat per peran; pilih tanggal, Hari ini, Muat ulang, muat ulang otomatis tiap menit saat melihat hari ini.
- Dependensi baru: `recharts` 3.11.0 (MIT) dan `react-is` 19.3.1 (disamakan dengan versi React, dibutuhkan Recharts).
- Ikon baru `users`, `student`, `calendar`, `chevron-right`.
- E2E `e2e/dashboard.spec.ts`; tangkapan layar `docs/frontend/img/f15-*`.
- Laporan: [tasks/F-15-dashboard.md](tasks/F-15-dashboard.md)

## 2026-12-11 — F-16 Peringkat datang paling awal
- **S05 Dashboard:** panel "5 Guru Paling Awal" dan "5 Siswa Paling Awal" (API-45 `limit=5`, bulan tanggal yang dilihat), tautan "Lihat semua peringkat" ke S08.
- **S08 Laporan:** tab ketiga **"Paling Awal"** (`EarlyArrivalsPanel.tsx`, bisa dibuka lewat `?tab=paling-awal`):
  - filter jenis/periode/bulan/kelas;
  - grafik batang 10 teratas (`EarlyChart.tsx`, Recharts, warna token, dimuat terpisah);
  - tabel dengan badge peringkat pink;
  - unduh Excel/PDF (API-46);
  - keterangan jam pindai siswa.
- **S02 Beranda Guru:** "Datang paling awal bulan ini": posisi guru itu sendiri, dan 5 siswa paling awal per kelas wali.
- Komponen `RankBadge`, `EarlyRankList`; `src/lib/earlyArrivals.ts`.
- Navigasi tab S08 kini berputar di antara tiga tab. Panel Siswa dan Paling Awal dipasang saat pertama kali dibuka.
- E2E `e2e/early-arrivals.spec.ts` dengan berkas contoh sintetis `e2e/fixtures/paling-awal-guru-contoh.xlsx`, `paling-awal-siswa-contoh.pdf`. API-45 juga ditiru di `e2e/dashboardHelpers.ts`. Tangkapan layar `docs/frontend/img/f16-*`.
- Laporan: [tasks/F-16-peringkat-paling-awal.md](tasks/F-16-peringkat-paling-awal.md)

## 2026-12-11 — F-17 Pengamanan (CSP)
- `src/security/headers.ts`: satu sumber CSP, header keamanan, dan `Permissions-Policy` (kamera dan lokasi hanya untuk domain sendiri). Nilainya sama persis dengan contoh Nginx `backend/deploy/nginx/sb9.conf.example` (dicek tes).
- CSP tanpa `'unsafe-inline'`/`'unsafe-eval'`. Yang diizinkan hanya `'wasm-unsafe-eval'` (onnxruntime), `blob:` (pratinjau PDF, kamera), dan `data:` (QR).
- Plugin `sb9-security-policy` (`vite.config.ts`): CSP `<meta>` tepat setelah `<meta charset>` di `index.html` hasil build, dan header keamanan di `vite preview`. `npm run dev` tanpa CSP (HMR).
- E2E:
  - semua spesifikasi memakai `test` dari `e2e/test.ts`, yang fixture otomatisnya menggagalkan tes bila ada pelanggaran CSP;
  - `e2e/security.spec.ts`: header, posisi `<meta>`, skrip sebaris dan `fetch` ke luar diblokir.
- Error 422 seragam dari backend (F-17) ditampilkan apa adanya beserta kolomnya. Bentuk lama tetap didukung.
- Tidak ada layar baru atau perubahan tampilan.
- Laporan: [tasks/F-17-pengamanan.md](tasks/F-17-pengamanan.md)

## 2026-12-11 — F-19 Uji browser dan aksesibilitas
- Playwright 5 proyek: Chromium, Firefox, WebKit (Safari), Pixel 5 (Android), iPhone 12 (iOS). CI memasang ketiga peramban.
- `e2e/accessibility.spec.ts` + `e2e/screens.ts`: 20 tampilan, mode terang dan gelap. Diperiksa:
  - axe-core WCAG 2.1 AA;
  - huruf ≥ 16 px, target ≥ 48×48 px berjarak ≥ 8 px;
  - tanpa gulir samping di 360/768/1366 px, tabel ≤ 25 baris.
- `e2e/camera.spec.ts`: kotak bidik ≥ 60%, oval/persegi, kamera menyala di setiap peramban.
- Perbaikan aksesibilitas:
  - jarak menu samping 8 px;
  - grafik `aria-hidden` tanpa elemen yang bisa difokus;
  - tabel yang bisa digeser bisa difokus dengan papan ketik.
- Perbaikan peramban:
  - S04 tidak lagi butuh `crypto.randomUUID` (Safari < 15.4);
  - absen tanpa internet dicek dulu dukungan WebAssembly SIMD, dengan pesan kuning untuk iOS < 16.4;
  - bingkai persegi S04 tetap persegi di layar lebar;
  - cadangan panduan kamera untuk Safari < 15;
  - CSP `frame-ancestors 'self'`, sehingga pratinjau PDF kartu QR jalan di Safari.
- `src/test/legacy-browsers.test.ts` menjaga target peramban lama. Protokol uji HP Android 9+/iOS 14+ sungguhan ada di laporan.
- Laporan: [tasks/F-19-uji-browser-dan-aksesibilitas.md](tasks/F-19-uji-browser-dan-aksesibilitas.md)

## 2026-12-11 — F-20 Deploy, cadangan, dan pindah server
- Tidak ada perubahan kode frontend. `frontend/dist` (`npm ci && npm run build`) kini ikut paket rilis `backend/deploy/release.sh` dan disajikan Nginx dari `/opt/sb9/frontend/dist` (`docs/backend/deployment.md`).
- Vitest 571 lulus setelah `npm ci` ulang.
- Laporan: [../backend/tasks/F-20-deploy-cadangan-pindah-server.md](../backend/tasks/F-20-deploy-cadangan-pindah-server.md)

## 2026-12-11 — Logo resmi sekolah, favicon, dan ikon aplikasi (F-01, D-13)
- Logo resmi SD Bahari Muhammadiyah 9 di `src/assets/logo-sd-bahari.png` (gambar dari pengguna; hanya luar oval dibuat transparan dan diperkecil ke 256×384 px). Tampil otomatis di S01, header semua layar, dan contoh kartu QR menggantikan lingkaran "SD BM9".
- Ikon tab peramban `public/favicon.png`, ikon PWA `icon-192.png`/`icon-512.png`, ikon layar utama iPhone `apple-touch-icon.png` (latar putih); `<link rel="icon">` dan `<link rel="apple-touch-icon">` di `index.html`.
- Manifest PWA dipindah ke `src/pwa/manifest.ts` (warna dari token, ikon 192/512).
- Tes: `src/brand.test.ts` (berkas logo dan ikon, ukuran, transparansi, manifest), `Logo.test.tsx` kini memastikan logo asli (bukan pengganti) yang tampil.
- S01: bingkai lingkaran biru (untuk pengganti lama) dihapus; logo oval tampil 112 px tanpa bingkai.
- Tangkapan layar di `docs/frontend/img/` dibuat ulang (e2e 5 peramban: 648 lulus; 1 gagal karena beban di Firefox, lulus 21/21 saat diulang sendiri).

## 2026-12-14 — Log audit: rincian kunci login (F-04, D-57)
- `src/pages/auditFormat.ts`: kunci `scope` (Jenis kunci: akun ini / seluruh jaringan) dan `attempts` (Penolakan ke) diterjemahkan ke bahasa Indonesia; keduanya tampil setelah `reason` pada baris `login_blocked`.
- Tidak ada layar baru dan tidak ada perubahan pemanggilan API; hanya label rincian.
- Tes: `src/pages/auditFormat.test.ts` (+1, 7 lulus).

## 2026-12-14 — Peran Karyawan dan NIP menjadi NBM (F-03, F-05, D-58)
- `src/layout/navigation.ts`, `src/auth/session.ts`: peran `karyawan` ("Karyawan"), menu Beranda, Absen Masuk, Riwayat Saya, Rekam Wajah, Akun Saya (tanpa Pindai Kartu dan Rekap Kelas). Absen tanpa internet juga aktif untuk karyawan (`OfflineProvider`).
- S02 Beranda: untuk karyawan kartu "Kelas wali" dan tombol "Pindai Kartu Siswa" tidak ditampilkan.
- S06 Data Master: tab "Guru & Karyawan", tombol/formulir "Tambah guru atau karyawan", pilihan peran Karyawan dengan petunjuk, penanda "Karyawan" di daftar. Pilihan wali kelas di tab Kelas tidak menawarkan karyawan.
- Label NIP diganti **NBM** di S01, Akun Saya, Data Master, rekap guru S08, peringkat, dan rincian Log Audit.
- Tes: `AppShell.test.tsx` (+1), `session.test.ts` (+1), `TeacherHomePage.test.tsx` (+1), `DataMasterPage.test.tsx` (+1), `ClassesSection.test.tsx`, `AccountPage.test.tsx`, `auditFormat.test.ts`; e2e diperbarui ke label NBM dan tombol baru.
- Laporan: [tasks/F-03-peran-karyawan-dan-nbm.md](tasks/F-03-peran-karyawan-dan-nbm.md)

## 2026-12-14 — Tab Karyawan di S08 Laporan (F-14, D-59)
- `src/pages/ReportsPage.tsx`: tab **Karyawan** (Guru, Karyawan, Siswa, Paling Awal); panel dimuat saat tab pertama dibuka.
- `src/pages/TeacherReportPanel.tsx`: properti `group` (`guru`/`karyawan`) untuk teks, id isian, dan nama berkas; `src/lib/reports.ts`: `group=karyawan` di jalur API-40/41.
- Tes: `ReportsPage.test.tsx` (+2, urutan tab), `ReportsEarly.test.tsx` (urutan tab). Saat pertama dijalankan 3 gagal. e2e `reports.spec.ts` 18 lulus.

## 2026-12-14 — Dashboard dan peringkat karyawan terpisah (F-15, F-16, D-60)
- S05: panel **Karyawan** (hadir, terlambat, %, daftar alpa/belum absen), kolom dan garis Karyawan di tren (token `text-muted`, titik-titik), kartu **5 Karyawan Paling Awal**.
- S08 tab Paling Awal: jenis **Karyawan** (`type=employee`), kolom NBM.
- S02 karyawan: posisi di peringkat karyawan ("Peringkat N dari M karyawan").
- Tes: `DashboardPage.test.tsx` +5, `ReportsEarly.test.tsx` +1, `TeacherHomePage.test.tsx` +1, `earlyArrivals.test.ts`, `dashboard.test.ts`; e2e `dashboard.spec.ts`, `early-arrivals.spec.ts`. Saat pertama dijalankan 8 gagal.
- Laporan: [tasks/F-03-peran-karyawan-dan-nbm.md](tasks/F-03-peran-karyawan-dan-nbm.md)
