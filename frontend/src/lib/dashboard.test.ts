// F-15: warna grafik tren dari token tema (AGENTS.md bagian 5, SB9-NF-14).
import { describe, expect, it } from 'vitest';
import { darkTokens, lightTokens } from '../theme/tokens';
import { trendColors } from './dashboard';

describe('trendColors', () => {
  it('memakai token primary (guru), text-muted (karyawan, D-60), dan accent (siswa) sesuai mode', () => {
    expect(trendColors('light')).toEqual({
      teachers: lightTokens.primary,
      employees: lightTokens['text-muted'],
      students: lightTokens.accent,
      grid: lightTokens['primary-soft'],
      text: lightTokens['text-muted'],
    });
    expect(trendColors('dark').teachers).toBe(darkTokens.primary);
    expect(trendColors('dark').students).toBe(darkTokens.accent);
    expect(trendColors('dark').employees).toBe(darkTokens['text-muted']);
  });
});
