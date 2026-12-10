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
