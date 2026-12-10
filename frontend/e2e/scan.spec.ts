// F-12: S04 pindai kartu siswa di browser sungguhan (SB9-F-03, SB9-NF-03, SDBM-UI-02, SDBM-UI-04).
// Kamera tiruan Chromium memutar video berisi kartu QR bergantian (dibuat dari kode kartu uji);
// dekoder QR (jsQR) berjalan sungguhan; API ditiru. Jam browser 06.50 WIB.
import { expect, test } from '@playwright/test';
import { mockScanApi, NOW, prepareScanCamera, SCAN_CAMERA_ARGS, STUDENTS } from './scanHelpers';

prepareScanCamera();

test.use({
  launchOptions: { args: SCAN_CAMERA_ARGS },
  serviceWorkers: 'block',
  permissions: ['camera'],
});

test('dari Beranda ≤ 3 langkah: kartu terbaca, centang hijau, terkirim; kartu asing merah; ulang kuning', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.setFixedTime(NOW);
  const mock = await mockScanApi(page);
  let clicks = 0;
  const click = async (locator: ReturnType<typeof page.getByRole>) => {
    clicks += 1;
    await locator.click();
  };

  await page.goto('/guru');
  await click(page.getByRole('link', { name: 'Pindai Kartu Siswa' }));
  await expect(page.getByRole('heading', { level: 1, name: 'Pindai Kartu Siswa' })).toBeVisible();
  await click(page.getByRole('button', { name: 'Mulai Pindai 4A' }));

  const feedback = page.getByTestId('umpan-balik');
  await expect(feedback).toContainText('Berhasil: Ahmad Fauzi (4A) tercatat Hadir pukul 06.50 WIB', { timeout: 10_000 });
  expect(clicks).toBeLessThanOrEqual(3); // SDBM-UI-02
  await expect(feedback).toContainText('Berhasil: Bunga Lestari (4A) tercatat Hadir', { timeout: 10_000 });
  await expect(feedback.getByRole('alert')).toContainText('Gagal: Kode barcode tidak valid atau tidak terdaftar', { timeout: 10_000 });
  // video berulang: kartu Ahmad muncul lagi → peringatan "sudah tercatat"
  await expect(feedback).toContainText('Peringatan: Ahmad Fauzi sudah tercatat Hadir', { timeout: 15_000 });

  await expect.poll(() => mock.synced.map((e) => e.qr_token)).toEqual([STUDENTS[0].token, STUDENTS[1].token]);
  await expect(page.getByText('Hadir: 2')).toBeVisible();
  await expect(page.getByText('Belum: 1')).toBeVisible();
  const scanned = page.getByRole('list', { name: 'Sudah dipindai' });
  await expect(scanned.getByText('Ahmad Fauzi')).toBeVisible();
  await expect(scanned.getByText('Bunga Lestari')).toBeVisible();
});

test('SDBM-UI-04: kotak kamera ≥ 60% tinggi layar HP dengan bingkai persegi', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(NOW);
  await mockScanApi(page);
  await page.goto('/guru/pindai');
  await page.getByRole('button', { name: 'Mulai Pindai 4A' }).click();
  const box = await page.getByRole('region', { name: 'Kotak kamera pemindai' }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(844 * 0.6);
  const guide = await page.getByTestId('bingkai-persegi').boundingBox();
  expect(Math.abs(guide!.width - guide!.height)).toBeLessThan(2);
  await expect(page.getByText('Arahkan kartu ke dalam kotak, jarak 10–30 cm')).toBeVisible();
});

test('tanpa internet: pindaian tersimpan di HP (kuning) lalu terkirim otomatis saat online', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.clock.setFixedTime(NOW);
  const mock = await mockScanApi(page);
  await page.goto('/guru/pindai');
  await page.getByRole('button', { name: 'Mulai Pindai 4A' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Pindai Kartu Siswa — 4A/ })).toBeVisible();
  await context.setOffline(true); // video diawali 2 detik kosong
  await expect(page.getByText(/Tidak ada internet\. Pindaian disimpan di HP/)).toBeVisible();

  const feedback = page.getByTestId('umpan-balik');
  await expect(feedback).toContainText('Tersimpan di HP: Ahmad Fauzi (4A) tercatat Hadir', { timeout: 10_000 });
  await expect(feedback).toContainText('Tersimpan di HP: Bunga Lestari (4A) tercatat Hadir', { timeout: 10_000 });
  await expect(page.getByText('2 pindaian menunggu internet')).toBeVisible();
  expect(mock.synced).toHaveLength(0);

  await context.setOffline(false);
  await expect.poll(() => mock.synced.length, { timeout: 15_000 }).toBe(2);
  expect(new Set(mock.synced.map((e) => e.client_event_id)).size).toBe(2);
  await expect(page.getByText(/menunggu internet/)).toHaveCount(0);
});

test('ubah status manual lalu tutup sesi: yang belum dipindai jadi Alpa', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.setFixedTime(NOW);
  const mock = await mockScanApi(page);
  await page.goto('/guru/pindai');
  await page.getByRole('button', { name: 'Mulai Pindai 4A' }).click();
  await expect(page.getByTestId('umpan-balik')).toContainText('Berhasil: Ahmad Fauzi', { timeout: 10_000 });

  await page.getByRole('combobox', { name: 'Status Citra Ayu' }).selectOption('izin');
  await expect(page.getByText('Status Citra Ayu diubah menjadi Izin')).toBeVisible();
  expect(mock.statuses.get(103)).toBe('izin');

  await page.getByRole('button', { name: 'Tutup Sesi' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(/siswa belum dipindai akan ditandai Alpa/);
  await dialog.getByRole('button', { name: 'Ya, tutup sesi' }).click();
  await expect(page.getByText(/Sesi ditutup\. \d siswa yang belum dipindai ditandai Alpa\./)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Kotak kamera pemindai' })).toHaveCount(0);
  await expect(page.getByText(/Sesi ini sudah ditutup pukul 08\.00 WIB/)).toBeVisible();
});
