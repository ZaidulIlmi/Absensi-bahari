# F-19 — Uji browser dan aksesibilitas (Frontend)

- Tanggal: 2026-12-11
- Status: **Sebagian**.
  - Selesai: uji otomatis di Chromium, Firefox, WebKit (Safari), emulasi Pixel 5 (Android) dan iPhone 12 (iOS); semua layar dalam mode terang dan gelap; perbaikan semua temuan.
  - Belum: uji di **HP Android 9+ dan iOS 14+ sungguhan**. Protokolnya ada di bawah, dijalankan bersama uji lapangan F-20/F-21 karena butuh server HTTPS dan HP guru.
- Kode spesifikasi: SB9-NF-14, SB9-NF-15, SDBM-UI-01, SDBM-UI-02, SDBM-UI-03, SDBM-UI-04, SDBM-UI-05 (juga SB9-UI-01, SB9-NF-08 untuk CSP)
- Referensi C300: semua layar S01–S08 dan layar tambahan, 3.6 (keamanan, header CSP)

## Tes yang ditulis lebih dulu

| Berkas | Kasus |
|---|---|
| `e2e/screens.ts` | Daftar 20 tampilan (S01–S08, Log Audit, Pengaturan, Akun Saya, Riwayat, Rekap Kelas, Rekam Wajah, Absen tanpa internet, 404, plus S01 dengan pesan gagal dan formulir Tambah guru), masing-masing dengan backend tiruan. Data dibuat cukup banyak agar pembagian halaman ikut diuji: 30 guru, 172 siswa, 60 baris log |
| `e2e/accessibility.spec.ts` (4 tes × 20 tampilan) | axe-core WCAG 2.1 AA mode terang dan mode gelap; huruf ≥ 16 px, target sentuh ≥ 48×48 px dengan jarak ≥ 8 px; tanpa gulir samping di 360/768/1366 px dan tabel ≤ 25 baris |
| `e2e/camera.spec.ts` (2) | Rekam Wajah dan S04: kamera menyala, kotak bidik ≥ 60% tinggi layar, oval tegak (`border-radius: 50%`), kotak benar-benar persegi |
| `playwright.config.ts` | Proyek `firefox`, `webkit`, `android` (Pixel 5), `iphone` (iPhone 12) di samping `chromium` |
| `src/test/legacy-browsers.test.ts` (4) | `browserslist` mencakup Chrome/Firefox 100, Safari 15, iOS 14; `crypto.randomUUID` hanya dengan cadangan; larangan `.at()`, `structuredClone`, `Object.hasOwn`, `findLast`, `toSorted`, `AbortSignal.timeout`, dll.; panduan kamera punya cadangan tanpa `aspect-ratio` |
| `src/offline/OfflineProvider.test.tsx` (+1) | HP tanpa WebAssembly SIMD: API-31 tidak dipanggil, pesan kuning jelas |
| `src/pages/StudentScanPage.test.tsx` (+1) | Peramban tanpa `crypto.randomUUID`: pindai tetap tercatat dengan id cadangan 32 heksadesimal |
| `src/security/headers.test.ts` (diubah) | `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN` (ditambahkan setelah temuan WebKit, juga ditulis gagal dulu) |

**Hasil pertama dijalankan (sebelum perbaikan):**
- Vitest: 4 gagal. Penyebabnya: `ScanSession.tsx` memanggil `crypto.randomUUID()` tanpa cadangan (`TypeError: crypto.randomUUID is not a function`), belum ada cek SIMD, dan belum ada kelas/cadangan panduan kamera. Kemudian `headers.test.ts`: 2 gagal.
- Playwright (5 proyek sekaligus, sebelum perbaikan): **154 gagal**, 515 lulus. Penyebabnya:

