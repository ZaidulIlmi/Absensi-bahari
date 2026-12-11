# Design System — Frontend

Tema mengikuti logo SD Bahari Muhammadiyah 9: **biru laut** (utama), **pink** (aksen), **putih**. Ada **mode terang dan mode gelap** (AGENTS.md bagian 5). Dibangun di F-01.

## 1. Warna (token)

Semua warna adalah token. Kode warna hanya boleh ada di dua tempat, dan tes `tokens.test.ts` memastikan keduanya sama:
- `src/theme/tokens.ts` (TypeScript, dipakai tes kontras)
- `src/index.css` (variabel CSS `--color-<token>`)

Tailwind hanya mengenal warna token (`tailwind.config.ts` mengganti seluruh palet, bukan menambah). Kelas seperti `bg-blue-500` tidak ada, dan tes `no-hardcoded-colors.test.ts` menolak kode hex, `rgb()`, warna arbitrer `bg-[#…]`, maupun nama palet bawaan di komponen.

| Token | Terang | Gelap | Kelas contoh | Dipakai untuk |
|---|---|---|---|---|
| `primary` | `#1B5FAA` | `#5AA9F0` | `bg-primary`, `text-primary` | Header, menu aktif, tombol utama, tautan |
| `on-primary` | `#FFFFFF` | `#0B1A2E` | `text-on-primary` | Teks di atas header/tombol utama |
| `primary-soft` | `#E3EEFA` | `#12263F` | `bg-primary-soft` | Kartu terpilih, kepala tabel, garis tabel |
| `accent` | `#C2255C` | `#F48FB1` | `text-accent` | Penanda, badge peringkat, garis fokus keyboard |
| `accent-soft` | `#FCE4EC` | `#3A1F2E` | `bg-accent-soft` | Latar badge/chip pink |
| `background` | `#FFFFFF` | `#0B1A2E` | `bg-background` | Latar halaman |
| `surface` | `#F3F8FD` | `#12263F` | `bg-surface` | Kartu, panel, latar pesan status, baris tabel genap |
| `text` | `#0F2540` | `#EAF2FB` | `text-text` | Teks utama |
| `text-muted` | `#4A5D75` | `#A9BBD0` | `text-text-muted` | Keterangan |
| `success` | `#1E7A3A` | `#57C27A` | `text-success` | Pesan berhasil |
| `warning` | `#8A5200` | `#F2B84B` | `text-warning` | Tersimpan sementara / peringatan |
| `danger` | `#C62828` | `#EF6B6B` | `text-danger` | Pesan gagal |

Aturan:
- **Pink tidak dipakai untuk pesan gagal**; gagal selalu `danger` (merah).
- Pasangan warna baru wajib ditambahkan ke `CONTRAST_PAIRS` di `src/theme/tokens.ts` agar ikut dites.
- Opacity modifier Tailwind (`bg-primary/50`) tidak bekerja dengan token variabel CSS; jangan dipakai.

### Kontras (SB9-NF-14), hasil tes otomatis `contrast.test.ts`

Rumus WCAG 2.x. Target ≥ 4,5 : 1 untuk semua pasangan.

| Pasangan (teks di atas latar) | Terang | Gelap |
|---|---|---|
| `text` di atas `background` | 15,45 : 1 | 15,48 : 1 |
| `text` di atas `surface` | 14,46 : 1 | 13,52 : 1 |
| `text` di atas `primary-soft` | 13,15 : 1 | 13,52 : 1 |
| `text` di atas `accent-soft` | 12,84 : 1 | 13,14 : 1 |
| `text-muted` di atas `background` | 6,74 : 1 | 8,91 : 1 |
| `text-muted` di atas `surface` | 6,31 : 1 | 7,79 : 1 |
| `primary` di atas `background` | 6,43 : 1 | 6,97 : 1 |
| `primary` di atas `surface` | 6,02 : 1 | 6,09 : 1 |
| `primary` di atas `primary-soft` | 5,48 : 1 | 6,09 : 1 |
| `primary` di atas `on-primary` | 6,43 : 1 | 6,97 : 1 |
| `on-primary` di atas `primary` | 6,43 : 1 | 6,97 : 1 |
| `accent` di atas `background` | 5,66 : 1 | 7,83 : 1 |
| `accent` di atas `surface` | 5,29 : 1 | 6,85 : 1 |
| `accent` di atas `accent-soft` | **4,70 : 1** (terendah) | 6,65 : 1 |
| `success` di atas `background` | 5,38 : 1 | 7,83 : 1 |
| `success` di atas `surface` | 5,04 : 1 | 6,84 : 1 |
| `warning` di atas `background` | 6,39 : 1 | 9,77 : 1 |
| `warning` di atas `surface` | 5,98 : 1 | 8,53 : 1 |
| `danger` di atas `background` | 5,62 : 1 | 5,81 : 1 |
| `danger` di atas `surface` | 5,26 : 1 | 5,08 : 1 |

