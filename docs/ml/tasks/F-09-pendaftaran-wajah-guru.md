# F-09 — Pendaftaran wajah guru (ML)

- Tanggal: 2026-12-10
- Status: Selesai (bagian ML)
- Kode spesifikasi: SB9-F-09, SB9-F-02, SB9-F-07
- Referensi C300: 3.1 Layanan Pencocokan Wajah; 3.2 `teacher_face_samples` (beberapa sampel per guru)

## Tes yang ditulis lebih dulu

`ml/tests/test_enroll.py` (11 kasus): tiga foto orang sama → tiga embedding (liveness ≥ 0,50); foto orang berbeda → `InconsistentFacesError`; foto cetak di urutan 2 → `SpoofError` dengan `photo == 2`; foto tanpa wajah di urutan 3 → `NoFaceError` dengan `photo == 3`; ambang liveness dari pemanggil (0,95 menolak skor ±0,90); jumlah foto 0/1/2/6 ditolak; `MultipleFacesError` membawa nomor foto dan jumlah wajah; `best_similarity` mengambil nilai tertinggi dan menolak daftar kosong.

**Hasil pertama dijalankan (sebelum kode):** file gagal dikumpulkan (`ImportError`: `InconsistentFacesError`, `SpoofError`, `enroll_samples` belum ada), 0 tes jalan.

## Yang dibangun

- `src/sb9_ml/enroll.py`: `enroll_samples`, `best_similarity`, `MIN_ENROLL_PHOTOS = 3`, `MAX_ENROLL_PHOTOS = 5`.
- `src/sb9_ml/errors.py`: `SpoofError`, `InconsistentFacesError`, atribut `FaceError.photo`.
- `src/sb9_ml/__init__.py`: ekspor baru, versi 0.3.0.

## File yang dibuat / diubah

- Baru: `src/sb9_ml/enroll.py`, `tests/test_enroll.py`
- Diubah: `src/sb9_ml/errors.py`, `src/sb9_ml/__init__.py`
- Dok: `docs/ml/{interface,CHANGELOG}.md`

## Perubahan database / API / model

Tidak ada perubahan model. Antarmuka baru `enroll_samples`, `best_similarity` (`docs/ml/interface.md`).

## Cara menjalankan dan mencoba

```bash
cd ml
pytest tests/test_enroll.py
```

## Hasil pengujian

- Tes otomatis ML: **87 lulus, 0 gagal** (76 lama + 11 baru), cakupan **99%** (`enroll.py` 100%). ruff bersih.
- Dipakai backend (API-25/08): rekam 3 foto 0,92–1,18 s di server dev; foto cetak dan orang berbeda ditolak (laporan backend F-09).

## Keputusan dan penyimpangan

- Minimal 3 foto per rekam agar pencocokan saat absen (F-10) memakai kemiripan tertinggi dari beberapa sampel (D-43).
- Ambang tetap dikirim pemanggil (bukan ditulis di paket), sesuai AGENTS.md 6.2.

## Masalah yang diketahui / pekerjaan lanjutan

- Pemeriksaan "orang yang sama" memakai ambang yang sama dengan absen (0,60). Foto rekam diambil berurutan dari kamera yang sama, jadi skornya biasanya jauh di atas ambang; bila sering gagal di lapangan, evaluasi di F-10.
