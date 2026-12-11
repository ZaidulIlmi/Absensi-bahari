// F-03: S01 Halaman Masuk di browser sungguhan (SB9-F-08, SB9-C-01, SDBM-UI-01, SDBM-UI-03).
// API ditiru dengan page.route agar tes tidak butuh server. Uji dengan backend asli:
// e2e/login-backend.spec.ts (E2E_BACKEND=1).
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const users = {
  admin: { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null },
  kepsek: { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null },
  guru: { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' },
} as const;

type RoleName = keyof typeof users;

async function mockApi(page: Page, opts: { delayMs?: number } = {}) {
  await page.route('**/api/auth/login', async (route) => {
    const { username, password } = route.request().postDataJSON() as { username: string; password: string };
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const user = Object.values(users).find((u) => u.username === username || u.nip === username);
    if (!user || password !== 'SandiBenar#2026') {
      await route.fulfill({
        status: 401,
        json: { detail: { code: 'invalid_credentials', message: 'Gagal: Username/NIP atau kata sandi salah' } },
      });
      return;
    }
    await route.fulfill({ json: { access_token: `token-${user.role}`, token_type: 'bearer', expires_in: 28800, user } });
  });
  await page.route('**/api/auth/me', async (route) => {
    const token = route.request().headers().authorization?.replace('Bearer token-', '') as RoleName | undefined;
    const user = token && users[token];
    if (!user) {
      await route.fulfill({ status: 401, json: { detail: { code: 'invalid_token', message: 'Gagal: Sesi tidak sah' } } });
      return;
    }
    await route.fulfill({ json: user });
  });
}

async function login(page: Page, username: string, password = 'SandiBenar#2026') {
  await page.getByLabel('Username atau NIP').fill(username);
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
}

test.describe('S01 Halaman Masuk', () => {
  test('alamat utama tanpa login membuka S01 dengan logo', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await expect(page).toHaveURL(/\/masuk$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Logo SD Bahari Muhammadiyah 9' })).toBeVisible();
  });

  for (const [role, home, menu] of [
    ['admin', '/dashboard', 'Kartu QR'],
    ['kepsek', '/dashboard', 'Log Audit'],
    ['guru', '/guru', 'Absen Masuk'],
  ] as const) {
    test(`login ${role} → beranda perannya ≤ 2 detik (SB9-F-08)`, async ({ page }) => {
      // server tiruan diberi jeda 300 ms agar mendekati jaringan sungguhan
      await mockApi(page, { delayMs: 300 });
      await page.goto('/masuk');
      const start = Date.now();
      await login(page, users[role].username);
      await expect(page.getByRole('navigation', { name: 'Menu utama' }).getByRole('link', { name: menu })).toBeVisible();
      const elapsed = Date.now() - start;
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      console.log(`login ${role} → beranda: ${elapsed} ms`);
      expect(elapsed).toBeLessThanOrEqual(2000);
    });
  }

  test('guru bisa masuk dengan NIP', async ({ page }) => {
    await mockApi(page);
    await page.goto('/masuk');
    await login(page, '1987');
    await expect(page).toHaveURL(/\/guru$/);
  });

  test('kata sandi salah: pesan merah bergambar ikon', async ({ page }) => {
    await mockApi(page);
    await page.goto('/masuk');
    await login(page, 'admin', 'salah');
    const alert = page.getByRole('alert');
    await expect(alert).toHaveText(/Gagal: Username\/NIP atau kata sandi salah/);
    await expect(alert.locator('svg[data-icon="danger"]')).toBeVisible();
    const color = await alert.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe('rgb(198, 40, 40)'); // danger mode terang
    await expect(page).toHaveURL(/\/masuk$/);
  });

  test('sesi tetap setelah dimuat ulang; Keluar kembali ke S01', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockApi(page);
    await page.goto('/masuk');
    await login(page, 'admin');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await page.getByRole('button', { name: 'Keluar' }).click();
    await expect(page).toHaveURL(/\/masuk$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/masuk$/);
  });

  test('guru tidak bisa membuka halaman admin lewat alamat', async ({ page }) => {
    await mockApi(page);
    await page.goto('/masuk');
    await login(page, 'pak.budi');
    await expect(page).toHaveURL(/\/guru$/);
    await page.goto('/pengaturan');
    await expect(page.getByRole('heading', { level: 1, name: 'Akses ditolak' })).toBeVisible();
  });

  test('S01 mode gelap memakai token gelap', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockApi(page);
    await page.goto('/masuk');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(11, 26, 46)');
    const button = page.getByRole('button', { name: 'Masuk' });
    expect(await button.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(90, 169, 240)');
  });

  test('S01 di HP: tanpa gulir menyamping, isian dan tombol ≥ 48 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await mockApi(page);
    await page.goto('/masuk');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const target of [
      page.getByLabel('Username atau NIP'),
      page.getByLabel('Kata sandi', { exact: true }),
      page.getByRole('button', { name: 'Masuk' }),
      page.getByRole('button', { name: 'Tampilkan kata sandi' }),
      page.getByRole('button', { name: /Ganti ke mode/ }),
    ]) {
      const box = await target.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(48);
    }
  });
});