## 2. Mode gelap

| Keadaan | Hasil |
|---|---|
| Belum pernah memilih | Ikut perangkat (`prefers-color-scheme`), dan ikut berubah bila pengaturan perangkat berubah |
| Menekan tombol bulan/matahari di header | Ganti mode; pilihan disimpan di `localStorage` kunci `sb9-theme` |
| `localStorage` diblokir (mode privat) | Tetap bisa ganti mode untuk sesi itu; tidak error (try/catch) |

Cara kerja:
- `src/index.css`: `:root` = terang; `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) }` = gelap ikut perangkat; `:root[data-theme='dark']` = gelap pilihan manual.
- `src/theme/ThemeProvider.tsx` selalu menulis `data-theme` di `<html>`; hook `useTheme()` memberi `theme`, `setTheme`, `toggleTheme`.
- `public/theme-init.js` dimuat di `<head>` untuk memasang pilihan tersimpan sebelum React jalan (layar tidak berkedip). File terpisah, bukan skrip inline, agar lolos CSP (F-17).

## 3. Tipografi

- Huruf sistem: `system-ui, -apple-system, Segoe UI, Roboto, …` (tanpa unduhan font; cepat di HP).
- **Ukuran dasar 16 px** (`html { font-size: 16px }`) — SDBM-UI-01.
- Skala yang tersedia: `text-base` 16 px, `text-lg` 18 px, `text-xl` 20 px, `text-2xl` 24 px, `text-3xl` 30 px. **`text-xs` dan `text-sm` dihapus** dari konfigurasi; tes `font-size.test.ts` juga menolak ukuran arbitrer `text-[…]`.
- Judul halaman `h1` = `text-2xl font-bold`; judul bagian `h2` = `text-xl font-bold`.

## 4. Ukuran sentuh

- Semua tombol, tautan menu, dan pilihan radio minimal **48×48 px** (`min-h-touch min-w-touch` = 3rem) — SDBM-UI-01. Dicek Playwright (`e2e/theme.spec.ts`).
- Fokus keyboard: garis 3 px warna `accent` dengan jarak 2 px, terlihat di kedua mode.

## 5. Komponen

