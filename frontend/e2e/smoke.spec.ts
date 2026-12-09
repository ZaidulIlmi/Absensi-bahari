// F-00: tes asap Playwright — aplikasi bisa dibuka di browser.
// F-03: alamat utama tanpa login menampilkan S01.
import { expect, test } from '@playwright/test';

test('halaman utama terbuka, berbahasa Indonesia, dan meminta login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/SD Bahari Muhammadiyah 9/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
  await expect(page.getByText('Sistem Informasi Kehadiran Terintegrasi')).toBeVisible();
});
