# BUILD_PLAN.md — Apa Saja yang Harus Dibangun

Proyek: **Sistem Informasi Kehadiran Terintegrasi SD Bahari Muhammadiyah 9**
Desain terpilih (C300, skor 4,80): **A1 — aplikasi web lewat browser HP guru dan komputer sekolah**, tanpa instalasi.

Baca `AGENTS.md` dulu. Repo dan dokumentasi dipisah menjadi **backend**, **frontend**, dan **ML**. Setiap fitur dikerjakan **satu per satu dengan tes lebih dulu**, dan **wajib punya dokumentasi** di bagian yang disentuh; fitur tanpa dokumentasi dianggap belum selesai.

---

## A. Gambaran isi sistem

### Pengguna dan peran
| Peran | Yang dilakukan |
|---|---|
| Admin TU (`admin`) | Kelola guru, kelas, siswa, pengaturan; cetak kartu QR; unduh laporan; lihat log audit |
| Kepala Sekolah (`kepsek`) | Pantau dashboard, lihat dan unduh laporan, lihat log audit |
| Guru (`guru`) | Daftar wajah, absen masuk (GPS + wajah), buka sesi kelas, pindai kartu siswa |
| Siswa | Tidak punya akun; hanya dipindai kartunya (SB9-C-02) |

### Komponen (C300 3.1)
| Komponen | Keterangan |
|---|---|
| Browser HP Guru | Absen wajah + GPS, pindai kartu siswa |
| Penyimpanan sementara browser HP | Antrean hasil pindai saat sinyal lemah (IndexedDB) |
| Browser Komputer Sekolah | Halaman Admin TU dan Kepala Sekolah |
| Server Aplikasi Web | REST API `/api`, JWT, HTTPS |
| Layanan Pencocokan Wajah (AI) | Deteksi wajah, liveness, embedding, cosine similarity |
| Database Sekolah | MySQL/MariaDB |

### Tumpukan teknologi (ditetapkan)

| Bagian | Teknologi | Dipakai untuk |
|---|---|---|
| Backend | Python 3.11, **FastAPI**, Uvicorn/Gunicorn, Pydantic v2 | REST API `/api` (gaya path C300 seperti `/{teacher_id}` cocok dengan FastAPI) |
| Database | **MySQL 8 / MariaDB 10.6+**, SQLAlchemy 2, Alembic | 12 tabel C300 + migrasi |
| Login & keamanan | PyJWT, argon2 (passlib), `cryptography` AES-256-GCM | JWT Bearer, hash password, enkripsi embedding wajah |
| Wajah di server | **ONNX Runtime** (CPU) + model InsightFace ringan (deteksi SCRFD + embedding MobileFaceNet) + model liveness pasif MiniFASNet (ONNX) | Pendaftaran wajah, absen online, cek ulang |
| Wajah di browser (absen offline) | **onnxruntime-web** dengan **model ONNX yang sama persis** dengan server | Absen guru tanpa internet (F-11) |
| Frontend | **React + Vite + TypeScript**, Tailwind CSS (tema biru–pink–putih sesuai logo, mode gelap; token di `AGENTS.md` bagian 5), React Router | Layar S01–S08 |
| Offline / PWA | vite-plugin-pwa (Workbox), **Dexie** (IndexedDB) | Antrean absen guru dan hasil pindai siswa saat tidak ada internet |
| Pemindai QR | `@zxing/browser` atau `html5-qrcode` | Layar S04 |
| Grafik | Recharts | Dashboard S05 dan peringkat datang paling awal |
| PDF / Excel / QR | WeasyPrint atau ReportLab, openpyxl, `segno` | Kartu QR A4, laporan rekap |
| Pengujian | pytest + httpx + coverage, Vitest, Playwright, Locust | Tes unit/API, tes UI lintas browser, uji beban 50 pengguna |
| Server | **VPS Linux Ubuntu 22.04 LTS** (sesuai SB9-NF-16), Nginx, Let's Encrypt (HTTPS), layanan systemd (bukan Docker Compose, D-54), timer cadangan harian `mysqldump` terenkripsi | Deploy dan cadangan harian |

Aturan penting tumpukan ini:
- Embedding dari browser dan server **harus berasal dari model ONNX yang sama** (versi dan pra-pemrosesan sama). Kalau berbeda, hasil cosine similarity tidak bisa dibandingkan dan absen offline akan salah.
- Model ONNX dimuat sekali saat aplikasi dimulai (bukan per permintaan) agar pencocokan ≤ 3 detik.