| Komponen | File | Kegunaan | Kode |
|---|---|---|---|
| `ThemeProvider`, `useTheme` | `src/theme/ThemeProvider.tsx` | Status tema | SB9-NF-14 |
| `ThemeToggle` | `src/components/ThemeToggle.tsx` | Tombol ganti mode (ikon bulan/matahari, label "Ganti ke mode gelap/terang") | SB9-NF-14 |
| `StatusMessage` | `src/components/StatusMessage.tsx` | Pesan berhasil/peringatan/gagal | SDBM-UI-03 |
| `Button` | `src/components/Button.tsx` | Tombol `primary` (isi biru), `secondary` (garis biru), `danger` (garis + teks merah, untuk hapus; F-05) | SDBM-UI-01 |
| `DataTable` | `src/components/DataTable.tsx` | Tabel berhalaman, maks. 25 baris | SDBM-UI-05 |
| `Logo`, `LogoView` | `src/components/Logo.tsx` | Logo resmi sekolah (oval, D-13), dengan pengganti "SD BM9" bila file hilang | AGENTS.md 5 |
| `Icon` | `src/components/icons.tsx` | Ikon garis `currentColor`, selalu `aria-hidden`; F-07 menambah `location`, F-09 `camera` | SDBM-UI-03 |
| `QrScanner` | `src/components/QrScanner.tsx` | Kamera belakang, kotak 62vh + bingkai persegi; dekode QR ±8×/detik (BarcodeDetector atau jsQR); kode sama diabaikan 2,5 detik | SDBM-UI-04, SB9-NF-03 |
| `FaceCapture` | `src/components/FaceCapture.tsx` | Kotak kamera 62vh + bingkai oval; `count` foto JPEG (3 rekam wajah F-09, 1 absen F-10), `autoStart` untuk absen ≤ 3 langkah | SDBM-UI-04, SDBM-UI-03, SDBM-UI-02 |
| `ButtonLink` | `src/components/Button.tsx` | Tautan berpenampilan tombol (mis. "Absen Masuk" S02 → S03) dengan varian yang sama dengan `Button` (F-10) | SDBM-UI-01 |
| `formatTime`, `formatLongDate`, `hhmm` | `src/lib/format.ts` | "06.45 WIB", "Jumat, 11 Desember 2026", "06.00" (F-10) | — |
| `distanceM` | `src/lib/geo.ts` | Jarak haversine di perangkat, sama dengan server (F-10) | SB9-F-01 |
| `OfflineStatusCard` | `src/offline/OfflineStatusCard.tsx` | Kartu "Absen tanpa internet" di S02: siap/menyiapkan, antrean, hasil sinkron (F-11) | SDBM-UI-03 |
| `LocationStep`, `useSchoolLocation` | `src/pages/checkinLocation.tsx` | Langkah "1. Lokasi" bersama untuk absen online dan tanpa internet (F-11) | SB9-F-01 |
| `AppShell` | `src/layout/AppShell.tsx` | Header + menu per peran + area isi; nama pengguna dan tombol **Keluar** di menu (F-03) | SDBM-UI-05 |
| Isian teks (pola) | `src/pages/LoginPage.tsx`, `AccountPage.tsx` | Tinggi ≥ 48 px, garis 2 px `text-muted`, fokus garis + ring `primary`, label di atas isian, latar `background` | SDBM-UI-01 |
| `FormField`, `INPUT_CLASS` | `src/components/FormField.tsx` | Isian berlabel dengan petunjuk dan pesan salah per kolom (F-05) | SDBM-UI-01, SDBM-UI-03 |
| Tab (pola) | `src/pages/DataMasterPage.tsx` | Tab ≥ 48 px, garis bawah 4 px `primary` untuk tab aktif, panah kiri/kanan berpindah tab (F-05) | SDBM-UI-01 |
| `SelectField` | `src/components/FormField.tsx` | Pilihan (`<select>`) berlabel dengan petunjuk dan pesan salah per kolom, gaya sama dengan `FormField` (F-06) | SDBM-UI-01, SDBM-UI-03 |
| `DeleteDialog` | `src/components/DeleteDialog.tsx` | Konfirmasi hapus di dalam halaman, `role="alertdialog"`, garis `danger`; tombol pengganti opsional (mis. "Nonaktifkan saja") untuk kode error tertentu (F-06, dipakai guru/kelas/siswa) | SDBM-UI-03 |
| `ActiveBadge`, `RowActions`, `ReadOnlyNote`, `CheckboxField`, `WarningHint` | `src/components/MasterData.tsx` | Bagian bersama data master: chip Aktif/Nonaktif, tombol Ubah/Hapus per baris (label pembaca layar "Ubah <nama>"), keterangan baca saja, kotak centang 24 px dalam baris ≥ 48 px, petunjuk kuning "Perhatian:" (F-06) | SDBM-UI-01, SDBM-UI-03 |
| `useApiResource` | `src/lib/useApiResource.ts` | Memuat data GET (`data`, `loading`, `error`); jawaban lama diabaikan bila path berubah; `reloadKey` untuk muat ulang (F-06) | — |
| `forms` | `src/lib/forms.ts` | `REQUIRED`, `CHECK_FIELDS`, `MAX_UPLOAD_BYTES`, `fieldErrorFrom` (error server → kolom), `messageOf` (F-06) | SDBM-UI-03 |

### StatusMessage (SDBM-UI-03)

```tsx
<StatusMessage variant="success">Absen masuk tercatat pukul 06.45 WIB.</StatusMessage>
<StatusMessage variant="warning">Tersimpan di HP, dikirim otomatis saat online.</StatusMessage>
<StatusMessage variant="danger">Di luar radius sekolah.</StatusMessage>
<StatusMessage variant="success" title="Berhasil">Data guru disimpan.</StatusMessage>
```

| Varian | Warna | Ikon | Role ARIA | Label pembaca layar |
|---|---|---|---|---|
| `success` | `success` (hijau) | lingkaran centang | `status` | "Berhasil:" |
| `warning` | `warning` (kuning) | segitiga seru | `status` | "Perhatian:" |
| `danger` | `danger` (merah) | lingkaran silang | `alert` | "Gagal:" |

Bentuk: latar `surface`, garis 2 px dengan garis kiri 8 px berwarna varian. Jadi warna, ikon, dan teks selalu tampil bersama.

