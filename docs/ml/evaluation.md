# Evaluasi Model ML

Hasil uji mesin wajah terhadap target C200. Angka di bawah dicetak oleh `python scripts/evaluate.py` (folder `ml/`) dan tes otomatis `ml/tests/test_face.py`.

## F-08 — 2026-12-10

### Lingkungan
- Laptop pengembang: Intel64 Family 6 Model 170, Windows 11, Python 3.11.4, ONNX Runtime 1.20.1 CPU (tanpa GPU).
- onnxruntime-web 1.20.1, Node.js, backend wasm 1 thread (untuk uji kesamaan).

### Data uji

Diunduh `python -m sb9_ml.download --test-data` ke `ml/tests/data/` (tidak di-commit), SHA-256 dicek (`ml/src/sb9_ml/assets.py`).

| File | Isi | Sumber dan lisensi |
|---|---|---|
| `biden_2013.jpg`, `biden_2021.jpg` | orang sama, beda 8 tahun | Wikimedia Commons, domain publik (karya pemerintah AS) |
| `obama_2005.jpg`, `obama_2012.jpg` | orang sama, beda 7 tahun | sama |
| `harris_2017.jpg`, `harris_2021.jpg` | orang sama, beda 4 tahun | sama |
| `michelle_2013.jpg`, `pence_2017.jpg` | orang lain | sama |
| `spoof_F1.jpg`, `spoof_F2.jpg` | foto cetak yang difoto ulang dengan HP (serangan foto) | [Silent-Face-Anti-Spoofing](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing) `images/sample`, Apache-2.0 |
| `real_T1.jpg` | wajah asli di depan kamera HP | sama |
| (dibuat di tes) | gambar abu-abu polos, derau acak (0 wajah); dua potret digabung berdampingan (2 wajah); potret diperkecil 96×120 (wajah terlalu kecil) | — |

### Hasil terhadap target

| Target (C200 / BUILD_PLAN F-08) | Hasil | Status |
|---|---|---|
| 0 wajah ditolak | abu-abu polos dan derau acak → `NoFaceError` | Lulus |
| 2 wajah ditolak | dua potret berdampingan → 2 wajah terdeteksi → `MultipleFacesError` | Lulus |
| Orang sama → cosine ≥ 0,60 (SB9-F-02) | Biden **0,7277**, Obama **0,8312**, Harris **0,7842** | Lulus (3/3) |
| Orang berbeda → cosine < 0,60 (SB9-F-02) | 25 pasangan lintas orang: maks **0,3039**, rata-rata **0,1735** | Lulus (25/25; tes otomatis memeriksa 10 pasangan) |
| Foto cetak/layar ditolak liveness (SB9-F-07, < 0,50) | `spoof_F1` **0,0035**, `spoof_F2` **0,0007** | Lulus (2/2) |
| Wajah asli lolos liveness (≥ 0,50) | `real_T1` **0,9998**; 8 potret digital resmi 0,8999–1,0000 | Lulus |
| Waktu proses ≤ 3 detik di CPU (SB9-NF-02) | `analyze` (baca + deteksi + liveness + embedding) rata-rata **224,6 ms**, maks **337,2 ms** (20 kali, foto 960×1200); compare < 0,1 ms | Lulus |
| Embedding Python dan onnxruntime-web sama | selisih maks per angka: YuNet 1,4×10⁻⁶, SFace 3,0×10⁻⁶, MiniFASNetV2 4,8×10⁻⁷ (toleransi 10⁻³); cosine SFace ≥ 0,9999 | Lulus |
| Tingkat lolos palsu liveness ≤ 2% (SB9-F-07) | **Belum bisa diukur**: hanya 2 contoh serangan publik | **Belum** (lihat di bawah) |

Rincian waktu per langkah (rata-rata / maks, 20 kali): baca foto 16,5 / 19,4 ms; deteksi 28,3 / 65,9 ms; liveness 15,2 / 95,0 ms; embedding 36,7 / 174,9 ms. Memuat ketiga model (termasuk cek SHA-256) 0,268 s, hanya sekali saat aplikasi mulai. Skor deteksi semua potret 0,939–0,950; tinggi wajah 286–456 px.

Waktu onnxruntime-web (Node, wasm 1 thread, masukan tetap): YuNet 140 ms, SFace 111 ms, MiniFASNetV2 11 ms. Ini gambaran awal untuk F-11; ukuran sebenarnya diuji di HP.

### Keterbatasan (wajib dibaca)

1. **Data uji sangat kecil dan mudah.** Potret resmi berpencahayaan studio dan menghadap depan. Kamera HP guru di halaman sekolah (cahaya pagi, sudut, masker, kacamata) akan menghasilkan cosine orang-sama lebih rendah. Ambang 0,60 (C200) jauh di atas ambang rekomendasi SFace (0,363), jadi risiko utamanya **guru asli tertolak**, bukan orang lain lolos.
2. **Tingkat lolos palsu ≤ 2% belum terbukti.** Angka ini butuh ratusan percobaan serangan. Protokol untuk tim (sebelum uji coba dengan mitra, F-18/F-21):
   - 10 guru/relawan (dengan izin tertulis) × 3 jenis serangan (foto cetak A4, foto di layar HP, foto di layar laptop) × 10 percobaan = **300 percobaan serangan**, ditambah 10 × 20 = **200 percobaan asli** di lokasi sekolah pada jam absen.
   - Catat skor liveness dan cosine setiap percobaan (`scripts/evaluate.py` bisa diperluas). Lolos palsu = serangan dengan liveness ≥ ambang. Target ≤ 2% (≤ 6 dari 300). Tolak palsu = percobaan asli yang tertolak.
   - Foto relawan tidak disimpan setelah evaluasi; hanya tabel skor yang masuk dokumen ini.
   - Bila lolos palsu > 2%: naikkan `liveness_threshold` lewat halaman Pengaturan (F-07), atau tambah liveness aktif (kedip/menoleh) sebagai pekerjaan lanjutan.
