// F-00: tes asap Playwright — halaman utama bisa dibuka di browser.
import { expect, test } from '@playwright/test';

test('halaman utama terbuka dan berbahasa Indonesia', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/SD Bahari Muhammadiyah 9/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  await expect(
    page.getByRole('heading', { name: /Sistem Informasi Kehadiran/i }),
  ).toBeVisible();
});
