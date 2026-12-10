// Tangkapan layar F-13 (S07 Kartu QR siswa), terang + gelap, komputer + HP.
// Hanya jalan bila diminta: SCREENSHOTS=1. Data siswa dan PDF tiruan (kode contoh, bukan kartu asli).
import { expect, test } from '@playwright/test';
import { mockQrCardsApi } from './qrCardsHelpers';

const OUT = '../docs/frontend/img';
const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

test.describe('tangkapan layar F-13', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-13 S07 ${scheme} ${size.name}`, async ({ browser }) => {
        const context = await browser.newContext({
          serviceWorkers: 'block',
          colorScheme: scheme,
          viewport: { width: size.width, height: size.height },
          locale: 'id-ID',
          timezoneId: 'Asia/Jakarta',
          acceptDownloads: true,
        });
        const page = await context.newPage();
        await mockQrCardsApi(page);
        const label = scheme === 'light' ? 'terang' : 'gelap';

        await page.goto('/kartu-qr');
        await page.getByLabel('Kelas', { exact: true }).selectOption('4');
        await page.getByRole('checkbox', { name: 'Pilih Bunga Citra' }).check();
        await expect(page.getByRole('figure', { name: 'Contoh kartu' })).toContainText('Bunga Citra');
        await page.screenshot({ path: `${OUT}/f13-s07-pilih-${label}-${size.name}.png`, fullPage: true });

        const downloading = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Cetak Kartu Kelas (PDF)' }).click();
        await downloading;
        await expect(page.getByText(/Berhasil: 10 kartu/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f13-s07-unduh-${label}-${size.name}.png`, fullPage: true });

        await page.getByLabel('Kelas', { exact: true }).selectOption('5');
        await expect(page.getByText(/Belum ada data siswa pada kelas ini/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f13-s07-kosong-${label}-${size.name}.png`, fullPage: true });
        await context.close();
      });
    }
  }
});
