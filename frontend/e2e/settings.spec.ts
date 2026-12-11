// F-07: halaman Pengaturan sekolah di browser (SB9-F-01, SB9-F-02, SB9-F-07). API ditiru.
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };

const SETTINGS = {
  school_name: 'SD Bahari Muhammadiyah 9',
  latitude: -7.218542,
  longitude: 112.783415,
  radius_m: 100,
  max_accuracy_m: 100,
  teacher_checkin_start: '06:00',
  teacher_checkin_end: '09:00',
  teacher_late_after: '07:00',
  student_late_after: '07:00',
  face_threshold: 0.6,
  liveness_threshold: 0.5,
  unscanned_default_status: 'alpa',
  max_sync_age_hours: 24,
  timezone: 'Asia/Jakarta',
  session_auto_close_enabled: true,
  session_auto_close_time: '17:00',
  updated_at: '2026-12-09T01:00:00Z',
  limits: {
    radius_m: { min: 10, max: 100 },
    max_accuracy_m: { min: 5, max: 100 },
    face_threshold: { min: 0.6, max: 0.99 },
    liveness_threshold: { min: 0.5, max: 0.99 },
    max_sync_age_hours: { min: 1, max: 72 },
  },
  timezones: [
    { value: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta)' },
    { value: 'Asia/Makassar', label: 'WITA (Asia/Makassar)' },
    { value: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura)' },
  ],
};

/** Backend tiruan: API-20 membaca, API-21 menyimpan (menggema isian). */
async function setup(page: Page, user: object) {
  let current = { ...SETTINGS };
  const sent: unknown[] = [];
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
  await page.route('**/api/admin/settings', (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      sent.push(body);
      current = { ...current, ...body, updated_at: '2026-12-10T02:00:00Z' };
    }
    return route.fulfill({ json: current });
  });
  return { sent };
}

test.describe('Pengaturan sekolah', () => {
  test('admin mengubah radius dan ambang wajah, nilai di luar batas C200 ditolak', async ({ page }) => {
    const mock = await setup(page, admin);
    await page.goto('/pengaturan');
    const form = page.getByRole('form', { name: 'Pengaturan sekolah' });
    await form.getByLabel('Radius absen (meter)').fill('150');
    await form.getByLabel('Ambang kemiripan wajah').fill('0,5');
    await form.getByRole('button', { name: 'Simpan pengaturan' }).click();
    await expect(form.getByText('Radius harus antara 10 dan 100 meter')).toBeVisible();
    await expect(form.getByText('Ambang kemiripan wajah harus antara 0,60 dan 0,99')).toBeVisible();
    expect(mock.sent).toHaveLength(0);

    await form.getByLabel('Radius absen (meter)').fill('80');
    await form.getByLabel('Ambang kemiripan wajah').fill('0,65');
    await form.getByRole('button', { name: 'Simpan pengaturan' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Berhasil' })).toContainText('Pengaturan sekolah disimpan');
    expect(mock.sent[0]).toMatchObject({ radius_m: 80, face_threshold: 0.65 });
  });

  test.describe('lokasi perangkat', () => {
    test.use({ geolocation: { latitude: -7.2405123, longitude: 112.7372456, accuracy: 10 }, permissions: ['geolocation'] });

    test('"Pakai lokasi saya sekarang" mengisi koordinat', async ({ page }) => {
      await setup(page, admin);
      await page.goto('/pengaturan');
      const form = page.getByRole('form', { name: 'Pengaturan sekolah' });
      await form.getByRole('button', { name: 'Pakai lokasi saya sekarang' }).click();
      await expect(form.getByLabel('Lintang (latitude)')).toHaveValue('-7.240512');
      await expect(form.getByLabel('Bujur (longitude)')).toHaveValue('112.737246');
      await expect(form.getByRole('link', { name: /Lihat di peta/ })).toHaveAttribute('href', /mlat=-7\.240512&mlon=112\.737246/);
    });
  });

  test('kepala sekolah hanya melihat', async ({ page }) => {
    await setup(page, kepsek);
    await page.goto('/pengaturan');
    await expect(page.getByText('06:00–09:00 WIB')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Simpan pengaturan' })).toHaveCount(0);
  });

  test('HP 360 px: tombol ≥ 48 px dan halaman tidak melebar', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await setup(page, admin);
    await page.goto('/pengaturan');
    const form = page.getByRole('form', { name: 'Pengaturan sekolah' });
    for (const name of ['Pakai lokasi saya sekarang', 'Simpan pengaturan', 'Kembalikan']) {
      const box = await form.getByRole('button', { name }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
