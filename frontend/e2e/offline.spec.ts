// F-11: absen guru tanpa internet di browser sungguhan (SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05).
// - Kamera tiruan Chromium memutar foto uji obama_2012 (Y4M dibuat dari piksel `*.rgb`);
// - sampel terdaftar di paket offline = embedding obama_2005 dari fixture Python;
// - mesin wajah browser (onnxruntime-web + model ONNX asli dari /models) berjalan sungguhan;
// - jam browser ditetapkan 06.45 WIB. API ditiru.
// Butuh: python -m sb9_ml.download --test-data && python -m sb9_ml.parity --write-rgb (di ml/).
import { expect, test } from '@playwright/test';
import { CAMERA_ARGS, mockApi, NEAR, NOW, prepareCamera } from './offlineHelpers';

prepareCamera();

test.use({ launchOptions: { args: CAMERA_ARGS } });

test.describe('absen tanpa internet', () => {
  test.use({
    serviceWorkers: 'block', // agar API bisa ditiru; cangkang offline diuji di tes berikutnya
    permissions: ['geolocation', 'camera'],
    geolocation: NEAR,
  });

  test('mode pesawat: tersimpan (kuning) lalu tersinkron otomatis saat online', async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.clock.setFixedTime(NOW);
    const mock = await mockApi(page);

    await page.goto('/guru');
    await expect(page.getByText(/Siap dipakai tanpa internet/)).toBeVisible({ timeout: 60_000 });

    await context.setOffline(true);
    await page.getByRole('main').getByRole('link', { name: 'Absen Masuk' }).click();
    await expect(page.getByText(/Tidak ada internet\. Absen dicek di HP/)).toBeVisible();
    await expect(page.getByText(/Lokasi valid: 30 m dari sekolah/)).toBeVisible();
    await page.getByRole('button', { name: 'Ambil Foto' }).click();
    const saved = page.getByText('Tersimpan di HP pukul 06.45 WIB. Absen akan dikirim otomatis saat ada internet.');
    await expect(saved).toBeVisible({ timeout: 60_000 });
    expect(mock.synced).toHaveLength(0);

    await context.setOffline(false);
    await expect.poll(() => mock.synced.length, { timeout: 30_000 }).toBe(1);
    const [event] = mock.synced;
    expect(event.nonce).toBe('off-e2e-11');
    expect(event.captured_at).toBe(NOW.toISOString());
    expect(event.embedding as number[]).toHaveLength(128);
    expect(event.liveness as number).toBeGreaterThanOrEqual(0.5);
    expect(event).not.toHaveProperty('teacherId');

    await page.getByRole('link', { name: 'Kembali ke Beranda' }).click();
    await expect(page.getByText('Berhasil: Absen tanpa internet pukul 06.45 WIB tersimpan (Hadir)')).toBeVisible();
  });
});

test('PWA: halaman masuk tetap terbuka tanpa internet (service worker)', async ({ page, context }) => {
  await page.goto('/masuk');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // halaman kini dikendalikan service worker
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
  await context.setOffline(false);
});
