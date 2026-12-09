// F-01 / SDBM-UI-01: tidak ada teks di bawah 16 px. text-xs/text-sm dihapus dari konfigurasi Tailwind,
// dan tes ini memastikan tidak ada yang memakainya atau ukuran arbitrer di komponen.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// Vitest mengosongkan impor CSS (termasuk ?raw), jadi file dibaca langsung (cwd = frontend/).
const css = readFileSync('src/index.css', 'utf8');

const sources = import.meta.glob<string>('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true });

describe('ukuran huruf ≥ 16 px', () => {
  it('ukuran huruf dasar html adalah 16 px', () => {
    expect(css).toMatch(/html\s*{[^}]*font-size:\s*16px/);
  });

  for (const [path, text] of Object.entries(sources).filter(([p]) => !/\.test\.tsx$/.test(p))) {
    it(`${path} tidak memakai teks kecil`, () => {
      expect(text).not.toMatch(/\btext-(xs|sm)\b/);
      expect(text).not.toMatch(/\btext-\[\d/);
    });
  }
});
