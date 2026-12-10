# F-08 — Mesin pengenalan wajah (ML)

- Tanggal: 2026-12-10
- Status: Sebagian. Semua kriteria BUILD_PLAN lulus pada data uji publik; **tingkat lolos palsu liveness ≤ 2% (SB9-F-07) belum terbukti** karena butuh data serangan buatan tim (protokol di `docs/ml/evaluation.md`).
- Kode spesifikasi: SB9-F-02, SB9-F-07, SB9-NF-02, SB9-NF-05, SB9-NF-06 (juga SB9-D-07, SB9-NF-17)
- Referensi C300: 3.1 Layanan Pencocokan Wajah; 3.2 `teacher_face_samples.embedding` (TEXT terenkripsi); SD-01 Absensi Guru

## Tes yang ditulis lebih dulu

| File | Kasus (jumlah saat pertama ditulis) |
|---|---|
| `tests/test_face.py` (33) | baca foto: RGB `uint8`, ikut EXIF, gambar besar diperkecil, bukan gambar ditolak (3); **0 wajah ditolak** (abu-abu polos, derau acak); **2 wajah ditolak** (dua potret berdampingan, `count == 2`); satu wajah: kotak + 5 titik masuk akal; wajah terlalu kecil ditolak; embedding 128-d ternormalisasi; foto sama → 1,0; compare simetris dan memeriksa bentuk; **orang sama ≥ 0,60** (3 pasangan); **orang berbeda < 0,60** (10 pasangan); **foto cetak ditolak liveness** (2); wajah asli lolos liveness; `analyze` lengkap dan menolak dua wajah; model dimuat sekali; **waktu ≤ 3 detik** (5 kali) |
| `tests/test_crypto.py` (15) | bolak-balik sama persis; format `v1:` dan nonce selalu beda, angka tidak terbaca; kunci salah, data terkait (guru) berbeda, token rusak (4), satu bit diubah → `DecryptionError`; kunci harus 32 byte (4); bentuk embedding; `generate_key` |
| `tests/test_assets.py` (17) | 3 model terdaftar dengan lisensi MIT/Apache-2.0; hash file model (3) dan foto uji (11) cocok; `verify_file` menolak hash beda dan file hilang |
| `tests/test_parity.py` (2) | fixture kesamaan cocok dengan ONNX Runtime Python; masukan tetap bisa dibuat ulang |
| `frontend/src/ml/parity.test.ts` (4) | **embedding onnxruntime-web = ONNX Runtime Python** untuk SFace, MiniFASNetV2, YuNet (toleransi 0,001 ditulis di fixture) |

**Hasil pertama dijalankan (sebelum kode):** keempat file tes Python **gagal dikumpulkan** (`ModuleNotFoundError: sb9_ml.parity`, nama `detect`/`encrypt_embedding`/`MODELS` belum ada), 0 tes jalan. Tes frontend pertama gagal 4/4 (`window is not defined`: setup Vitest mengandaikan DOM), lalu setup diberi penjaga untuk tes berlingkungan Node.

Ditambahkan setelah laporan cakupan (langsung lulus): 4 tes unduhan (`fetch`/`main`), 1 tes perintah `parity --write`, 1 tes penolakan gambar raksasa. Total sekarang 76.

## Yang dibangun

- `src/sb9_ml/engine.py`: `FaceEngine` (tiga sesi ONNX Runtime dimuat sekali, hash dicek), dekode YuNet + NMS dengan numpy, potongan liveness Silent-Face, pelurusan wajah Umeyama + warp afin Pillow, embedding SFace, `compare`, `analyze`, `warm_up`, `engine()`.
- `src/sb9_ml/image.py`: `load_image` (EXIF, batas 1280 px, tolak > 50 juta piksel).
- `src/sb9_ml/errors.py`: `FaceError` dan turunannya dengan `code` + pesan Indonesia; `DecryptionError`.
- `src/sb9_ml/crypto.py`: AES-256-GCM (`cryptography`), format `v1:`, `associated_data`.
- `src/sb9_ml/assets.py`, `download.py`: daftar model/foto uji + SHA-256, unduhan dengan coba ulang (koneksi sering terputus saat pengembangan).
- `src/sb9_ml/parity.py` + `tests/fixtures/parity.json`: fixture kesamaan Python ↔ browser.
- `src/sb9_ml/paths.py`: `models_dir()` dipindah dari `__init__.py` (perilaku sama).
- `scripts/evaluate.py`: angka evaluasi.

