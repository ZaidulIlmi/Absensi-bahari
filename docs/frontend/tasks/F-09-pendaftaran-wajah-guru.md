# F-09 — Pendaftaran wajah guru (Frontend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-09, SB9-F-02, SB9-NF-05, SDBM-UI-04 (juga SDBM-UI-01, SDBM-UI-03)
- Referensi C300: Tabel 3.5 API-02, API-08, API-09, API-25, API-26; C200 Fitur 9 dan SDBM-UI-04 (kotak bidik ≥ 60% tinggi layar, bingkai oval)

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/components/FaceCapture.test.tsx` (8 saat pertama ditulis) | kotak kamera 60vh + bingkai oval + petunjuk; minta kamera depan tanpa mikrofon; **ambil 3 foto JPEG**, kirim, pesan hijau, kamera dimatikan; server menolak → merah, bisa diulang, kamera tetap menyala; izin ditolak; kamera tidak ditemukan; tanpa HTTPS; kamera dimatikan saat komponen ditutup |
| `src/pages/FaceEnrollPage.test.tsx` (3) | belum direkam → peringatan kuning + kamera, tanpa tombol hapus; rekam → 3 foto ke API-25, status berubah "Wajah sudah direkam … WIB"; hapus wajah sendiri (API-26) dengan konfirmasi |
| `src/pages/TeachersFace.test.tsx` (3) | Admin TU merekam wajah guru (API-08) dari kolom Wajah; reset (API-09) hanya untuk yang sudah direkam, dengan konfirmasi; kepsek tanpa tombol wajah |
| `e2e/face.spec.ts` (2) | kamera tiruan Chromium: kamera menyala, **3 JPEG sungguhan** terkirim, status berubah; HP 390×844: kotak kamera **≥ 60% tinggi layar**, oval di tengah, tombol ≥ 48 px, halaman tidak melebar |

**Hasil pertama dijalankan (sebelum kode):**
- Vitest: ketiga file gagal dimuat (`./FaceCapture` dan `FaceEnrollPage` belum ada).
- Playwright (ditulis setelah komponen dibuat, sebelum dijalankan di browser): 1 gagal. Tinggi kotak kamera 506,39 px, padahal 60% dari 844 = 506,4 px (pembulatan piksel `60vh`). Kotak diubah menjadi `62vh` (tes unit ikut diperbarui), lalu keduanya lulus.

Ditambahkan setelah laporan cakupan: tes tombol "Matikan kamera" (langsung lulus).

## Yang dibangun

- `src/components/FaceCapture.tsx`: `getUserMedia` (kamera depan 640×480, tanpa audio), video dicerminkan, bingkai oval, ambil `CAPTURE_COUNT = 3` foto tiap `CAPTURE_INTERVAL_MS = 700` ms lewat canvas → JPEG kualitas 0,9, `onSubmit`, pesan hasil, pesan error kamera, kamera dimatikan saat selesai/ditutup.
- `src/pages/FaceEnrollPage.tsx`: halaman `/guru/wajah` (status dari API-02, rekam API-25, hapus API-26).
- `src/pages/TeachersSection.tsx`: kolom Wajah dengan tombol "Rekam" (panel kamera, API-08) dan "Reset" (konfirmasi, API-09) untuk Admin TU; `columnsFor` kini menerima objek handler.
- `src/components/icons.tsx`: ikon `camera`. `src/App.tsx`: rute `/guru/wajah`.
- `src/test/camera.ts`: tiruan kamera (getUserMedia, video.play, canvas) untuk tes.
- `e2e/screenshots.spec.ts`: tangkapan F-09 dengan kamera tiruan (opsi peluncuran Chromium di tingkat file).

## File yang dibuat / diubah

- Baru: `src/components/FaceCapture.tsx`, `src/components/FaceCapture.test.tsx`, `src/pages/FaceEnrollPage.tsx`, `src/pages/FaceEnrollPage.test.tsx`, `src/pages/TeachersFace.test.tsx`, `src/test/camera.ts`, `e2e/face.spec.ts`
- Diubah: `src/pages/TeachersSection.tsx`, `src/components/icons.tsx`, `src/App.tsx`, `e2e/screenshots.spec.ts`
- Dok: `docs/frontend/{screens,design-system,CHANGELOG}.md`, tangkapan `docs/frontend/img/f09-wajah-*` (12 gambar)

## Perubahan database / API / model

Tidak ada di frontend. Memakai API-02 (kolom wajah baru), API-08, 09, 25, 26 dari backend F-09.

## Cara menjalankan dan mencoba

```bash
cd frontend
npm run dev          # backend di port 8000 dengan FACE_EMBEDDING_KEY dan model terunduh
# masuk sebagai guru → Rekam Wajah; atau Admin TU → Data Master → Guru → Rekam
npx vitest run src/components/FaceCapture.test.tsx src/pages/FaceEnrollPage.test.tsx src/pages/TeachersFace.test.tsx
npx playwright test e2e/face.spec.ts
```

## Hasil pengujian

- Vitest: **323 lulus, 0 gagal**. Dibanding F-08 (304): 15 tes fitur baru (`FaceCapture` 9, `FaceEnrollPage` 3, `TeachersFace` 3) dan 4 kasus otomatis tes ukuran huruf/warna untuk file baru. Tes F-05 guru tetap lulus. Cakupan total: pernyataan 96,5%, cabang 91,1%, baris 98,1%; `FaceCapture.tsx` baris 100%, pernyataan 98,4%.
- Playwright: **41 lulus**, 29 dilewati. Tangkapan F-09: 4 lulus, 12 gambar.
- `tsc -b` bersih.
- **SDBM-UI-04:** kotak kamera 62vh, di HP 390×844 terukur ≥ 506,4 px (60%); bingkai oval di tengah (e2e).
- **SB9-F-09:** rekam 3 foto lewat API-08 di server asli 0,92–1,18 s (≤ 3 detik).
- Mode terang dan gelap dicek lewat tangkapan layar (`screens.md`).

## Keputusan dan penyimpangan

- D-43: foto dikirim ke server dan embedding dihitung di server (C300 menulis "embedding dari kamera browser"; dimaknai kamera di browser, bukan embedding di browser, agar liveness dan cek wajah ganda tidak bisa dilewati). Status wajah guru dibaca dari API-02 sampai API-23 dibangun (F-10).
- Waktu "Wajah sudah direkam pada …" ditampilkan dalam WIB (zona sekolah bawaan) karena guru belum punya akses ke pengaturan sekolah; diganti dengan zona dari API-23 di F-10.

## Masalah yang diketahui / pekerjaan lanjutan

- Kualitas foto tergantung kamera HP dan cahaya; pantau tolak palsu saat absen (F-10).
- Belum ada petunjuk posisi otomatis (mis. "wajah terlalu jauh" sebelum memotret); saat ini hanya dari jawaban server.