Pesan dari server sudah diawali "Gagal: …" / "Berhasil: …" (`docs/backend/api.md`). Bila teks diawali label yang sama dengan varian, label tersembunyi tidak ditambahkan lagi agar pembaca layar tidak membaca "Gagal: Gagal: …" (F-03). Pemberitahuan sesi berakhir di S01 memakai varian `warning` tanpa awalan "Gagal:".

### DataTable (SDBM-UI-05)

```tsx
<DataTable caption="Daftar siswa" columns={columns} rows={rows} rowKey={(r) => r.id} />
```
- `pageSize` bawaan 25; nilai di atas 25 dibatasi jadi 25 (`MAX_PAGE_SIZE`).
- Teks Indonesia: "Menampilkan 1–25 dari 60", "Halaman 1 dari 3", tombol "Sebelumnya"/"Berikutnya", "Belum ada data".
- Bila data berkurang (hapus/filter), halaman otomatis kembali ke halaman terakhir yang sah.
- Di layar sempit tabel bisa digulir menyamping di dalam kotaknya sendiri (halaman tidak ikut melebar); teks halaman pindah ke baris sendiri di atas tombol.
- **Halaman dari server (F-04):** untuk data besar, kirim `serverPagination={{ page, total, onPageChange, loading }}`; `rows` berisi baris halaman itu saja (ambil dari API dengan `limit=25&offset=(page-1)*25`). Selama `loading` tombol halaman nonaktif.

  ```tsx
  <DataTable caption="Catatan aktivitas" columns={columns} rows={data.items} rowKey={(r) => r.id}
             serverPagination={{ page, total: data.total, onPageChange: setPage, loading }} />
  ```

### FormField dan formulir (F-05)

```tsx
<FormField id="guru-nip" label="NIP" value={nip} onChange={setNip}
           error={errors.nip} hint="Guru bisa masuk dengan NIP atau username." />
```
- Label selalu di atas isian; petunjuk (`text-muted`) di bawahnya.
- Bila `error` ada: garis isian merah (`danger`), `aria-invalid="true"`, dan baris merah tebal **ikon silang + teks** di bawah isian. Teks tanpa awalan "Gagal:", mis. "Kolom ini wajib diisi". Pesan salah dan petunjuk dihubungkan lewat `aria-describedby`, jadi dibacakan saat isian difokus.
- Pola formulir data master: `noValidate` (pemeriksaan bawaan browser dimatikan agar pesannya berbahasa Indonesia). Saat simpan ditekan, kolom wajib diperiksa di perangkat. Bila ada yang salah, tampil satu `StatusMessage` merah di atas formulir ("Gagal: Periksa kembali kolom yang ditandai merah") dan setiap kolom ditandai. Error server yang membawa `field` (`ApiError.field`) ditempelkan ke kolomnya, dan isian **tidak dikosongkan** (C200 UC-06).
- Tindakan merusak (hapus) memakai `Button variant="danger"` dan konfirmasi `role="alertdialog"` bergaris `danger`. Pink tidak dipakai untuk hapus/gagal.

### Konfirmasi hapus, petunjuk, dan unggah berkas (F-06)

```tsx
<DeleteDialog
  title={`Hapus siswa ${nama}?`}
  description="Data siswa dihapus permanen dan kartunya tidak berlaku. …"
  onConfirm={() => hapus().then(() => 'Berhasil: Data siswa dihapus')}
  fallback={{ codes: new Set(['student_has_history']), label: 'Nonaktifkan saja', run: nonaktifkan }}
  onDone={tampilkanPesanHijau}
  onCancel={tutup}
/>
```
- Judul dialog mendapat fokus saat muncul. Bila server menolak, pesan merahnya tampil. Bila kodenya cocok dengan `fallback.codes`, tombol "Ya, hapus" diganti tombol pengganti; bila tidak, "Ya, hapus" dinonaktifkan agar tidak diulang.
- **Petunjuk kuning** (`WarningHint`) dipakai untuk akibat dari pilihan di formulir (mis. "Perhatian: kartu lama tidak bisa dipindai lagi…"). Petunjuk ini **bukan** `role="status"`, agar tidak bersaing dengan pesan berhasil/gagal yang dibacakan pembaca layar.
- **Hasil proses massal** (impor CSV): `StatusMessage` hijau untuk jumlah yang berhasil, petunjuk kuning untuk jumlah yang gagal, lalu `DataTable` berisi baris gagal dengan alasan berwarna `danger` (teks, bukan hanya warna).
- **Unggah berkas:** isian `type="file"` dengan label, `accept=".csv,text/csv"`, pemeriksaan di perangkat sebelum kirim (tanpa berkas, > 1 MB) dengan pesan merah. Badan `FormData` dikirim lewat `request()` tanpa `Content-Type` JSON. Contoh berkas disediakan sebagai tautan unduh `data:` (tanpa panggilan server).

