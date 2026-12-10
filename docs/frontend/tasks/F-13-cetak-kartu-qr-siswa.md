# F-13 — Cetak kartu QR siswa (Frontend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-04, SDBM-UI-01, SDBM-UI-03, SB9-NF-14
- Referensi C300: layar S07; API-10, API-14, API-15; Tabel 3.7 (Admin TU); C200 Fitur 4 dan UC-04

## Tes yang ditulis lebih dulu

Ditulis sebelum kode:

| Berkas | Kasus |
|---|---|
| `src/pages/QrCardsPage.test.tsx` (8) | judul + pilihan kelas "4A (10 siswa aktif)" + petunjuk; pilih kelas → daftar siswa aktif (API-15 `is_active=true`), **contoh kartu** (nama sekolah, judul, nama, NIS, "Kelas 4A"), "10 kartu = 2 lembar A4"; **kelas tanpa siswa → pesan + tombol tidak aktif (UC-04 2a)**; **cetak kelas → unduhan bernama `kartu-qr-4A.pdf`, pesan hijau, pratinjau PDF, "Unduh lagi"**; **cetak siswa terpilih → `student_id` berulang**, "Pilih semua" bisa dibatalkan; server menolak → pesan merah, tanpa unduhan; tombol tidak aktif selama PDF dibuat, ganti kelas membuang PDF lama (`revokeObjectURL`); daftar kelas gagal dimuat |
| `src/auth/api.test.ts` (+4) | `apiDownload`: isi berkas + nama + header + `Accept: application/pdf`; error JSON → `ApiError`; tanpa internet; `filenameFrom` (kutip, tanpa kutip, `filename*` UTF-8, tanpa nama, **folder dibuang**) |
| `src/theme/tokens.test.ts` (+1) | `.print-light` = token mode terang |

**Hasil pertama dijalankan (sebelum kode):**
- 5 gagal: 4 di `api.test.ts` (`apiDownload`/`filenameFrom` belum ada) dan 1 di `tokens.test.ts` (`.print-light` belum ada).
- `QrCardsPage.test.tsx` gagal dimuat karena `QrCardsPage` belum ada, sehingga 8 tesnya tidak bisa dijalankan.

**Ditulis setelah kode:**
- `src/lib/download.test.ts` (1);
- `AuthProvider.test.tsx` "download 401" (1);
- `e2e/qr-cards.spec.ts` (5);
- `e2e/screenshots-qr-cards.spec.ts`.

Saat kode dibuat:
- Dua perbaikan tes:
  - jumlah siswa tiruan disamakan dengan `total` (10);
  - tipe `setup()` diubah agar menerima jawaban berupa fungsi.
- Satu perbaikan tes e2e: `getByLabel('Kelas')` diubah menjadi `exact`, karena teks "Kelas 4A" di kartu dan pratinjau juga cocok.

## Yang dibangun

- `src/pages/QrCardsPage.tsx` (S07):
  - pilih kelas (API-10);
  - siswa aktif (API-15, `limit=200`);
  - contoh kartu dari siswa terpilih pertama;
  - jumlah lembar;
  - cetak kelas atau siswa terpilih (API-14);
  - unduhan otomatis lewat `saveFile`;
  - pratinjau PDF (`<iframe>` blob) dan "Unduh lagi";
  - jawaban lama diabaikan bila kelas berganti;
  - blob URL dibuang saat diganti, saat ganti kelas, dan saat halaman ditutup.
- `src/components/StudentCardPreview.tsx`: contoh kartu sesuai PDF (D-47), dengan QR contoh 21×21 (bukan kode siswa) dan warna cetak.
- `src/index.css`: kelas `.print-light` (token terang di dalam kartu, juga di mode gelap).
- `src/auth/api.ts`:
  - `send()` dipakai bersama;
  - `apiDownload()`;
  - `filenameFrom()`.

  `src/auth/AuthProvider.tsx`: `download()` (batas waktu 60 detik, 401 → keluar).
