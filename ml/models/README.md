# ml/models

Tempat file model ONNX (deteksi wajah, liveness, embedding).

- File `*.onnx` **ikut di-commit** (D-61), jadi `git clone` sudah membawa model siap pakai. `python -m sb9_ml.download --verify` memeriksa hash SHA-256; `python -m sb9_ml.download` mengunduh ulang bila file hilang. Daftar di `docs/ml/models.md`.
- Setiap file wajib dicatat di `docs/ml/models.md`: sumber, versi, lisensi, ukuran, dan hash SHA-256.
- Server dan browser (onnxruntime-web) **harus memakai file yang sama persis**.
- Lokasi lain bisa dipakai lewat env `SB9_ML_MODELS_DIR`.