### Formulir pengaturan panjang (F-07)

- Formulir panjang dibagi **kartu bagian** (`<section aria-labelledby>` + `h2` di dalam kartu `surface`, garis `primary-soft`), bukan `fieldset/legend`: judul tidak menimpa garis kartu dan tetap rapi saat terbungkus di HP.
- Dua kolom di layar ≥ `md`, satu kolom di HP.
- **Batas angka dari server** (API-20 `limits`) dipakai untuk petunjuk ("Antara 10 dan 100 meter.") dan pemeriksaan di perangkat; frontend tidak menulis angka C200 sendiri.
- Angka desimal ditampilkan dengan koma ("0,60") dan menerima koma atau titik; koordinat memakai titik (format peta).
- Hasil tindakan di dalam formulir (mis. GPS terbaca) memakai `StatusMessage` hijau/kuning/merah tepat di bawah tombolnya.
- Formulir diberi `key={updated_at}`: diisi ulang hanya setelah data di server berubah, sehingga isian yang sedang diketik tidak hilang saat data dimuat ulang di belakang.
- Mode baca saja (kepsek) memakai daftar `<dl>` ringkas, bukan isian `disabled` (isian nonaktif bawaan browser kontrasnya rendah).

### Kamera (F-09) — SDBM-UI-04

- Kotak bidik setinggi **62vh** (C200: ≥ 60% tinggi layar aktif; 2% cadangan pembulatan piksel), lebar penuh, sudut membulat, latar `surface` sebelum kamera menyala.
- **Bingkai oval** wajah: rasio 3:4, tinggi 72% kotak, di tengah, garis putus-putus 4 px `accent` (pink = penanda) dengan garis luar 2 px `background` agar terlihat di gambar kamera terang maupun gelap. Untuk QR siswa (F-12) dipakai **bingkai persegi** dengan aturan yang sama: sisi = yang lebih kecil dari 70% lebar dan 70% tinggi kotak (`w-[min(70%,max(43.4vh,14rem))]`), sudut membulat. F-19: sebelumnya di layar lebar bingkai ini menjadi persegi panjang (504×312 px), karena batas tinggi memotong rasio. Kelas `guide-oval`/`guide-square` punya cadangan ukuran `vh`/`vw` untuk Safari/iOS < 15 yang belum mengenal `aspect-ratio` (`src/index.css`, D-53). Bagian di dalam bingkai itulah yang didekode.
- **Umpan balik pindai (F-12):** pesan hasil selalu di atas kamera agar terlihat tanpa menggulir; hijau + bip tinggi + getar pendek (tercatat), kuning + dua bip (sudah tercatat / tersimpan di HP), merah + nada rendah (kode tidak terdaftar). Bunyi dibuat Web Audio (tanpa berkas suara), diizinkan lewat sentuhan "Mulai Pindai".
- **Warna status siswa (F-12):** Hadir `success`, Terlambat `warning`, Sakit/Izin `primary`, Alpa `danger`, Belum `text-muted`. Pink tetap hanya penanda (badge "Kelas wali").
- Gambar kamera depan dicerminkan (`-scale-x-100`) agar terasa seperti cermin; foto yang dikirim tidak dicerminkan.
- Status langkah di bagian bawah kotak (`aria-live="polite"`), pesan hasil dengan `StatusMessage` di bawah petunjuk.
- Kamera dimatikan setelah berhasil, saat tombol "Matikan kamera", dan saat komponen ditutup.

### Alur tugas guru (F-10) — SDBM-UI-02

- Tugas kritis (absen masuk) maksimal 3 langkah dari Beranda: tombol utama besar di S02 (penuh lebar di HP, huruf `xl`), lalu langkah otomatis (lokasi, kamera) tanpa tombol tambahan bila tidak ada masalah; tombol hanya muncul untuk keputusan pengguna ("Ambil Foto") atau pemulihan ("Ambil Lokasi Lagi").
- Setiap langkah diberi nomor ("1. Lokasi", "2. Foto wajah") dan hasilnya langsung terlihat sebagai `StatusMessage` hijau/merah.
- Jam ditulis dengan titik ("06.45 WIB"), tanggal lengkap berbahasa Indonesia.

