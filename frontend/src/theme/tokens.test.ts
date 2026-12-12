// F-01: token warna terang/gelap sesuai AGENTS.md bagian 5, ditulis di CSS dan dipakai Tailwind.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tailwindColors } from './tailwindColors';
import { darkTokens, lightTokens, TOKEN_NAMES } from './tokens';

// Vitest mengosongkan impor CSS (termasuk ?raw), jadi file dibaca langsung (cwd = frontend/).
const css = readFileSync('src/index.css', 'utf8');

// Nilai resmi dari AGENTS.md bagian 5 (sumber kebenaran tes).
const EXPECTED_LIGHT = {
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
  // D-55: pendukung tema bahari (pita header laut dalam, pasir pantai untuk catatan, garis tipis).
  brand: '#1B5FAA',
  'on-brand': '#FFFFFF',
  sand: '#F6EEE1',
  line: '#D3E0EE',
};
const EXPECTED_DARK = {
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

/** Ambil variabel --color-* dari blok CSS dengan selector tertentu. */
function cssVars(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, `selector ${selector} tidak ada di index.css`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const vars: Record<string, string> = {};
  for (const match of body.matchAll(/--color-([a-z-]+):\s*([^;]+);/g)) {
    vars[match[1]] = match[2].trim().toUpperCase();
  }
  return vars;
}

describe('token warna', () => {
  it('ada 16 token dengan nama sesuai AGENTS.md', () => {
    expect([...TOKEN_NAMES].sort()).toEqual(Object.keys(EXPECTED_LIGHT).sort());
  });

  it('nilai mode terang sesuai AGENTS.md', () => {
    expect(lightTokens).toEqual(EXPECTED_LIGHT);
  });

  it('nilai mode gelap sesuai AGENTS.md', () => {
    expect(darkTokens).toEqual(EXPECTED_DARK);
  });

  it('index.css mendefinisikan semua token mode terang di :root', () => {
    expect(cssVars(':root')).toEqual(EXPECTED_LIGHT);
  });

  it('index.css mendefinisikan mode gelap untuk pilihan manual', () => {
    expect(cssVars(":root[data-theme='dark']")).toEqual(EXPECTED_DARK);
  });

  it('index.css mengikuti prefers-color-scheme bila belum ada pilihan manual', () => {
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(cssVars(":root:not([data-theme='light'])")).toEqual(EXPECTED_DARK);
  });

  it('F-13: .print-light memakai token mode terang (pratinjau kartu cetak tetap terang di mode gelap)', () => {
    expect(cssVars('.print-light')).toEqual(EXPECTED_LIGHT);
  });

  it('Tailwind hanya punya warna token (tanpa palet bawaan)', () => {
    const names = Object.keys(tailwindColors).sort();
    expect(names).toEqual([...TOKEN_NAMES, 'current', 'transparent'].sort());
    for (const name of TOKEN_NAMES) {
      expect(tailwindColors[name]).toBe(`var(--color-${name})`);
    }
  });
});