> Catatan risiko untuk F-00: C300 3.7 memakai paket *web hosting* Rp399.000/tahun, sedangkan C200 SB9-NF-16 menyebut VPS Ubuntu 22.04. FastAPI + ONNX Runtime butuh VPS (minimal ±2 vCPU / 2 GB RAM), umumnya tidak bisa di web hosting biasa. Cek harga VPS terbaru, pastikan total tetap ≤ Rp725.000/tahun (SB9-C-01), catat di `docs/decisions.md`, lalu perbarui C300 3.7.

### Angka target yang harus dipenuhi (dari C200)
| Kode | Target |
|---|---|
| SB9-F-01 / NF-01 | Radius ≤ 100 m, cek lokasi ≤ 2 detik |
| SB9-F-02 / NF-02 | Cosine similarity ≥ 0,60, pencocokan ≤ 3 detik |
| SB9-F-07 | Liveness ≥ 0,50, tingkat lolos palsu ≤ 2% |
| SB9-F-03 / NF-03 | Pindai kartu ≤ 1 detik pada jarak 10–30 cm |
| SB9-F-04 | PDF kartu A4, 8 kartu/lembar, ≤ 5 detik |
| SB9-F-05 | Unduh laporan Excel/PDF ≤ 4 detik |
| SB9-F-06 | Simpan/ubah data ≤ 1 detik |
| SB9-F-08 | Login sampai beranda ≤ 2 detik |
| SB9-F-09 | Daftar akun + rekam wajah ≤ 3 detik, NIP/username unik |
| SB9-NF-04 | 50 pengguna bersamaan |
| SB9-NF-09 | Aktif ≥ 99% pukul 06.00–17.00 WIB |
| SB9-NF-10 | Cadangan harian, pemulihan ≤ 2 jam |
| SB9-NF-11 | ≥ 100.000 data presensi/tahun tanpa melambat |
| SB9-NF-12 | Pengguna baru selesai absen/pindai ≤ 3 menit |
| SB9-NF-13 | SUS ≥ 75 dari ≥ 10 responden |
| SB9-NF-14 / SDBM-UI-01 | Kontras ≥ 4,5:1, huruf ≥ 16 px, tombol mudah disentuh |
| SB9-NF-15 | Chrome, Safari, Firefox; Android 9+ dan iOS 14+ |
| SB9-NF-16 | Pindah server ≤ 4 jam |
| SB9-NF-17 | Cakupan tes otomatis ≥ 70% |
| SDBM-UI-02 | Maksimal 3 langkah dari beranda sampai presensi tercatat |
| SDBM-UI-04 | Kotak kamera ≥ 60% layar dengan bingkai pemandu |
| SDBM-UI-05 | Responsif, maks. 25 baris/halaman, unduh rekap ≤ 2 klik |

---

## B. Daftar fitur (dikerjakan satu per satu)

Aturan urutan (lihat `AGENTS.md` bagian 4):
- Kerjakan **satu fitur sampai selesai** sebelum membuka fitur berikutnya.
- Di setiap fitur: **tulis tes dulu** (harus gagal), lalu bangun dengan urutan **ML → BE → FE**, sampai semua tes lulus.
- Dokumentasi ditulis terpisah di `docs/backend`, `docs/frontend`, dan `docs/ml` sesuai bagian yang disentuh.
- Centang `[x]` hanya jika tes lulus dan dokumentasi lengkap.

Label: **ML** = folder `ml/`, **BE** = folder `backend/`, **FE** = folder `frontend/`.

### Fase 0 — Fondasi

- [x] **F-00 Penyiapan proyek** (2026-12-09; keputusan hosting masih terbuka, lihat `docs/decisions.md` D-09)
  - Tes dulu: tes contoh di tiga bagian; BE `GET /api/health` → 200.
  - BE: kerangka FastAPI, konfigurasi `.env`, linter (ruff), pytest + coverage.
  - FE: kerangka React + Vite + TypeScript + Tailwind, Vitest, Playwright.
  - ML: kerangka paket Python `ml/`, pytest, folder `ml/models/` untuk file ONNX (tidak di-commit jika besar; catat sumber dan hash di `docs/ml/models.md`).
  - Bersama: CI menjalankan tes ketiga bagian; `docs/traceability.md` berisi semua kode dari Tabel 1.1 C300; `docs/decisions.md` berisi keputusan di bagian D.
  - Cek kemampuan hosting (lihat catatan risiko di bagian A).
  - Spesifikasi: SB9-NF-16, SB9-NF-17