### Status tanpa internet (F-11) — SDBM-UI-03

- **Kuning = tersimpan sementara** (sesuai AGENTS.md 5): banner "Tidak ada internet…", "Tersimpan di HP pukul …", "N absen menunggu dikirim". Hijau hanya setelah server menerima; merah bila HP atau server menolak (dengan alasan).
- Status tanpa internet selalu menyebut apa yang terjadi berikutnya ("dikirim otomatis saat ada internet"), agar guru tidak mengulang absen.
- Setelah absen offline, layar tidak berubah sendiri saat koneksi kembali; hasil sinkron tampil di Beranda.

### Kartu QR cetak (F-13) — `.print-light`

- Kartu dicetak di kertas putih, jadi contoh kartu di S07 (`StudentCardPreview`) **selalu memakai token mode terang** lewat kelas `.print-light` (`src/index.css`, dicek `tokens.test.ts`), juga saat aplikasi dalam mode gelap. Teks di luar kartu (keterangan, tombol) tetap mengikuti tema.
- Susunan kartu (sama dengan PDF API-14, D-47):
  - header `primary` dengan logo dan teks `on-primary`;
  - garis `accent` 1,5 mm;
  - badan `background`;
  - nama `text` tebal, NIS `text-muted`, badge kelas `accent-soft` / `accent`.
- QR selalu hitam di atas putih di PDF agar kontras terbaik untuk kamera. Di contoh layar dipakai pola contoh berwarna `text`, bukan kode asli.
- Pink hanya penanda (garis, badge), tidak dipakai untuk pesan.

### Laporan (F-14) — SDBM-UI-03, SDBM-UI-05

- **Chip ringkasan** (`SummaryChips` di `src/components/ReportDownloads.tsx`): daftar `<ul aria-label>` berbentuk kapsul, latar `surface`, garis `primary-soft`, teks berwarna token sesuai arti (Hadir `success`, Terlambat `warning`, Alpa `danger`, Sakit/Izin/Kehadiran `primary`, Belum `text-muted`). Warna selalu bersama teks "Hadir: 5".
- **Angka status di tabel** memakai warna teks yang sama (`REPORT_STATUS_TEXT` di `src/lib/reports.ts`); badge "nonaktif" memakai `accent-soft`/`accent` (pink = penanda, bukan pesan gagal).
- **Tombol unduh:** "Unduh Excel" = tombol utama, "Unduh PDF" = sekunder; keduanya tidak aktif bila tidak ada data.
- **Kolom aksi di depan** pada tabel yang lebar (Koreksi di tabel per tanggal sesi) agar tombol terlihat di HP tanpa geser samping; tabel boleh digeser di dalam kotaknya, halaman tidak.
- **F-19:** wadah geser tabel (`DataTable`) adalah `role="region"` bernama judul tabel dengan `tabIndex=0`, jadi bisa difokus dan digeser dengan tombol panah (WCAG 2.1.1). Garis fokus mengikuti aturan `:focus-visible`.

### Dashboard dan grafik (F-15) — SB9-NF-14, SDBM-UI-03

- **Kartu ringkasan** (`StatCard` di `DashboardPage.tsx`): `<section>` berlabel, latar `surface`, garis `primary-soft`, label `text-muted`, angka `text-3xl` tebal, ikon dalam kotak `accent-soft`/`accent` (pink = penanda). Grid 1 kolom (HP), 2 kolom (≥ 640 px), 4 kolom (≥ 1280 px).
- **Bilah progres kelas:** jalur `primary-soft`, isi `success`; dekoratif (`aria-hidden`), persen selalu ditulis sebagai teks.
- **Grafik (Recharts):** warna diambil dari token mode aktif lewat `trendColors(theme)` (`src/lib/dashboard.ts`): Guru = `primary` garis utuh, Siswa = `accent` garis putus-putus (beda bentuk, bukan hanya warna), kisi `primary-soft`, teks sumbu `text-muted` 16 px, tooltip latar `surface`. Tanpa animasi. Grafik `aria-hidden`; angkanya tersedia sebagai tabel di "Lihat angka per hari". F-19: `accessibilityLayer={false}` di setiap grafik Recharts, agar tidak ada elemen yang bisa difokus di dalam `aria-hidden` (WCAG 4.1.2).
- **Ikon baru:** `users`, `student`, `calendar`, `chevron-right` (`src/components/icons.tsx`).

