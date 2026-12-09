# F-04 — Log audit (Frontend)

- Tanggal: 2026-12-09
- Status: Selesai
- Kode spesifikasi: SB9-NF-07 (juga SDBM-UI-03, SDBM-UI-05)
- Referensi C300: Tabel 3.5 API-22, Tabel 3.7 (Admin TU dan Kepala Sekolah melihat log audit); layar tambahan (tidak ada kode S di C300)

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/pages/AuditLogPage.test.tsx` (10 tes) | Judul + keterangan "tidak bisa diubah atau dihapus" + memuat `limit=25&offset=0` dengan token; baris berisi waktu WIB, "Tidak dikenal", label aksi, rincian Indonesia, ikon merah untuk gagal; tanpa tombol ubah/hapus; filter dikirim ke server dan kembali ke halaman 1; pilihan aksi dari server + "Semua aktivitas"; hapus filter; tanggal terbalik ditolak tanpa memanggil server; halaman berikutnya → `offset=25`; data kosong; server menolak → pesan merah |
| `src/pages/auditFormat.test.ts` (6 tes) | Rincian login gagal; terjemahan alasan; kunci tak dikenal/objek/kosong; tanpa detail; teks lama; penanda aksi gagal |
| `src/lib/format.test.ts` (5 tes) | UTC → WIB; berganti tanggal lewat tengah malam; WITA/WIT; teks bukan tanggal; singkatan zona |
| `src/components/DataTable.test.tsx` (+4 tes) | Halaman dari server: jumlah dari `total`; tombol memanggil `onPageChange`; halaman terakhir; nonaktif saat memuat |
| `src/App.test.tsx` (+1 tes) | Kepala sekolah membuka `/log-audit` |
| `e2e/audit.spec.ts` (4 tes) | Kepsek: 25 baris, waktu WIB, pindah halaman; filter jenis aktivitas; guru → Akses ditolak; HP 360 px tanpa gulir menyamping, isian ≥ 48 px |

**Hasil pertama dijalankan (sebelum kode):**
- Vitest: 5 file gagal — 3 tidak bisa dimuat (`AuditLogPage`, `auditFormat`, `lib/format` belum ada) dan **5 tes gagal** (4 DataTable halaman server, 1 App `/log-audit`); 187 tes lama lulus.
- Playwright (dijalankan dengan `vite build` tanpa `tsc`, karena `tsc -b` gagal akibat impor tes yang belum ada): **3 gagal, 1 lulus**. Yang lulus adalah "guru → Akses ditolak", karena penjaga peran sudah ada sejak F-03.

## Yang dibangun

- `src/pages/AuditLogPage.tsx`: filter (jenis, tanggal, cari), tabel 25 baris dengan halaman dari server, kolom Waktu / Aktivitas / Pengguna / Rincian, pesan merah bila gagal, area `aria-live` "Memuat log audit…".
- `src/pages/auditFormat.ts`: `describeDetail`, `isFailureAction`.
- `src/lib/format.ts`: `formatDateTime`, `timeZoneLabel`.
- `src/components/DataTable.tsx`: properti `serverPagination`.
- `src/App.tsx`: peta `PAGES` (halaman jadi) — `/log-audit` → `AuditLogPage`.
- `playwright.config.ts`: `locale: 'id-ID'`, `timezoneId: 'Asia/Jakarta'`.

## File yang dibuat / diubah

- Baru: `src/pages/{AuditLogPage.tsx,AuditLogPage.test.tsx,auditFormat.ts,auditFormat.test.ts}`, `src/lib/{format.ts,format.test.ts}`, `e2e/audit.spec.ts`
- Diubah: `src/components/{DataTable.tsx,DataTable.test.tsx}`, `src/App.tsx`, `src/App.test.tsx`, `e2e/screenshots.spec.ts`, `playwright.config.ts`
- Dok: `docs/frontend/{screens,design-system,CHANGELOG}.md`, `docs/frontend/img/f04-log-audit-*.png` (4 gambar)

## Perubahan database / API / model

Tidak ada. Memakai API-22 (`docs/backend/api.md`).

## Cara menjalankan dan mencoba

```bash
cd backend && uvicorn app.main:app --port 8000
cd frontend && npm run dev     # masuk sebagai Admin TU → menu "Log Audit"
```

## Hasil pengujian

- Vitest: **217 lulus, 0 gagal** (18 file); cakupan statement 98,5%, branch 93,6%, fungsi 99,2%, baris 99,7%. `tsc -b --noEmit` bersih.
- Playwright (Chromium): **26 lulus**, 17 dilewati (16 tangkapan layar dengan `npm run screenshots`, 1 uji backend asli). `npm run screenshots`: 16 lulus.
- Mode terang dan gelap, komputer dan HP diperiksa lewat tangkapan layar (`docs/frontend/screens.md`).

## Keputusan dan penyimpangan

- Kolom Aktivitas ditaruh sebelum Pengguna agar di HP terlihat tanpa menggeser tabel.
- Waktu memakai zona dari respons API (`timezone`), bukan zona perangkat.
- Satu langkah perbaikan dokumen: sisa tabel layar lama yang terduplikasi di `screens.md` (dari F-03) dihapus.

## Masalah yang diketahui / pekerjaan lanjutan

- Placeholder isian tanggal mengikuti bahasa sistem operasi browser (di tangkapan layar Chromium headless tampil "mm/dd/yyyy"; di perangkat berbahasa Indonesia "hh/bb/tttt").
- Unduh log audit (Excel/PDF) tidak diminta C300; bila perlu, ditambahkan bersama laporan F-14.
