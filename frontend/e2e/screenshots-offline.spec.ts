// Tangkapan layar F-11 (absen tanpa internet), terang + gelap, komputer + HP.
// Hanya jalan bila diminta: SCREENSHOTS=1. Kamera tiruan memutar potret resmi domain publik (Obama 2012).
import { expect, test } from '@playwright/test';
import { CAMERA_ARGS, mockApi, NEAR, NOW, prepareCamera } from './offlineHelpers';

const OUT = '../docs/frontend/img';
const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

if (process.env.SCREENSHOTS) prepareCamera();

test.use({ launchOptions: { args: CAMERA_ARGS } });

test.describe('tangkapan layar F-11', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-11 absen tanpa internet ${scheme} ${size.name}`, async ({ browser }) => {
        test.setTimeout(120_000);
        const context = await browser.newContext({
          serviceWorkers: 'block',
          permissions: ['geolocation', 'camera'],
          geolocation: NEAR,
          colorScheme: scheme,
          viewport: { width: size.width, height: size.height },
          locale: 'id-ID',
          timezoneId: 'Asia/Jakarta',
        });
        const page = await context.newPage();
        await page.clock.setFixedTime(NOW);
        await mockApi(page);
        const label = scheme === 'light' ? 'terang' : 'gelap';

        await page.goto('/guru');
        await expect(page.getByText(/Siap dipakai tanpa internet/)).toBeVisible({ timeout: 60_000 });
        await page.screenshot({ path: `${OUT}/f11-s02-siap-${label}-${size.name}.png`, fullPage: true });

        await context.setOffline(true);
        await page.getByRole('main').getByRole('link', { name: 'Absen Masuk' }).click();
        await page.getByRole('button', { name: 'Ambil Foto' }).click();
        await expect(page.getByText(/Tersimpan di HP pukul 06\.45 WIB/)).toBeVisible({ timeout: 60_000 });
        await page.screenshot({ path: `${OUT}/f11-s03-tersimpan-${label}-${size.name}.png`, fullPage: true });

        // S02 tanpa internet: API-23 gagal, tetapi tombol absen dan antrean tetap tampil.
        await page.goto('/guru').catch(() => undefined); // dimuat ulang tanpa internet (SW diblok) bisa gagal
        if (!(await page.getByText(/menunggu dikirim/).isVisible().catch(() => false))) {
          await context.setOffline(false);
          await page.route('**/api/teacher/me', (route) => route.abort('internetdisconnected'));
          await page.route('**/api/teacher/attendance/sync', (route) => route.abort('internetdisconnected'));
          await page.goto('/guru');
        }
        await expect(page.getByText(/menunggu dikirim/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f11-s02-tanpa-internet-${label}-${size.name}.png`, fullPage: true });

        // S01: tombol "Absen tanpa internet" untuk guru yang sesinya habis.
        // Halaman baru di konteks yang sama: IndexedDB tetap, tanpa skrip yang memasang sesi login.
        await page.evaluate(() => window.localStorage.removeItem('sb9-auth'));
        const login = await context.newPage();
        await login.goto('/masuk');
        await expect(login.getByRole('link', { name: 'Absen tanpa internet' })).toBeVisible();
        await login.screenshot({ path: `${OUT}/f11-s01-tautan-${label}-${size.name}.png`, fullPage: true });
        await context.close();
      });
    }
  }
});