3. MiniFASNetV2 dilatih dengan kamera HP; serangan topeng 3D tidak diuji.
4. Waktu diukur di laptop pengembang, bukan VPS 2 vCPU produksi. Diukur ulang di F-18.

## F-11 — 2026-12-10: pipeline wajah di browser

Lingkungan: onnxruntime-web 1.20.1 (wasm, 1 thread) di Node (Vitest) dan Chromium (Playwright).

| Uji | Hasil |
|---|---|
| Pipeline browser vs Python, 5 foto uji, piksel sama (`*.rgb`) | kotak dan 5 titik selisih < 1 px; liveness selisih < 0,01; cosine embedding ≥ 0,999 (`frontend/src/ml/engine.test.ts`) |
| Keputusan offline (ambang 0,60 / 0,50) | obama_2012 vs sampel obama_2005 lolos; biden_2021 ditolak (wajah tidak cocok); spoof_F1 ditolak liveness; 0 dan 2 wajah ditolak |
| Verifikasi di browser (Node, wasm 1 thread) | ≤ 3 detik per foto (tes otomatis) |
| Ujung ke ujung di Chromium | kamera tiruan memutar obama_2012, sampel paket = obama_2005: wajah dicocokkan di browser, absen masuk antrean, tersinkron saat online (`frontend/e2e/offline.spec.ts`) |
| Pembaca JPEG berbeda (jpeg-js vs Pillow) | piksel beda sampai 17 tingkat; liveness obama_2005 0,7743 vs 0,8999 (masih di atas 0,50). Tidak terjadi di aplikasi karena foto kamera tidak dibaca ulang dengan dua pembaca berbeda |

Keterbatasan: kecepatan di HP Android/iOS sungguhan belum diukur (F-18/F-19).

## F-18 — 2026-12-11: thread ONNX Runtime saat banyak absen bersamaan (SB9-NF-02, SB9-NF-04)

### Lingkungan
Laptop pengembang yang sama (22 inti logis), ONNX Runtime 1.20.1 CPU, Python 3.11. Foto `obama_2012.jpg` (960×1200). `sb9_ml.analyze` = baca + deteksi + liveness + embedding.

### Cara uji
- Satu foto: median 10 kali setelah pemanasan.
- Bersamaan: 32 foto lewat 8 thread (seperti 8 permintaan API-29 sekaligus di satu proses uvicorn).

### Hasil

| Pengaturan sesi ONNX | 1 foto (median) | 8 bersamaan: rata-rata / maks | 32 foto selesai |
|---|---|---|---|
| Bawaan ONNX Runtime (thread = jumlah inti, spinning aktif) | 230 ms | 550 / 882 ms | 2,55 s |
| 1 thread, tanpa spinning | 115 ms | 157 / 193 ms | 0,66 s |
| **2 thread, tanpa spinning (dipakai)** | **90 ms** | **155 / 190 ms** | **0,64 s** |
| 4 thread, tanpa spinning | 87 ms | 150 / 193 ms | 0,62 s |
| 4 thread, spinning aktif | 82 ms | 153 / 207 ms | 0,66 s |

Kesimpulan:
- Bawaan ONNX Runtime membagi **setiap** inferensi ke semua inti. Beban kecil per thread kalah oleh ongkos koordinasi, dan beberapa inferensi bersamaan saling berebut inti.
- 2 thread per inferensi:
  - **2,5× lebih cepat** untuk satu foto;
  - **4× lebih banyak foto per detik** saat bersamaan;
  - memakai lebih sedikit inti, sehingga cocok untuk VPS 2–4 inti.
- Spinning hampir tidak berpengaruh pada waktu, tetapi memakan CPU yang dibutuhkan permintaan lain. Jadi spinning dimatikan.
- Dalam uji beban 50 pengguna (backend F-18), API-29 absen masuk (termasuk verifikasi wajah) rata-rata 0,17 s dan p95 ≤ 0,4 s (3 putaran). Sebelum perubahan ini: rata-rata 0,61 s. Rincian: `docs/backend/tasks/F-18-uji-kinerja-dan-kapasitas.md`.
- Tes: `ml/tests/test_threads.py`. Di mesin ≥ 8 inti, 8 foto bersamaan rata-rata ≤ 2× satu foto (bawaan: 2,4×); setiap foto ≤ 3 detik.

### Keterbatasan
- Diukur di laptop pengembang, bukan VPS sekolah. Di VPS 2 inti, 2 thread per inferensi berarti dua absen bersamaan sudah memakai semua inti. Ukur ulang di F-20, lalu atur `SB9_ML_THREADS` bila perlu (1 untuk VPS 1–2 inti).