- `src/lib/download.ts`: `saveFile()`.
- `src/App.tsx`: rute `/kartu-qr` → `QrCardsPage`.
- `src/test/fetchMock.ts`: jawaban `raw`.

## File yang dibuat / diubah

- Baru:
  - `src/pages/QrCardsPage.tsx`, `src/pages/QrCardsPage.test.tsx`;
  - `src/components/StudentCardPreview.tsx`;
  - `src/lib/download.ts`, `src/lib/download.test.ts`;
  - `e2e/qr-cards.spec.ts`, `e2e/qrCardsHelpers.ts`, `e2e/screenshots-qr-cards.spec.ts`;
  - `e2e/fixtures/kartu-qr-contoh-4A.pdf`.
- Diubah:
  - `src/App.tsx`, `src/index.css`;
  - `src/auth/api.ts`, `src/auth/api.test.ts`;
  - `src/auth/AuthProvider.tsx`, `src/auth/AuthProvider.test.tsx`;
  - `src/theme/tokens.test.ts`, `src/test/fetchMock.ts`.
- Dok:
  - `docs/frontend/{screens,design-system,CHANGELOG}.md`;
  - `docs/frontend/img/f13-*`;
  - `docs/traceability.md`;
  - `BUILD_PLAN.md`.

## Perubahan database / API / model

Tidak ada. Frontend memakai API-14 dari F-13 BE. Header `Content-Disposition` dan `X-Card-Count` dibuka lewat CORS di backend.

## Cara menjalankan dan mencoba

```bash
cd backend && uvicorn app.main:app --port 8000
cd frontend && npm run dev
# masuk sebagai Admin TU → menu "Kartu QR" → pilih kelas → "Cetak Kartu Kelas (PDF)"
npx playwright test e2e/qr-cards.spec.ts
SCREENSHOTS=1 npx playwright test e2e/screenshots-qr-cards.spec.ts
```

## Hasil pengujian

- **Vitest:** 483 lulus, 0 gagal (42 berkas). Cakupan total 95,3% baris; `QrCardsPage.tsx` 98,5% baris, `api.ts` 98%, `AuthProvider.tsx` 100%. `tsc` bersih.
- **Playwright:** 55 lulus (50 lama + 5 baru), 49 dilewati (tangkapan layar, hanya dengan `SCREENSHOTS=1`).
- **Backend:** 582 lulus. **ML:** 99 lulus (tidak tersentuh).
- **Target BUILD_PLAN F-13:**
  - PDF A4 8 kartu per lembar ≤ 5 detik: backend, 40 siswa 0,17 detik;
  - QR terbaca pemindai F-12: backend, ZXing dan jsQR;
  - S07 pratinjau dan unduh: tes di atas.
- **SDBM-UI-01:** tombol ≥ 48 px dan tanpa geser samping di layar 360 px (e2e).
- **Mode terang/gelap:** dicek lewat tangkapan layar. Kartu contoh tetap berwarna cetak.

## Keputusan dan penyimpangan

- **D-47** (cetak siswa terpilih, tata letak kartu).
- **Pratinjau** memakai contoh kartu HTML (selalu tampil, juga di HP) ditambah `<iframe>` PDF asli setelah dibuat. Kode QR asli tidak pernah ada di peramban selain di dalam berkas PDF, jadi contoh kartu memakai pola QR contoh.
- PDF langsung diunduh setelah dibuat. Tautan "Unduh lagi" disediakan bila peramban memblokir unduhan otomatis.

## Masalah yang diketahui / pekerjaan lanjutan

- Sebagian peramban HP tidak menampilkan PDF di `<iframe>`; petunjuk di layar meminta membuka berkas yang sudah diunduh. Chromium headless (tangkapan layar) juga tidak menampilkannya.
- Daftar siswa menampilkan maksimal 200 siswa aktif per kelas (batas API-15). Cetak Kartu Kelas tetap mencakup semua siswa aktif, dan layar menampilkan keterangan bila lebih.
- Uji cetak fisik dan pemindaian kartu cetak dengan HP sekolah dilakukan saat uji lapangan (F-21).
