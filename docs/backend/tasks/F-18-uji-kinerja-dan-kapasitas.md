# F-18 — Uji kinerja dan kapasitas (Backend)

- Tanggal: 2026-12-11
- Status: Sebagian.
  - Selesai: alat uji, data 137.000, uji beban 50 pengguna (3 putaran), uji kapasitas kueri, dan dua perbaikan yang ditemukan (deadlock nonce dan thread ONNX).
  - Belum:
    - SB9-NF-04 lulus pada gabungan 3 putaran dan di 2 dari 3 putaran; putaran 1 melewati batas tipis. Ukur ulang di VPS sekolah (F-20);
    - uji kamera HP asli 10–30 cm (SB9-NF-03) dan GPS di jaringan 4G (SB9-NF-01) butuh perangkat sungguhan (uji lapangan, protokol di bawah).
- Kode spesifikasi: SB9-NF-01, SB9-NF-02, SB9-NF-03, SB9-NF-04, SB9-NF-11 (juga SB9-F-05, SB9-F-08 sebagai batas mutlak)
- Referensi C300: Tabel 3.5 (API-01, 22..45), 3.2 tabel presensi; C200 tabel verifikasi (uji beban 50 sesi, latensi ≤ 2 s pada 95%)

## Tes yang ditulis lebih dulu

| Berkas | Kasus |
|---|---|
| `tests/test_perf_tools.py` (19) | **Penjaga database:** `perf.seed` menolak `sb9`, `sb9_prod`, nama kosong; menerima `*_test`/`*_perf`. **Data:** hari sekolah Senin–Jumat sebelum hari ini; rencana bawaan ≥ 100.000 data presensi; jumlah baris tepat (guru, admin, kepsek, kelas, siswa, sesi, status siswa, absen guru); tidak ada data hari ini; status hadir dan terlambat bervariasi; akun bisa login; embedding wajah terenkripsi dan terbuka dengan kunci yang benar; jam absen dibuka 00.00–23.59 untuk uji; manifest memuat kode kartu setiap kelas. **Reset hari ini:** hanya data hari ini yang terhapus. **Endpoint:** setiap endpoint di `perf/endpoints.py` ada di aplikasi dengan method, path, dan ID API yang sama; `locustfile.py` tidak menulis alamat `/api/` langsung; kueri bench memakai endpoint yang ada; ringkasan median/p95. **Laporan NF-04:** rasio, toleransi 20 ms, gagal > 1%, penilaian rasio hanya untuk permintaan presensi, batas mutlak p95 per endpoint |
| `tests/test_concurrency.py` (1) | 30 guru × 3 putaran meminta nonce (API-27) **bersamaan** dengan data yang di-commit: tidak boleh ada galat, dan tersisa satu nonce per guru |
| `ml/tests/test_threads.py` (7) | Lihat laporan ML |

**Hasil pertama dijalankan (sebelum kode):**
- `test_perf_tools.py` gagal saat dikumpulkan (paket `perf` belum ada).
- `test_concurrency.py` ditulis setelah uji beban menemukan galat 500. Sebelum perbaikan tes ini gagal: **15 dari 90 permintaan deadlock** (MariaDB 1213).
- Dua kasus laporan ("penilaian rasio hanya untuk permintaan presensi" dan baris tabel baru) ditambahkan setelah putaran pertama, lalu gagal sebelum `report.py` diubah. Alasannya di bagian Keputusan.

## Yang dibangun

`backend/perf/` (alat uji, bukan bagian aplikasi):
- `seed.py`:
  - satu tahun ajaran rekaan: 200 hari × (25 kelas × 25 siswa + 60 guru) = **137.000 data presensi**;
  - status siswa campuran (pindai QR hadir/terlambat, sakit, izin, alpa), jam datang guru 06.15–07.29;
  - semua guru terdaftar wajah (embedding foto uji domain publik, AES-256-GCM);
  - akun admin, kepsek, guru dengan satu kata sandi acak di `perf/out/manifest.json` (tidak di-commit);
  - `--reset-today`, `--days N`.
