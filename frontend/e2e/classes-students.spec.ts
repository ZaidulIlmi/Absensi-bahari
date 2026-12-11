// F-06: S06 Data Master bagian Kelas dan Siswa di browser (SB9-F-06, SB9-D-02). API ditiru.
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
const ani = { id: 1, full_name: 'Ani Lestari', nip: '1985', is_active: true };

interface Kelas {
  id: number;
  name: string;
  grade: string;
  homeroom_teacher: typeof ani;
  active_student_count: number;
  student_count: number;
  created_at: string;
}

/** Backend tiruan kecil untuk kelas, guru aktif, siswa, dan impor CSV. */
async function setup(page: Page, user: object) {
  const classes: Kelas[] = [
    { id: 4, name: '4A', grade: '4', homeroom_teacher: ani, active_student_count: 1, student_count: 1, created_at: '2026-12-01T01:00:00Z' },
  ];
  const students = [
    { id: 1, nis: '2024001', full_name: 'Ahmad Fauzi', classroom: { id: 4, name: '4A' }, is_active: true, created_at: '2026-12-01T01:00:00Z' },
  ];
  let uploaded = '';
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
  await page.route('**/api/admin/teachers?is_active=true', (route) =>
    route.fulfill({ json: { items: [{ ...ani, username: 'bu.ani' }], total: 1 } }),
  );
  await page.route('**/api/admin/classes**', (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as { name: string; grade: string };
      const created = { id: 9, name: body.name, grade: body.grade, homeroom_teacher: ani, active_student_count: 0, student_count: 0, created_at: '2026-12-09T01:00:00Z' };
      classes.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    return route.fulfill({ json: { items: classes, total: classes.length } });
  });
  await page.route('**/api/admin/students/import', (route) => {
    uploaded = route.request().postData() ?? '';
    students.push({ id: 2, nis: '2024002', full_name: 'Bunga Citra', classroom: { id: 4, name: '4A' }, is_active: true, created_at: '2026-12-09T01:00:00Z' });
    return route.fulfill({
      json: {
        total_rows: 2,
        imported: 1,
        failed: [{ line: 3, nis: '2024003', full_name: 'Cici', kelas: '7Z', reason: 'Kelas "7Z" tidak ditemukan' }],
      },
    });
  });
  await page.route('**/api/admin/students?**', (route) =>
    route.fulfill({ json: { items: students, total: students.length, limit: 25, offset: 0 } }),
  );
  return { uploadedBody: () => uploaded };
}

test.describe('S06 Data Master — Kelas dan Siswa', () => {
  test('admin menambah kelas dengan wali kelas', async ({ page }) => {
    await setup(page, admin);
    await page.goto('/data-master');
    await page.getByRole('tab', { name: 'Kelas' }).click();
    await expect(page.getByRole('table', { name: /Daftar kelas/ })).toContainText('4A');
    await page.getByRole('button', { name: 'Tambah kelas' }).click();
    const form = page.getByRole('form', { name: 'Tambah kelas' });
    await form.getByLabel('Nama kelas').fill('1A');
    await form.getByLabel('Tingkat').selectOption('1');
    await form.getByLabel('Wali kelas').selectOption({ label: 'Ani Lestari (1985)' });
    await form.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Berhasil' })).toContainText('Kelas 1A ditambahkan');
    await expect(page.getByRole('table', { name: /Daftar kelas/ })).toContainText('1A');
  });

  test('admin mengimpor CSV dan melihat baris yang gagal', async ({ page }) => {
    const mock = await setup(page, admin);
    await page.goto('/data-master');
    await page.getByRole('tab', { name: 'Siswa' }).click();
    await expect(page.getByRole('table', { name: /Daftar siswa/ })).toContainText('Ahmad Fauzi');
    await page.getByRole('button', { name: 'Impor CSV' }).click();
    const panel = page.getByRole('region', { name: 'Impor siswa dari CSV' });
    await panel.getByLabel('Berkas CSV').setInputFiles({
      name: 'siswa.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('nis,nama,kelas\n2024002,Bunga Citra,4A\n2024003,Cici,7Z\n'),
    });
    await panel.getByRole('button', { name: 'Unggah dan impor' }).click();
    await expect(panel.getByText('Berhasil: 1 dari 2 baris diimpor')).toBeVisible();
    await expect(panel.getByRole('table', { name: /Baris yang gagal diimpor/ })).toContainText('Kelas "7Z" tidak ditemukan');
    await expect(page.getByRole('table', { name: /Daftar siswa/ })).toContainText('Bunga Citra');
    expect(mock.uploadedBody()).toContain('filename="siswa.csv"');
  });

  test('kepala sekolah hanya melihat kelas dan siswa', async ({ page }) => {
    await setup(page, kepsek);
    await page.goto('/data-master');
    await page.getByRole('tab', { name: 'Kelas' }).click();
    await expect(page.getByRole('table', { name: /Daftar kelas/ })).toContainText('4A');
    await expect(page.getByRole('button', { name: 'Tambah kelas' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Siswa' }).click();
    await expect(page.getByRole('table', { name: /Daftar siswa/ })).toContainText('Ahmad Fauzi');
    await expect(page.getByRole('button', { name: /Tambah siswa|Impor CSV/ })).toHaveCount(0);
  });

  test('HP 360 px: tombol siswa ≥ 48 px dan halaman tidak melebar', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await setup(page, admin);
    await page.goto('/data-master');
    await page.getByRole('tab', { name: 'Siswa' }).click();
    for (const name of ['Tambah siswa', 'Impor CSV', 'Ubah Ahmad Fauzi']) {
      const box = await page.getByRole('button', { name }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(48);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