| Temuan | Proyek | Jenis |
|---|---|---|
| Jarak antar tautan menu samping 4 px (< 8 px), di semua layar yang login | semua | **Nyata**: SDBM-UI-01 |
| `aria-hidden-focus`: grafik S05/S08 `aria-hidden` tetapi Recharts 3 memasang `tabindex=0` di SVG | semua | **Nyata**: WCAG 4.1.2 |
| `scrollable-region-focusable`: tabel yang digeser ke samping di HP tidak bisa dicapai papan ketik (S08, Rekap Kelas) | Pixel 5, iPhone | **Nyata**: WCAG 2.1.1 |
| Bingkai persegi S04 di layar lebar 504×312 px (bukan persegi): `max-h` memotong tinggi tanpa memotong lebar | Chromium, Firefox | **Nyata**: SDBM-UI-04. Tes lama hanya mengukur HP 390 px |
| Pratinjau PDF kartu QR (S07) diblokir: "Refused to load blob:… frame-ancestors" | WebKit | **Nyata**: Safari menerapkan `frame-ancestors 'none'` halaman ke iframe `blob:` buatannya sendiri |
| Kamera tidak menyala | WebKit, iPhone | Batas lingkungan: WebKit Playwright di Windows tidak punya `navigator.mediaDevices` (dicek langsung). Aplikasi sudah menampilkan pesan "kamera tidak didukung" |
| `login.spec.ts` mencari menu samping | Pixel 5 | Asumsi tes komputer. Spesifikasi itu tidak lagi dijalankan di proyek HP |
| Login > 2 s, "connection refused", halaman mogok, waktu habis | Firefox, WebKit, iPhone | Beban: 5 proyek dengan banyak worker sekaligus di satu laptop. Hilang saat diulang dengan 3 worker |

Satu kasus **"Page crashed"** Firefox di Pengaturan muncul dua kali di putaran berbeban. Kasus itu lulus saat diulang sendiri dan di putaran akhir (3 worker). Dicatat sebagai mogok proses Firefox headless saat memori komputer penuh, bukan galat halaman.

## Yang dibangun

**Infrastruktur uji**
- 5 proyek Playwright. Spesifikasi yang butuh video kamera tiruan dari berkas (`CHROMIUM_ONLY`) hanya di Chromium. Proyek HP menjalankan `accessibility`, `camera`, `theme`, `security` dan `smoke`.
- `e2e/screens.ts`: satu daftar tampilan yang bisa dipakai ulang uji lain.
- `@axe-core/playwright` (dev).
- CI memasang `chromium firefox webkit`.

**Perbaikan aksesibilitas**
- Menu samping `gap-1` → `gap-2` (`AppShell.tsx`).
- `accessibilityLayer={false}` pada `TrendChart` dan `EarlyChart`. Grafik tetap `aria-hidden`; angkanya ada di teks/tabel.
- `DataTable`: wadah geser `role="region"`, `aria-labelledby` = judul tabel, `tabIndex=0`.

**Perbaikan peramban**
- `ScanSession.tsx`: `client_event_id` dari `eventId()` (cadangan `getRandomValues`).
- `src/offline/support.ts` → `supportsOfflineFace()`: modul wasm SIMD terkecil divalidasi. `OfflineProvider` tidak meminta paket bila tidak didukung, dan menampilkan pesan kuning.
- Panduan kamera:
  - kelas `guide-oval`/`guide-square`;
  - bingkai persegi `w-[min(70%,max(43.4vh,14rem))]` + `aspect-square`, jadi persegi di semua lebar;
  - cadangan `@supports not (aspect-ratio: 1 / 1)` untuk Safari/iOS < 15.
- CSP halaman `frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN` (`src/security/headers.ts` dan contoh Nginx).

## File yang dibuat / diubah

- Baru:
  - `frontend/e2e/screens.ts`, `accessibility.spec.ts`, `camera.spec.ts`
  - `frontend/src/offline/support.ts`, `frontend/src/test/legacy-browsers.test.ts`
- Diubah:
  - `frontend/playwright.config.ts`, `package.json`/`package-lock.json` (`@axe-core/playwright`)
  - `src/layout/AppShell.tsx`, `src/components/{DataTable,TrendChart,EarlyChart,FaceCapture,QrScanner}.tsx`
  - `src/pages/ScanSession.tsx`, `src/offline/OfflineProvider.tsx`, `src/index.css`, `src/security/headers.ts`
  - tes `headers.test.ts`, `OfflineProvider.test.tsx`, `StudentScanPage.test.tsx`
  - `frontend/README.md`, `.github/workflows/ci.yml`
- Backend: `backend/deploy/nginx/sb9.conf.example` (dua header frontend).
- Dokumen:
  - `docs/frontend/{CHANGELOG,screens,design-system,offline}.md`
  - `docs/backend/{CHANGELOG,security,deployment}.md`
  - `docs/decisions.md` (D-53), `docs/traceability.md`
  - `BUILD_PLAN.md`

## Perubahan database / API / model

Tidak ada. Header frontend di contoh Nginx berubah: `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`.

## Cara menjalankan dan mencoba

```bash
cd frontend
npx playwright install chromium firefox webkit     # sekali saja
npx playwright test --workers=3                    # 5 proyek
npx playwright test e2e/accessibility.spec.ts --project=webkit
npx playwright test e2e/accessibility.spec.ts --project=iphone -g "S04"
npx vitest run src/test/legacy-browsers.test.ts
```

