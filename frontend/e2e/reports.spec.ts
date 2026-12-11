// F-14: S08 Laporan dan Rekap Kelas di browser (SB9-F-05, SB9-D-08, SDBM-UI-05, UC-05). API ditiru.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { guru, kepsek, mockReportsApi } from './reportsHelpers';

test('Kepala Sekolah: unduh rekap guru Excel = 2 klik dari menu (menu → Unduh Excel)', async ({ page }) => {
  const { downloads } = await mockReportsApi(page, kepsek);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('link', { name: 'Laporan' }).click(); // klik 1
  await expect(page.getByRole('heading', { level: 1, name: 'Laporan Rekap Kehadiran' })).toBeVisible();
  await expect(page.getByRole('table', { name: /Rekap kehadiran guru/ })).toContainText('75,0%');

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh Excel' }).click(); // klik 2
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('rekap-guru-2026-12-01_2026-12-05.xlsx');
  const saved = readFileSync(await download.path());
  expect(saved.subarray(0, 2).toString()).toBe('PK'); // berkas xlsx = arsip zip
  await expect(page.getByText('Berhasil: rekap-guru-2026-12-01_2026-12-05.xlsx diunduh')).toBeVisible();
  expect(downloads).toEqual(['/api/reports/teachers/export?format=xlsx&date_from=2026-12-01&date_to=2026-12-05']);
});

test('C200 Fitur 5: rentang terbalik ditolak, detail harian satu guru', async ({ page }) => {
  await mockReportsApi(page, kepsek);
  await page.goto('/laporan');
  await expect(page.getByRole('table', { name: /Rekap kehadiran guru/ })).toBeVisible();
  await page.getByLabel('Dari tanggal').fill('2026-12-10');
  await page.getByLabel('Sampai tanggal').fill('2026-12-01');
  await page.getByRole('button', { name: 'Tampilkan' }).click();
  await expect(page.getByText('Gagal: Rentang tanggal awal tidak boleh melebihi tanggal akhir')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unduh Excel' })).toBeDisabled();

  await page.getByLabel('Dari tanggal').fill('2026-12-01');
  await page.getByRole('button', { name: 'Tampilkan' }).click();
  await page.getByLabel('Guru', { exact: true }).selectOption({ label: 'Budi Santoso' });
  const daily = page.getByRole('table', { name: /Kehadiran harian Budi Santoso/ });
  await expect(daily.getByRole('row', { name: /03\/12\/2026/ })).toContainText('Alpa');
  await expect(daily.getByRole('row', { name: /02\/12\/2026/ })).toContainText('Tanpa internet');
});

test('Admin TU: rekap siswa per kelas, unduh PDF, koreksi status satu tanggal', async ({ page }) => {
  const { downloads, patches } = await mockReportsApi(page);
  await page.goto('/laporan');
  await page.getByRole('tab', { name: 'Siswa' }).click();
  await page.getByLabel('Kelas', { exact: true }).selectOption('4');
  await expect(page.getByText('Desember 2026 · Wali kelas: Budi Santoso')).toBeVisible();
  await expect(page.getByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ }).getByRole('row', { name: /Bayu Saputra/ })).toContainText('33,3%');

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh PDF' }).click();
  expect((await downloading).suggestedFilename()).toBe('rekap-siswa-4A-2026-12.pdf');
  expect(downloads).toEqual(['/api/reports/students/export?format=pdf&month=2026-12&classroom_id=4']);

  await page.getByRole('button', { name: 'Koreksi 03/12/2026' }).click();
  const panel = page.getByRole('region', { name: 'Koreksi status 03/12/2026' });
  await panel.getByLabel('Status Bayu Saputra').selectOption('sakit');
  await expect(panel.getByText('Berhasil: Status Bayu Saputra diubah menjadi Sakit')).toBeVisible();
  expect(patches).toEqual([{ url: '/api/student-sessions/12/attendance/2', body: { status: 'sakit' } }]);
  await panel.getByRole('button', { name: 'Tutup koreksi' }).click();
  await expect(panel).toHaveCount(0);
});

test('UC-05 4a: bulan tanpa data → pesan, tidak ada berkas', async ({ page }) => {
  const { downloads } = await mockReportsApi(page);
  await page.goto('/laporan');
  await page.getByRole('tab', { name: 'Siswa' }).click();
  await page.getByLabel('Kelas', { exact: true }).selectOption('4');
  await expect(page.getByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ })).toBeVisible();
  await page.getByLabel('Bulan').fill('2026-11');
  await expect(page.getByText(/Data presensi tidak ditemukan/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unduh Excel' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Unduh PDF' })).toBeDisabled();
  expect(downloads).toEqual([]);
});

test('guru wali: Rekap Kelas langsung tampil, unduh Excel = 2 klik; tanpa akses S08', async ({ page }) => {
  await mockReportsApi(page, guru);
  await page.goto('/guru/rekap');
  await expect(page.getByRole('heading', { level: 1, name: 'Rekap Kelas' })).toBeVisible();
  await expect(page.getByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ })).toContainText('Ani Rahma');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh Excel' }).click();
  expect((await downloading).suggestedFilename()).toBe('rekap-siswa-4A-2026-12.xlsx');

  await page.goto('/laporan');
  await expect(page.getByRole('heading', { level: 1, name: 'Akses ditolak' })).toBeVisible();
});

test('layar HP 360 px: tanpa geser samping halaman, tombol unduh ≥ 48 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockReportsApi(page, kepsek);
  await page.goto('/laporan');
  await expect(page.getByRole('table', { name: /Rekap kehadiran guru/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const box = await page.getByRole('button', { name: 'Unduh Excel' }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
});