- [x] **F-01 Tema dan kerangka tampilan** (FE) (2026-12-09; logo asli belum ada, sementara pengganti — D-13)
  - Tes dulu: token warna terang/gelap ada dan dipakai; tombol ganti tema bekerja dan tersimpan; kontras semua pasangan token ≥ 4,5:1 (tes otomatis); huruf dasar ≥ 16 px.
  - FE: token warna biru–pink–putih dan mode gelap sesuai `AGENTS.md` bagian 5, logo sekolah di header, tata letak responsif, navigasi per peran, komponen pesan status (hijau/kuning/merah + ikon), tabel berhalaman 25 baris.
  - Dok: `docs/frontend/design-system.md` (palet, tipografi, komponen, contoh tangkapan layar terang dan gelap).
  - Spesifikasi: SB9-NF-14, SB9-NF-15, SDBM-UI-01, SDBM-UI-03, SDBM-UI-05

- [x] **F-02 Database dan migrasi** (BE) (2026-12-09; 11 tabel sesuai C300 — D-23; koordinat/jam sementara — D-21)
  - Tes dulu: migrasi naik/turun; constraint UNIQUE/CHECK/FK sesuai C300 ditolak bila dilanggar.
  - BE: 12 tabel C300 3.2; `school_settings` satu baris (`radius_m = 100`, `face_threshold = 0,60`, `liveness_threshold = 0,50`, `timezone = Asia/Jakarta`); seed satu akun admin.
  - Dok: `docs/backend/database.md`.
  - Spesifikasi: SB9-D-01..08, SB9-NF-11

### Fase 1 — Login dan data master

- [x] **F-03 Login dan hak akses** (BE + FE) (2026-12-09; matriks peran Tabel 3.5+3.7 — D-27; HTTPS di F-17/F-20)
  - Tes dulu: login benar/salah; token kedaluwarsa; setiap peran hanya bisa membuka endpoint sesuai Tabel 3.7 C300; login → beranda ≤ 2 detik (Playwright).
  - BE: API-01..03, hash argon2, JWT, middleware peran, pembatasan percobaan login.
  - FE: layar **S01** (logo, tema), simpan token, arahkan ke beranda sesuai peran.
  - Dok: `docs/backend/api.md`, `docs/backend/security.md`, `docs/frontend/screens.md` (S01).
  - Spesifikasi: SB9-F-08, SB9-C-01, SB9-NF-08

- [x] **F-04 Log audit** (BE + FE) (2026-12-09; tak terubah lewat penjaga ORM — D-32; hak DB per tabel di F-20)
  - Tes dulu: login berhasil/gagal tercatat; tidak ada endpoint hapus/ubah log; hanya admin/kepsek bisa membaca.
  - BE: layanan pencatat `audit_logs` (dipakai semua fitur berikutnya), API-22.
  - FE: halaman log audit (tabel 25 baris, filter).
  - Spesifikasi: SB9-NF-07

- [x] **F-05 Kelola guru** (BE + FE)
  - Tes dulu: NIP/username unik; hapus ditolak jika masih wali kelas/punya riwayat; simpan ≤ 1 detik; perubahan tercatat di audit log.
  - BE: API-04..07. FE: layar **S06** bagian Guru.
  - Spesifikasi: SB9-F-06, SB9-F-09

- [x] **F-06 Kelola kelas dan siswa** (BE + FE)
  - Tes dulu: `qr_token` acak unik; impor CSV 180 siswa dengan laporan baris gagal; aturan hapus sesuai C300.
  - BE: API-10..13, API-15..19. FE: layar **S06** bagian Kelas dan Siswa, unggah CSV.
  - Spesifikasi: SB9-F-06, SB9-F-04, SB9-D-02

- [x] **F-07 Pengaturan sekolah** (BE + FE)
  - Tes dulu: nilai di luar batas C200 ditolak (mis. radius > 100 m, ambang wajah < 0,60); perubahan tercatat.
  - BE: API-20/21. FE: halaman pengaturan (koordinat sekolah lewat peta/isian, jam absen, ambang).
  - Spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07

### Fase 2 — Presensi guru

