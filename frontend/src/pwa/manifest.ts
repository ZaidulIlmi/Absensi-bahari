// F-11 / SB9-NF-15: manifest PWA (dipakai vite-plugin-pwa di vite.config.ts).
// Ikon dibuat dari logo resmi sekolah (src/assets/logo-sd-bahari.png, D-13) dan disimpan di public/.
import type { ManifestOptions } from 'vite-plugin-pwa';
import { lightTokens } from '../theme/tokens';

export const PWA_ICONS = [
  { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
];

export const pwaManifest: Partial<ManifestOptions> = {
  name: 'Portal Kehadiran Guru & Siswa · SD Bahari Muhammadiyah 9',
  short_name: 'Kehadiran SB9',
  lang: 'id',
  start_url: '/',
  display: 'standalone',
  // Warna dari token mode terang (AGENTS.md bagian 5), bukan kode warna langsung.
  theme_color: lightTokens.primary,
  background_color: lightTokens.background,
  icons: PWA_ICONS,
};
