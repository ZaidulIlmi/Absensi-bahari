# Model ML

Setiap file ONNX yang dipakai wajib dicatat di sini. File disimpan di `ml/models/` dan **ikut di-commit** (D-61, ±40,7 MB), jadi clone repo sudah membawa model siap pakai. Server (ONNX Runtime 1.20.1, Python) dan browser (onnxruntime-web 1.20.1, F-11) **memakai file yang sama persis**; hash SHA-256 dicek otomatis saat diunduh dan saat model dimuat (`sb9_ml.assets.verify_file`).

Model sudah ada setelah clone; unduh hanya bila file hilang atau untuk memeriksa ulang (cek hash, koneksi putus dicoba ulang):

```bash
cd ml
python -m sb9_ml.download --verify     # cek ketiga file ada dan SHA-256 cocok
python -m sb9_ml.download              # unduh ulang ke ml/models (atau folder di env SB9_ML_MODELS_DIR)
python -m sb9_ml.download --test-data  # juga foto uji ke ml/tests/data (foto uji tidak di-commit)
```

Daftar dan hash juga ada di kode: `ml/src/sb9_ml/assets.py` (sumber kebenaran untuk unduhan dan tes).

## Daftar model (F-08, D-40)

| Fungsi | Nama file | Sumber | Versi | Lisensi | Ukuran | SHA-256 |
|---|---|---|---|---|---|---|
| Deteksi wajah + 5 titik | `face_detection_yunet_2023mar.onnx` | [OpenCV Zoo — YuNet](https://huggingface.co/opencv/opencv_zoo/tree/d4938dfc9d4ec5d098bfa33e98b3f3345a236586/models/face_detection_yunet) (Shiqi Yu dkk.) | 2023mar, commit `d4938df` | MIT | 232.589 byte | `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4` |
| Embedding wajah | `face_recognition_sface_2021dec.onnx` | [OpenCV Zoo — SFace](https://huggingface.co/opencv/opencv_zoo/tree/d4938dfc9d4ec5d098bfa33e98b3f3345a236586/models/face_recognition_sface) (Zhong dkk., 2021) | 2021dec (fp32), commit `d4938df` | Apache-2.0 | 38.696.353 byte | `0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79` |
| Liveness pasif | `MiniFASNetV2.onnx` | [yakhyo/face-anti-spoofing](https://github.com/yakhyo/face-anti-spoofing/releases/tag/weights), ekspor ONNX bobot [Minivision Silent-Face-Anti-Spoofing](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing) | rilis `weights` | Apache-2.0 | 1.743.581 byte | `b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907` |

Total ±40,7 MB. Model embedding 37 MB diunduh HP sekali untuk absen offline (F-11) lalu disimpan cache.

**Lisensi:** ketiganya berlisensi terbuka yang membolehkan pemakaian nyata di sekolah. Bobot InsightFace (rencana awal BUILD_PLAN) **tidak dipakai** karena hanya untuk riset non-komersial (D-40).

## Pra-pemrosesan (harus sama di server dan browser)

Ditulis dengan numpy + Pillow tanpa OpenCV (`ml/src/sb9_ml/engine.py`) agar bisa ditiru di browser.

| Langkah | Rincian |
|---|---|
| Baca foto | JPEG/PNG/WebP → RGB `uint8`, orientasi EXIF diterapkan, sisi terpanjang diperkecil ke **1280 px** (bilinear); > 50 juta piksel ditolak. |
| YuNet (deteksi) | Masukan tetap **1×3×640×640**. Sisi terpanjang diskala ke 640 (bilinear), sisa kanan/bawah diisi 0. Urutan kanal **BGR**, nilai **0–255** (tanpa normalisasi). Keluaran `cls/obj/bbox/kps` untuk stride 8, 16, 32 didekode: skor = √(cls·obj), pusat = (kolom + dx)·stride, lebar = e^dw·stride, titik = (kolom + kx)·stride. Skor ≥ **0,9**, NMS IoU **0,3**, koordinat dibagi skala. Tinggi wajah minimal **64 px**. |
| 5 titik | Mata kanan subjek, mata kiri, ujung hidung, sudut mulut kanan, sudut mulut kiri (koordinat gambar). |
| MiniFASNetV2 (liveness) | Kotak wajah diperbesar **2,7×** dari pusatnya (dibatasi tepi gambar, sama dengan Silent-Face), dipotong, diubah ke **80×80** (bilinear), **BGR 0–255**. Softmax 3 kelas; skor liveness = peluang kelas **1 (asli)**. |
| SFace (embedding) | Wajah diluruskan: transformasi kemiripan (Umeyama) dari 5 titik ke titik acuan 112×112 milik OpenCV `FaceRecognizerSF::alignCrop` (`[38.2946, 51.6963] [73.5318, 51.5014] [56.0252, 71.7366] [41.5493, 92.3655] [70.7299, 92.2041]`), warp afin bilinear ke **112×112**, **RGB 0–255**. Keluaran `fc1` 128 angka → dinormalisasi panjang 1. |
| Pencocokan | Cosine similarity (−1..1). Cocok bila ≥ `school_settings.face_threshold` (bawaan **0,60**, C200 SB9-F-02). Catatan: ambang rekomendasi SFace sendiri 0,363; aplikasi memakai 0,60 yang lebih ketat sesuai C200. |

## Kesamaan Python ↔ browser

`python -m sb9_ml.parity --write` menulis `ml/tests/fixtures/parity.json` (masukan tetap `(i·A + B) mod 256` + keluaran ONNX Runtime Python). `frontend/src/ml/parity.test.ts` menjalankan onnxruntime-web pada masukan yang sama. Toleransi **0,001 per angka**; hasil terukur: selisih maksimum 1,4×10⁻⁶ (YuNet), 3,0×10⁻⁶ (SFace), 4,8×10⁻⁷ (MiniFASNetV2). Lihat `evaluation.md`.

**Pra-pemrosesan di browser (F-11):** `frontend/src/ml/image.ts` meniru Pillow (resize BILINEAR dengan filter segitiga + koefisien titik tetap 22 bit; transform AFFINE bilinear dengan pusat piksel +0,5, di luar gambar hitam) dan `frontend/src/ml/engine.ts` meniru `engine.py` (letterbox YuNet, dekode + NMS, potongan liveness 2,7×, transformasi kemiripan 2D kuadrat terkecil = Umeyama tanpa pantulan). `src/ml/engine.test.ts` membandingkan hasil browser dengan `parity.json → pipeline` pada piksel yang sama (`python -m sb9_ml.parity --write-rgb`): kotak dan titik < 1 px, liveness < 0,01, cosine embedding ≥ 0,999. Catatan: dengan pembaca JPEG berbeda (jpeg-js vs libjpeg) piksel bisa beda sampai 17 tingkat dan liveness `obama_2005` bergeser 0,13; di aplikasi kamera langsung menghasilkan piksel sehingga tidak ada pembacaan JPEG berbeda di sisi pembanding.

## Mengganti model

1. Catat file baru di `assets.py` (URL tetap/terkunci versi, SHA-256, lisensi) dan di tabel ini.
2. Sesuaikan pra-pemrosesan di `engine.py` **dan** versi browser (F-11).
3. Jalankan `python -m sb9_ml.parity --write`, `scripts/evaluate.py`, semua tes ML dan frontend; perbarui `evaluation.md`.
4. Embedding lama tidak cocok dengan model baru: semua guru wajib rekam wajah ulang (F-09).