- [x] **F-08 Mesin pengenalan wajah** (ML) — catatan: lolos palsu liveness ≤ 2% menunggu evaluasi data tim (D-41)
  - Tes dulu: 0 wajah ditolak; 2 wajah ditolak; foto cetak/layar ditolak liveness; dua foto orang yang sama → similarity ≥ 0,60; orang berbeda → < 0,60; waktu proses ≤ 3 detik di CPU; embedding hasil ONNX Runtime Python dan onnxruntime-web sama (selisih kecil, ambang ditulis di tes).
  - ML: deteksi wajah, liveness, embedding, cosine similarity, enkripsi/dekripsi embedding AES-256; antarmuka `detect`, `check_liveness`, `embed`, `compare` ditulis di `docs/ml/interface.md`; ekspor model yang sama untuk browser.
  - Dok: `docs/ml/models.md` (sumber, versi, lisensi, hash), `docs/ml/evaluation.md` (data uji, hasil, tingkat lolos palsu; target ≤ 2%).
  - Spesifikasi: SB9-F-02, SB9-F-07, SB9-NF-02, SB9-NF-05, SB9-NF-06

- [x] **F-09 Pendaftaran wajah guru** (ML + BE + FE)
  - Tes dulu: enroll berhasil mengubah `face_enrolled`; foto tidak tersimpan di disk/database; rekam ≤ 3 detik; hapus/reset wajah bekerja.
  - BE: API-25, API-26, API-08, API-09 memakai antarmuka ML.
  - FE: layar rekam wajah (kotak kamera ≥ 60% layar + bingkai pemandu, panduan posisi).
  - Spesifikasi: SB9-F-09, SB9-F-02, SB9-NF-05, SDBM-UI-04

- [x] **F-10 Absen masuk guru online (GPS + wajah)** (ML + BE + FE)
  - Tes dulu: luar radius ditolak; akurasi GPS buruk ditolak; nonce bekas ditolak; satu absen per hari; status hadir/terlambat benar; maksimal 3 langkah dari beranda (Playwright); total ≤ 3 detik.
  - BE: API-23, API-27, API-28, API-29; hitung ulang jarak (haversine) dari `school_settings`; catat semua percobaan.
  - FE: layar **S02** Beranda Guru dan **S03** Absensi Guru; pesan status hijau/merah.
  - Hanya absen masuk.
  - Spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SB9-NF-02, SDBM-UI-02, SDBM-UI-03

- [x] **F-11 Absen guru tanpa internet + sinkronisasi** (ML + BE + FE)
  - Tes dulu: absen dalam mode pesawat tersimpan (pesan kuning) lalu tersinkron otomatis saat online; kiriman ganda tidak menghasilkan data ganda; nonce bekas, data luar radius, dan data > 24 jam ditolak dengan alasan tercatat; status dihitung dari `captured_at`.
  - ML: jalankan deteksi, liveness, dan pencocokan di browser (onnxruntime-web, model sama dengan F-08).
  - BE: API-31 offline-pack (embedding terenkripsi, nonce, pengaturan), API-30 sync dengan cek ulang penuh, `source = offline`, `synced_at`, `synced_late`.
  - FE: unduh/perbarui offline-pack saat online; simpan kejadian absen di Dexie; kirim otomatis saat online; hapus data offline saat logout.
  - Dok tambahan: `docs/frontend/offline.md`.
  - Spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05, SB9-NF-06, SB9-NF-07

### Fase 3 — Presensi siswa

- [x] **F-12 Sesi kelas dan pindai kartu siswa** (BE + FE) (2026-12-10; guru boleh lintas kelas, Admin TU lihat/koreksi/tutup — D-46)
  - Tes dulu: buka/tutup sesi; tutup sesi → yang belum dipindai jadi `alpa`; pindai ≤ 1 detik/kartu; 20 pindaian offline → 20/20 tersinkron tanpa duplikat (`client_event_id`); ubah status manual tercatat.
  - BE: API-24, API-32..38. FE: layar **S04** (kamera ≥ 60% layar, bunyi/getar saat berhasil, daftar siswa terpindai), antrean Dexie.
  - Spesifikasi: SB9-F-03, SB9-NF-03, SB9-NF-07, SB9-C-02, SDBM-UI-02, SDBM-UI-04

- [x] **F-13 Cetak kartu QR siswa** (BE + FE)
  - Tes dulu: PDF A4 8 kartu/lembar ≤ 5 detik; QR hasil PDF terbaca pemindai F-12.
  - BE: API-14 (kartu bertema biru–pink–putih dengan logo sekolah). FE: layar **S07** pratinjau dan unduh.
  - Spesifikasi: SB9-F-04

### Fase 4 — Laporan dan dashboard

