// F-04: halaman Log Audit di browser (SB9-NF-07, SDBM-UI-05). API ditiru dengan page.route.
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };

const items = Array.from({ length: 60 }, (_, i) => ({
  id: 60 - i,
  created_at: new Date(Date.UTC(2026, 0, 5, 2, 0, 0) - i * 60_000).toISOString().replace('.000', ''),
  action: i % 3 === 0 ? 'login_failed' : 'login_success',
  action_label: i % 3 === 0 ? 'Masuk gagal' : 'Masuk berhasil',
  actor: i % 3 === 0 ? null : { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru' },
  detail: i % 3 === 0 ? { username: 'orang.asing', reason: 'unknown_user', ip: '10.0.0.9' } : { ip: '10.0.0.5' },
}));

async function setup(page: Page, user: object) {
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
  await page.route('**/api/admin/audit-logs**', (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const action = url.searchParams.get('action');
    const filtered = action ? items.filter((i) => i.action === action) : items;
    return route.fulfill({
      json: {
        items: filtered.slice(offset, offset + limit),
        total: filtered.length,
        limit,
        offset,
        timezone: 'Asia/Jakarta',
        actions: [
          { action: 'login_success', label: 'Masuk berhasil' },
          { action: 'login_failed', label: 'Masuk gagal' },
        ],
      },
    });
  });
}

test.describe('Log Audit', () => {
  test('kepala sekolah: tabel 25 baris, waktu WIB, pindah halaman', async ({ page }) => {
    await setup(page, kepsek);
    await page.goto('/log-audit');
    const table = page.getByRole('table', { name: /Catatan aktivitas/ });
    await expect(table.locator('tbody tr')).toHaveCount(25);
    await expect(table.locator('tbody tr').first()).toContainText('05/01/2026 09.00.00 WIB');
    await expect(page.getByText('Menampilkan 1–25 dari 60')).toBeVisible();
    await page.getByRole('button', { name: 'Berikutnya' }).click();
    await expect(page.getByText('Menampilkan 26–50 dari 60')).toBeVisible();
  });

  test('filter jenis aktivitas', async ({ page }) => {
    await setup(page, kepsek);
    await page.goto('/log-audit');
    await page.getByLabel('Jenis aktivitas').selectOption('login_failed');
    await page.getByRole('button', { name: 'Terapkan filter' }).click();
    await expect(page.getByText('Menampilkan 1–20 dari 20')).toBeVisible();
    await expect(page.getByRole('table', { name: /Catatan aktivitas/ }).locator('tbody tr').first()).toContainText(
      'Masuk gagal',
    );
  });

  test('guru tidak bisa membuka Log Audit', async ({ page }) => {
    await setup(page, guru);
    await page.goto('/log-audit');
    await expect(page.getByRole('heading', { level: 1, name: 'Akses ditolak' })).toBeVisible();
  });

  test('HP: tanpa gulir menyamping pada halaman, isian ≥ 48 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await setup(page, kepsek);
    await page.goto('/log-audit');
    await expect(page.getByRole('table', { name: /Catatan aktivitas/ })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const label of ['Jenis aktivitas', 'Dari tanggal', 'Sampai tanggal', 'Cari pengguna atau rincian']) {
      const box = await page.getByLabel(label).boundingBox();
      expect(box!.height, label).toBeGreaterThanOrEqual(48);
    }
  });
});
