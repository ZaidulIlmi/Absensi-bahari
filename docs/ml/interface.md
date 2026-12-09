# Antarmuka Paket ML (`sb9_ml`)

Backend memakai paket ML **hanya** lewat fungsi yang ditulis di sini (AGENTS.md bagian 1).

Instal di backend (pengembangan): `pip install -e ../ml`.

## Tersedia sekarang (F-00)

### `sb9_ml.__version__: str`
Versi paket, format `MAJOR.MINOR.PATCH` (saat ini `0.1.0`).

### `sb9_ml.models_dir() -> pathlib.Path`
- **Input:** tidak ada. Membaca env `SB9_ML_MODELS_DIR` bila ada.
- **Output:** folder file ONNX. Bawaan: `ml/models/`.
- **Error:** tidak ada (tidak memeriksa apakah folder ada saat env diisi).
- **Kode spesifikasi:** SB9-NF-02 (model dimuat dari satu tempat), SB9-NF-16 (lokasi bisa diatur per server).

## Direncanakan (F-08)

| Fungsi | Gunanya | Kode spesifikasi |
|---|---|---|
| `detect(image)` | Temukan wajah; tolak jika 0 atau > 1 wajah | SB9-F-02 |
| `check_liveness(image, face)` | Skor liveness; ambang dari `school_settings` (≥ 0,50) | SB9-F-07 |
| `embed(image, face)` | Vektor embedding | SB9-F-02 |
| `compare(a, b)` | Cosine similarity; ambang dari `school_settings` (≥ 0,60) | SB9-F-02 |

Input, output, dan error rinci ditulis saat F-08.