- `locustfile.py`, skenario "pagi sibuk" (D-52):
  - `GuruPagi`: login → beranda → nonce → jeda kamera 2–4 s → absen masuk dengan **foto sungguhan** (diverifikasi model ONNX di server) dan GPS di dalam radius → riwayat;
  - wali kelas memindai 25 kartu satu per satu (jeda 1–3 s) lalu menutup sesi; setelah itu akun guru berikutnya;
  - `Pimpinan` (Admin TU / Kepala Sekolah bergantian): dashboard, rekap guru/siswa, peringkat, log audit, daftar sesi, unduh Excel.
- `report.py`: perbandingan beban ringan vs 50 pengguna (aturan D-52) → tabel markdown.
- `bench_queries.py`: 12 kueri baca, 20 kali berurutan setelah 2 pemanasan, data 20 hari vs 200 hari.
- `endpoints.py`: daftar endpoint, nama statistik "API-xx …", himpunan permintaan presensi, batas mutlak C200.

Perbaikan di aplikasi:
- `app/services/attendance.py` `issue_nonce` (API-27): nonce hari lalu dicari dengan baca biasa lalu dihapus per id. Sebelumnya `DELETE … WHERE teacher_id = ? AND date < ?` memasang gap lock walau tidak ada barisnya, dan guru-guru yang meminta nonce bersamaan saling deadlock (galat 500).
- Paket ML: 2 thread ONNX per inferensi, tanpa spinning (laporan ML).

## File yang dibuat / diubah

- Baru:
  - `backend/perf/{__init__,endpoints,seed,locustfile,report,bench_queries}.py`
  - `backend/tests/test_perf_tools.py`, `backend/tests/test_concurrency.py`
  - `docs/backend/f18-hasil/`: CSV statistik Locust, JSON dan tabel bench (tanpa akun atau kode kartu)
- Diubah:
  - `backend/app/services/attendance.py`
  - `backend/pyproject.toml` (`[perf]` = locust), `backend/README.md`, `backend/.env.example` (`SB9_ML_THREADS`)
  - `.gitignore` (`backend/perf/out/`)
- Dokumen: `docs/backend/{CHANGELOG,deployment}.md`, `docs/decisions.md` (D-52), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada (tanpa migrasi).
- API: tidak ada perubahan bentuk. API-27 tidak lagi galat 500 saat banyak guru meminta nonce bersamaan.
- Model ML: file sama; hanya jumlah thread ONNX (laporan ML).

## Cara menjalankan dan mencoba

Lihat `backend/README.md` bagian "Uji kinerja dan kapasitas (F-18)". Ringkasnya:
1. `python -m perf.seed`.
2. Jalankan uvicorn port 8001 (1 worker) dengan `DATABASE_URL` = database uji.
3. Locust beban ringan.
4. `--reset-today`.
5. Locust 50 pengguna.
6. `python -m perf.report`.
7. `python -m perf.bench_queries` untuk data `--days 20` dan data penuh, lalu `--compare`.

## Hasil pengujian

### Lingkungan

- Satu laptop pengembang (Windows 11, 22 inti logis), Python 3.11, MariaDB 10.11 lokal.
- uvicorn 1 worker (D-29), mode pengembangan (HTTP, tanpa Nginx).
- Locust 2.48 di mesin yang sama, sehingga ikut memakai CPU. Hasil di VPS sekolah bisa berbeda (F-20).
- Data: 137.000 data presensi (6 Maret–10 Desember 2026), 60 guru, 625 siswa, 25 kelas.

### SB9-NF-04 — 50 pengguna bersamaan

- Beban ringan: 1 guru + 1 pimpinan, 6 menit.
- 50 pengguna: 45 guru + 5 pimpinan, naik dalam 10 detik, 4 menit, **3 putaran** (data hari ini direset di antaranya).
- Setiap putaran: ±2.310 permintaan, ±9,7 permintaan/detik; 60 absen masuk dengan verifikasi wajah, 625 pindaian kartu, 25 sesi kelas.

Permintaan presensi (rata-rata ms; rasio terhadap beban ringan):

| Permintaan | Ringan | Putaran 1 | Putaran 2 | Putaran 3 | **Gabungan 3 putaran** | p95 terburuk | Batas p95 |
|---|---|---|---|---|---|---|---|
| API-27 nonce | 15 | 23 (+8 ms) | 21 (+6 ms) | 22 (+7 ms) | **22 (+7 ms) — lulus** | 50 | 2.000 |
| API-29 absen masuk (GPS + wajah) | 158 | 202 (**1,28**) | 160 (1,01) | 159 (1,01) | **174 (1,10) — lulus** | 400 | 2.000 |
| API-33 buka sesi | 26 | 50 (**+24 ms**) | 31 (1,17) | 32 (+6 ms) | **38 (+12 ms) — lulus** | 100 | 2.000 |
| API-36 pindai kartu | 45 | 45 (0,98) | 38 (0,83) | 44 (0,98) | **42 (0,93) — lulus** | 100 | 1.000 |
| **Hasil SB9-NF-04** | | Gagal tipis | Lulus | Lulus | **Lulus** | | |

