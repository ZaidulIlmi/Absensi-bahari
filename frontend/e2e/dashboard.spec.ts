// F-15: S05 Dashboard di browser (SB9-F-05, SB9-NF-14, SDBM-UI-01/05). API-44 ditiru.
import { expect, test } from './test';
import { darkTokens, lightTokens } from '../src/theme/tokens';
import { admin, kepsek, mockDashboardApi } from './dashboardHelpers';

test('Kepala Sekolah masuk → beranda Dashboard dengan kartu ringkasan hari ini', async ({ page }) => {
  const { requests } = await mockDashboardApi(page, kepsek);
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Guru hadir' })).toContainText('2/3');
  await expect(page.getByRole('region', { name: 'Guru belum absen hari ini' })).toContainText('1');
  await expect(page.getByRole('region', { name: 'Siswa hadir' })).toContainText('2/5');
  await expect(page.getByText(/Jam absen guru dibuka sampai 09\.00/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Guru belum absen' }).getByText('Dewi Lestari')).toBeVisible();
  expect(requests[0]).toBe('/api/dashboard/summary');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`grafik tren memakai warna token mode ${scheme === 'light' ? 'terang' : 'gelap'}`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: scheme, serviceWorkers: 'block' });
    const page = await context.newPage();
    await mockDashboardApi(page);
    await page.goto('/dashboard');
    const chart = page.getByTestId('grafik-tren');
    await expect(chart.locator('.recharts-line-curve')).toHaveCount(3); // guru, karyawan (D-60), siswa
    const tokens = scheme === 'light' ? lightTokens : darkTokens;
    const strokes = await chart.locator('.recharts-line-curve').evaluateAll((els) => els.map((e) => e.getAttribute('stroke')));
    expect(strokes).toEqual([tokens.primary, tokens['text-muted'], tokens.accent]);
    await expect(chart.getByText('Guru', { exact: true })).toBeVisible();
    await expect(chart.getByText('Karyawan', { exact: true })).toBeVisible();
    await chart.locator('.recharts-wrapper').hover();
    await expect(chart.locator('.recharts-tooltip-wrapper')).toContainText('%');
    await context.close();
  });
}

test('pilih tanggal lampau tanpa kegiatan → pesan kuning; Hari ini kembali', async ({ page }) => {
  const { requests } = await mockDashboardApi(page, admin);
  await page.goto('/dashboard');
  await expect(page.getByRole('region', { name: 'Guru hadir' })).toContainText('2/3');
  await page.getByLabel('Tanggal').fill('2026-12-05');
  await expect(page.getByText(/Data presensi tidak ditemukan/)).toBeVisible();
  expect(requests).toContain('/api/dashboard/summary?date=2026-12-05');
  await page.getByRole('button', { name: 'Hari ini' }).click();
  await expect(page.getByText(/Jam absen guru dibuka/)).toBeVisible();
});

test('Admin TU: aksi cepat membuka Kartu QR', async ({ page }) => {
  await mockDashboardApi(page, admin);
  await page.route('**/api/admin/classes', (route) => route.fulfill({ json: { items: [], total: 0 } }));
  await page.goto('/dashboard');
  await page.getByRole('navigation', { name: 'Aksi cepat' }).getByRole('link', { name: /Kartu QR/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kartu QR Siswa' })).toBeVisible();
});

test('layar HP 360 px: tanpa geser samping, tombol ≥ 48 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockDashboardApi(page);
  await page.goto('/dashboard');
  await expect(page.getByTestId('grafik-tren').locator('.recharts-line-curve')).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const box = await page.getByRole('button', { name: 'Muat ulang' }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
});
