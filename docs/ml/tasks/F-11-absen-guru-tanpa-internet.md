# F-11 — Absen guru tanpa internet (ML)

- Tanggal: 2026-12-10
- Status: Selesai (bagian ML)
- Kode spesifikasi: SB9-F-02, SB9-F-07 (juga SB9-NF-05)
- Referensi C300: 3.1 Layanan Pencocokan Wajah; BUILD_PLAN F-11 "jalankan deteksi, liveness, dan pencocokan di browser (onnxruntime-web, model sama dengan F-08)"

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `ml/tests/test_parity.py` (+2) | fixture `pipeline` cocok dengan Python untuk setiap foto `PIPELINE_PHOTOS`; daftar foto memuat wajah asli dan palsu |
| `frontend/src/ml/image.test.ts` (6) | RGBA → RGB; resize ukuran sama; perkecil 2× (filter segitiga); perbesar warna rata; potong inklusif; warp afin identitas/geser, di luar gambar hitam |
| `frontend/src/ml/engine.test.ts` (10, lingkungan Node, model asli) | **5 foto: kotak, titik, liveness, embedding browser = Python**; wajah terdaftar lolos; orang lain ditolak; foto cetak ditolak liveness; 0 dan 2 wajah ditolak; verifikasi ≤ 3 detik |

**Hasil pertama dijalankan (sebelum kode):** `test_parity.py` 2 gagal (`ImportError: PIPELINE_PHOTOS`); file tes frontend gagal dimuat (`./image`, `./engine` belum ada).

Ditambahkan setelah pemeriksaan:
- **Selisih liveness `obama_2005` 0,126 (batas 0,05) saat foto dibaca jpeg-js.** Penyelidikan: dengan piksel Pillow yang sama persis, pipeline browser memberi 0,8999 = Python. Penyebabnya pembaca JPEG (selisih piksel sampai 17), bukan pipeline. Maka dibuat `python -m sb9_ml.parity --write-rgb` dan tes memakai piksel yang sama; jpeg-js dihapus. Toleransi lalu diperketat (< 1 px, < 0,01, ≥ 0,999).
- 2 tes `write_rgb` (ukuran file, perintah).

## Yang dibangun

- `ml/src/sb9_ml/parity.py`: `PIPELINE_PHOTOS`, `pipeline()`, `write_rgb()`, opsi `--write-rgb`; fixture `parity.json` ditambah `pipeline`.
- `frontend/src/ml/image.ts`: resize/potong/warp meniru Pillow.
- `frontend/src/ml/engine.ts`: `FaceEngine` (detectAll, detect, checkLiveness, embed, verify), error dengan kode dan pesan C200, `cosine`, `bestSimilarity`, `createFaceEngine(ort, load)`.

## File yang dibuat / diubah

- Baru: `frontend/src/ml/image.ts`, `engine.ts`, `image.test.ts`, `engine.test.ts`, `testPhotos.ts`
- Diubah: `ml/src/sb9_ml/parity.py`, `ml/tests/test_parity.py`, `ml/tests/fixtures/parity.json`
- Dok: `docs/ml/{models,evaluation,interface,CHANGELOG}.md`

## Perubahan database / API / model

Tidak ada perubahan model. Model ONNX yang sama dipakai di browser (diunduh dari `/models/`, SHA-256 dicek).

## Cara menjalankan dan mencoba

```bash
cd ml && python -m sb9_ml.download --test-data && python -m sb9_ml.parity --write-rgb
cd ../frontend && npx vitest run src/ml/
```

## Hasil pengujian

- Tes ML: **99 lulus, 0 gagal** (95 lama + 4 baru), cakupan 99% (`parity.py` 100%).
- Tes pipeline browser: 16 lulus (6 operasi gambar + 10 pipeline).
- Rincian angka di `docs/ml/evaluation.md` (F-11).

## Keputusan dan penyimpangan

- Pra-pemrosesan browser ditulis ulang di TypeScript (tanpa kanvas untuk resize/warp) agar sama dengan Pillow dan bisa diuji di Node (D-42, D-45).
- Tes kesamaan memakai piksel hasil Pillow, bukan JPEG yang dibaca ulang.

## Masalah yang diketahui / pekerjaan lanjutan

- Kecepatan pipeline di HP sungguhan belum diukur (F-18/F-19).
