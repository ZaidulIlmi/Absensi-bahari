// F-17 (SB9-NF-08, C300 3.6): header keamanan dan CSP pada build produksi (vite preview).
import { contentSecurityPolicy, securityHeaders } from '../src/security/headers';
import { expect, test } from './test';

test.describe('Pengamanan frontend', () => {
  test('halaman membawa CSP dan header keamanan yang sama dengan Nginx', async ({ request }) => {
    for (const path of ['/', '/masuk', '/registerSW.js']) {
      const response = await request.get(path);
      expect(response.ok()).toBeTruthy();
      for (const [name, value] of Object.entries(securityHeaders())) {
        expect(response.headers()[name.toLowerCase()], `${name} di ${path}`).toBe(value);
      }
    }
  });

  test('index.html memuat CSP <meta> sebelum skrip apa pun', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const meta = html.indexOf('http-equiv="Content-Security-Policy"');
    expect(meta).toBeGreaterThan(-1);
    expect(meta).toBeLessThan(html.indexOf('<script'));
    expect(html).toContain(`content="${contentSecurityPolicy({ forMeta: true })}"`);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/); // tidak ada skrip sebaris
  });

  test('skrip sebaris dan sumber luar diblokir browser', async ({ page, cspViolations }) => {
    await page.goto('/masuk');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const ran = await page.evaluate(async () => {
      const script = document.createElement('script');
      script.textContent = 'window.__injected = true';
      document.head.append(script);
      const external = await fetch('https://contoh-luar.invalid/data').then(
        () => 'terkirim',
        () => 'diblokir',
      );
      await new Promise((done) => setTimeout(done, 100));
      return { injected: (window as unknown as { __injected?: boolean }).__injected === true, external };
    });
    expect(ran).toEqual({ injected: false, external: 'diblokir' });
    const inPage = await page.evaluate(() => window.__cspViolations ?? []);
    // Header dan <meta> sama-sama berlaku, jadi satu pelanggaran bisa dilaporkan dua kali.
    expect([...new Set(inPage.map((v) => v.directive))].sort()).toEqual(['connect-src', 'script-src-elem']);
    // Pelanggaran ini disengaja: kosongkan agar fixture otomatis tidak menggagalkan tes.
    await page.evaluate(() => (window.__cspViolations = []));
    await page.waitForTimeout(200); // tunggu pesan konsol yang masih di jalan
    cspViolations.length = 0;
  });
});
