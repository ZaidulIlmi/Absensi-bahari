// F-09: Rekam Wajah di browser dengan kamera tiruan Chromium (SB9-F-09, SDBM-UI-04). API ditiru.
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

async function setup(page: Page) {
  let enrolled = false;
  const sent: { photos: string[] }[] = [];
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, guru);
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: { ...guru, face_enrolled: enrolled, face_enrolled_at: enrolled ? '2026-12-10T01:00:00Z' : null },
    }),
  );
  await page.route('**/api/teacher/face/enroll', (route) => {
    sent.push(route.request().postDataJSON() as { photos: string[] });
    enrolled = true;
    return route.fulfill({
      json: { face_enrolled: true, face_enrolled_at: '2026-12-10T01:00:00Z', samples: 3, message: 'Berhasil: Data wajah tersimpan' },
    });
  });
  return { sent };
}

test.describe('Rekam Wajah guru', () => {
  test('kamera menyala, 3 foto JPEG dikirim, status menjadi sudah direkam', async ({ page }) => {
    const mock = await setup(page);
    await page.goto('/guru/wajah');
    await expect(page.getByText(/Wajah Anda belum direkam/)).toBeVisible();
    await page.getByRole('button', { name: 'Nyalakan kamera' }).click();
    await page.getByRole('button', { name: 'Ambil 3 foto' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Berhasil' })).toContainText('Data wajah tersimpan');
    expect(mock.sent).toHaveLength(1);
    expect(mock.sent[0].photos).toHaveLength(3);
    for (const photo of mock.sent[0].photos) {
      expect(photo).toMatch(/^data:image\/jpeg;base64,/);
      expect(photo.length).toBeGreaterThan(1000); // gambar kamera sungguhan, bukan kosong
    }
    await expect(page.getByText(/Wajah sudah direkam/)).toBeVisible();
  });

  test('HP 390×844: kotak kamera ≥ 60% tinggi layar, bingkai oval di tengah', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page);
    await page.goto('/guru/wajah');
    const box = await page.getByRole('region', { name: 'Kotak kamera' }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(0.6 * 844);
    const oval = await page.getByTestId('bingkai-oval').boundingBox();
    expect(oval).not.toBeNull();
    const centerX = (oval?.x ?? 0) + (oval?.width ?? 0) / 2;
    expect(Math.abs(centerX - ((box?.x ?? 0) + (box?.width ?? 0) / 2))).toBeLessThan(2);
    const button = await page.getByRole('button', { name: 'Nyalakan kamera' }).boundingBox();
    expect(button?.height ?? 0).toBeGreaterThanOrEqual(48);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
