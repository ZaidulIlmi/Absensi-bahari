# F-00 — Penyiapan proyek (ML)

- Tanggal: 2026-12-09
- Status: Selesai (untuk bagian ML)
- Kode spesifikasi: SB9-NF-16, SB9-NF-17
- Referensi C300: 3.1 (Layanan Pencocokan Wajah)

## Tes yang ditulis lebih dulu
| File | Kasus | Hasil pertama |
|---|---|---|
| `ml/tests/test_package.py` | paket punya `__version__` berformat x.y.z; `models_dir()` menunjuk ke `ml/models/` yang ada; `models_dir()` bisa diganti lewat env `SB9_ML_MODELS_DIR` | **Gagal** — `ModuleNotFoundError: No module named 'sb9_ml'` |

## Yang dibangun
- Paket Python `sb9_ml` berlayout `src/` (`ml/src/sb9_ml`).
- `models_dir()` sebagai satu-satunya tempat menentukan lokasi file ONNX.
- Folder `ml/models/` dengan README; `*.onnx` diabaikan git.
- pytest + pytest-cov (batas 70%), ruff.

## File yang dibuat / diubah
- `ml/pyproject.toml`, `ml/README.md`, `ml/models/README.md`
- `ml/src/sb9_ml/__init__.py`
- `ml/tests/test_package.py`
- `docs/ml/CHANGELOG.md`, `docs/ml/models.md`, `docs/ml/interface.md`

## Perubahan database / API / model
- Model: belum ada (F-08). Tidak ada perubahan database/API.

## Cara menjalankan dan mencoba
```bash
cd ml
python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"
.venv/Scripts/pytest --cov
.venv/Scripts/ruff check .
```

## Hasil pengujian
- Tes otomatis: **3 lulus, 0 gagal, cakupan 100%**.
- ruff check dan ruff format: bersih.
- Uji terhadap target C200: SB9-NF-17 terpenuhi.

## Keputusan dan penyimpangan
- Nama paket `sb9_ml`, bukan `ml` (D-08 butir 1).
- Belum ada dependensi model (onnxruntime, numpy, cryptography); ditambahkan di F-08.

## Masalah yang diketahui / pekerjaan lanjutan
- `docs/ml/evaluation.md` belum dibuat karena belum ada model; dibuat di F-08.
- Lisensi bobot InsightFace perlu dicek di F-08 (lihat `docs/ml/models.md`).
