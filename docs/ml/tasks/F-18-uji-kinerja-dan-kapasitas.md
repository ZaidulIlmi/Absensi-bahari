# F-18 — Uji kinerja dan kapasitas (ML)

- Tanggal: 2026-12-11
- Status: Selesai (bagian ML). Uji beban dan kapasitas ada di [laporan backend](../../backend/tasks/F-18-uji-kinerja-dan-kapasitas.md).
- Kode spesifikasi: SB9-NF-02 (verifikasi wajah ≤ 3 detik), SB9-NF-04 (50 permintaan bersamaan tanpa melambat > 20%)
- Referensi C300: arsitektur 3.1 (mesin wajah di proses backend), API-29

## Tes yang ditulis lebih dulu

`ml/tests/test_threads.py` (7 kasus):
- bawaan 2 thread per inferensi, `inter_op` 1, tanpa spinning (`session.intra_op.allow_spinning = 0`);
- `SB9_ML_THREADS=4` → 4 thread;
- nilai `0`, `-1`, `abc`, `65` ditolak dengan `ValueError` yang menyebut `SB9_ML_THREADS`;
- 8 foto bersamaan: setiap foto ≤ 3 detik. Di mesin ≥ 8 inti, rata-ratanya ≤ 2× satu foto.

**Hasil pertama dijalankan (sebelum kode): gagal saat dikumpulkan**, karena `session_options` dan `DEFAULT_THREADS` belum ada. Dengan pengaturan bawaan, pengukuran awal memberi rasio 8-bersamaan/satu = 2,4 (550/230 ms), di atas batas 2×.

Masalah ini ditemukan oleh uji beban Locust backend. Dengan 50 pengguna:
- absen masuk melambat 79% (339 → 606 ms);
- permintaan ringan lain (profil, detail sesi) ikut melambat hingga 12×, karena thread ONNX memenuhi semua inti.

## Yang dibangun

`ml/src/sb9_ml/engine.py`:
- `DEFAULT_THREADS = 2`, `MAX_THREADS = 64`;
- `session_options()`: jumlah thread dari `SB9_ML_THREADS`, `inter_op` 1, spinning mati, log level 3;
- `_session()` memakai `session_options()` untuk ketiga model (YuNet, MiniFASNetV2, SFace).

## File yang dibuat / diubah

- Baru: `ml/tests/test_threads.py`
- Diubah: `ml/src/sb9_ml/engine.py`
- Dokumen: `docs/ml/{evaluation,interface,CHANGELOG}.md`

## Perubahan database / API / model

- Model ONNX: tidak ada (file dan hash sama).
- Antarmuka: fungsi baru `session_options()` dan env baru `SB9_ML_THREADS` (opsional).
- Hasil inferensi sama; tes kesamaan F-11 tetap lulus.

## Cara menjalankan dan mencoba

```bash
cd ml
./.venv/Scripts/python.exe -m pytest tests/test_threads.py -s    # mencetak "WAKTU satu … ; 8 bersamaan …"
SB9_ML_THREADS=1 ./.venv/Scripts/python.exe -m pytest tests/test_threads.py -s
```

## Hasil pengujian

- Tes otomatis ML: **106 lulus** (99 lama + 7 baru), 0 gagal.
- Pengukuran: lihat `docs/ml/evaluation.md` bagian F-18.
  - 1 foto: 230 → 90 ms.
  - 8 bersamaan: rata-rata 550 → 155 ms; maksimum 882 → 190 ms.
- SB9-NF-02 (≤ 3 detik per sampel):
  - lulus jauh di bawah batas;
  - di uji beban 50 pengguna, API-29 (seluruh permintaan, termasuk wajah) rata-rata 0,17 detik dan p95 ≤ 0,4 detik (3 putaran).

## Keputusan dan penyimpangan

D-52 (bagian thread ONNX): 2 thread per inferensi dan spinning mati, bisa diatur lewat `SB9_ML_THREADS`.

## Masalah yang diketahui / pekerjaan lanjutan

- Ukur ulang di VPS sekolah (F-20). Untuk VPS 1–2 inti, kemungkinan `SB9_ML_THREADS=1` lebih baik.
