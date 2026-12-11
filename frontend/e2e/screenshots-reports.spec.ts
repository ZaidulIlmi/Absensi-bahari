// Tangkapan layar F-14 (S08 Laporan, Rekap Kelas guru wali), terang + gelap, komputer + HP.
// Hanya jalan bila diminta: SCREENSHOTS=1. Data tiruan (src/test/reportFixtures.ts).
import { expect, test } from '@playwright/test';
import { guru, kepsek, mockReportsApi, admin } from './reportsHelpers';

const OUT = '../docs/frontend/img';
const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

test.describe('tangkapan layar F-14', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-14 S08 ${scheme} ${size.name}`, async ({ browser }) => {
        const label = scheme === 'light' ? 'terang' : 'gelap';
        const open = async (user: object) => {
          const context = await browser.newContext({
            serviceWorkers: 'block',
            colorScheme: scheme,
            viewport: { width: size.width, height: size.height },
            locale: 'id-ID',
            timezoneId: 'Asia/Jakarta',
            acceptDownloads: true,
          });
          const page = await context.newPage();
          await mockReportsApi(page, user);
          return { context, page };
        };

        // Tab Guru (Kepala Sekolah) setelah unduh Excel.
        let { context, page } = await open(kepsek);
        await page.goto('/laporan');
        await expect(page.getByRole('table', { name: /Rekap kehadiran guru/ })).toBeVisible();
        const downloading = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Unduh Excel' }).click();
        await downloading;
        await expect(page.getByText(/Berhasil: rekap-guru/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f14-s08-guru-${label}-${size.name}.png`, fullPage: true });
        await context.close();

        // Tab Siswa (Admin TU) dengan panel koreksi terbuka.
        ({ context, page } = await open(admin));
        await page.goto('/laporan');
        await page.getByRole('tab', { name: 'Siswa' }).click();
        await page.getByLabel('Kelas', { exact: true }).selectOption('4');
        await page.getByRole('button', { name: 'Koreksi 03/12/2026' }).click();
        const panel = page.getByRole('region', { name: 'Koreksi status 03/12/2026' });
        await panel.getByLabel('Status Bayu Saputra').selectOption('sakit');
        await expect(panel.getByText(/Berhasil: Status Bayu Saputra/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f14-s08-siswa-${label}-${size.name}.png`, fullPage: true });
        await context.close();

        // Rekap Kelas guru wali.
        ({ context, page } = await open(guru));
        await page.goto('/guru/rekap');
        await expect(page.getByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ })).toBeVisible();
        await page.screenshot({ path: `${OUT}/f14-rekap-kelas-${label}-${size.name}.png`, fullPage: true });
        await context.close();
      });
    }
  }
});
