// F-10: absen masuk guru di browser (SB9-F-01, SB9-NF-01, SDBM-UI-02, SDBM-UI-03).
// GPS dan kamera tiruan Chromium; API ditiru. Menghitung langkah dari Beranda (≤ 3).
import type { Page } from '@playwright/test';
import { expect, test } from './test';

const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };
const SCHOOL = { name: 'SD Bahari Muhammadiyah 9', latitude: -7.218542, longitude: 112.783415, radius_m: 100, max_accuracy_m: 100 };
const NEAR = { latitude: SCHOOL.latitude + 30 / 111_320, longitude: SCHOOL.longitude, accuracy: 12 };
const FAR = { latitude: SCHOOL.latitude + 250 / 111_320, longitude: SCHOOL.longitude, accuracy: 12 };

const today = {
  date: '2026-12-11',
  timezone: 'Asia/Jakarta',
  checkin_start: '06:00',
  checkin_end: '09:00',
  late_after: '07:00',
  face_enrolled: true,
  checked_in: false,
  attendance: null,
  school: SCHOOL,
};

test.use({
  permissions: ['geolocation', 'camera'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

async function setup(page: Page) {
  const posted: Record<string, unknown>[] = [];
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, guru);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: guru }));
  await page.route('**/api/teacher/me', (route) =>
    route.fulfill({
      json: {
        teacher: { id: 3, full_name: 'Budi Santoso', nip: '1987', face_enrolled: true, face_enrolled_at: '2026-12-01T00:00:00Z' },
        homeroom_classes: [{ id: 7, name: '4A' }],
        today,
      },
    }),
  );
  await page.route('**/api/teacher/attendance/today', (route) =>
    route.fulfill({ json: { ...today, nonce: 'nonce-e2e', nonce_expires_at: '2026-12-11T00:00:00Z' } }),
  );
  await page.route('**/api/teacher/attendance/check-in', (route) => {
    posted.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      json: {
        id: 1,
        date: '2026-12-11',
        check_in_at: '2026-12-10T23:45:00Z',
        status: 'hadir',
        distance_m: 30,
        message: 'Berhasil: Absen masuk tercatat pukul 06.45 WIB (Hadir)',
      },
    });
  });
  return { posted };
}

test.describe('Absen masuk guru', () => {
  test('dari Beranda sampai tercatat: 2 klik (≤ 3), lokasi valid ≤ 2 detik', async ({ page, context }) => {
    await context.setGeolocation(NEAR);
    const mock = await setup(page);
    await page.goto('/guru');
    let clicks = 0;

    await page.getByRole('main').getByRole('link', { name: 'Absen Masuk' }).click();
    clicks++;
    const start = Date.now();
    await expect(page.getByText(/Lokasi valid: 30 m dari sekolah/)).toBeVisible();
    expect(Date.now() - start).toBeLessThanOrEqual(2000); // SB9-NF-01

    await page.getByRole('button', { name: 'Ambil Foto' }).click();
    clicks++;
    await expect(page.getByRole('status').filter({ hasText: 'Berhasil' })).toContainText(
      'Absen masuk tercatat pukul 06.45 WIB (Hadir)',
    );
    expect(clicks).toBeLessThanOrEqual(3); // SDBM-UI-02
    expect(mock.posted).toHaveLength(1);
    expect(mock.posted[0].nonce).toBe('nonce-e2e');
    expect(String(mock.posted[0].photo)).toMatch(/^data:image\/jpeg;base64,/);
    expect(mock.posted[0].latitude).toBeCloseTo(NEAR.latitude, 5);
  });

  test('di luar radius: pesan merah, kamera tidak dibuka', async ({ page, context }) => {
    await context.setGeolocation(FAR);
    await setup(page);
    await page.goto('/guru/absen');
    await expect(page.getByRole('alert')).toContainText('di luar area SD Bahari Muhammadiyah 9 (Radius > 100m)');
    await expect(page.getByRole('region', { name: 'Kotak kamera' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ambil Lokasi Lagi' })).toBeVisible();
  });

  test('HP 390×844: tombol ≥ 48 px dan halaman tidak melebar (S02, S03)', async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await context.setGeolocation(NEAR);
    await setup(page);
    await page.goto('/guru');
    const absen = await page.getByRole('main').getByRole('link', { name: 'Absen Masuk' }).boundingBox();
    expect(absen?.height ?? 0).toBeGreaterThanOrEqual(48);
    await page.getByRole('main').getByRole('link', { name: 'Absen Masuk' }).click();
    const foto = page.getByRole('button', { name: 'Ambil Foto' });
    await expect(foto).toBeVisible();
    expect((await foto.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
    const box = await page.getByRole('region', { name: 'Kotak kamera' }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(0.6 * 844);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
