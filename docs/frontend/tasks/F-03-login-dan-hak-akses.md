# F-03 — Login dan hak akses (Frontend)

- Tanggal: 2026-12-09
- Status: Selesai
- Kode spesifikasi: SB9-F-08, SB9-C-01, SB9-NF-08 (juga SB9-F-09, SDBM-UI-01, SDBM-UI-03 untuk S01)
- Referensi C300: Tabel 3.4 layar **S01**, Tabel 3.5 API-01..03, Tabel 3.7 hak akses per peran; C200 Fitur 8 dan UC-01

## Tes yang ditulis lebih dulu

| File | Kasus |
|---|---|
| `src/auth/api.test.ts` | URL `/api` + JSON + Bearer; tanpa token tanpa header; error `{code, message}` diteruskan; 422 FastAPI → pesan umum; bukan JSON → pesan dengan kode; tanpa internet; batas waktu; 204 |
| `src/auth/session.test.ts` | Simpan/baca; sesi kedaluwarsa dibuang; isi rusak / peran tak dikenal; hapus; localStorage diblokir tidak merusak |
| `src/auth/AuthProvider.test.tsx` | Di luar provider error; login menyimpan token + masa berlaku; login gagal; keluar; sesi tersimpan diperbarui dari `/auth/me`; 401 → keluar + pemberitahuan; tanpa internet sesi tetap; **keluar otomatis saat token habis**; `request` memakai token dan keluar bila 401; login menghapus pemberitahuan |
| `src/pages/LoginPage.test.tsx` | Logo, judul, nama sekolah, tombol tema; autocomplete + wajib diisi; tampilkan/sembunyikan sandi; isian kosong tidak dikirim; **beranda sesuai peran** (admin, kepsek, guru); kembali ke halaman tujuan bila boleh / ke beranda bila tidak; sandi salah → pesan merah, sandi dikosongkan; tombol nonaktif saat memproses; sudah login → beranda; petunjuk lupa sandi |
| `src/pages/AccountPage.test.tsx` | Profil; ganti sandi berhasil; ulangan tidak sama; < 8 karakter; sandi lama salah |
| `src/App.test.tsx` (ditulis ulang) | Belum login → S01; login → halaman tujuan; `/` → beranda per peran; guru ke halaman admin → "Akses ditolak"; kepsek boleh Data Master tapi tidak Kartu QR; Keluar → S01; sesi ditolak server → S01 + pemberitahuan; `/pratinjau` tanpa login; 404 |
| `src/layout/AppShell.test.tsx` (diubah) | Menu per peran sesuai Tabel 3.7; `homePathFor`; `canAccess`; nama pengguna + tombol Keluar |
| `src/components/StatusMessage.test.tsx` (tambah) | Pesan berawalan "Gagal:" tidak dibacakan dua kali |
| `e2e/login.spec.ts` | `/` → S01 berlogo; **login admin/kepsek/guru → beranda ≤ 2 detik** (API tiruan berjeda 300 ms); masuk dengan NIP; pesan merah + ikon + warna `danger`; sesi bertahan setelah muat ulang, Keluar; guru ke `/pengaturan` → Akses ditolak; mode gelap; HP 360 px tanpa gulir menyamping, target ≥ 48 px |
| `e2e/login-backend.spec.ts` | Login admin sungguhan → Dashboard ≤ 2 detik, 10 kali (hanya dengan `E2E_BACKEND=1`) |

**Hasil pertama dijalankan (sebelum kode), Vitest:** 8 file gagal — 5 file tidak bisa dimuat (`src/auth/api`, `session`, `AuthProvider`, `pages/LoginPage`, `pages/AccountPage` belum ada) dan **17 tes gagal** (10 di `App.test.tsx`, 6 di `AppShell.test.tsx`, 1 di `StatusMessage.test.tsx`); 117 tes lama lulus. Sesuai harapan.

**Playwright:** `e2e/login.spec.ts` ditulis sebelum kode frontend tetapi **tidak dijalankan sebelum kode** (langkah ini terlewat). Spesifikasi itu menunggu `/masuk`, yang belum ada sebelum F-03, jadi seharusnya gagal.

## Yang dibangun

