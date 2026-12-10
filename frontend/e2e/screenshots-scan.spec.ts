// Tangkapan layar F-12 (S04 Pindai Kartu Siswa), terang + gelap, komputer + HP.
// Hanya jalan bila diminta: SCREENSHOTS=1. Kamera tiruan memutar kartu QR uji (bukan data siswa asli).
import { expect, test } from '@playwright/test';
import { mockScanApi, NOW, prepareScanCamera, SCAN_CAMERA_ARGS } from './scanHelpers';

const OUT = '../docs/frontend/img';
const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

if (process.env.SCREENSHOTS) prepareScanCamera();

test.use({ launchOptions: { args: SCAN_CAMERA_ARGS } });

test.describe('tangkapan layar F-12', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-12 S04 ${scheme} ${size.name}`, async ({ browser }) => {
        test.setTimeout(90_000);
        const context = await browser.newContext({
          serviceWorkers: 'block',
          permissions: ['camera'],
          colorScheme: scheme,
          viewport: { width: size.width, height: size.height },
          locale: 'id-ID',
          timezoneId: 'Asia/Jakarta',
        });
        const page = await context.newPage();
        await page.clock.setFixedTime(NOW);
        await mockScanApi(page);
        const label = scheme === 'light' ? 'terang' : 'gelap';

        await page.goto('/guru/pindai');
        await expect(page.getByRole('button', { name: 'Mulai Pindai 4A' })).toBeVisible();
        await page.screenshot({ path: `${OUT}/f12-s04-kelas-${label}-${size.name}.png`, fullPage: true });

        await page.getByRole('button', { name: 'Mulai Pindai 4A' }).click();
        await expect(page.getByTestId('umpan-balik')).toContainText('Berhasil: Bunga Lestari', { timeout: 15_000 });
        await page.screenshot({ path: `${OUT}/f12-s04-pindai-${label}-${size.name}.png`, fullPage: true });

        await page.getByRole('button', { name: 'Tutup Sesi' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Ya, tutup sesi' }).click();
        await expect(page.getByText(/Sesi ditutup\./)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f12-s04-ditutup-${label}-${size.name}.png`, fullPage: true });
        await context.close();
      });
    }
  }
});
