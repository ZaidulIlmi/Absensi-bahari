// F-01 / AGENTS.md bagian 5: tidak boleh ada kode warna langsung di komponen; semua lewat token.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

// File yang memang berisi nilai warna (sumber token) atau tes.
const ALLOWED = [/\/theme\/tokens\.ts$/, /\.test\.tsx?$/, /\/src\/test\//];

const FORBIDDEN: Array<[string, RegExp]> = [
  ['kode hex', /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/],
  ['rgb()/hsl()', /\b(rgb|rgba|hsl|hsla)\(/],
  ['warna arbitrer Tailwind', /\b(bg|text|border|ring|fill|stroke|from|to|via)-\[#/],
  [
    'palet bawaan Tailwind',
    /\b(bg|text|border|ring|fill|stroke|from|to|via)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/,
  ],
];

describe('warna hanya lewat token', () => {
  const files = Object.entries(sources).filter(([path]) => !ALLOWED.some((re) => re.test(path)));

  it('ada file komponen yang diperiksa', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  for (const [path, text] of files) {
    it(`${path} tidak memakai warna langsung`, () => {
      for (const [name, pattern] of FORBIDDEN) {
        expect(text, `${name} ditemukan di ${path}`).not.toMatch(pattern);
      }
    });
  }
});
