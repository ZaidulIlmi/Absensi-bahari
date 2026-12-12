// AGENTS.md bagian 5 / D-13: logo resmi SD Bahari Muhammadiyah 9 di S01, header, kartu QR,
// ikon tab peramban (favicon), dan ikon aplikasi di HP (PWA, SB9-NF-15).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PWA_ICONS, pwaManifest } from './pwa/manifest';

/** Lebar, tinggi, dan jenis warna dari header IHDR berkas PNG. */
function png(path: string) {
  const data = readFileSync(path);
  expect(data.subarray(1, 4).toString('latin1'), `${path} bukan PNG`).toBe('PNG');
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colorType: data[25], bytes: data.length };
}

const RGBA = 6;

describe('logo sekolah', () => {
  it('berkas logo resmi ada, berlatar transparan, cukup tajam, dan tidak terlalu berat', () => {
    const logo = png('src/assets/logo-sd-bahari.png');
    expect(logo.colorType).toBe(RGBA);
    expect(Math.min(logo.width, logo.height)).toBeGreaterThanOrEqual(256);
    expect(logo.bytes).toBeLessThan(200 * 1024);
  });
});

describe('ikon peramban dan aplikasi', () => {
  const html = readFileSync('index.html', 'utf8');

  it('index.html memasang favicon dan ikon layar utama iPhone', () => {
    expect(html).toMatch(/<link rel="icon" type="image\/png" href="\/favicon\.png" \/>/);
    expect(html).toMatch(/<link rel="apple-touch-icon" href="\/apple-touch-icon\.png" \/>/);
  });

  it.each([
    ['public/favicon.png', 48],
    ['public/apple-touch-icon.png', 180],
    ['public/icon-192.png', 192],
    ['public/icon-512.png', 512],
  ])('%s persegi %i px', (path, size) => {
    expect(existsSync(path)).toBe(true);
    const icon = png(path);
    expect([icon.width, icon.height]).toEqual([size, size]);
  });

  it('manifest PWA memuat ikon 192 dan 512 px yang berkasnya ada', () => {
    expect(pwaManifest.icons).toBe(PWA_ICONS);
    expect(PWA_ICONS.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of PWA_ICONS) {
      expect(icon.type).toBe('image/png');
      expect(existsSync(`public${icon.src}`), icon.src).toBe(true);
    }
    expect(pwaManifest.name).toBe('Portal Kehadiran Guru & Siswa · SD Bahari Muhammadiyah 9');
    expect(pwaManifest.theme_color).toBe('#1B5FAA');
  });

  it('ikon iPhone tidak transparan (iOS mengisi bagian transparan dengan hitam)', () => {
    expect(png('public/apple-touch-icon.png').colorType).not.toBe(RGBA);
  });
});

// D-55: font Plus Jakarta Sans (dirancang di Indonesia), disimpan di dalam aplikasi, bukan dari
// layanan luar (CSP font-src 'self'), dan ikut di-cache PWA agar tetap tampil tanpa internet.
describe('font aplikasi', () => {
  it('Plus Jakarta Sans dimuat dari paket lokal dan menjadi font dasar', () => {
    const main = readFileSync('src/main.tsx', 'utf8');
    const css = readFileSync('src/index.css', 'utf8');
    expect(main).toContain("import '@fontsource-variable/plus-jakarta-sans/wght.css';");
    expect(css).toMatch(/font-family:\s*'Plus Jakarta Sans Variable'/);
  });

  it('berkas font huruf Latin ikut di-cache untuk mode tanpa internet', () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    expect(config).toContain('plus-jakarta-sans-latin');
  });
});

describe('font dan CSP', () => {
  it('berkas font tidak disisipkan sebagai data: (CSP font-src self)', () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    expect(config).toMatch(/assetsInlineLimit:[^\n]*\.woff2[^\n]*false/);
  });
});
