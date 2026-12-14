# ML — Pengenalan Wajah

Paket Python `sb9_ml` (folder `ml/src/sb9_ml`): deteksi wajah (YuNet), liveness (MiniFASNetV2), embedding (SFace), pencocokan cosine, dan enkripsi embedding AES-256-GCM (F-08). Backend memakai paket ini hanya lewat antarmuka di [`docs/ml/interface.md`](../docs/ml/interface.md).

## Setup

```bash
cd ml
python -m venv .venv            # Python 3.11
# Windows: .venv\Scripts\activate   Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
python -m sb9_ml.download --test-data   # model ONNX + foto uji, SHA-256 dicek
```

## Tes dan linter

```bash
pytest --cov                    # target cakupan ≥ 70% (SB9-NF-17)
ruff check .
```

## Model dan data uji

File ONNX disimpan di `ml/models/` dan ikut di-commit (D-61); foto uji di `ml/tests/data/` tidak di-commit. Daftar, sumber, lisensi, dan hash ada di [`docs/ml/models.md`](../docs/ml/models.md) dan [`docs/ml/evaluation.md`](../docs/ml/evaluation.md).

## Alat

```bash
python scripts/evaluate.py         # angka evaluasi (similarity, liveness, waktu)
python -m sb9_ml.parity --write    # perbarui fixture kesamaan Python ↔ onnxruntime-web
```

Antarmuka untuk backend: [`docs/ml/interface.md`](../docs/ml/interface.md).
