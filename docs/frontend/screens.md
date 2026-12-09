# Layar Frontend

Daftar layar S01–S08 (C300) dan layar tambahan. Setiap layar: tujuan, peran, komponen, endpoint, tangkapan layar terang dan gelap (AGENTS.md bagian 2 dan 5).

| Kode | Layar | Path | Peran | Fitur | Status |
|---|---|---|---|---|---|
| — | Kerangka tampilan + pratinjau tema | `/` | semua (sementara) | F-01 | Selesai (sementara) |
| S01 | Halaman masuk | — | publik | F-03 | Belum |
| S02 | Beranda Guru | `/guru` | guru | F-10 | Halaman sementara |
| S03 | Absensi Guru | `/guru/absen` | guru | F-10 | Halaman sementara |
| S04 | Pindai kartu siswa | `/guru/pindai` | guru | F-12 | Halaman sementara |
| S05 | Dashboard | `/dashboard` | admin, kepsek | F-15 | Halaman sementara |
| S06 | Data Master (guru, kelas, siswa) | `/data-master` | admin | F-05, F-06 | Halaman sementara |
| S07 | Kartu QR | `/kartu-qr` | admin | F-13 | Halaman sementara |
| S08 | Laporan | `/laporan` | admin, kepsek | F-14 | Halaman sementara |
| — | Rekam wajah | `/guru/wajah` | guru | F-09 | Halaman sementara |
| — | Log audit | `/log-audit` | admin, kepsek | F-04 | Halaman sementara |
| — | Pengaturan | `/pengaturan` | admin | F-07 | Halaman sementara |

"Halaman sementara" = menu dan rute sudah ada, isinya hanya judul, kode layar, dan fitur yang akan membangunnya (`src/pages/PlaceholderPage.tsx`). Path dan peran menu sementara; dicocokkan dengan Tabel 3.7 C300 di F-03.

---

## Kerangka tampilan (AppShell) dan halaman pratinjau — F-01

- **Tujuan:** kerangka yang dipakai semua layar setelah masuk, dan halaman untuk memeriksa tema serta komponen di mode terang/gelap.
- **Peran:** sementara peran dipilih manual di halaman pratinjau (Admin TU / Kepala Sekolah / Guru). Mulai F-03 peran diambil dari token login dan halaman ini diganti S01 + beranda per peran.
- **Komponen:** `AppShell` (header: tombol menu HP, `Logo`, nama sekolah, nama peran, `ThemeToggle`; menu per peran dari `navigationFor(role)`), `PreviewPage` (pilihan peran, contoh warna token, `Button`, badge peringkat, tiga `StatusMessage`, `DataTable` 60 baris).
- **Menu per peran** (`src/layout/navigation.ts`):

  | Peran | Menu |
  |---|---|
  | Admin TU | Dashboard, Data Master, Kartu QR, Laporan, Log Audit, Pengaturan |
  | Kepala Sekolah | Dashboard, Laporan, Log Audit |
  | Guru | Beranda, Absen Masuk, Pindai Kartu, Rekam Wajah |

  Tidak ada menu absen pulang (AGENTS.md 6.8). Menu hanya menyembunyikan; hak akses tetap dicek server (F-03).
- **Endpoint:** tidak ada.
- **Tes:** `src/layout/AppShell.test.tsx`, `src/App.test.tsx`, `e2e/theme.spec.ts`, `e2e/smoke.spec.ts`.

| | Terang | Gelap |
|---|---|---|
| Komputer | ![](img/f01-kerangka-terang-komputer.png) | ![](img/f01-kerangka-gelap-komputer.png) |
| HP | ![](img/f01-kerangka-terang-hp.png) | ![](img/f01-kerangka-gelap-hp.png) |