- [x] **F-14 Laporan rekap** (BE + FE)
  - Tes dulu: angka rekap sama dengan perhitungan manual data uji; unduh xlsx/pdf ≤ 4 detik pada data 1 tahun; ≤ 2 klik; unduhan tercatat.
  - BE: API-39..43. FE: layar **S08**.
  - Spesifikasi: SB9-F-05, SB9-D-08, SDBM-UI-05

- [x] **F-15 Dashboard Admin/Kepala Sekolah** (BE + FE)
  - Tes dulu: ringkasan harian sesuai data uji.
  - BE: API-44. FE: layar **S05** (kartu ringkasan, grafik Recharts dengan warna token tema).
  - Spesifikasi: SB9-F-05, SB9-NF-04

- [x] **F-16 Peringkat datang paling awal (guru dan siswa)** (BE + FE)
  - Aturan hitung:
    - **Datang awal** = hadir sebelum batas terlambat (`teacher_late_after` untuk guru, `student_late_after` untuk siswa).
    - Waktu datang guru: `captured_at` jika ada (absen offline), selain itu `check_in_at`. Waktu datang siswa: `scanned_at`, hanya `method = qr`.
    - Peringkat: jumlah hari datang awal terbanyak dalam periode; jika sama, rata-rata jam datang paling pagi di atas. Tampilkan juga persentase hari datang awal dari hari hadir.
    - Untuk siswa, `scanned_at` adalah jam guru memindai di kelas; tulis keterangan ini di layar.
  - Tes dulu: hasil sama dengan perhitungan manual data uji 1 bulan; seri dipecah benar; guru tidak bisa melihat kelas lain; API-45 ≤ 2 detik pada 100.000 data.
  - BE: **API-45** `GET /api/reports/early-arrivals?type=teacher|student&period=week|month|semester&month=YYYY-MM&classroom_id=&limit=10`, **API-46** `.../export?format=xlsx|pdf`; indeks `teacher_attendances(date, check_in_at)` dan `student_attendances(session_id, scanned_at)`.
  - Hak akses: Admin TU dan Kepala Sekolah melihat semua; Guru melihat siswa kelas walinya dan posisinya sendiri.
  - FE: kartu "5 Guru Paling Awal" dan "5 Siswa Paling Awal" di **S05**; tab "Paling Awal" di **S08** (grafik batang, tabel, unduh; badge peringkat warna pink); peringkat kelas wali di **S02**.
  - Kode spesifikasi sementara **SB9-F-10** (tambahkan ke C200/C300 nanti). Terkait: SB9-F-05, SB9-NF-11, SDBM-UI-05

### Fase 5 — Kualitas, keamanan, dan rilis

- [x] **F-17 Pengamanan** (BE + FE) (2026-12-11; HTTPS ganda Nginx + aplikasi, produksi gagal-cepat, error seragam, CSP satu sumber — D-51; sertifikat di F-20): HTTPS wajib, header keamanan, validasi input, cek ulang hak akses semua endpoint, CSP di frontend. Spesifikasi: SB9-NF-05..08.
- [x] **F-18 Uji kinerja dan kapasitas** (BE + ML) (2026-12-11; 137.000 data, Locust 50 pengguna × 3 putaran; NF-11 lulus; NF-04 lulus gabungan, 1 putaran gagal tipis; deadlock nonce dan thread ONNX diperbaiki; uji HP lapangan + VPS di F-20 — D-52): Locust 50 pengguna bersamaan; 100.000 data presensi dummy. Spesifikasi: SB9-NF-01..04, SB9-NF-11. Hasil di `docs/backend/tasks/`.
- [x] **F-19 Uji browser dan aksesibilitas** (FE) (2026-12-11; 649 tes e2e lulus di Chromium, Firefox, WebKit, Pixel 5, iPhone 12; axe WCAG 2.1 AA 0 pelanggaran di 20 tampilan terang/gelap; 5 masalah nyata diperbaiki; absen offline butuh iOS 16.4+; uji HP sungguhan di F-20/F-21 — D-53): Playwright di Chromium, WebKit (Safari), Firefox; uji di HP Android 9+ dan iOS 14+; cek mode terang dan gelap semua layar. Spesifikasi: SB9-NF-14, SB9-NF-15, SDBM-UI-01..05.
- [x] **F-20 Deploy, cadangan, dan pindah server** (BE + FE + ML) (2026-12-11; **Sebagian** — skrip pasang/cadangan/pulih/cek + systemd + hak DB per tabel; gladi cadangan → pulih 137.000 data 16 detik; gladi Ubuntu/VPS, sertifikat, pindah ≤ 4 jam, dan uptime menunggu hosting D-09; FE tanpa perubahan kode — D-54): VPS atas nama mitra, domain + SSL, backup harian, uji pemulihan ≤ 2 jam, simulasi pindah server ≤ 4 jam. Dok: `docs/backend/deployment.md`. Spesifikasi: SB9-NF-08..10, SB9-NF-16.
- [ ] **F-21 UAT, SUS, dan serah terima**: uji bersama mitra (≥ 10 responden SUS, target ≥ 75), manual pengguna per peran, manual perawatan, berita acara. Spesifikasi: SB9-NF-12, SB9-NF-13, C300 5.4.
- [x] **F-22 Akun Kepala Sekolah dan kenaikan kelas** (BE + FE) (2026-12-11; dikerjakan di luar urutan rencana; Kepala Sekolah = akun guru dengan NIP, boleh API-23/25–31, pindai kartu tetap Guru; API-47 kenaikan kelas/kelulusan — D-56): API-05/06 peran `guru`/`kepsek`, API-47 `POST /api/admin/classes/{id}/promote`. Dok: `docs/backend/tasks/F-22-kenaikan-kelas.md`. Spesifikasi: SB9-F-06, SB9-C-01, SB9-F-09, SB9-F-10.
- [x] **F-23 Penutupan otomatis sesi absensi siswa** (BE + FE) (2026-12-11; dikerjakan di luar urutan rencana; penjadwal di proses API 1 worker, bawaan aktif 17:00 waktu sekolah, hasil sama dengan API-38 — D-56): `session_auto_close_enabled`/`session_auto_close_time` di API-20/21 + migrasi `0003`. Dok: `docs/backend/tasks/F-23-tutup-sesi-otomatis.md`. Spesifikasi: SB9-F-03, SB9-F-05, SB9-NF-07, SB9-D-08.