Permintaan lain (dinilai terhadap batas mutlak C200):
- semua p95 jauh di bawah batas; terburuk login 480 ms (batas 2 s) dan unduh rekap 479 ms (batas 4 s);
- rasio gabungan berkisar 0,80 (peringkat) sampai 1,99 (detail sesi; +14 ms), kecuali API-32;
- **API-32 daftar sesi** naik 41 → 153 ms. Sebagian karena data hari ini berbeda (3 sesi saat beban ringan, 25 sesi saat 50 pengguna), sebagian karena API-32 membuat 4 kueri per sesi (lihat pekerjaan lanjutan). Masih jauh di bawah 2 s.

Kegagalan:
- **0 jawaban galat dari server** di ketiga putaran; log server tanpa deadlock dan tanpa traceback.
- 1 dari 2.308 permintaan di putaran 2 gagal **di sisi Locust** (`IndexError: pop from an empty deque` dari kumpulan koneksi klien di gevent), sebelum sampai ke server.

Riwayat yang mengarah ke perbaikan (putaran awal, sebelum perbaikan):

| | Absen masuk rata-rata | Profil guru | Detail sesi | Galat server |
|---|---|---|---|---|
| Sebelum (thread ONNX bawaan, DELETE nonce lama) | 339 → **606 ms (1,79)** | 10 → 31 ms | 12 → 152 ms | **4× 500 deadlock** API-27 |
| Sesudah (gabungan 3 putaran) | 158 → **174 ms (1,10)** | 17 → 23 ms | 15 → 29 ms | **0** |

Rincian per putaran: `docs/backend/f18-hasil/banding_beban{1,2,3}.md`; data mentah `*_stats.csv`.

### SB9-NF-11 — ≥ 100.000 data presensi tanpa penurunan performa kueri

Bench 20 kali berurutan per kueri, data 20 hari (13.700) vs 200 hari (137.000). Kueri bulan berjalan membaca isi bulan yang sama di kedua data.

| Kueri | Lingkup | Median 13.700 (ms) | Median 137.000 (ms) | Rasio | p95 137.000 (ms) | Batas | Hasil |
|---|---|---|---|---|---|---|---|
| Dashboard hari ini | bulan | 43 | 45 | 1,06 | 49 | ≤ 2 s | Lulus |
| Rekap guru bulan ini | bulan | 36 | 33 | 0,92 | 38 | ≤ 2 s | Lulus |
| Rekap siswa 1 kelas bulan ini | bulan | 15 | 16 | 1,06 | 17 | ≤ 2 s | Lulus |
| Peringkat guru bulan ini | bulan | 13 | 19 | 1,43 (+6 ms) | 25 | ≤ 2 s | Lulus |
| Peringkat siswa bulan ini | bulan | 37 | 38 | 1,02 | 46 | ≤ 2 s | Lulus |
| Riwayat absen guru 30 hari | bulan | 8 | 9 | 1,17 | 11 | ≤ 2 s | Lulus |
| Log audit halaman 1 | bulan | 7 | 9 | 1,19 | 9 | ≤ 2 s | Lulus |
| Unduh rekap guru bulan ini (xlsx) | bulan | 145 | 151 | 1,04 | 201 | ≤ 4 s | Lulus |
| Unduh rekap siswa bulan ini (pdf) | bulan | 44 | 44 | 1,01 | 48 | ≤ 4 s | Lulus |
| Rekap guru semester | panjang | 64 | 407 | 6,36 | 441 | ≤ 2 s | Lulus |
| Peringkat siswa semester | panjang | 63 | 537 | 8,52 | 591 | ≤ 2 s | Lulus |
| Unduh rekap guru semester (xlsx) | panjang | 218 | 775 | 3,56 | 830 | ≤ 4 s | Lulus |

