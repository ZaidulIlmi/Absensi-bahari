# F-20 — Deploy, cadangan, dan pindah server (ML)

- Tanggal: 2026-12-11
- Status: Selesai (bagian ML). Fitur secara keseluruhan **Sebagian**, karena gladi di VPS menunggu hosting (D-09). Lihat [laporan backend](../../backend/tasks/F-20-deploy-cadangan-pindah-server.md).
- Kode spesifikasi: SB9-NF-16 (pindah server ≤ 4 jam), SB9-NF-10 (pemulihan)
- Referensi C300: 3.1 arsitektur (model ONNX di server dan browser)

## Tes yang ditulis lebih dulu

`ml/tests/test_assets.py`, 4 kasus baru. Semuanya memakai dua model palsu kecil (`_fake_models`, daftar `MODELS` diganti) dan melarang akses internet (`urlopen` dibuat gagal):
- `test_verify_lulus_bila_semua_model_ada_dan_hash_cocok`: `--verify` keluar 0 dan mencetak `OK` per model.
- `test_verify_gagal_bila_model_hilang_atau_berubah`: satu model isinya berubah dan satu hilang, maka keluar 1 dengan `SALAH …` dan `HILANG …`.
- `test_from_menyalin_model_dari_folder_lokal_tanpa_internet`: `--from DIR` menyalin kedua model dengan isi yang sama.
- `test_from_menolak_salinan_yang_rusak`: sumber rusak, maka keluar 1 dengan pesan `SHA-256`, dan model rusak tidak sampai ke folder tujuan.

**Hasil pertama dijalankan: 4 gagal** (`--verify` dan `--from` belum dikenal argparse; `verify_models`/`copy_models` belum ada).

## Yang dibangun

`sb9_ml/download.py`:
- `verify_models(folder) -> list[str]`: memeriksa ketiga model ONNX (ada dan SHA-256 sama dengan `assets.py`). Hasilnya daftar masalah; kosong berarti lulus. Dipakai `verify.sh` setelah pasang/pindah server.
- `copy_models(source, folder)`: menyalin model dari folder lokal (kit pemulihan, flashdisk), hash dicek **sebelum** menyalin. Penyalinan lewat berkas `.part` lalu diganti nama, jadi tidak ada model setengah jadi. Salinan rusak menimbulkan `ModelFileError`.
- CLI: `python -m sb9_ml.download --verify` dan `python -m sb9_ml.download --from DIR`.

Gunanya: pindah server tidak bergantung pada GitHub/Hugging Face (sumber unduhan model) dan bisa dilakukan tanpa internet keluar. Model yang dipakai server dan diunduh HP (absen offline, F-11) dipastikan sama.

## File yang dibuat / diubah

- `ml/src/sb9_ml/download.py`
- `ml/tests/test_assets.py`
- Dokumen: `docs/ml/CHANGELOG.md`, `docs/ml/interface.md`, laporan ini.

## Perubahan database / API / model

Tidak ada. File model, versi, dan hash sama (`docs/ml/models.md`).

## Cara menjalankan dan mencoba

```bash
cd ml
.venv/Scripts/python -m sb9_ml.download --verify            # OK  ... (3 baris), keluar 0
.venv/Scripts/python -m sb9_ml.download --from D:/kit/models # salin dari folder lain
```

## Hasil pengujian

- Tes otomatis: **110 lulus**, 0 gagal (4 baru), cakupan **99%**. Ruff bersih.
- `--verify` pada tiga model asli di laptop pengembang: 3 baris `OK`, keluar 0.

## Keputusan dan penyimpangan

Tidak ada penyimpangan. File model tidak di-commit saat fitur ini dibuat (F-00, `ml/models/` diabaikan git); **sejak D-61 (2026-12-14) ketiga file ONNX ikut di-commit** dan `--verify` tetap dipakai. Di server, model diunduh atau disalin oleh `install.sh` ke `/opt/sb9/models` (D-54).

## Masalah yang diketahui / pekerjaan lanjutan

- Dicoba di VPS Ubuntu 22.04 bersama gladi backend.
