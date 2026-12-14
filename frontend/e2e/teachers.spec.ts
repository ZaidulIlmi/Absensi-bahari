// F-05: S06 Data Master bagian Guru di browser (SB9-F-06, SB9-F-09). API ditiru dengan page.route.
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };

interface Teacher {
  id: number;
  user_id: number;
  username: string;
  full_name: string;
  nip: string;
  is_active: boolean;
  face_enrolled: boolean;
  face_enrolled_at: string | null;
  homeroom_classes: { id: number; name: string }[];
  created_at: string;
}

function seed(): Teacher[] {
  return [
    {
      id: 1,
      user_id: 11,
      username: 'bu.ani',
      full_name: 'Ani Lestari',
      nip: '198501012010012001',
      is_active: true,
      face_enrolled: true,
      face_enrolled_at: '2026-12-01T01:00:00Z',
      homeroom_classes: [{ id: 7, name: '4A' }],
      created_at: '2026-12-01T01:00:00Z',
    },
  ];
}

/** Backend tiruan kecil: daftar, tambah (cek NBM/username unik), ubah. */
async function setup(page: Page, user: object) {
  const teachers = seed();
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
  await page.route('**/api/admin/teachers**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const items = teachers.filter((t) => !q || `${t.full_name} ${t.username} ${t.nip}`.toLowerCase().includes(q));
      return route.fulfill({ json: { items, total: items.length } });
    }
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as { full_name: string; nip: string; username: string };
      if (teachers.some((t) => t.nip === body.nip)) {
        return route.fulfill({
          status: 409,
          json: { detail: { code: 'duplicate', message: 'Gagal: NBM sudah terdaftar', field: 'nip' } },
        });
      }
      const created: Teacher = {
        id: teachers.length + 1,
        user_id: 20 + teachers.length,
        username: body.username,
        full_name: body.full_name,
        nip: body.nip,
        is_active: true,
        face_enrolled: false,
        face_enrolled_at: null,
        homeroom_classes: [],
        created_at: '2026-12-09T01:00:00Z',
      };
      teachers.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    if (request.method() === 'PATCH') {
      const id = Number(url.pathname.split('/').at(-1));
      const target = teachers.find((t) => t.id === id)!;
      Object.assign(target, request.postDataJSON());
      return route.fulfill({ json: target });
    }
    return route.fulfill({ status: 405, json: {} });
  });
}

test.describe('S06 Data Master — Guru', () => {
  test('admin menambah guru; NBM ganda ditolak dan formulir tetap terisi', async ({ page }) => {
    await setup(page, admin);
    await page.goto('/data-master');
    await expect(page.getByRole('table', { name: /Daftar guru/ })).toContainText('Ani Lestari');

    await page.getByRole('button', { name: 'Tambah guru atau karyawan' }).click();
    const form = page.getByRole('form', { name: 'Tambah guru atau karyawan' });
    await form.getByLabel('Nama lengkap').fill('Citra Dewi');
    await form.getByLabel('NBM').fill('198501012010012001');
    await form.getByLabel('Username').fill('bu.citra');
    await form.getByLabel('Kata sandi awal').fill('SandiAwal-2026');
    await form.getByRole('button', { name: 'Simpan' }).click();
    await expect(form.getByRole('alert')).toContainText('Gagal: NBM sudah terdaftar');
    await expect(form.getByLabel('Nama lengkap')).toHaveValue('Citra Dewi');

    await form.getByLabel('NBM').fill('199001012015012001');
    await form.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Berhasil' })).toContainText(
      'Berhasil: Guru Citra Dewi ditambahkan',
    );
    await expect(page.getByRole('table', { name: /Daftar guru/ })).toContainText('Citra Dewi');
  });

  test('admin menonaktifkan guru lewat formulir ubah', async ({ page }) => {
    await setup(page, admin);
    await page.goto('/data-master');
    await page.getByRole('button', { name: 'Ubah Ani Lestari' }).click();
    const form = page.getByRole('form', { name: 'Ubah data guru' });
    await form.getByLabel('Akun aktif').uncheck();
    await form.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByRole('table', { name: /Daftar guru/ }).locator('tbody tr').first()).toContainText(
      'Nonaktif',
    );
  });

  test('kepala sekolah hanya melihat', async ({ page }) => {
    await setup(page, kepsek);
    await page.goto('/data-master');
    await expect(page.getByRole('table', { name: /Daftar guru/ })).toContainText('Ani Lestari');
    await expect(page.getByRole('button', { name: 'Tambah guru atau karyawan' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Ubah / })).toHaveCount(0);
  });

  test('guru tidak bisa membuka Data Master', async ({ page }) => {
    await setup(page, guru);
    await page.goto('/data-master');
    await expect(page.getByRole('heading', { level: 1, name: 'Akses ditolak' })).toBeVisible();
  });

  test('tombol dan huruf memenuhi SDBM-UI-01 di layar ponsel', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await setup(page, admin);
    await page.goto('/data-master');
    const add = page.getByRole('button', { name: 'Tambah guru atau karyawan' });
    const box = await add.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    const edit = await page.getByRole('button', { name: 'Ubah Ani Lestari' }).boundingBox();
    expect(edit!.height).toBeGreaterThanOrEqual(48);
    expect(edit!.width).toBeGreaterThanOrEqual(48);
  });
});