### Peringkat (F-16) — SDBM-UI-03, SB9-NF-14

- **Badge peringkat** (`RankBadge` di `src/components/EarlyRank.tsx`): lingkaran ≥ 40 px, latar `accent-soft`, angka tebal `accent`. Peringkat 1–3 diberi garis tepi `accent`. Pink di sini adalah **penanda**, bukan pesan gagal. Nomor selalu ditulis sebagai teks, dan `aria-label` "Peringkat n".
- **Daftar peringkat** (`EarlyRankList`): baris berlatar `background` dengan garis `primary-soft`; nama tebal, keterangan `text-muted`.
- **Grafik batang (Recharts)** (`src/components/EarlyChart.tsx`):
  - warna dari token mode aktif lewat `earlyColors(theme)` (`src/lib/earlyArrivals.ts`): batang `primary`, peringkat 1–3 `accent`;
  - angka hari ditulis di ujung batang (`text`), jadi arti tidak hanya dari warna;
  - kisi `primary-soft`, sumbu `text-muted` 16 px, nama dipotong 18 karakter;
  - tanpa animasi, `aria-hidden`; angkanya ada di tabel.

### Waktu (F-04)

Server mengirim waktu UTC (`…Z`); tampilkan dengan `formatDateTime(iso, timezone)` (`src/lib/format.ts`) → "09/12/2026 07.45.00 WIB". Zona waktu diambil dari respons API (`school_settings.timezone`); singkatan WIB/WITA/WIT dari `timeZoneLabel`.

### Logo

Logo resmi ada di `src/assets/logo-sd-bahari.png` (oval tegak 256×384 px, luar oval transparan, D-13). `Logo` memuatnya otomatis lewat `import.meta.glob` dengan label "Logo SD Bahari Muhammadiyah 9" dan `object-contain` di kotak persegi (header 48 px, S01 80 px, contoh kartu 44 px). Bila berkas hilang tampil lingkaran putih bertuliskan "SD BM9".

Ikon dari logo yang sama (`public/`): `favicon.png` 48 px (tab peramban), `icon-192.png` dan `icon-512.png` (manifest PWA `src/pwa/manifest.ts`, transparan), `apple-touch-icon.png` 180 px berlatar putih (layar utama iPhone). Ukurannya dijaga `src/brand.test.ts`. Mengganti logo = buat ulang keempat ikon dengan ukuran yang sama.

## 6. Tata letak (responsif)

| Lebar layar | Menu | Header |
|---|---|---|
| < 768 px (HP) | Tersembunyi; tombol ☰ "Buka menu" membuka daftar menu di bawah header; memilih menu menutupnya | Logo, nama sekolah (boleh terlipat), nama peran |
| ≥ 768 px (komputer) | Menu samping 256 px selalu tampil | Ditambah "Sistem Kehadiran ·" sebelum nama peran |

Tautan "Lewati ke isi" muncul saat menekan Tab pertama kali.

## 7. Contoh tangkapan layar

Dibuat dengan `npm run screenshots` (Playwright, `e2e/screenshots.spec.ts`).

| | Terang | Gelap |
|---|---|---|
| Komputer 1280 px | ![terang komputer](img/f01-kerangka-terang-komputer.png) | ![gelap komputer](img/f01-kerangka-gelap-komputer.png) |
| HP 390 px | ![terang HP](img/f01-kerangka-terang-hp.png) | ![gelap HP](img/f01-kerangka-gelap-hp.png) |

## 8. Dukungan browser dan aksesibilitas (F-19)

Target SB9-NF-15: Chrome, Firefox, Safari; Android 9+ dan **iOS 14+**. Karena itu dipakai **Tailwind CSS v3.4** (v4 butuh Safari 16.4+) dan `build.target` diturunkan ke Safari 14 (D-12).

Aturan untuk komponen baru (dicek otomatis di 5 proyek Playwright, `e2e/accessibility.spec.ts`, dan `src/test/legacy-browsers.test.ts`):