## Hasil pengujian

- **Playwright, putaran akhir (5 proyek, 3 worker, 6,7 menit): 649 lulus, 0 gagal, 0 flaky**, 61 dilewati (60 tangkapan layar tanpa `SCREENSHOTS=1`, 1 butuh backend asli).

  | Proyek | Lulus | Termasuk |
  |---|---|---|
  | chromium | 159 | semua spesifikasi lama + 80 uji aksesibilitas + 2 kamera |
  | firefox | 148 | idem, tanpa 5 spesifikasi kamera-berkas |
  | webkit (Safari) | 148 | idem; kamera: pesan "kamera tidak didukung" + ukuran kotak bidik (lihat catatan) |
  | android (Pixel 5) | 97 | 80 aksesibilitas, 2 kamera (kamera tiruan menyala), tema, keamanan, smoke |
  | iphone (iPhone 12) | 97 | idem; kamera seperti WebKit |

- **Aksesibilitas (SB9-NF-14):** 0 pelanggaran axe-core WCAG 2.1 AA pada 20 tampilan × 2 mode × 5 proyek (200 pemindaian), termasuk kontras ≥ 4,5:1 yang diukur axe pada warna sebenarnya.
- **SDBM-UI-01:** semua teks yang tampil ≥ 16 px; semua tombol, isian, tab dan tautan menu ≥ 48×48 px dan berjarak ≥ 8 px, di kelima proyek.
- **SDBM-UI-05:** tidak ada gulir samping halaman di 360, 768, 1366 px (dan 393/390 px di proyek HP); semua tabel ≤ 25 baris (guru 30 → 2 halaman, siswa 172 dan log 60 dari server per 25).
- **SDBM-UI-04:** kotak bidik ≥ 60% tinggi layar di semua proyek; oval tegak dan kotak persegi (selisih ≤ 2 px) di HP maupun layar 1280 px.
- **SDBM-UI-02 dan SDBM-UI-03:** tidak berubah dari F-10/F-12 (2 klik; warna + ikon + teks). Spesifikasi `checkin`/`scan` tetap di Chromium (kamera berkas); pesan S01 gagal (merah + ikon + teks) kini juga dicek di kelima proyek. Waktu tampil < 1 s tidak diukur terpisah di F-19.
- **Vitest: 571 lulus** (51 berkas). Cakupan: baris 97,75%, pernyataan 95,62%, cabang 88,85%, fungsi 94,49%.
- `npm run typecheck` bersih.
- Backend **684 lulus** (cakupan 99,20%), ML **106 lulus**.
- **Pemindaian bundel hasil build** untuk API yang belum ada di Safari 14/15.0:
  - `Intl.Segmenter` (bundel grafik Recharts) dijaga `typeof … === 'function'`; `BigInt` di bundel utama hanya dipakai di cabang `typeof x === 'bigint'` (tidak jalan tanpa BigInt);
  - `Object.hasOwn` hanya di bundel onnxruntime yang dimuat di peramban ber-SIMD (Safari ≥ 16.4);
  - satu-satunya pemakaian tanpa cadangan adalah `crypto.randomUUID` di S04, dan sudah diperbaiki.

Catatan WebKit: `webkit` dan `iphone` di Windows memakai port WebKit tanpa media capture (`navigator.mediaDevices` tidak ada). Di sana `camera.spec.ts` memeriksa pesan "Gagal: Kamera hanya bisa dipakai lewat HTTPS atau di peramban yang mendukung kamera.", tinggi kotak bidik, dan bentuk panduan. Tes diberi anotasi `catatan`. Kamera Safari sungguhan diuji dengan protokol di bawah. Di CI (Linux) WebKit mungkin punya kamera tiruan; tes otomatis memilih jalur yang sesuai.

## Protokol uji di HP sungguhan (SB9-NF-15) — dijalankan di F-20/F-21

Syarat: aplikasi sudah terpasang di server HTTPS (F-20). Butuh akun guru uji yang wajahnya sudah direkam, akun admin, 3 kartu QR uji, dan akses ke lokasi sekolah.

**Perangkat minimum** (pakai HP guru bila ada):

| # | Perangkat | OS | Peramban |
|---|---|---|---|
| A | HP Android lama | Android 9 | Chrome versi yang ada di HP (catat versinya; ≥ 100) |
| B | HP Android baru | Android 13+ | Chrome terbaru |
| C | iPhone lama | iOS 14.5–15.x | Safari |
| D | iPhone baru | iOS 16.4+ | Safari |
| E | Laptop TU | Windows | Chrome, Firefox, Edge |

