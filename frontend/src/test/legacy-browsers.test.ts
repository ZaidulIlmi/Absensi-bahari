// F-19 / SB9-NF-15: aplikasi harus jalan di Chrome 100+, Firefox 100+, Safari 15+, Android 9+, iOS 14+.
// Playwright hanya punya mesin terbaru, jadi fitur yang belum ada di versi lama dijaga lewat tes statis ini
// (D-12, D-53). Uji di HP sungguhan: docs/frontend/tasks/F-19-uji-browser-dan-aksesibilitas.md.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { browserslist: string[] };
const css = readFileSync('src/index.css', 'utf8');
const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
const app = Object.entries(sources).filter(([p]) => !/\.test\.tsx?$|\/test\//.test(p));

const minimum = (name: string) => {
  const entry = pkg.browserslist.find((b) => b.startsWith(`${name} >= `));
  return entry ? Number(entry.split('>= ')[1]) : Infinity;
};

describe('target peramban lama (SB9-NF-15)', () => {
  it('browserslist mencakup batas bawah C200', () => {
    expect(minimum('chrome')).toBeLessThanOrEqual(100);
    expect(minimum('firefox')).toBeLessThanOrEqual(100);
    expect(minimum('safari')).toBeLessThanOrEqual(15);
    expect(minimum('ios_saf')).toBeLessThanOrEqual(14);
    expect(minimum('and_chr')).toBeLessThanOrEqual(100);
  });

  it('crypto.randomUUID (Safari 15.4+) hanya dipanggil dengan cadangan', () => {
    for (const [path, text] of app) {
      for (const line of text.split('\n').filter((l) => l.includes('crypto.randomUUID('))) {
        expect(line, path).toMatch(/typeof crypto\.randomUUID === 'function'/);
      }
    }
  });

  it('API yang belum ada di Safari 14/15.0 tidak dipakai', () => {
    const banned = /\.at\(-?\d|structuredClone\(|Object\.hasOwn\(|\.findLast(Index)?\(|\.toSorted\(|\.toReversed\(|AbortSignal\.(timeout|any)\(|Object\.groupBy\(|Promise\.withResolvers\(/;
    for (const [path, text] of app) expect(text, path).not.toMatch(banned);
  });

  it('panduan oval/kotak kamera punya cadangan tanpa aspect-ratio (Safari < 15)', () => {
    const guides = app.filter(([, text]) => /guide-(oval|square)/.test(text)).map(([p]) => p);
    expect(guides).toEqual(expect.arrayContaining(['/src/components/FaceCapture.tsx', '/src/components/QrScanner.tsx']));
    const fallback = css.match(/@supports not \(aspect-ratio: 1 \/ 1\)\s*{([\s\S]*?)\n}/)?.[1] ?? '';
    expect(fallback).toMatch(/\.guide-oval\s*{[^}]*width:/);
    expect(fallback).toMatch(/\.guide-square\s*{[^}]*width:[^}]*height:/);
  });
});
