# F-08 — Mesin pengenalan wajah (Frontend)

- Tanggal: 2026-12-10
- Status: Selesai untuk bagian frontend (hanya tes kesamaan; layar kamera di F-09/F-10, pra-pemrosesan browser di F-11)
- Kode spesifikasi: SB9-F-02, SB9-F-07 (BUILD_PLAN F-08: "embedding hasil ONNX Runtime Python dan onnxruntime-web sama")
- Referensi C300: 3.1 Layanan Pencocokan Wajah; BUILD_PLAN bagian A (model ONNX yang sama di server dan browser)

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/ml/parity.test.ts` (4 tes, lingkungan Node) | toleransi 0,001 tercatat di fixture; SFace: 128 angka sama dan cosine ≥ 0,9999; MiniFASNetV2: 3 logit sama; YuNet: 12 keluaran sama (64 angka pertama + jumlah) |

**Hasil pertama dijalankan:** 4 gagal (`ReferenceError: window is not defined`): `src/test/setup.ts` memakai `window`/`document` untuk semua tes. Setelah setup diberi penjaga untuk lingkungan tanpa DOM, keempat tes lulus.

## Yang dibangun

- `src/ml/parity.test.ts`: membuat ulang masukan tetap `(i·A + B) mod 256` dari `ml/tests/fixtures/parity.json`, menjalankan ketiga file ONNX di `ml/models/` dengan onnxruntime-web (wasm, 1 thread), dan membandingkan dengan keluaran Python.
- `src/test/setup.ts`: `mockMatchMedia`, `localStorage`, dan `cleanup` hanya dijalankan bila ada DOM.
- `package.json`: `onnxruntime-web` 1.20.1 (versi dikunci tepat).

## File yang dibuat / diubah

- Baru: `src/ml/parity.test.ts`
- Diubah: `src/test/setup.ts`, `package.json`, `package-lock.json`
- Bersama: `.github/workflows/ci.yml` (job frontend memasang `ml` dan mengunduh model)

## Perubahan database / API / model

Tidak ada (model dari F-08 ML).

## Cara menjalankan dan mencoba

```bash
cd ml && python -m sb9_ml.download      # sekali, model ONNX
cd ../frontend && npx vitest run src/ml/parity.test.ts
```

## Hasil pengujian

- Vitest: **304 lulus, 0 gagal** (300 lama + 4 baru). Cakupan total tidak berubah (pernyataan 96,6%), karena file tes tidak dihitung.
- `tsc -b` bersih; `npm run build` menghasilkan bundel yang sama (331,64 kB, gzip 101,67 kB).
- Selisih terbesar onnxruntime-web vs Python: YuNet 1,4×10⁻⁶, SFace 3,0×10⁻⁶, MiniFASNetV2 4,8×10⁻⁷ (toleransi 10⁻³). Waktu wasm 1 thread di Node: 140 / 111 / 11 ms.

## Keputusan dan penyimpangan

- Tes kesamaan ditaruh di frontend (bukan ML), karena onnxruntime-web adalah dependensi frontend. Fixture dibuat di ML (`python -m sb9_ml.parity --write`), D-42.
- Tes gagal (bukan dilewati) bila model belum diunduh, agar CI tidak lulus tanpa benar-benar menguji.

## Masalah yang diketahui / pekerjaan lanjutan

- Tes ini hanya membandingkan model. Pra-pemrosesan versi browser (skala, potongan, pelurusan wajah) dibangun dan diuji kesamaannya di F-11.
- Ukuran model (±40,7 MB) dan waktu di HP diukur di F-11.