**Langkah untuk setiap perangkat** (centang ✓/✗, catat waktu dan pesan):
1. Buka alamat HTTPS. Halaman masuk tampil dengan logo. Ganti mode terang/gelap di pengaturan HP, lalu cek tampilan ikut berubah, dan cek tombol tema manual.
2. Masuk sebagai guru. Beranda (S02) tampil ≤ 2 s; tidak ada teks terpotong atau geser samping; tombol mudah disentuh dengan jempol.
3. **Absen masuk (S03)** di dalam radius:
   - izin lokasi dan kamera depan muncul dalam bahasa Indonesia;
   - oval panduan terlihat di tengah;
   - hasil hijau ≤ 3 s; jumlah langkah dari beranda ≤ 3.
4. Di luar radius (≥ 150 m): pesan merah "di luar area sekolah".
5. **Pindai kartu (S04)**, wali kelas:
   - kamera belakang menyala dengan kotak persegi;
   - 3 kartu pada jarak 10–30 cm, tiap kartu tercatat ≤ 1 s dengan bunyi;
   - kartu yang sama dua kali menghasilkan kuning.
6. **Tanpa internet** (mode pesawat sesudah langkah 2 pernah online):
   - **A, B, D:** absen masuk tersimpan kuning, lalu terkirim otomatis saat online (hijau di S02);
   - **C (iOS < 16.4):** S02 harus menampilkan pesan kuning "HP ini belum bisa absen tanpa internet …" dan absen online tetap jalan (D-53).
7. "Tambahkan ke Layar Utama" (PWA), buka dari ikon, ulangi langkah 2.
8. Masuk sebagai admin (E, dan D untuk Safari):
   - S07 pratinjau PDF kartu QR tampil (Safari: cek tidak kosong; F-19 memperbaiki CSP untuk ini);
   - S08 unduh Excel ≤ 2 klik dan berkas terbuka.
9. Aksesibilitas singkat:
   - TalkBack (A/B) atau VoiceOver (C/D) membacakan judul S01, isian, tombol "Masuk", dan pesan hasil S03;
   - perbesar huruf HP ke 130%, lalu cek S02/S03 masih terbaca tanpa geser samping.

**Kriteria lulus:**
- semua langkah ✓ di A–E (langkah 6 di C: lulus bila pesan kuningnya tampil);
- catat model HP, versi OS dan versi peramban di `docs/frontend/tasks/F-19-uji-browser-dan-aksesibilitas.md` bagian ini, atau di laporan F-21.

## Keputusan dan penyimpangan

Lihat **D-53**. Ringkasnya:
- Uji otomatis memakai mesin peramban terbaru. Versi lama dijaga target build (D-12), tes statis, dan protokol HP.
- **Absen tanpa internet butuh iOS 16.4+ / Chrome 91+** (WebAssembly SIMD). Ini penyimpangan dari SB9-NF-15 hanya untuk fitur offline; HP lebih lama mendapat pesan jelas dan tetap bisa absen online.
- iOS 14.0–14.4 belum mengenal `gap` flexbox, jadi minta pembaruan ke iOS ≥ 14.5 (gratis untuk semua iPhone ber-iOS 14).
- CSP halaman `frame-ancestors 'self'` (bukan `'none'`) agar pratinjau PDF jalan di Safari. Situs lain tetap tidak bisa membingkai aplikasi.
- `login.spec.ts` dan spesifikasi kamera-berkas tidak dijalankan di semua proyek (alasan di D-53).
- Tangkapan layar di `docs/frontend/img/` tidak dibuat ulang. Perubahan tampilan F-19 hanya jarak menu 4 → 8 px dan bingkai persegi di layar lebar; gambar lama tetap mewakili layar-layarnya.

## Masalah yang diketahui / pekerjaan lanjutan

- **Uji HP sungguhan** (protokol di atas) di F-20/F-21. SB9-NF-15 berstatus Sebagian sampai protokol itu dijalankan.
- Kamera Safari/iOS belum diuji otomatis, karena WebKit Playwright di Windows tanpa kamera. Bisa diuji di CI Linux atau di HP sungguhan.
- Uji beban 5 proyek sekaligus dengan banyak worker membuat laptop pengembang kewalahan (login > 2 s, Firefox mogok). Jalankan dengan `--workers=3` di komputer lokal; CI memakai bawaan Playwright.
- Bila uji lapangan menemukan guru dengan iPhone iOS < 16.4 yang sering absen tanpa internet, tinjau ulang build onnxruntime-web tanpa SIMD (D-53).
