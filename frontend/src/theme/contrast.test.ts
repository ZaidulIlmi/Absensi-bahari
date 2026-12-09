// F-01 / SB9-NF-14: kontras semua pasangan teks–latar ≥ 4,5:1 di mode terang dan gelap.
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';
import { CONTRAST_PAIRS, darkTokens, lightTokens } from './tokens';

describe('contrastRatio', () => {
  it('hitam di atas putih = 21', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
  });

  it('warna sama = 1', () => {
    expect(contrastRatio('#1B5FAA', '#1B5FAA')).toBeCloseTo(1, 5);
  });

  it('urutan argumen tidak berpengaruh', () => {
    expect(contrastRatio('#FFFFFF', '#1B5FAA')).toBeCloseTo(contrastRatio('#1B5FAA', '#FFFFFF'), 5);
  });

  it('menerima format 3 digit', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 1);
  });

  it('menolak kode warna tidak sah', () => {
    expect(() => contrastRatio('biru', '#FFFFFF')).toThrow();
  });
});

describe('pasangan token', () => {
  it('mencakup teks utama, keterangan, tautan, tombol utama, status, dan aksen', () => {
    const fgs = new Set(CONTRAST_PAIRS.map(([fg]) => fg));
    for (const fg of ['text', 'text-muted', 'primary', 'on-primary', 'accent', 'success', 'warning', 'danger']) {
      expect(fgs.has(fg as never)).toBe(true);
    }
  });

  for (const [mode, tokens] of [
    ['terang', lightTokens],
    ['gelap', darkTokens],
  ] as const) {
    for (const [fg, bg] of CONTRAST_PAIRS) {
      it(`${mode}: ${fg} di atas ${bg} ≥ 4,5:1`, () => {
        expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
