# F-10 — Absen masuk guru online (Frontend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SDBM-UI-02, SDBM-UI-03 (juga SB9-F-05, SDBM-UI-04)
- Referensi C300: layar S02 Beranda Guru, S03 Absensi Guru; Tabel 3.5 API-23, API-27, API-28, API-29; C200 UC-02

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/lib/geo.test.ts` (3) | haversine: 0 m, ±30/±250 m, Monas–Bundaran HI (sama dengan tes backend) |
| `src/pages/TeacherHomePage.test.tsx` (4) | belum absen → tautan "Absen Masuk" ke S03 + jam absen + kelas wali + menu; sudah absen hijau; terlambat kuning; wajah belum direkam → "Rekam Wajah sekarang" |
| `src/pages/TeacherCheckInPage.test.tsx` (8) | lokasi otomatis + hijau + kamera otomatis; **berhasil**: nonce, koordinat, akurasi, 1 foto, `client_event_id` UUID, `captured_at` terkirim, layar terkunci; **luar radius**: pesan C200, kamera tidak dibuka, "Ambil Lokasi Lagi"; GPS kurang akurat; izin lokasi ditolak; **wajah tidak cocok**: pesan server, nonce baru diambil, bisa ulang; sudah absen → terkunci; wajah belum direkam |
| `src/pages/TeacherHistoryPage.test.tsx` (2) | tabel 30 hari (tanggal, jam WIB, status, jarak); filter tanggal dikirim ke API-28 |
| `src/components/FaceCapture.test.tsx` (+1) | mode absen: kamera menyala sendiri, 1 foto, tombol "Ambil Foto" |
| `e2e/checkin.spec.ts` (3) | **dari Beranda sampai tercatat 2 klik (≤ 3)** dan lokasi valid ≤ 2 detik setelah klik; luar radius tanpa kamera; HP 390×844 tombol ≥ 48 px, kotak kamera ≥ 60%, tidak melebar |

**Hasil pertama dijalankan (sebelum kode):** keempat file Vitest baru gagal dimuat (`./geo`, `./TeacherHomePage`, `./TeacherCheckInPage`, `./TeacherHistoryPage` belum ada); tes mode absen `FaceCapture` gagal (tombol "Ambil Foto" belum ada).

`e2e/checkin.spec.ts` ditulis setelah halaman dibuat dan langsung lulus. Saat tangkapan layar dibuat, ternyata di layar komputer ada dua tautan "Absen Masuk" (menu samping dan tombol utama). Locator lalu dibatasi ke `main`, dan tes dijalankan ulang (lulus).

## Yang dibangun

- `src/pages/TeacherHomePage.tsx` (S02), `src/pages/TeacherCheckInPage.tsx` (S03), `src/pages/TeacherHistoryPage.tsx` (Riwayat Saya); rute di `src/App.tsx`.
- `src/components/FaceCapture.tsx`: `count` (jumlah foto) dan `autoStart` (kamera menyala sendiri).
- `src/components/Button.tsx`: `ButtonLink`.
- `src/lib/geo.ts` (`distanceM`), `src/lib/format.ts` (`formatTime`, `formatLongDate`, `hhmm`), `src/lib/teacher.ts` (tipe data guru).
- `src/test/teacherFixtures.ts`; `e2e/screenshots.spec.ts` (tangkapan F-10).

## File yang dibuat / diubah

- Baru: `src/pages/TeacherHomePage.tsx`, `TeacherCheckInPage.tsx`, `TeacherHistoryPage.tsx` (+ tes masing-masing), `src/lib/geo.ts`, `geo.test.ts`, `teacher.ts`, `src/test/teacherFixtures.ts`, `e2e/checkin.spec.ts`
- Diubah: `src/components/FaceCapture.tsx`, `FaceCapture.test.tsx`, `src/components/Button.tsx`, `src/lib/format.ts`, `src/App.tsx`, `e2e/screenshots.spec.ts`
- Dok: `docs/frontend/{screens,design-system,CHANGELOG}.md`, tangkapan `docs/frontend/img/f10-*` (16 gambar)

## Perubahan database / API / model

Tidak ada di frontend. Memakai API-23, 27, 28, 29 dari backend F-10.

## Cara menjalankan dan mencoba

```bash
cd frontend
npm run dev    # backend di port 8000; masuk sebagai guru yang sudah merekam wajah, dalam jam absen
npx vitest run src/pages/TeacherCheckInPage.test.tsx
npx playwright test e2e/checkin.spec.ts
```

## Hasil pengujian

- Vitest: **349 lulus, 0 gagal**. Dibanding F-09 (323): 18 tes fitur baru dan 8 kasus otomatis tes ukuran huruf/warna untuk file baru. Cakupan total: pernyataan 96,2%, cabang 90,2%, baris 97,9%. Halaman baru 100%.
- Playwright: **44 lulus**, 33 dilewati. Tangkapan F-10: 4 lulus, 16 gambar.
- `tsc -b` bersih.
- **SDBM-UI-02:** 2 klik dari Beranda sampai absen tercatat (e2e menghitung klik).
- **SB9-NF-01:** lokasi valid tampil ≤ 2 detik setelah klik "Absen Masuk" (e2e, GPS tiruan).
- **SDBM-UI-03:** setiap hasil hijau/kuning/merah + ikon + teks bahasa Indonesia; pesan C200 untuk luar radius, wajah tidak cocok, anti-spoofing.
- Mode terang dan gelap dicek lewat tangkapan layar (`screens.md`).

## Keputusan dan penyimpangan

- D-44:
  - lokasi dibaca otomatis dan kamera menyala otomatis, agar memenuhi ≤ 3 langkah (C200 UC-02 menulis tombol "Ambil Lokasi" dan "Buka Kamera"; keduanya diganti langkah otomatis, dengan tombol pemulihan "Ambil Lokasi Lagi");
  - satu foto per absen.
- Jam di Riwayat Saya ditampilkan WIB (zona bawaan sekolah); S02/S03 memakai zona dari API-23/27.

## Masalah yang diketahui / pekerjaan lanjutan

- Absen tanpa internet (antrean IndexedDB, pesan kuning, sinkronisasi) di F-11.
- Belum ada pratinjau peta titik guru; hanya jarak dalam meter.
