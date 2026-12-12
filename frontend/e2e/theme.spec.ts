// F-01: tema dan kerangka diuji di browser sungguhan.
// SB9-NF-14 (warna token terpakai), SDBM-UI-01 (16 px, 48×48 px), SDBM-UI-05 (responsif, 25 baris).
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const bodyColors = (page: Page) =>
  page.evaluate(() => {
    const style = getComputedStyle(document.body);
    return { bg: style.backgroundColor, fg: style.color };
  });

test.describe('warna tema', () => {
  test('mode terang mengikuti perangkat', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/pratinjau');
    expect(await bodyColors(page)).toEqual({ bg: 'rgb(255, 255, 255)', fg: 'rgb(15, 37, 64)' });
  });

  test('mode gelap mengikuti perangkat', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/pratinjau');
    expect(await bodyColors(page)).toEqual({ bg: 'rgb(11, 26, 46)', fg: 'rgb(234, 242, 251)' });
  });

  // D-55: pita header memakai token brand (biru logo di mode terang, biru laut dalam di mode gelap),
  // dengan tepi bawah bergelombang.
  for (const [scheme, rgb] of [
    ['light', 'rgb(27, 95, 170)'],
    ['dark', 'rgb(14, 52, 96)'],
  ] as const) {
    test(`header memakai warna brand (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/pratinjau');
      const band = page.getByRole('banner').locator(':scope > div').first();
      expect(await band.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(rgb);
      const wave = page.getByRole('banner').locator(':scope > svg');
      expect(await wave.evaluate((el) => getComputedStyle(el).color)).toBe(rgb);
    });
  }

  test('tombol ganti tema bekerja dan tetap tersimpan setelah dimuat ulang', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/pratinjau');
    await page.getByRole('button', { name: 'Ganti ke mode gelap' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect((await bodyColors(page)).bg).toBe('rgb(11, 26, 46)');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect((await bodyColors(page)).bg).toBe('rgb(11, 26, 46)');
    await expect(page.getByRole('button', { name: 'Ganti ke mode terang' })).toBeVisible();
  });
});

test.describe('ukuran (SDBM-UI-01)', () => {
  test('huruf dasar minimal 16 px', async ({ page }) => {
    await page.goto('/pratinjau');
    const size = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
    expect(size).toBeGreaterThanOrEqual(16);
  });

  test('semua tombol dan menu minimal 48×48 px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/pratinjau');
    const targets = page.locator('button:visible, nav a:visible, label:visible');
    const count = await targets.count();
    expect(count).toBeGreaterThan(5);
    for (let i = 0; i < count; i++) {
      const box = await targets.nth(i).boundingBox();
      expect(box, `target ke-${i}`).not.toBeNull();
      expect(box!.height, `tinggi target ke-${i}`).toBeGreaterThanOrEqual(48);
      expect(box!.width, `lebar target ke-${i}`).toBeGreaterThanOrEqual(48);
    }
  });
});

test.describe('responsif (SDBM-UI-05)', () => {
  test('layar HP: menu disembunyikan di balik tombol Menu, tanpa gulir menyamping', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto('/pratinjau');
    const nav = page.getByRole('navigation', { name: 'Menu utama' });
    await expect(nav).toBeHidden();
    await page.getByRole('button', { name: 'Buka menu' }).click();
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: /Dashboard/ })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('layar komputer: menu samping selalu terlihat', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/pratinjau');
    await expect(page.getByRole('navigation', { name: 'Menu utama' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buka menu' })).toBeHidden();
  });

  test('tabel contoh menampilkan 25 baris per halaman', async ({ page }) => {
    await page.goto('/pratinjau');
    const table = page.getByRole('table', { name: /Contoh tabel/ });
    await expect(table.locator('tbody tr')).toHaveCount(25);
  });
});

test.describe('navigasi per peran', () => {
  test('ganti peran pratinjau mengubah menu', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/pratinjau');
    const nav = page.getByRole('navigation', { name: 'Menu utama' });
    await expect(nav.getByRole('link', { name: /Pengaturan/ })).toBeVisible();
    await page.getByText('Guru', { exact: true }).click();
    await expect(nav.getByRole('link', { name: /Absen Masuk/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Pengaturan/ })).toHaveCount(0);
  });

  test('menu di pratinjau membuka halaman asli yang meminta login (F-03)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/pratinjau');
    await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('link', { name: /Laporan/ }).click();
    await expect(page).toHaveURL(/\/masuk$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
  });
});
