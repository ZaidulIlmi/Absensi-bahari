// Tangkapan layar F-15 (S05 Dashboard), terang + gelap, komputer + HP.
// Hanya jalan bila diminta: SCREENSHOTS=1. Data tiruan (src/test/dashboardFixtures.ts).
import { expect, test } from '@playwright/test';
import { kepsek, mockDashboardApi } from './dashboardHelpers';

const OUT = '../docs/frontend/img';
const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

test.describe('tangkapan layar F-15', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-15 S05 ${scheme} ${size.name}`, async ({ browser }) => {
        const label = scheme === 'light' ? 'terang' : 'gelap';
        const context = await browser.newContext({
          serviceWorkers: 'block',
          colorScheme: scheme,
          viewport: { width: size.width, height: size.height },
          locale: 'id-ID',
          timezoneId: 'Asia/Jakarta',
        });
        const page = await context.newPage();
        await mockDashboardApi(page, kepsek);
        await page.goto('/dashboard');
        await expect(page.getByTestId('grafik-tren').locator('.recharts-line-curve')).toHaveCount(2);
        await page.screenshot({ path: `${OUT}/f15-s05-hari-ini-${label}-${size.name}.png`, fullPage: true });

        await page.getByLabel('Tanggal').fill('2026-12-05');
        await expect(page.getByText(/Data presensi tidak ditemukan/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f15-s05-tanpa-data-${label}-${size.name}.png`, fullPage: true });
        await context.close();
      });
    }
  }
});
