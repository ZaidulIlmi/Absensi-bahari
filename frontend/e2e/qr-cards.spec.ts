// F-13: S07 Kartu QR siswa di browser (SB9-F-04, UC-04). API ditiru; PDF contoh dari backend.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { mockQrCardsApi } from './qrCardsHelpers';

const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };

test('Admin TU memilih kelas, melihat contoh kartu, lalu mengunduh PDF kelas', async ({ page }) => {
  const { pdfRequests } = await mockQrCardsApi(page);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('link', { name: 'Kartu QR' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kartu QR Siswa' })).toBeVisible();

  await page.getByLabel('Kelas', { exact: true }).selectOption({ label: '4A (10 siswa aktif)' });
  const card = page.getByRole('figure', { name: 'Contoh kartu' });
  await expect(card).toContainText('SD BAHARI MUHAMMADIYAH 9');
  await expect(card).toContainText('Ahmad Fauzi');
  await expect(card).toContainText('Kelas 4A');
  await expect(page.getByText('10 kartu = 2 lembar A4')).toBeVisible();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Cetak Kartu Kelas (PDF)' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('kartu-qr-4A.pdf');
  const saved = readFileSync(await download.path());
  expect(saved.subarray(0, 5).toString()).toBe('%PDF-');
  await expect(page.getByText('Berhasil: 10 kartu (2 lembar A4) siap dicetak.')).toBeVisible();
  await expect(page.getByTitle('Pratinjau PDF kartu QR')).toBeVisible();
  expect(pdfRequests).toEqual(['/api/admin/classes/4/qr-cards.pdf']);
});

test('kartu pengganti: hanya siswa terpilih yang dicetak', async ({ page }) => {
  const { pdfRequests } = await mockQrCardsApi(page);
  await page.goto('/kartu-qr');
  await page.getByLabel('Kelas', { exact: true }).selectOption('4');
  await page.getByRole('checkbox', { name: 'Pilih Cahya Putri' }).check();
  await expect(page.getByRole('figure', { name: 'Contoh kartu' })).toContainText('Cahya Putri');

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Cetak Kartu Terpilih (1)' }).click();
  expect((await downloading).suggestedFilename()).toBe('kartu-qr-4A-1-siswa.pdf');
  await expect(page.getByText(/Berhasil: 1 kartu \(1 lembar A4\)/)).toBeVisible();
  expect(pdfRequests).toEqual(['/api/admin/classes/4/qr-cards.pdf?student_id=3']);
});

test('UC-04 2a: kelas tanpa siswa aktif tidak bisa dicetak', async ({ page }) => {
  const { pdfRequests } = await mockQrCardsApi(page);
  await page.goto('/kartu-qr');
  await page.getByLabel('Kelas', { exact: true }).selectOption('5');
  await expect(page.getByText(/Belum ada data siswa pada kelas ini/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cetak Kartu Kelas (PDF)' })).toBeDisabled();
  expect(pdfRequests).toEqual([]);
});

test('Kepala Sekolah tidak punya menu dan akses Kartu QR (Tabel 3.7)', async ({ page }) => {
  await mockQrCardsApi(page, kepsek);
  await page.goto('/kartu-qr');
  await expect(page.getByRole('heading', { level: 1, name: 'Akses ditolak' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Menu utama' }).getByRole('link', { name: 'Kartu QR' })).toHaveCount(0);
});

test('layar HP 360 px: tanpa geser samping, tombol cetak terlihat', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockQrCardsApi(page);
  await page.goto('/kartu-qr');
  await page.getByLabel('Kelas', { exact: true }).selectOption('4');
  await expect(page.getByRole('figure', { name: 'Contoh kartu' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const button = page.getByRole('button', { name: 'Cetak Kartu Kelas (PDF)' });
  const box = await button.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
});
