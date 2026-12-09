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

      // F-04: Log Audit sebagai Kepala Sekolah (data contoh).
      test(`F-04 log audit ${scheme} ${size.name}`, async ({ page }) => {
        const user = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
        const contoh = [
          ['login_failed', 'Masuk gagal', null, { username: 'pak.budi', reason: 'wrong_password', ip: '10.0.0.12' }],
          ['login_success', 'Masuk berhasil', { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru' }, { ip: '10.0.0.12' }],
          ['password_changed', 'Kata sandi diganti', { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin' }, { ip: '10.0.0.3' }],
          ['login_blocked', 'Masuk diblokir (terlalu banyak percobaan)', null, { username: 'tebak.tebak', ip: '36.80.1.7' }],
          ['login_success', 'Masuk berhasil', { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek' }, { ip: '10.0.0.8' }],
        ] as const;
        const items = contoh.map(([action, label, actor, detail], i) => ({
          id: 100 - i,
          created_at: new Date(Date.UTC(2026, 11, 9, 0, 45) - i * 7 * 60_000).toISOString().replace('.000', ''),
          action,
          action_label: label,
          actor,
          detail,
        }));
        await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
        await page.route('**/api/admin/audit-logs**', (route) =>
          route.fulfill({
            json: {
              items,
              total: items.length,
              limit: 25,
              offset: 0,
              timezone: 'Asia/Jakarta',
              actions: [
                { action: 'login_success', label: 'Masuk berhasil' },
                { action: 'login_failed', label: 'Masuk gagal' },
              ],
            },
          }),
        );
        await page.addInitScript((u) => {
          window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
        }, user);
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/log-audit');
        await expect(page.getByText('Budi Santoso')).toBeVisible();
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f04-log-audit-${label}-${size.name}.png`, fullPage: true });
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
