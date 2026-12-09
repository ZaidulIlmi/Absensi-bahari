# ml/models

Tempat file model ONNX (deteksi wajah, liveness, embedding).

- File `*.onnx` **tidak di-commit** (lihat `.gitignore`); unduh sesuai daftar di `docs/ml/models.md`.
- Setiap file wajib dicatat di `docs/ml/models.md`: sumber, versi, lisensi, ukuran, dan hash SHA-256.
- Server dan browser (onnxruntime-web) **harus memakai file yang sama persis**.
- Lokasi lain bisa dipakai lewat env `SB9_ML_MODELS_DIR`.
