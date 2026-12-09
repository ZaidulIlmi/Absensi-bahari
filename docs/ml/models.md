# Model ML

Setiap file ONNX yang dipakai wajib dicatat di sini. File disimpan di `ml/models/` dan **tidak di-commit**. Server (ONNX Runtime) dan browser (onnxruntime-web) **harus memakai file yang sama persis** — cocokkan hash SHA-256.

Cara menghitung hash:
```bash
python -c "import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())" ml/models/<file>.onnx
```

## Daftar model

| Fungsi | Nama file | Sumber | Versi | Lisensi | Ukuran | SHA-256 | Input | Normalisasi |
|---|---|---|---|---|---|---|---|---|
| Deteksi wajah | *(F-08)* | InsightFace SCRFD (rencana) | | | | | | |
| Embedding wajah | *(F-08)* | InsightFace MobileFaceNet (rencana) | | | | | | |
| Liveness pasif | *(F-08)* | MiniFASNet (rencana) | | | | | | |

Status: belum ada model (F-00). Diisi di F-08.

> Perhatian lisensi (untuk F-08): periksa lisensi bobot model InsightFace sebelum dipakai; sebagian bobot resminya hanya untuk penelitian non-komersial.