- `src/auth/api.ts`: `apiRequest`, `ApiError` (status, code, pesan Indonesia), batas waktu 15 detik, `VITE_API_BASE_URL` (bawaan `/api`).
- `src/auth/session.ts`: simpan/baca/hapus sesi di `localStorage` (`sb9-auth`) dengan try/catch dan validasi isi.
- `src/auth/AuthProvider.tsx`: `useAuth()` → `user`, `token`, `notice`, `login`, `logout`, `request`; periksa ulang `/auth/me`; keluar otomatis saat habis/401.
- `src/auth/guards.tsx`: `RequireAuth` (ke `/masuk` sambil mengingat tujuan, membungkus `AppShell`) dan `RequireRole` (halaman di luar menu → `ForbiddenPage`).
- `src/pages/LoginPage.tsx` (**S01**), `src/pages/AccountPage.tsx` (Akun Saya), `ForbiddenPage` di `src/pages/PlaceholderPage.tsx`.
- `src/layout/navigation.ts`: menu sesuai Tabel 3.7, `homePathFor`, `canAccess`; `AppShell`: nama pengguna + Keluar.
- `src/App.tsx`: rute `/masuk`, `/pratinjau`, rute terlindung per peran.
- `StatusMessage` tidak menggandakan label; ikon `eye`, `eye-off`, `logout`; `src/vite-env.d.ts`.

## File yang dibuat / diubah

- Baru: `src/auth/{api,session,AuthProvider,guards}.ts(x)`, `src/auth/{api,session}.test.ts`, `src/auth/AuthProvider.test.tsx`, `src/pages/{LoginPage,AccountPage}.tsx`, `src/pages/{LoginPage,AccountPage}.test.tsx`, `src/test/fetchMock.ts`, `src/vite-env.d.ts`, `e2e/login.spec.ts`, `e2e/login-backend.spec.ts`
- Diubah: `src/App.tsx`, `src/App.test.tsx`, `src/layout/{navigation.ts,AppShell.tsx,AppShell.test.tsx}`, `src/pages/{PlaceholderPage,PreviewPage}.tsx`, `src/components/{StatusMessage,icons}.tsx`, `src/components/StatusMessage.test.tsx`, `e2e/{smoke,theme,screenshots}.spec.ts`
- Dok: `docs/frontend/{screens,design-system,CHANGELOG}.md`, `docs/frontend/img/f03-*.png` (12 gambar)

## Perubahan database / API / model

Tidak ada. Frontend memakai API-01, API-02, API-03 (`docs/backend/api.md`).

## Cara menjalankan dan mencoba

```bash
# backend (terminal 1)
cd backend && uvicorn app.main:app --port 8000
# frontend (terminal 2)
cd frontend && npm run dev          # buka http://localhost:5173 → diarahkan ke /masuk
```

Masuk dengan akun Admin TU dari seed (`SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` di `backend/.env`), lalu ganti kata sandi di menu **Akun Saya**.

Uji ujung ke ujung dengan backend asli:

```bash
cd frontend
E2E_BACKEND=1 E2E_USERNAME=admin E2E_PASSWORD=... npx playwright test e2e/login-backend.spec.ts
```

## Hasil pengujian

- Vitest: **187 lulus, 0 gagal** (15 file). Cakupan: statement 98,7%, branch 95,3%, fungsi 98,9%, baris 99,6%.
- Playwright (Chromium): **22 lulus**, 13 dilewati (12 tangkapan layar yang hanya jalan dengan `npm run screenshots`, 1 uji backend asli yang hanya jalan dengan `E2E_BACKEND=1`). `npm run screenshots`: 12 lulus. `tsc -b --noEmit` bersih.
- SB9-F-08 (≤ 2 detik): API tiruan berjeda 300 ms → admin 843 ms, kepsek 830 ms, guru 828 ms; **backend + MariaDB asli: rata-rata 152 ms, maks. 175 ms (10 kali)**.
- SDBM-UI-01: S01 di HP 360 px tanpa gulir menyamping; isian, tombol, dan tombol mata ≥ 48 px.
- Mode terang dan gelap S01 dan Akun Saya diperiksa lewat tangkapan layar (`docs/frontend/screens.md`).

## Keputusan dan penyimpangan

- D-27: menu mengikuti Tabel 3.7 (kepsek baca Data Master/Pengaturan; guru Riwayat dan Rekap Kelas).
- D-28: token di localStorage (bukan cookie) agar tetap masuk setelah aplikasi PWA ditutup dan bisa dipakai offline (F-11).
- D-15 diperbarui: pratinjau tema dipindah ke `/pratinjau`.
- Halaman tambahan "Akun Saya" (tidak ada di C300) untuk API-03.

## Masalah yang diketahui / pekerjaan lanjutan

- Token di localStorage bisa dibaca skrip jahat bila ada celah XSS → CSP dan header keamanan di F-17.
- Halaman Data Master/Pengaturan untuk kepsek harus mode baca saja saat dibangun (F-05..F-07).
- Logo asli sekolah belum ada (D-13).
