# CHANGELOG — ML

## 2026-12-09 — F-00 Penyiapan proyek
- Kerangka paket `sb9_ml` (`ml/src/sb9_ml`), versi 0.1.0.
- `models_dir()` untuk lokasi file ONNX (bisa diganti lewat `SB9_ML_MODELS_DIR`).
- Folder `ml/models/` (file `*.onnx` tidak di-commit).
- pytest + pytest-cov (minimal 70%), ruff.
- Laporan: [tasks/F-00-penyiapan-proyek.md](tasks/F-00-penyiapan-proyek.md)

## 2026-12-10 — F-08 Mesin pengenalan wajah
- Paket `sb9_ml` 0.2.0: `load_image`, `detect`/`detect_all` (YuNet), `check_liveness` (MiniFASNetV2), `embed` (SFace 128-d), `compare` (cosine), `analyze` (satu langkah), `warm_up`/`engine` (model dimuat sekali).
- Error berbahasa Indonesia dengan `code`: `invalid_image`, `no_face`, `multiple_faces`, `face_too_small`.
- `encrypt_embedding`/`decrypt_embedding`/`generate_key`: AES-256-GCM, format `v1:`, data terkait untuk mengikat embedding ke guru (SB9-NF-05).
- Model berlisensi MIT/Apache-2.0 (bukan InsightFace, D-40); daftar + SHA-256 di `assets.py`; `python -m sb9_ml.download [--test-data]` mengunduh dan memeriksa hash.
- Pra-pemrosesan numpy + Pillow tanpa OpenCV agar bisa ditiru di browser; fixture kesamaan `tests/fixtures/parity.json` (`python -m sb9_ml.parity --write`).
- Dependensi: onnxruntime 1.20.1, numpy, Pillow, cryptography. `scripts/evaluate.py` untuk angka evaluasi.
- Hasil: orang sama 0,73–0,83, orang beda maks 0,30, foto cetak liveness ≤ 0,004, proses 0,22 s (`docs/ml/evaluation.md`).
- Laporan: [tasks/F-08-mesin-pengenalan-wajah.md](tasks/F-08-mesin-pengenalan-wajah.md)

## 2026-12-10 — F-09 Pendaftaran wajah guru
- `enroll_samples` (3–5 foto: satu wajah asli per foto, semua orang yang sama) dan `best_similarity` (cosine tertinggi terhadap sampel tersimpan).
- Error baru `SpoofError` (`liveness_failed`) dan `InconsistentFacesError` (`faces_inconsistent`); `FaceError.photo` menyimpan nomor foto.
- Versi paket 0.3.0; backend memasang paket ini (`pip install -e ../ml`).
- Laporan: [tasks/F-09-pendaftaran-wajah-guru.md](tasks/F-09-pendaftaran-wajah-guru.md)

## 2026-12-10 — F-10 Absen masuk guru online
- `verify` (liveness dulu, lalu kemiripan tertinggi terhadap sampel tersimpan) dan `Verification`.
- Error baru `FaceMismatchError` (`face_mismatch`); `FaceError.liveness` / `similarity` menyimpan skor untuk log audit.
- Versi paket 0.4.0.
- Laporan: [tasks/F-10-absen-masuk-guru-online.md](tasks/F-10-absen-masuk-guru-online.md)

## 2026-12-10 — F-11 Absen guru tanpa internet (pipeline di browser)
- Fixture kesamaan `tests/fixtures/parity.json` ditambah `pipeline`: kotak, 5 titik, liveness, embedding Python untuk 5 foto uji (`PIPELINE_PHOTOS`).
- `python -m sb9_ml.parity --write-rgb`: piksel RGB hasil `load_image` (Pillow + EXIF) untuk foto uji, agar pipeline browser diuji pada piksel yang sama.
- Pipeline wajah browser (`frontend/src/ml/image.ts`, `engine.ts`) meniru `engine.py`: hasil sama dengan Python (selisih kotak/titik < 1 px, liveness < 0,01, cosine embedding ≥ 0,999).
- Laporan: [tasks/F-11-absen-guru-tanpa-internet.md](tasks/F-11-absen-guru-tanpa-internet.md)

## 2026-12-11 — F-18 Uji kinerja dan kapasitas
- `sb9_ml.engine.session_options()`: 2 thread per inferensi (`SB9_ML_THREADS`, 1–64), `inter_op` 1, tanpa spinning. Sebelumnya bawaan ONNX Runtime (thread = jumlah inti).
- Hasil di laptop pengembang (22 inti):
  - 1 foto: 230 → 90 ms;
  - 8 foto bersamaan: rata-rata 550 → 155 ms.
  - Di uji beban 50 pengguna, absen masuk rata-rata 158 → 174 ms (rasio gabungan 3 putaran 1,10; sebelum perbaikan 1,79).
- Tes `tests/test_threads.py` (7 kasus).
- Laporan: [tasks/F-18-uji-kinerja-dan-kapasitas.md](tasks/F-18-uji-kinerja-dan-kapasitas.md)


## 2026-12-11 — F-20 Deploy, cadangan, dan pindah server
- `python -m sb9_ml.download --verify`: cek ketiga model ONNX ada dan SHA-256 cocok (`verify_models`), keluar 1 bila ada yang `HILANG`/`SALAH`. Dipakai `backend/deploy/verify.sh`.
- `python -m sb9_ml.download --from DIR`: salin model dari folder lokal (kit pemulihan) dengan cek SHA-256 sebelum menyalin (`copy_models`), agar pindah server tidak perlu mengunduh dari internet.
- Tes: 4 kasus baru di `tests/test_assets.py`. Model, versi, dan hash tidak berubah.
- Laporan: [tasks/F-20-deploy-cadangan-pindah-server.md](tasks/F-20-deploy-cadangan-pindah-server.md)

## 2026-12-14 — F-08 File model ONNX masuk repo (D-61)
- `.gitignore` tidak lagi mengabaikan `ml/models/*.onnx`; ketiga model (YuNet, SFace, MiniFASNetV2, ±40,7 MB) di-commit.
- Hash dan pra-pemrosesan tidak berubah; `sb9_ml.assets.verify_file` tetap memeriksa SHA-256. `python -m sb9_ml.download --verify` dipakai untuk memeriksa, `python -m sb9_ml.download` untuk mengunduh ulang bila file hilang.
- Foto uji `ml/tests/data/` tetap tidak di-commit (D-41).
