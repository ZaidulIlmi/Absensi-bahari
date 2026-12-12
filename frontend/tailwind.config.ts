import type { Config } from 'tailwindcss';
import { tailwindColors } from './src/theme/tailwindColors';

// AGENTS.md bagian 5: hanya warna token. `colors` diganti total (bukan extend),
// jadi palet bawaan Tailwind (blue-500, red-600, …) tidak tersedia sama sekali.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', "[data-theme='dark']"],
  theme: {
    colors: tailwindColors,
    // SDBM-UI-01: ukuran terkecil 16 px. text-xs dan text-sm sengaja tidak ada.
    fontSize: {
      base: ['1rem', { lineHeight: '1.5rem' }],
      lg: ['1.125rem', { lineHeight: '1.75rem' }],
      xl: ['1.25rem', { lineHeight: '1.75rem' }],
      '2xl': ['1.5rem', { lineHeight: '2rem' }],
      '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
      '4xl': ['2.25rem', { lineHeight: '2.5rem' }],
    },
    extend: {
      // SDBM-UI-01: area sentuh minimal 48×48 px (3rem).
      minHeight: { touch: '3rem' },
      minWidth: { touch: '3rem' },
    },
  },
  plugins: [],
} satisfies Config;
