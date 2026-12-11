# src/assets

**`logo-sd-bahari.png`** — logo resmi SD Bahari Muhammadiyah 9 (diberikan pengguna 2026-12-11, D-13). Hanya bagian luar oval yang dibuat transparan dan ukurannya diperkecil ke 256×384 px; gambarnya tidak diubah.

- Komponen `Logo` (`src/components/Logo.tsx`) memakainya di S01, header, dan contoh kartu QR. Bila berkas dihapus, tampil pengganti "SDBM9".
- Ikon di `public/` dibuat dari berkas ini: `favicon.png` (48), `icon-192.png`, `icon-512.png` (PWA, transparan), `apple-touch-icon.png` (180, latar putih). Bila logo diganti, buat ulang keempat ikon itu dengan ukuran yang sama (dicek `src/brand.test.ts`).
