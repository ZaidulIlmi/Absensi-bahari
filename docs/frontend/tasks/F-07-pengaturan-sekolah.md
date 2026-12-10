# F-07 — Pengaturan sekolah (Frontend)

- Tanggal: 2026-12-10
- Status: Selesai
- Kode spesifikasi: SB9-F-01, SB9-F-02, SB9-F-07 (juga SDBM-UI-01, SDBM-UI-03)
- Referensi C300: Tabel 3.5 API-20, API-21; Tabel 3.7 (Admin kelola pengaturan, Kepsek baca); 3.2 `school_settings`

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/pages/SettingsPage.test.tsx` (22 tes) | formulir terisi dari API-20 (koordinat, radius, jam, ambang "0,60", zona waktu), petunjuk rentang dari `limits` server, status siswa tidak dipindai, "Terakhir diubah … WIB"; tautan OpenStreetMap tab baru dengan `noopener`; **kepsek: ringkasan tanpa formulir/tombol simpan**; gagal muat → merah; **9 kasus nilai ditolak di perangkat tanpa memanggil server** (radius 150, radius 50,5, ambang wajah 0,55, liveness 0.4, akurasi 0, umur offline 100, lintang 95, lintang bukan angka, nama kosong); jam tutup < buka dan batas terlambat di luar jam absen; tempel "lintang, bujur"; **simpan: semua kolom dikirim sebagai angka, pesan hijau, nilai baru tampil**; server menolak satu kolom → kolom ditandai, isian tetap; "Kembalikan"; **"Pakai lokasi saya sekarang"**: berhasil (6 desimal), akurasi buruk (peringatan kuning), izin ditolak, browser tanpa GPS |
| `e2e/settings.spec.ts` (4 tes) | admin: radius 150 dan ambang 0,5 ditolak tanpa permintaan ke server, lalu radius 80 dan ambang 0,65 tersimpan; "Pakai lokasi saya sekarang" dengan geolokasi Playwright mengisi koordinat dan tautan peta; kepsek baca saja; HP 360 px: tombol ≥ 48 px dan halaman tidak melebar |

**Hasil pertama dijalankan (sebelum kode):**
- Vitest: `SettingsPage.test.tsx` gagal dimuat (`./SettingsPage` belum ada).
- Playwright (`vite build` + `vite preview` manual, karena `tsc -b` gagal akibat impor tes yang belum ada): **4 gagal** (`/pengaturan` masih halaman sementara).

## Yang dibangun

- `src/pages/SettingsPage.tsx`:
  - **Admin TU** — formulir tiga kartu (Lokasi sekolah; Jam absen; Pengenalan wajah dan absen tanpa internet):
    - pemeriksaan di perangkat dengan batas dari API-20 dan pesan sama dengan server;
    - tempel koordinat dari peta, tombol GPS perangkat (Geolocation API, akurasi tinggi), tautan OpenStreetMap;
    - simpan lewat API-21 (PUT semua kolom), "Kembalikan";
  - **Kepala Sekolah** — ringkasan baca saja.
- `src/components/icons.tsx`: ikon `location`.
- `src/App.tsx`: `/pengaturan` memakai `SettingsPage` (sebelumnya halaman sementara).
- `e2e/screenshots.spec.ts`: tangkapan F-07 (12 gambar).

## File yang dibuat / diubah

- Baru: `src/pages/SettingsPage.tsx`, `src/pages/SettingsPage.test.tsx`, `e2e/settings.spec.ts`
- Diubah: `src/App.tsx`, `src/components/icons.tsx`, `e2e/screenshots.spec.ts`
- Dok: `docs/frontend/{screens,design-system,CHANGELOG}.md`, tangkapan `docs/frontend/img/f07-pengaturan-*` (12 gambar)

## Perubahan database / API / model

- Database: tidak ada. API: memanggil API-20/21 (dibangun di backend F-07). Model ML: tidak ada.

## Cara menjalankan dan mencoba

```bash
cd frontend
npm run dev                      # backend di port 8000
# masuk sebagai Admin TU → Pengaturan
npx vitest run src/pages/SettingsPage.test.tsx
npx playwright test e2e/settings.spec.ts
SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts -g "F-07"
```

## Hasil pengujian

- Vitest: **300 lulus, 0 gagal** (276 lama + 22 baru + 2 kasus otomatis tes ukuran huruf/warna untuk file baru), stabil di 4 kali jalan berturut-turut. Cakupan total: pernyataan 96,6%, cabang 91,4%, baris 98,2%; `SettingsPage.tsx` 95,8% pernyataan, 99,2% baris (yang belum teruji: penolakan koordinat 0, 0 di perangkat; server tetap menolaknya dan sudah dites di backend).
- Playwright: **39 lulus**, 29 dilewati (tangkapan layar dan e2e backend asli, hanya bila diminta). Tangkapan F-07: 4 lulus, 12 gambar.
- `tsc -b` bersih.
- **SB9-F-01 / F-02 / F-07:** radius > 100 m, ambang wajah < 0,60, liveness < 0,50 ditolak di perangkat (e2e) dan di server (backend). Simpan di server asli maks. 0,020 s.
- **SDBM-UI-01:** tombol ≥ 48 px dan halaman tidak melebar di HP 360 px (e2e). **SDBM-UI-03:** pesan GPS hijau/kuning/merah, salah per kolom merah + ikon + teks, berhasil hijau.
- Mode terang dan gelap dicek lewat tangkapan layar (`screens.md`).

## Keputusan dan penyimpangan

- D-39: titik sekolah lewat isian, tempel dari peta, atau GPS perangkat; tanpa peta di dalam aplikasi (dipilih pengguna).
- Kartu bagian memakai `section` + `h2`, bukan `fieldset/legend`. Alasannya: pada percobaan pertama judul `legend` menimpa garis kartu dan terbungkus janggal di HP (terlihat di tangkapan layar).
- **Masalah yang ditemukan tes:** satu tes gagal acak, kasusnya berbeda di tiap jalan. Penyebabnya, data pengaturan dimuat ulang setelah `/auth/me` selesai, lalu `useEffect` mengisi ulang formulir dan menghapus isian yang sedang diketik. Masalah ini juga bisa terjadi di perangkat asli. Diperbaiki dengan `key={updated_at}`: formulir hanya diisi ulang bila pengaturan di server benar-benar berubah.

## Masalah yang diketahui / pekerjaan lanjutan

- Format pemilih jam mengikuti bahasa perangkat (bisa tampil "AM/PM" di perangkat berbahasa Inggris); nilai yang dikirim tetap `HH:MM`.
- Tombol GPS butuh HTTPS di server produksi (F-17/F-20).
- Belum ada peta interaktif; bisa ditambahkan bila Admin TU kesulitan (D-39).
