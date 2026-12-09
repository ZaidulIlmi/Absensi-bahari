# ML — Pengenalan Wajah

Paket Python `sb9_ml` (folder `ml/src/sb9_ml`): deteksi wajah, liveness, embedding, dan pencocokan (dibangun di F-08). Backend memakai paket ini hanya lewat antarmuka di [`docs/ml/interface.md`](../docs/ml/interface.md).

## Setup

```bash
cd ml
python -m venv .venv            # Python 3.11
# Windows: .venv\Scripts\activate   Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
```

## Tes dan linter

```bash
pytest --cov                    # target cakupan ≥ 70% (SB9-NF-17)
ruff check .
```

## Model

File ONNX disimpan di `ml/models/` dan tidak di-commit. Daftar, sumber, dan hash ada di [`docs/ml/models.md`](../docs/ml/models.md).