---

## C. Ringkasan cakupan

| Jenis | Jumlah | Fitur |
|---|---|---|
| Tabel database | 11 (C300 3.2; semula ditulis 12, lihat `docs/decisions.md` D-23) | F-02 |
| Endpoint API | 46 (API-01..46) + `/api/health` | F-00..F-16 |
| Layar | 8 (S01..S08) + rekam wajah, log audit, pengaturan | F-01..F-16 |
| Model ML | deteksi wajah, liveness, embedding (ONNX, server + browser) | F-08, F-11 |
| Kode spesifikasi | Semua kode Tabel 1.1 C300 + SB9-F-10 | `docs/traceability.md` |

## D. Keputusan

Perlu diputuskan:
1. **Hosting** (F-00): harga VPS terbaru dan apakah tetap ≤ Rp725.000/tahun.
2. **SB9-C-05** dan **SB9-UI-01** di C200 belum jelas isinya.

Sudah diputuskan (salin ke `docs/decisions.md` saat F-00):
- Absen guru **hanya absen masuk**.
- Absen guru **tanpa internet dipakai** dan disinkronkan otomatis (F-11).
- Fitur **peringkat datang paling awal** guru dan siswa (F-16), kode sementara SB9-F-10.
- **Kepala Sekolah memakai akun guru** (NIP + profil, boleh absen dan rekam wajah; pindai kartu dan sesi kelas tetap Guru) — D-56.
- Fitur **kenaikan kelas/kelulusan siswa** (F-22, API-47) di luar C300 — D-56.
- **Penutupan otomatis sesi absensi siswa** yang lupa ditutup guru (F-23, bawaan aktif 17:00) — D-56.
- **Peran Karyawan** (absen masuk dan rekam wajah seperti guru, tanpa pindai kartu siswa, rekap kelas, dan wali kelas) dan label **NIP → NBM** di tampilan (kolom `nip` tetap) — D-58. Rekap, dashboard, dan peringkat karyawan dipisah dari guru — D-59, D-60.
- Repo dan dokumentasi **dipisah backend / frontend / ML**.
- Pengerjaan **tes dulu, satu fitur sampai selesai**.
- Warna **biru, pink, putih** mengikuti logo sekolah, dengan **mode gelap** (token di `AGENTS.md` bagian 5).
- Tumpukan teknologi mengikuti tabel di bagian A.

Perlu diperbarui di C300 nanti: Tabel 3.7 ("masuk/pulang" → masuk saja), Tabel 2.1 (absen wajah bisa tanpa internet), 3.4 (warna dan mode gelap sudah sesuai), 3.7 (hosting VPS), dan kode SB9-F-10.
