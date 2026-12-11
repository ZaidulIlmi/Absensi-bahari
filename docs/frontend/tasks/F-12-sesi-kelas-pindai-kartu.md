# F-12 — Sesi kelas dan pindai kartu siswa (Frontend)

- Tanggal: 2026-12-10
- Status: Selesai (layar koreksi status untuk Admin TU dibuat di F-14, lihat bawah)
- Kode spesifikasi: SB9-F-03, SB9-NF-03, SB9-NF-07, SB9-C-02, SDBM-UI-02, SDBM-UI-03, SDBM-UI-04
- Referensi C300: layar S04; API-24, API-33, API-35..38; C200 UC-03 (alur dan pesan)

## Tes yang ditulis lebih dulu

Ditulis sebelum kode (29 tes dalam 4 berkas):

| Berkas | Kasus |
|---|---|
| `src/scan/scan.test.ts` (10) | hash kode kartu sama dengan server; status lokal hadir/terlambat (07.00.59 masih hadir); bundel per sesi, cocok lewat hash, **kode asli tidak tersimpan**, dihapus saat Keluar; **20 pindaian offline → 20/20 terkirim, antrean kosong**; tanpa internet antrean utuh; per sesi maks. 100; satu sesi saja; 404 → dibuang sebagai ditolak |
| `src/scan/decoder.test.ts` (3) | QR kode 32 karakter terbaca; bingkai kosong → null; **dekode satu bingkai 640×480 < 1 detik** |
| `src/components/QrScanner.test.tsx` (5) | **kotak 62vh + bingkai persegi**, kamera belakang, tanpa cermin; kode berulang diabaikan; dijeda; izin ditolak → merah + tombol; kamera mati saat ditutup |
| `src/pages/StudentScanPage.test.tsx` (11) | pilih kelas (kelas wali di atas + badge, guru pengganti, sesi ditutup → "Lihat hasil"); "Mulai Pindai" → API-33 → layar pindai + suara diizinkan; tanpa internet lanjutkan sesi tersimpan; **pindai berhasil: hijau + nama + kelas + bunyi + API-36 + daftar**; **kode asing: merah C200, tidak dikirim**; **sudah tercatat: kuning**; ditolak server → dibatalkan + merah; **tanpa internet: kuning "Tersimpan di HP" → terkirim saat online**; sesi belum tersimpan; **ubah status manual (API-37)**; **tutup sesi → konfirmasi → Alpa** |

**Hasil pertama dijalankan (sebelum kode):** 4 berkas gagal dimuat (modul `scan/*`, `QrScanner`, `StudentScanPage` belum ada) → **29 gagal, 0 lulus**.

Saat kode dibuat:
- Dua tes salah dan diperbaiki:
  - tes pertama membandingkan `scanned_at` persis, padahal jam tes terus berjalan;
  - tes kedua menekan tombol yang belum muncul karena bundel dari IndexedDB dimuat setelah pesan tampil.
- Tes `e2e/scan.spec.ts` (4) ditulis bersama helper kamera QR. Pada percobaan pertama, tes offline menemukan **kesalahan kode**: saat internet kembali, S04 dan `OfflineProvider` mengirim antrean yang sama bersamaan (4 kiriman untuk 2 pindaian). Server tidak membuat data ganda, tetapi kiriman ganda tetap boros. Diperbaiki dengan dua hal: pengiriman kini dijalankan berurutan, dan hasilnya disiarkan ke S04. Ditambah tes unit "dua pengiriman bersamaan".
- **Penyimpangan proses:** 5 tes untuk dekoder (`createDecoder`) dan bunyi (`feedback.test.ts`) ditulis **setelah** kode, karena laporan cakupan menunjukkan dua modul itu belum teruji (10% dan 9%).

## Yang dibangun

- **S04** (`src/pages/StudentScanPage.tsx` pilih kelas, `ScanSession.tsx` sesi pindai, `ScanHeader.tsx`), rute `/guru/pindai` dan `/guru/pindai?sesi=<id>`.
- **`QrScanner`** (`src/components/QrScanner.tsx`): kamera belakang otomatis, kotak 62vh, bingkai persegi; isi bingkai dipotong ke kanvas ≤ 480 px dan didekode tiap 120 ms; kode yang sama diabaikan 2,5 detik.
- **`src/scan/`**:
  - `bundle.ts`: hash, simpan/muat bundel, cari siswa, status lokal, tanggal sekolah;
  - `scanQueue.ts`: antrean, kirim per sesi maks. 100, berurutan, siarkan hasil;
  - `decoder.ts`: BarcodeDetector atau jsQR;
  - `feedback.ts`: bunyi Web Audio + getar.
- `src/lib/sessions.ts` (tipe, label status, hitung jumlah), `src/lib/camera.ts` (pesan kamera bersama).
- Dexie versi 2: tabel `scanBundles`, `scanQueue`; `clearOfflineData` ikut menghapusnya.
- `OfflineProvider`: antrean pindai ikut dikirim saat aplikasi dibuka, saat online lagi, tiap menit, dan sebelum Keluar.

## File yang dibuat / diubah