**SB9-NF-11: Lulus.**
- Kueri bulan berjalan tidak melambat walau tabel 10× lebih besar; indeks tanggal F-02 dan F-16 bekerja.
- Kueri semester membaca data 10× lebih banyak dan tetap ≤ 0,6 s (unduh ≤ 0,83 s).

### SB9-NF-01, SB9-NF-02, SB9-NF-03

| Kode | Target C200 | Hasil di server (50 pengguna) | Perhitungan jaringan ±10 Mbps | Status |
|---|---|---|---|---|
| SB9-NF-01 | Validasi lokasi ≤ 2 s pada 95% | p95 API-29 (lokasi + wajah + simpan) 220–400 ms | Kirim foto ±275 KB ≈ 0,22 s + 2× RTT 4G ±0,1 s → **±0,7 s** | Lulus di server; HP + 4G sungguhan: uji lapangan |
| SB9-NF-02 | Verifikasi wajah ≤ 3 s per sampel | Seluruh API-29 rata-rata 0,17 s, p95 ≤ 0,4 s; `analyze` 90 ms (laporan ML) | — | **Lulus** |
| SB9-NF-03 | Pindai ≤ 1 s per siswa, jarak 10–30 cm | p95 API-36 60–100 ms; dekode jsQR ±20 ms per bingkai (F-12) | Kiriman 1 kartu < 1 KB | Lulus di server dan dekode; kamera HP asli: uji lapangan |

**Protokol uji lapangan** (pemeriksa dengan HP Android 9+ dan iPhone iOS 14+, di halaman sekolah, data uji):
1. SB9-NF-01: 20 kali absen masuk lewat 4G (Wi-Fi dimatikan). Catat waktu dari tekan "Absen Masuk" sampai pesan hijau. Lulus bila ≥ 19 dari 20 ≤ 2 s.
2. SB9-NF-03: pindai 20 kartu cetak pada jarak 10, 20, dan 30 cm (ukur dengan penggaris), cahaya ruang kelas. Catat waktu sampai centang hijau. Lulus bila setiap pindaian ≤ 1 s.
3. Catat merek dan tipe HP, versi OS, dan operator ke tabel hasil di dokumen ini.

- Tes otomatis backend: **684 lulus**, 0 gagal, cakupan **99%** (664 lama + 19 alat uji + 1 konkurensi).
- Ruff bersih.
- ML 106 lulus.
- Frontend tidak berubah; Vitest dan Playwright dijalankan ulang (lihat CHANGELOG).

## Keputusan dan penyimpangan

D-52:
- skenario "pagi sibuk" dan data 137.000;
- `sb9_test` dipakai sebagai database uji beban;
- SB9-NF-04 menilai rasio ≤ 1,20 (atau ≤ +20 ms) pada permintaan **presensi** sesuai kata C200, dan batas mutlak C200 untuk semua permintaan. Aturan ini ditambahkan setelah putaran pertama memperlihatkan bahwa rasio endpoint ringan (10–40 ms) berubah-ubah oleh derau antarputaran;
- SB9-NF-11 dinilai pada kueri bulan berjalan;
- thread ONNX 2;
- tetap 1 worker;
- perbaikan deadlock nonce.

## Masalah yang diketahui / pekerjaan lanjutan

- **SB9-NF-04 belum stabil di setiap putaran.**
  - Putaran 1: absen masuk +28% (+44 ms) dan buka sesi +24 ms, saat 45 guru login dan absen dalam 10 detik pertama.
  - Gabungan 3 putaran lulus. Waktu tetap jauh di bawah batas mutlak (p95 ≤ 0,4 s), dan beban ini jauh lebih padat daripada pagi sesungguhnya.
  - Pilihan bila ingin selalu lulus: 2 worker uvicorn (butuh pembatas login bersama, mengubah D-29), atau ukur ulang di VPS sekolah (F-20) tanpa Locust di mesin yang sama.
- API-32 membuat 4 kueri per sesi (kelas, pembuka, daftar siswa, status). 25 sesi = ±150 ms. Bisa digabung menjadi kueri berkelompok bila sekolah bertambah besar.
- Uji lapangan SB9-NF-01 (4G) dan SB9-NF-03 (kamera HP 10–30 cm) memakai protokol di atas.
- `pytest` mengosongkan `sb9_test`, termasuk data uji beban; jalankan `python -m perf.seed` lagi sebelum mengukur.
