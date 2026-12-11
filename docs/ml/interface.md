# Antarmuka Paket ML (`sb9_ml`)

Backend memakai paket ML **hanya** lewat nama yang diekspor `sb9_ml/__init__.py` dan ditulis di sini (AGENTS.md bagian 1). Versi paket: **0.4.0** (F-10; 0.3.0 di F-09, 0.2.0 di F-08).

Instal di backend (pengembangan): `pip install -e ../ml`, lalu `python -m sb9_ml.download` (model, lihat `models.md`).

Ambang keputusan (cosine ≥ 0,60, liveness ≥ 0,50) **tidak** ditulis di paket ini: fungsi mengembalikan skor, dan pemanggil membandingkannya dengan `school_settings.face_threshold` / `liveness_threshold` (AGENTS.md 6.2).

## Alur yang dianjurkan untuk backend

```python
import sb9_ml

sb9_ml.warm_up()                                   # sekali saat aplikasi mulai
result = sb9_ml.analyze(foto_bytes)                # FaceError bila 0/2+ wajah, wajah kecil, foto rusak
if result.liveness < settings.liveness_threshold:  # SB9-F-07
    tolak("Wajah terindikasi foto/layar")
score = sb9_ml.compare(result.embedding, embedding_tersimpan)
if score < settings.face_threshold:                # SB9-F-02
    tolak("Wajah tidak cocok")
token = sb9_ml.encrypt_embedding(result.embedding, kunci, associated_data=b"teacher:7")  # SB9-NF-05
```

Foto hanya ada di memori selama `analyze`; paket ini tidak menulis foto ke disk (SB9-NF-05, SB9-D-06).

## Fungsi

### `load_image(data: bytes) -> numpy.ndarray`
- **Output:** `uint8` (tinggi, lebar, 3) RGB; EXIF orientasi diterapkan; sisi terpanjang ≤ `MAX_IMAGE_SIDE` (1280).
- **Error:** `InvalidImageError` (kosong, bukan gambar, > 50 juta piksel).

### `detect(image) -> Face`
- **Input:** larik dari `load_image`.
- **Output:** `Face(box=(x1, y1, x2, y2), score, landmarks=((x, y) × 5))` — titik: mata kanan, mata kiri, hidung, mulut kanan, mulut kiri.
- **Error:** `NoFaceError` (0 wajah), `MultipleFacesError` (> 1 wajah, atribut `count`), `FaceTooSmallError` (tinggi wajah < 64 px).
- **Kode spesifikasi:** SB9-F-02.

### `detect_all(image) -> list[Face]`
Semua wajah dengan skor ≥ 0,9, skor tertinggi dulu (tanpa error). Untuk menghitung wajah.

### `check_liveness(image, face) -> float`
- **Output:** peluang wajah asli 0–1 (MiniFASNetV2). Asli bila ≥ `school_settings.liveness_threshold` (bawaan 0,50).
- **Kode spesifikasi:** SB9-F-07.

### `embed(image, face) -> numpy.ndarray`
- **Output:** `float32` (128,), panjang 1 (SFace).
- **Kode spesifikasi:** SB9-F-02.

### `compare(a, b) -> float`
- **Output:** cosine similarity −1..1. Cocok bila ≥ `school_settings.face_threshold` (bawaan 0,60).
- **Error:** `ValueError` bila bukan 128 angka, kosong, atau tidak berhingga.
- **Kode spesifikasi:** SB9-F-02.

### `analyze(data: bytes) -> Analysis`
- `load_image` → `detect` → `check_liveness` → `embed` dalam satu panggilan.
- **Output:** `Analysis(face, liveness, embedding)`.
- **Error:** semua error `load_image`/`detect`.
- Waktu terukur 0,22 s rata-rata di CPU laptop pengembang (target SB9-NF-02 ≤ 3 s, lihat `evaluation.md`).

### `enroll_samples(photos, *, liveness_threshold, face_threshold) -> list[Analysis]` (F-09)
- **Input:** 3–5 byte foto (`MIN_ENROLL_PHOTOS`..`MAX_ENROLL_PHOTOS`), ambang dari `school_settings`.
- **Proses:** `analyze` tiap foto; liveness < ambang → `SpoofError`; semua pasangan foto harus cosine ≥ `face_threshold`, kalau tidak → `InconsistentFacesError`.
- **Output:** satu `Analysis` per foto (urutan sama).
- **Error:** semua `FaceError`; error yang berasal dari satu foto membawa atribut `photo` (nomor mulai 1). `ValueError` bila jumlah foto di luar 3–5.
- **Kode spesifikasi:** SB9-F-09, SB9-F-02, SB9-F-07.

### `best_similarity(embedding, samples) -> float` (F-09)
Cosine tertinggi `embedding` terhadap daftar sampel tersimpan (dipakai cek wajah ganda di F-09 dan pencocokan absen di F-10). `ValueError` bila daftar kosong.

### `verify(data, samples, *, liveness_threshold, face_threshold) -> Verification` (F-10)
- **Input:** byte satu foto absen, daftar embedding tersimpan guru itu (sudah didekripsi), ambang dari `school_settings`.
- **Proses (C200 UC-02 langkah 12):** `analyze` → liveness < ambang → `SpoofError` → `best_similarity` terhadap semua sampel < ambang → `FaceMismatchError`.
- **Output:** `Verification(face, liveness, similarity)`.
- **Error:** semua `FaceError` dari `analyze`; `SpoofError` dan `FaceMismatchError` membawa skor yang sudah dihitung di atribut `liveness` / `similarity` (untuk log audit). `ValueError` bila `samples` kosong.
- **Kode spesifikasi:** SB9-F-02, SB9-F-07, SB9-NF-02.

