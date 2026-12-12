// SB9-NF-14: token warna tema (AGENTS.md bagian 5), mengikuti logo SD Bahari Muhammadiyah 9.
// Satu-satunya file TypeScript yang boleh berisi kode warna. Nilai yang sama ditulis di src/index.css
// sebagai variabel CSS; tes tokens.test.ts memastikan keduanya tetap sama.

export const TOKEN_NAMES = [
  'primary',
  'on-primary',
  'primary-soft',
  'accent',
  'accent-soft',
  'background',
  'surface',
  'text',
  'text-muted',
  'success',
  'warning',
  'danger',
  // D-55: pendukung tema bahari, warna inti biru dan pink tidak berubah.
  'brand',
  'on-brand',
  'sand',
  'line',
] as const;

export type TokenName = (typeof TOKEN_NAMES)[number];
export type TokenSet = Record<TokenName, string>;

export const lightTokens: TokenSet = {
  primary: '#1B5FAA',
  'on-primary': '#FFFFFF',
  'primary-soft': '#E3EEFA',
  accent: '#C2255C',
  'accent-soft': '#FCE4EC',
  background: '#FFFFFF',
  surface: '#F3F8FD',
  text: '#0F2540',
  'text-muted': '#4A5D75',
  success: '#1E7A3A',
  warning: '#8A5200',
  danger: '#C62828',
  brand: '#1B5FAA',
  'on-brand': '#FFFFFF',
  sand: '#F6EEE1',
  line: '#D3E0EE',
};

export const darkTokens: TokenSet = {
  primary: '#5AA9F0',
  'on-primary': '#0B1A2E',
  'primary-soft': '#12263F',
  accent: '#F48FB1',
  'accent-soft': '#3A1F2E',
  background: '#0B1A2E',
  surface: '#12263F',
  text: '#EAF2FB',
  'text-muted': '#A9BBD0',
  success: '#57C27A',
  warning: '#F2B84B',
  danger: '#EF6B6B',
  brand: '#0E3460',
  'on-brand': '#FFFFFF',
  sand: '#29261F',
  line: '#24405F',
};

/**
 * SB9-NF-14: pasangan [teks, latar] yang dipakai di tampilan dan wajib kontras ≥ 4,5:1.
 * Tambahkan pasangan baru di sini setiap kali komponen memakai kombinasi baru.
 */
export const CONTRAST_PAIRS: ReadonlyArray<readonly [TokenName, TokenName]> = [
  ['text', 'background'],
  ['text', 'surface'],
  ['text', 'primary-soft'],
  ['text', 'accent-soft'],
  ['text-muted', 'background'],
  ['text-muted', 'surface'],
  ['primary', 'background'],
  ['primary', 'surface'],
  ['primary', 'primary-soft'],
  ['primary', 'on-primary'],
  ['on-primary', 'primary'],
  ['accent', 'background'],
  ['accent', 'surface'],
  ['accent', 'accent-soft'],
  ['success', 'background'],
  ['success', 'surface'],
  ['warning', 'background'],
  ['warning', 'surface'],
  ['danger', 'background'],
  ['danger', 'surface'],
  ['on-primary', 'danger'],
  ['on-brand', 'brand'],
  ['text', 'sand'],
  ['text-muted', 'sand'],
  ['primary', 'sand'],
  ['warning', 'sand'],
];
