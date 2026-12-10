# F-10 — Absen masuk guru online (ML)

- Tanggal: 2026-12-10
- Status: Selesai (bagian ML)
- Kode spesifikasi: SB9-F-02, SB9-F-07, SB9-NF-02
- Referensi C300: 3.1 Layanan Pencocokan Wajah; SD-01 Absensi Guru; C200 UC-02 langkah 12

## Tes yang ditulis lebih dulu

`ml/tests/test_verify.py` (8 kasus):
- wajah terdaftar lolos dengan skor (liveness ≥ 0,50, kemiripan ≥ 0,60);
- orang lain → `FaceMismatchError` dengan skor kemiripan < 0,60;
- foto cetak → `SpoofError` sebelum dicocokkan (`similarity` kosong);
- tanpa wajah → `NoFaceError`;
- kemiripan tertinggi dari beberapa sampel;
- ambang wajah lebih ketat (0,90) menolak pasangan 0,83;
- tanpa sampel → `ValueError`;
- verifikasi ≤ 3 detik.

**Hasil pertama dijalankan (sebelum kode):** file gagal dikumpulkan (`ImportError`: `FaceMismatchError`, `verify` belum ada), 0 tes jalan.

## Yang dibangun

- `src/sb9_ml/verify.py`: `verify`, `Verification`.
- `src/sb9_ml/errors.py`: `FaceMismatchError`; atribut `liveness`, `similarity` di `FaceError`.
- `src/sb9_ml/__init__.py`: ekspor baru, versi 0.4.0.

## File yang dibuat / diubah

- Baru: `src/sb9_ml/verify.py`, `tests/test_verify.py`
- Diubah: `src/sb9_ml/errors.py`, `src/sb9_ml/__init__.py`
- Dok: `docs/ml/{interface,CHANGELOG}.md`

## Perubahan database / API / model

Tidak ada perubahan model. Antarmuka baru `verify` (`docs/ml/interface.md`).

## Cara menjalankan dan mencoba

```bash
cd ml
pytest tests/test_verify.py
```

## Hasil pengujian

- Tes otomatis ML: **95 lulus, 0 gagal** (87 lama + 8 baru), cakupan **99%** (`verify.py` 100%). ruff bersih.
- Dipakai backend API-29: ambil nonce + absen 0,42–0,55 s dengan model asli (SB9-NF-02 ≤ 3 s).

## Keputusan dan penyimpangan

- Liveness diperiksa sebelum pencocokan, sesuai urutan C200 UC-02; foto palsu langsung ditolak tanpa membandingkan wajah.
- Ambang dikirim pemanggil dari `school_settings` (AGENTS.md 6.2).

## Masalah yang diketahui / pekerjaan lanjutan

- Absen memakai satu foto. Bila tolak palsu tinggi di lapangan, bisa dipertimbangkan 2–3 foto dengan skor tertinggi (evaluasi tim, `docs/ml/evaluation.md`).
- Versi browser `verify` untuk absen tanpa internet di F-11.
