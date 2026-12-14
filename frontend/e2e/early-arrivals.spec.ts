// F-16: peringkat datang paling awal di browser — S05 kartu 5 teratas, S08 tab "Paling Awal"
// (grafik batang, tabel, unduh ≤ 2 klik), S02 kelas wali (SB9-F-10 sementara, SB9-F-05, SDBM-UI-05).
import { expect, test } from './test';
import { darkTokens, lightTokens } from '../src/theme/tokens';
import { kepsek, mockDashboardApi } from './dashboardHelpers';
import { mockEarlyApi } from './earlyHelpers';
import { guru, mockReportsApi } from './reportsHelpers';
import { teacherMe } from '../src/test/teacherFixtures';

test('S05: kartu 5 Guru/Karyawan/Siswa Paling Awal → "Lihat semua" membuka tab Paling Awal di S08', async ({ page }) => {
  await mockDashboardApi(page, kepsek);
  await mockReportsApi(page, kepsek);
  const { requests } = await mockEarlyApi(page);
  await page.goto('/dashboard');
  const guru = page.getByRole('region', { name: '5 Guru Paling Awal' });
  await expect(guru.getByRole('listitem')).toHaveCount(5);
  await expect(guru.getByRole('listitem').first()).toContainText('Budi Santoso');
  await expect(guru.getByLabel('Peringkat 1')).toBeVisible();
  const siswa = page.getByRole('region', { name: '5 Siswa Paling Awal' });
  await expect(siswa.getByRole('listitem').first()).toContainText('Kelas 4A');
  await expect(siswa.getByText(/jam guru memindai kartu di kelas/)).toBeVisible();
  const karyawan = page.getByRole('region', { name: '5 Karyawan Paling Awal' });
  await expect(karyawan.getByRole('listitem')).toHaveCount(1);
  await expect(karyawan.getByRole('listitem').first()).toContainText('Rudi Hartono');
  await expect(page.getByRole('region', { name: 'Karyawan', exact: true })).toContainText('Sinta Maharani');
  expect(requests).toEqual(
    expect.arrayContaining([
      '/api/reports/early-arrivals?type=teacher&limit=5',
      '/api/reports/early-arrivals?type=employee&limit=5',
      '/api/reports/early-arrivals?type=student&limit=5',
    ]),
  );
  await guru.getByRole('link', { name: 'Lihat semua peringkat' }).click();
  await expect(page).toHaveURL(/\/laporan\?tab=paling-awal$/);
  await expect(page.getByRole('tab', { name: 'Paling Awal' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('table', { name: /Peringkat datang paling awal guru/ })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`S08 grafik batang memakai token mode ${scheme === 'light' ? 'terang' : 'gelap'}: 3 teratas pink`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: scheme, serviceWorkers: 'block' });
    const page = await context.newPage();
    await mockReportsApi(page, kepsek);
    await mockEarlyApi(page);
    await page.goto('/laporan?tab=paling-awal');
    const bars = page.getByTestId('grafik-paling-awal').locator('.recharts-bar-rectangle path');
    await expect(bars).toHaveCount(5);
    const tokens = scheme === 'light' ? lightTokens : darkTokens;
    const fills = await bars.evaluateAll((els) => els.map((e) => e.getAttribute('fill')));
    expect(fills).toEqual([tokens.accent, tokens.accent, tokens.accent, tokens.primary, tokens.primary]);
    const badge = page.getByRole('table').getByLabel('Peringkat 1');
    const colors = await badge.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor];
    });
    const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
    expect(colors).toEqual([rgb(tokens.accent), rgb(tokens['accent-soft'])]);
    await context.close();
  });
}

test('S08: siswa per kelas, keterangan jam pindai, unduh PDF ≤ 2 klik', async ({ page }) => {
  await mockReportsApi(page, kepsek);
  const { requests } = await mockEarlyApi(page);
  await page.goto('/laporan?tab=paling-awal');
  await page.getByLabel('Jenis peringkat').selectOption('student');
  await expect(page.getByText(/Jam siswa = jam guru memindai kartu di kelas/)).toBeVisible();
  await page.getByLabel('Kelas').selectOption('4');
  await expect(page.getByRole('table', { name: /siswa kelas 4A/ })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('paling-awal-siswa-2026-12-01_2026-12-04.pdf');
  await expect(page.getByText('Berhasil: paling-awal-siswa-2026-12-01_2026-12-04.pdf diunduh')).toBeVisible();
  expect(requests).toContain('/api/reports/early-arrivals/export?type=student&format=pdf&period=month&classroom_id=4');
});

test('S08: bulan tanpa data → pesan kuning dan tombol unduh tidak aktif', async ({ page }) => {
  await mockReportsApi(page, kepsek);
  await mockEarlyApi(page);
  await page.goto('/laporan?tab=paling-awal');
  await expect(page.getByRole('table', { name: /Peringkat datang paling awal guru/ })).toBeVisible();
  await page.getByLabel('Bulan').fill('2026-10');
  await expect(page.getByText(/Data presensi tidak ditemukan pada periode ini/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unduh Excel' })).toBeDisabled();
});

test('layar HP 360 px: tab Paling Awal tanpa geser samping halaman', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockReportsApi(page, kepsek);
  await mockEarlyApi(page);
  await page.goto('/laporan?tab=paling-awal');
  await expect(page.getByTestId('grafik-paling-awal').locator('.recharts-bar-rectangle')).toHaveCount(5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('S02 Guru wali: posisi sendiri dan 5 siswa paling awal kelas 4A, tanpa nama guru lain', async ({ page }) => {
  await mockReportsApi(page, guru); // sesi Guru + paket tanpa internet ditolak (tidak dipakai di sini)
  await page.route('**/api/teacher/me', (route) => route.fulfill({ json: teacherMe() }));
  const { requests } = await mockEarlyApi(page, { guru: true });
  await page.goto('/guru');
  const section = page.getByRole('region', { name: 'Datang paling awal bulan ini' });
  await expect(section.getByText('Peringkat 2 dari 5 guru')).toBeVisible();
  const list = section.getByRole('list', { name: 'Siswa paling awal kelas 4A' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('listitem').first()).toContainText('Cici Amelia');
  await expect(section.getByText(/jam Anda memindai kartu di kelas/)).toBeVisible();
  await expect(section.getByText('Dedi Kurniawan')).toHaveCount(0);
  expect(requests).toEqual(
    expect.arrayContaining(['/api/reports/early-arrivals?type=teacher', '/api/reports/early-arrivals?type=student&classroom_id=7&limit=5']),
  );
});