### `warm_up() -> None` dan `engine() -> FaceEngine`
Memuat tiga model sekali (hash SHA-256 dicek) dan memakainya ulang. `engine()` selalu mengembalikan objek yang sama. **Error:** `sb9_ml.assets.ModelFileError` bila file model tidak ada atau hash-nya berbeda.

### `session_options() -> onnxruntime.SessionOptions` (F-18)
Opsi sesi ONNX yang dipakai ketiga model:
- `SB9_ML_THREADS` thread per inferensi (bawaan **2**, 1–64);
- `inter_op_num_threads = 1`;
- tanpa *spinning* (thread yang menunggu tidak memakan CPU).

Dibaca saat model dimuat (`warm_up`/`engine`), jadi perubahan env berlaku setelah server dimulai ulang. **Error:** `ValueError` bila `SB9_ML_THREADS` bukan angka 1–64. Alasan dan ukuran: `evaluation.md` bagian F-18.

### `encrypt_embedding(vector, key, *, associated_data=None) -> str`
- **Input:** embedding 128 angka, kunci **32 byte** (AES-256), `associated_data` opsional (mis. `b"teacher:7"`).
- **Output:** teks `"v1:" + base64(nonce 12 byte ‖ ciphertext 512 byte ‖ tag 16 byte)`; nonce acak baru setiap kali. Cocok untuk kolom `teacher_face_samples.embedding` (TEXT).
- **Error:** `ValueError` (kunci bukan 32 byte, embedding bukan 128 angka).
- **Kode spesifikasi:** SB9-NF-05, SB9-D-07.

### `decrypt_embedding(token, key, *, associated_data=None) -> numpy.ndarray`
- **Output:** `float32` (128,).
- **Error:** `DecryptionError` bila format tidak dikenal, base64 rusak, panjang salah, isi diubah, kunci salah, atau `associated_data` berbeda (embedding dipindah ke guru lain).

### `generate_key() -> bytes`
Kunci acak 32 byte. Backend menyimpan base64-nya di `.env` (F-09).

### `models_dir() -> pathlib.Path`
Folder file ONNX; bawaan `ml/models/`, bisa diganti env `SB9_ML_MODELS_DIR` (SB9-NF-16).

## Error

Semua error wajah turunan `FaceError` dan punya `code` (untuk kode error API), `message` berbahasa Indonesia yang boleh langsung ditampilkan (SDBM-UI-03), `photo` (nomor foto, F-09; `None` bila satu foto), serta `liveness` dan `similarity` (skor yang sudah dihitung sebelum ditolak, F-10; `None` bila belum sampai):

| Kelas | `code` | `message` |
|---|---|---|
| `InvalidImageError` | `invalid_image` | "Gambar tidak bisa dibaca. Ambil ulang foto wajah." |
| `NoFaceError` | `no_face` | "Wajah tidak terdeteksi. Hadapkan wajah ke kamera dengan cahaya cukup." |
| `MultipleFacesError` | `multiple_faces` | "Terdeteksi lebih dari satu wajah. Pastikan hanya Anda yang ada di depan kamera." |
| `FaceTooSmallError` | `face_too_small` | "Wajah terlalu jauh. Dekatkan wajah ke kamera." |
| `SpoofError` (F-09) | `liveness_failed` | "Wajah terindikasi foto atau layar. Gunakan wajah asli langsung di depan kamera." |
| `InconsistentFacesError` (F-09) | `faces_inconsistent` | "Foto-foto yang diambil bukan orang yang sama. Ulangi rekam wajah." |
| `FaceMismatchError` (F-10) | `face_mismatch` | "Wajah tidak cocok dengan data induk terdaftar." |

`DecryptionError` dan `ModelFileError` adalah error server (bukan kesalahan pengguna): catat dan jawab 500/503.

## Alat pengembang

- `python -m sb9_ml.download [--test-data]` — unduh model/foto uji dengan cek SHA-256.
- `python -m sb9_ml.download --verify` — F-20: cek model di `SB9_ML_MODELS_DIR` (ada + SHA-256). Mencetak `OK  <path>` per model; masalah dicetak `HILANG  <path>` atau `SALAH   <path> (SHA-256 berbeda)` dan keluar 1. Fungsi: `verify_models(folder) -> list[str]` (daftar masalah, kosong = lulus).
- `python -m sb9_ml.download --from DIR` — F-20: salin model dari folder lokal (kit pemulihan) tanpa internet. Hash dicek sebelum menyalin; salinan rusak → `GAGAL  <pesan>` dan keluar 1. Fungsi: `copy_models(source, folder)`, menimbulkan `ModelFileError`.
- `python -m sb9_ml.parity --write` — tulis fixture kesamaan Python ↔ onnxruntime-web. F-11: juga `pipeline` (kotak, titik, liveness, embedding untuk foto uji).
- `python -m sb9_ml.parity --write-rgb` — F-11: tulis piksel RGB foto uji (`ml/tests/data/*.rgb`) untuk tes pipeline browser.
- `python scripts/evaluate.py` — cetak angka evaluasi untuk `evaluation.md`.
