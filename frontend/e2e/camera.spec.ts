// F-19: kamera di setiap peramban (SB9-NF-15) dan kotak bidik (SDBM-UI-04): tinggi ≥ 60% layar,
// panduan oval untuk wajah dan kotak persegi untuk kartu. Kamera tiruan bawaan tiap peramban:
// Chromium --use-fake-device-for-media-stream, Firefox media.navigator.streams.fake. WebKit Playwright di Windows tidak
// punya kamera: yang dicek pesan "kamera tidak didukung" (kamera Safari/iOS diuji di HP sungguhan, D-53).
import type { Page } from '@playwright/test';
import { CAMERA_UNSUPPORTED } from '../src/lib/camera';
import { mockScanApi } from './scanHelpers';
import { SCREENS } from './screens';
import { expect, test } from './test';

test.use({
  launchOptions: [
    async ({ browserName }, use) =>
      use(
        browserName === 'chromium'
          ? { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }
          : browserName === 'firefox'
            ? { firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true } }
            : {},
      ),
    { scope: 'worker' },
  ],
});

test.beforeEach(async ({ context, browserName }) => {
  if (browserName !== 'firefox') await context.grantPermissions(['camera']);
});

/** Peramban punya kamera? WebKit Playwright di Windows tidak punya navigator.mediaDevices sama sekali. */
async function hasCamera(page: Page) {
  const ok = await page.evaluate(() => typeof navigator.mediaDevices?.getUserMedia === 'function');
  if (!ok) {
    test.info().annotations.push({ type: 'catatan', description: 'Peramban ini tanpa kamera: dicek pesan "kamera tidak didukung"; kamera Safari/iOS diuji di HP sungguhan.' });
  }
  return ok;
}

/** Kotak bidik setinggi ≥ 60% layar; bila ada kamera, gambar kamera benar-benar berjalan. */
async function expectViewfinder(page: Page, region: string, live: boolean) {
  const box = page.getByRole('region', { name: region });
  if (live) {
    await expect(box.locator('video')).toBeVisible();
    await expect
      .poll(() => box.locator('video').evaluate((v: HTMLVideoElement) => v.readyState >= 2 && v.videoWidth > 0), { timeout: 10_000 })
      .toBe(true);
  } else {
    await expect(page.getByRole('alert').filter({ hasText: CAMERA_UNSUPPORTED })).toBeVisible();
  }
  const height = (await box.boundingBox())!.height;
  expect(height / page.viewportSize()!.height).toBeGreaterThanOrEqual(0.6);
  return box;
}

test('Rekam Wajah: kamera depan menyala, panduan oval di kotak bidik', async ({ page }) => {
  const face = SCREENS.find((s) => s.path === '/guru/wajah')!;
  await face.setup(page);
  await page.goto(face.path);
  await face.ready(page);
  const live = await hasCamera(page);
  await page.getByRole('button', { name: 'Nyalakan kamera' }).click();
  if (live) await expect(page.getByRole('button', { name: 'Ambil 3 foto' })).toBeVisible();
  const box = await expectViewfinder(page, 'Kotak kamera', live);
  const oval = box.locator('.guide-oval');
  const { width, height, radius } = await oval.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { width: r.width, height: r.height, radius: getComputedStyle(el).borderTopLeftRadius };
  });
  expect(width).toBeGreaterThan(80);
  expect(height).toBeGreaterThan(width); // oval tegak
  expect(radius).toBe('50%');
});

test('S04 Pindai Kartu: kamera belakang menyala, panduan kotak persegi', async ({ page }) => {
  await mockScanApi(page);
  await page.goto('/guru/pindai');
  const live = await hasCamera(page);
  await page.getByRole('button', { name: 'Mulai Pindai 4A' }).click();
  const box = await expectViewfinder(page, 'Kotak kamera pemindai', live);
  const square = await box.locator('.guide-square').boundingBox();
  expect(square!.width).toBeGreaterThan(80);
  expect(Math.abs(square!.width - square!.height)).toBeLessThanOrEqual(2);
});