## File yang dibuat / diubah

- Baru: `src/sb9_ml/{engine,image,errors,crypto,assets,download,parity,paths}.py`, `scripts/evaluate.py`, `tests/{conftest,test_face,test_crypto,test_assets,test_parity}.py`, `tests/fixtures/parity.json`
- Diubah: `src/sb9_ml/__init__.py` (ekspor, versi 0.2.0), `pyproject.toml` (dependensi), `README.md`, `models/README.md`
- Bersama: `.gitignore` (`ml/tests/data/`), `.github/workflows/ci.yml` (unduh model + foto uji), `README.md` akar
- Frontend (tes kesamaan): `frontend/src/ml/parity.test.ts`, `frontend/src/test/setup.ts`, `frontend/package.json` (onnxruntime-web 1.20.1)
- Dok: `docs/ml/{models,interface,evaluation,CHANGELOG}.md`, `docs/decisions.md` (D-40..D-42), `docs/traceability.md`

## Perubahan database / API / model

- Database: tidak ada. API: tidak ada (dipakai mulai F-09).
- Model: YuNet 2023mar, SFace 2021dec, MiniFASNetV2 (rincian, lisensi, hash di `docs/ml/models.md`).

## Cara menjalankan dan mencoba

```bash
cd ml
pip install -e ".[dev]"
python -m sb9_ml.download --test-data
pytest --cov
python scripts/evaluate.py
cd ../frontend && npx vitest run src/ml/parity.test.ts
```

## Hasil pengujian

- Tes otomatis ML: **76 lulus, 0 gagal**, cakupan **99%** (semua modul 100% kecuali `engine.py` 99%, `errors.py` 92%). ruff bersih.
- Tes kesamaan frontend: 4 lulus; seluruh Vitest 304 lulus, `tsc -b` bersih, bundel aplikasi tidak berubah (onnxruntime-web belum diimpor aplikasi).
- Backend tidak tersentuh.
- **Uji terhadap target C200** (rincian `docs/ml/evaluation.md`):
  - SB9-F-02: orang sama 0,7277 / 0,8312 / 0,7842 (≥ 0,60); 25 pasangan orang beda maks 0,3039 (< 0,60).
  - SB9-F-07: foto cetak 0,0035 / 0,0007 (< 0,50); wajah asli 0,9998. **Lolos palsu ≤ 2% belum diukur.**
  - SB9-NF-02: `analyze` rata-rata 224,6 ms, maks 337,2 ms (target ≤ 3 s).
  - SB9-NF-05: embedding terenkripsi AES-256-GCM, foto tidak disimpan.
  - Kesamaan Python ↔ onnxruntime-web: selisih maks 3,0×10⁻⁶ (toleransi 10⁻³).

## Keputusan dan penyimpangan

- D-40: model OpenCV Zoo (YuNet MIT, SFace Apache-2.0) + MiniFASNetV2 (Apache-2.0), bukan InsightFace SCRFD/MobileFaceNet seperti BUILD_PLAN (lisensi InsightFace hanya riset non-komersial). Dipilih pengguna.
- D-41: data uji publik (potret domain publik + contoh Silent-Face), tidak di-commit; lolos palsu ≤ 2% menunggu data tim. Dipilih pengguna.
- D-42: pra-pemrosesan tanpa OpenCV, ambang deteksi 0,9, wajah minimal 64 px, gambar maks 1280 px; format enkripsi `v1:` + data terkait.

## Masalah yang diketahui / pekerjaan lanjutan

- Data uji kecil dan berpencahayaan studio; cosine guru asli di kamera HP kemungkinan lebih rendah. Pantau tingkat tolak palsu di F-10 dan evaluasi tim.
- Evaluasi lolos palsu liveness ≤ 2% (300 percobaan serangan) sebelum uji coba mitra (F-18/F-21).
- Model embedding 37 MB untuk HP (F-11); versi int8 tidak dipakai agar hasil server dan browser sama.
- Pra-pemrosesan versi browser (F-11) harus meniru `engine.py`; tes kesamaan saat ini hanya membandingkan model, bukan pra-pemrosesan.