| Aturan | Alasan | Dicek oleh |
|---|---|---|
| Lolos axe-core WCAG 2.1 AA di mode terang **dan** gelap | SB9-NF-14 | `accessibility.spec.ts` |
| Huruf ≥ 16 px; target sentuh ≥ 48×48 px; jarak antar target ≥ 8 px (mis. `gap-2`) | SDBM-UI-01. F-19: menu samping semula `gap-1` (4 px) | `accessibility.spec.ts` |
| Halaman tidak bergulir ke samping di 360/768/1366 px; tabel lebar digeser di dalam `DataTable` | SDBM-UI-05 | `accessibility.spec.ts` |
| Tabel ≤ 25 baris per halaman: pakai `DataTable` | SDBM-UI-05 | `accessibility.spec.ts`, `DataTable.test.tsx` |
| Elemen `aria-hidden` tidak boleh berisi apa pun yang bisa difokus (grafik: `accessibilityLayer={false}`) | WCAG 4.1.2 | axe `aria-hidden-focus` |
| Wadah yang bisa digulir harus bisa difokus (`tabIndex=0` + nama) | WCAG 2.1.1 | axe `scrollable-region-focusable` |
| Jangan pakai `crypto.randomUUID` tanpa cadangan (pakai `eventId()`), `.at()`, `structuredClone`, `Object.hasOwn`, `findLast`, `toSorted`, `AbortSignal.timeout` | Belum ada di Safari 14/15.0 | `legacy-browsers.test.ts` |
| `aspect-ratio` perlu cadangan `@supports not (aspect-ratio: 1 / 1)` bila bentuknya penting | Safari < 15 | `legacy-browsers.test.ts` (panduan kamera) |
| Fitur yang butuh WebAssembly SIMD (absen tanpa internet) dicek dulu dengan `supportsOfflineFace()` | Safari/iOS < 16.4 | `OfflineProvider.test.tsx` |

Batas versi yang diketahui (D-53):
- absen tanpa internet butuh iOS 16.4+ / Chrome 91+;
- iOS 14.0–14.4 belum mengenal `gap` flexbox, jadi minta perbarui ke iOS ≥ 14.5.

## 9. Keamanan halaman (CSP) — F-17, SB9-NF-08

Sumber tunggal: `src/security/headers.ts` (`contentSecurityPolicy`, `securityHeaders`, `PERMISSIONS_POLICY`).

| Direktif | Nilai | Akibat bagi komponen |
|---|---|---|
| `default-src` | `'self'` | Semua berkas dari domain sendiri. Tidak ada CDN, Google Fonts, atau gambar dari luar |
| `script-src` | `'self' 'wasm-unsafe-eval'` | **Tidak ada skrip sebaris** (`<script>…</script>`, `onclick="…"`, `eval`, `new Function`). Skrip awal ditulis sebagai berkas di `public/` (mis. `theme-init.js`). WebAssembly onnxruntime boleh |
| `style-src` | `'self'` | **Tidak ada `<style>` atau atribut `style="…"` di HTML.** Prop `style={{…}}` React dan gaya Recharts tetap jalan (lewat CSSOM). Warna tetap lewat token Tailwind |
| `img-src` | `'self' data: blob:` | Logo, gambar QR (`data:`), pratinjau kamera (`blob:`) |
| `connect-src` | `'self'` (+ asal API bila `VITE_API_BASE_URL` alamat lengkap) | `fetch` hanya ke API sendiri |
| `frame-src` | `'self' blob:` | Pratinjau PDF kartu QR (S07) |
| `worker-src` | `'self'` | Service worker PWA |
| `object-src` | `'none'` | Tanpa `<object>`/`<embed>` |
| `base-uri`, `form-action` | `'self'` | |
| `frame-ancestors` | `'self'` | Halaman tidak bisa dibingkai situs lain (hanya lewat header). F-19: `'self'`, bukan `'none'`, karena Safari menerapkannya juga ke iframe `blob:` pratinjau PDF S07 (D-53) |

Header lain: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` (F-19), `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=(), payment=(), usb=()`.

Cara dipasang:
- **build:** `<meta http-equiv="Content-Security-Policy">` tepat setelah `<meta charset>` di `index.html` (plugin `sb9-security-policy` di `vite.config.ts`). Tetap berlaku saat halaman dibuka dari cache service worker;
- **`vite preview`:** semua header di atas;
- **produksi:** Nginx mengirim header yang sama (`backend/deploy/nginx/sb9.conf.example`). `headers.test.ts` memastikan nilainya sama persis;
- **`npm run dev`:** tanpa CSP, karena HMR React memakai skrip sebaris. Pelanggaran baru ketahuan di tes e2e (build).

Tes e2e: semua spesifikasi memakai `test` dari `e2e/test.ts`. Fixture otomatisnya menggagalkan tes bila browser melaporkan pelanggaran CSP. Komponen baru yang memakai skrip/gaya sebaris atau sumber luar akan langsung gagal di `npm run e2e`.