- Baru:
  - `src/pages/{StudentScanPage,ScanSession,ScanHeader}.tsx`, `src/components/QrScanner.tsx`;
  - `src/scan/{bundle,scanQueue,decoder,feedback}.ts`, `src/lib/{sessions,camera}.ts`;
  - `src/test/scanFixtures.ts`;
  - tes: `src/pages/StudentScanPage.test.tsx`, `src/components/QrScanner.test.tsx`, `src/scan/{scan,decoder,feedback}.test.ts`;
  - e2e: `e2e/{scan.spec,scanHelpers,screenshots-scan.spec}.ts`.
- Diubah: `src/App.tsx`, `src/offline/db.ts`, `src/offline/OfflineProvider.tsx`, `src/components/FaceCapture.tsx` (pesan kamera dari `lib/camera.ts`), `package.json` (+ `jsqr` 1.4.0, dev `qrcode` 1.5.4, `@types/qrcode`).
- Dok:
  - `docs/frontend/{screens,design-system,offline,CHANGELOG}.md`, `docs/frontend/img/f12-*` (12 gambar);
  - `docs/decisions.md` (D-46 bagian frontend), `docs/traceability.md`, `BUILD_PLAN.md`.

## Perubahan database / API / model

- Database server: tidak ada. IndexedDB HP: Dexie versi 2 (`scanBundles`, `scanQueue`).
- API: memakai API-24, 33, 35, 36, 37, 38 (dibuat di F-12 BE).
- Model: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd frontend
npm install
npm run dev          # login sebagai guru → Beranda → "Pindai Kartu Siswa" → "Mulai Pindai"
npm test             # Vitest
npx playwright test e2e/scan.spec.ts
SCREENSHOTS=1 npx playwright test e2e/screenshots-scan.spec.ts   # tangkapan layar F-12
```

Kamera butuh HTTPS atau `localhost`. Kartu QR dicetak di F-13; untuk mencoba sekarang, buat QR dari isi `students.qr_token` siswa uji.

## Hasil pengujian

- Vitest: **463 lulus, 0 gagal**, termasuk 35 tes baru F-12. Cakupan total: pernyataan 95,2%, cabang 88,8%, baris 97,5%. File baru:

  | File | Baris |
  |---|---|
  | `QrScanner.tsx` | 95% |
  | `ScanSession.tsx` | 95% |
  | `bundle.ts`, `decoder.ts` | 100% |
  | `feedback.ts`, `scanQueue.ts` | 96% |

  Satu kali, saat cakupan dihitung, tes waktu mesin wajah F-11 (`engine.test.ts`, batas 3 detik) gagal dengan 5,1 detik. Penyebabnya CPU sibuk. Tes itu lulus saat dijalankan sendiri dan pada dua putaran penuh berikutnya.
- Playwright: **50 lulus** (46 lama + 4 baru), tangkapan layar dilewati. Tangkapan F-12: 4 lulus, 12 gambar.
- `tsc -b` bersih.
- **Target C200 / BUILD_PLAN:**
  - **SB9-NF-03 (≤ 1 detik/kartu):**
    - dekode jsQR satu bingkai 480×480 = **±20 ms** (20/20 terbaca, Node di komputer pengembang);
    - pemindaian tiap 120 ms;
    - nama + centang tampil dari bundel di HP tanpa menunggu jaringan;
    - server mencatat < 1 detik (tes BE).

    Kamera HP asli pada jarak 10–30 cm diuji di F-18.
  - **SDBM-UI-02:** 2 klik dari Beranda sampai kartu tercatat (`e2e/scan.spec.ts`, klik dihitung).
  - **SDBM-UI-04:** kotak kamera ≥ 60% tinggi layar HP 390×844 dan bingkai persegi (e2e).
  - **20 pindaian offline → 20/20 tanpa duplikat:** dibuktikan di dua tingkat. Antrean HP diuji di `scan.test.ts`, server di `test_sessions.py`. Alur e2e "tanpa internet → kuning → terkirim otomatis" diuji dengan 2 kartu.
  - **SDBM-UI-03:** hijau / kuning / merah + ikon + teks Indonesia, pesan C200 "Gagal: Kode barcode tidak valid atau tidak terdaftar".

## Keputusan dan penyimpangan

- **D-46 (frontend):**
  - kartu dicocokkan di HP dulu, lalu dikirim (online dan offline lewat jalur yang sama);
  - dekoder BarcodeDetector/jsQR;
  - bunyi Web Audio tanpa berkas;
  - Admin TU belum punya layar sesi.
- C200 UC-03 menulis tombol "Mulai Pindai" di halaman pemindai. Di sini tombol itu ada di kartu kelas dan sekaligus membuka sesi, sehingga alur tetap ≤ 3 langkah (2 klik).
- Pindaian tanpa internet tetap berbunyi "berhasil", tetapi pesannya **kuning** "Tersimpan di HP…" (AGENTS.md: kuning = tersimpan sementara).

## Masalah yang diketahui / pekerjaan lanjutan

- Layar koreksi status siswa untuk Admin TU (API-37/38 sudah ada) dibuat di F-14 (S08 laporan siswa). **Selesai di F-14** (2026-12-11): panel "Koreksi status" di tab Siswa S08 dan Rekap Kelas, lihat `docs/frontend/tasks/F-14-laporan-rekap.md`.
- Membuka sesi baru dan ubah status manual butuh internet; pindai tanpa internet hanya untuk sesi yang sudah dibuka hari itu.
- Uji di HP asli (kamera belakang, cahaya kelas, jarak 10–30 cm, iOS Safari tanpa BarcodeDetector) di F-18.
