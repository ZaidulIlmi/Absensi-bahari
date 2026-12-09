// Tangkapan layar terang + gelap untuk docs/frontend (AGENTS.md bagian 5).
// Hanya jalan bila diminta: `npm run screenshots` (SCREENSHOTS=1).
import { expect, test } from '@playwright/test';

const OUT = '../docs/frontend/img';

const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

test.describe('tangkapan layar dokumentasi', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-01 kerangka ${scheme} ${size.name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/pratinjau');
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f01-kerangka-${label}-${size.name}.png`, fullPage: true });
      });

      // F-03: S01 Halaman Masuk, termasuk contoh pesan gagal.
      test(`F-03 S01 ${scheme} ${size.name}`, async ({ page }) => {
        await page.route('**/api/auth/login', (route) =>
          route.fulfill({
            status: 401,
            json: { detail: { code: 'invalid_credentials', message: 'Gagal: Username/NIP atau kata sandi salah' } },
          }),
        );
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/masuk');
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f03-s01-${label}-${size.name}.png`, fullPage: true });
        await page.getByLabel('Username atau NIP').fill('admin');
        await page.getByLabel('Kata sandi', { exact: true }).fill('salah');
        await page.getByRole('button', { name: 'Masuk' }).click();
        await expect(page.getByRole('alert')).toBeVisible();
        await page.screenshot({ path: `${OUT}/f03-s01-gagal-${label}-${size.name}.png`, fullPage: true });
      });

      // F-03: Akun Saya (ganti kata sandi) sebagai guru.
      test(`F-03 akun ${scheme} ${size.name}`, async ({ page }) => {
        const user = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '198701012010011001' };
        await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
        await page.addInitScript((u) => {
          window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
        }, user);
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/akun');
        await expect(page.getByRole('heading', { name: 'Akun Saya' })).toBeVisible();
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f03-akun-${label}-${size.name}.png`, fullPage: true });
      });
    }
  }
});
