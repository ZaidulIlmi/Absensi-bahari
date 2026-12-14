// Tangkapan layar terang + gelap untuk docs/frontend (AGENTS.md bagian 5).
// Hanya jalan bila diminta: `npm run screenshots` (SCREENSHOTS=1).
import { expect, test } from './test';

const OUT = '../docs/frontend/img';

const sizes = [
  { name: 'komputer', width: 1280, height: 900 },
  { name: 'hp', width: 390, height: 844 },
] as const;

// F-09: kamera tiruan Chromium (pola uji berwarna) untuk layar Rekam Wajah.
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

test.describe('tangkapan layar dokumentasi', () => {
  test.skip(!process.env.SCREENSHOTS, 'jalankan dengan SCREENSHOTS=1');

  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      test(`F-01 kerangka ${scheme} ${size.name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/pratinjau');
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f01-kerangka-${label}-${size.name}.png`, fullPage: true });
      });

      // F-03: S01 Halaman Masuk, termasuk contoh pesan gagal.
      test(`F-03 S01 ${scheme} ${size.name}`, async ({ page }) => {
        await page.route('**/api/auth/login', (route) =>
          route.fulfill({
            status: 401,
            json: { detail: { code: 'invalid_credentials', message: 'Gagal: Username/NBM atau kata sandi salah' } },
          }),
        );
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/masuk');
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f03-s01-${label}-${size.name}.png`, fullPage: true });
        await page.getByLabel('Username atau NBM').fill('admin');
        await page.getByLabel('Kata sandi', { exact: true }).fill('salah');
        await page.getByRole('button', { name: 'Masuk' }).click();
        await expect(page.getByRole('alert')).toBeVisible();
        await page.screenshot({ path: `${OUT}/f03-s01-gagal-${label}-${size.name}.png`, fullPage: true });
      });

      // F-04: Log Audit sebagai Kepala Sekolah (data contoh).
      test(`F-04 log audit ${scheme} ${size.name}`, async ({ page }) => {
        const user = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
        const contoh = [
          ['login_failed', 'Masuk gagal', null, { username: 'pak.budi', reason: 'wrong_password', ip: '10.0.0.12' }],
          ['login_success', 'Masuk berhasil', { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru' }, { ip: '10.0.0.12' }],
          ['password_changed', 'Kata sandi diganti', { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin' }, { ip: '10.0.0.3' }],
          ['login_blocked', 'Masuk diblokir (terlalu banyak percobaan)', null, { username: 'tebak.tebak', ip: '36.80.1.7' }],
          ['login_success', 'Masuk berhasil', { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek' }, { ip: '10.0.0.8' }],
        ] as const;
        const items = contoh.map(([action, label, actor, detail], i) => ({
          id: 100 - i,
          created_at: new Date(Date.UTC(2026, 11, 9, 0, 45) - i * 7 * 60_000).toISOString().replace('.000', ''),
          action,
          action_label: label,
          actor,
          detail,
        }));
        await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
        await page.route('**/api/admin/audit-logs**', (route) =>
          route.fulfill({
            json: {
              items,
              total: items.length,
              limit: 25,
              offset: 0,
              timezone: 'Asia/Jakarta',
              actions: [
                { action: 'login_success', label: 'Masuk berhasil' },
                { action: 'login_failed', label: 'Masuk gagal' },
              ],
            },
          }),
        );
        await page.addInitScript((u) => {
          window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
        }, user);
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/log-audit');
        await expect(page.getByText('Budi Santoso')).toBeVisible();
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f04-log-audit-${label}-${size.name}.png`, fullPage: true });
      });

      // F-05: S06 Data Master bagian Guru sebagai Admin TU — daftar, formulir dengan NBM ganda, konfirmasi hapus.
      test(`F-05 S06 guru ${scheme} ${size.name}`, async ({ page }) => {
        const user = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
        const guru = (id: number, nama: string, username: string, nip: string, extra: object = {}) => ({
          id,
          user_id: 10 + id,
          username,
          full_name: nama,
          nip,
          is_active: true,
          face_enrolled: false,
          face_enrolled_at: null,
          homeroom_classes: [],
          created_at: '2026-12-01T01:00:00Z',
          ...extra,
        });
        const items = [
          guru(1, 'Ani Lestari, S.Pd.', 'bu.ani', '198501012010012001', {
            face_enrolled: true,
            homeroom_classes: [{ id: 7, name: '4A' }],
          }),
          guru(2, 'Budi Santoso, S.Pd.', 'pak.budi', '198701012010011001', { homeroom_classes: [{ id: 8, name: '5B' }] }),
          guru(3, 'Dewi Kartika', 'bu.dewi', '199203152019032002', { face_enrolled: true }),
          guru(4, 'Rahmat Hidayat', 'pak.rahmat', '198011202008011003', { is_active: false }),
        ];
        await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
        await page.route('**/api/admin/teachers**', (route) => {
          if (route.request().method() === 'POST') {
            return route.fulfill({
              status: 409,
              json: { detail: { code: 'duplicate', message: 'Gagal: NBM sudah terdaftar', field: 'nip' } },
            });
          }
          if (route.request().method() === 'DELETE') {
            return route.fulfill({
              status: 409,
              json: {
                detail: {
                  code: 'teacher_is_homeroom',
                  message: 'Gagal: Guru masih menjadi wali kelas 5B. Ganti wali kelas dulu, atau nonaktifkan guru',
                },
              },
            });
          }
          return route.fulfill({ json: { items, total: items.length } });
        });
        await page.addInitScript((u) => {
          window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
        }, user);
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/data-master');
        await expect(page.getByText('Dewi Kartika')).toBeVisible();
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f05-s06-guru-${label}-${size.name}.png`, fullPage: true });

        await page.getByRole('button', { name: 'Tambah guru atau karyawan' }).click();
        const form = page.getByRole('form', { name: 'Tambah guru atau karyawan' });
        await form.getByLabel('Nama lengkap').fill('Citra Dewi');
        await form.getByLabel('NBM').fill('198501012010012001');
        await form.getByLabel('Username').fill('bu.citra');
        await form.getByLabel('Kata sandi awal').fill('SandiAwal-2026');
        await form.getByRole('button', { name: 'Simpan' }).click();
        await expect(form.getByRole('alert')).toContainText('NBM sudah terdaftar');
        await page.screenshot({ path: `${OUT}/f05-s06-form-${label}-${size.name}.png`, fullPage: true });

        await form.getByRole('button', { name: 'Batal' }).click();
        await page.getByRole('button', { name: 'Hapus Budi Santoso, S.Pd.' }).click();
        await page.getByRole('button', { name: 'Ya, hapus' }).click();
        await expect(page.getByRole('button', { name: 'Nonaktifkan saja' })).toBeVisible();
        await page.screenshot({ path: `${OUT}/f05-s06-hapus-${label}-${size.name}.png`, fullPage: true });
      });

      // F-06: S06 bagian Kelas dan Siswa (data contoh 6 kelas), termasuk hasil impor CSV.
      test(`F-06 S06 kelas siswa ${scheme} ${size.name}`, async ({ page }) => {
        const user = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
        const wali = ['Ani Lestari, S.Pd.', 'Budi Santoso, S.Pd.', 'Dewi Kartika', 'Rahmat Hidayat', 'Siti Aminah', 'Yusuf Maulana'];
        const classes = wali.map((nama, i) => ({
          id: i + 1,
          name: `${i + 1}A`,
          grade: String(i + 1),
          homeroom_teacher: { id: i + 1, full_name: nama, nip: `19850101201001200${i}`, is_active: i !== 3 },
          active_student_count: 28 + (i % 3),
          student_count: 30,
          created_at: '2026-12-01T01:00:00Z',
        }));
        const names = ['Ahmad Fauzi', 'Bunga Citra Lestari', 'Cahya Pratama', 'Dina Rahmawati', 'Eko Saputra', 'Fitri Handayani', 'Gilang Ramadhan', 'Hana Putri'];
        const students = names.map((nama, i) => ({
          id: i + 1,
          nis: `2024${String(i + 1).padStart(3, '0')}`,
          full_name: nama,
          classroom: i === 7 ? null : { id: (i % 6) + 1, name: `${(i % 6) + 1}A` },
          is_active: i !== 5,
          created_at: '2026-12-01T01:00:00Z',
        }));
        await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
        await page.route('**/api/admin/classes', (route) => route.fulfill({ json: { items: classes, total: classes.length } }));
        await page.route('**/api/admin/students?**', (route) =>
          route.fulfill({ json: { items: students, total: 172, limit: 25, offset: 0 } }),
        );
        await page.route('**/api/admin/students/import', (route) =>
          route.fulfill({
            json: {
              total_rows: 180,
              imported: 177,
              failed: [
                { line: 14, nis: '', full_name: 'Intan Permata', kelas: '2A', reason: 'NIS wajib diisi' },
                { line: 57, nis: '2024056', full_name: 'Joko Susilo', kelas: '7A', reason: 'Kelas "7A" tidak ditemukan' },
                { line: 102, nis: '2024031', full_name: 'Kurnia Sari', kelas: '4A', reason: 'NIS ganda di berkas (sama dengan baris 32)' },
              ],
            },
          }),
        );
        await page.addInitScript((u) => {
          window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
        }, user);
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.goto('/data-master');
        await page.getByRole('tab', { name: 'Kelas' }).click();
        await expect(page.getByText('Rahmat Hidayat')).toBeVisible();
        await page.screenshot({ path: `${OUT}/f06-s06-kelas-${label}-${size.name}.png`, fullPage: true });

        await page.getByRole('tab', { name: 'Siswa' }).click();
        await expect(page.getByText('Hana Putri')).toBeVisible();
        await page.screenshot({ path: `${OUT}/f06-s06-siswa-${label}-${size.name}.png`, fullPage: true });

        await page.getByRole('button', { name: 'Impor CSV' }).click();
        const panel = page.getByRole('region', { name: 'Impor siswa dari CSV' });
        await panel.getByLabel('Berkas CSV').setInputFiles({
          name: 'siswa-2026.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('nis,nama,kelas\n'),
        });
        await panel.getByRole('button', { name: 'Unggah dan impor' }).click();
        await expect(panel.getByText('Berhasil: 177 dari 180 baris diimpor')).toBeVisible();
        await page.screenshot({ path: `${OUT}/f06-s06-impor-${label}-${size.name}.png`, fullPage: true });
      });

      // F-07: Pengaturan sekolah — formulir admin (lokasi dari GPS), isian ditolak, kepsek baca saja.
      test(`F-07 pengaturan ${scheme} ${size.name}`, async ({ page }) => {
        const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
        const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
        const settings = {
          school_name: 'SD Bahari Muhammadiyah 9',
          latitude: -7.218542,
          longitude: 112.783415,
          radius_m: 100,
          max_accuracy_m: 50,
          teacher_checkin_start: '06:00',
          teacher_checkin_end: '09:00',
          teacher_late_after: '07:00',
          student_late_after: '07:00',
          face_threshold: 0.6,
          liveness_threshold: 0.5,
          unscanned_default_status: 'alpa',
          max_sync_age_hours: 24,
          timezone: 'Asia/Jakarta',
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
        let user: object = admin;
        await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
        await page.route('**/api/admin/settings', (route) => route.fulfill({ json: settings }));
        await page.context().grantPermissions(['geolocation']);
        await page.context().setGeolocation({ latitude: -7.2405123, longitude: 112.7372456, accuracy: 12 });
        await page.addInitScript(() => {
          const raw = window.sessionStorage.getItem('shot-user');
          if (raw) window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: JSON.parse(raw) }));
        });
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        const label = scheme === 'light' ? 'terang' : 'gelap';

        await page.goto('/masuk');
        await page.evaluate((u) => window.sessionStorage.setItem('shot-user', JSON.stringify(u)), admin);
        await page.goto('/pengaturan');
        const form = page.getByRole('form', { name: 'Pengaturan sekolah' });
        await form.getByRole('button', { name: 'Pakai lokasi saya sekarang' }).click();
        await expect(form.getByText(/Lokasi terbaca/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f07-pengaturan-${label}-${size.name}.png`, fullPage: true });

        await form.getByRole('button', { name: 'Kembalikan' }).click();
        await form.getByLabel('Radius absen (meter)').fill('150');
        await form.getByLabel('Ambang kemiripan wajah').fill('0,5');
        await form.getByRole('button', { name: 'Simpan pengaturan' }).click();
        await expect(form.getByText('Radius harus antara 10 dan 100 meter')).toBeVisible();
        await page.screenshot({ path: `${OUT}/f07-pengaturan-salah-${label}-${size.name}.png`, fullPage: true });

        user = kepsek;
        await page.evaluate((u) => window.sessionStorage.setItem('shot-user', JSON.stringify(u)), kepsek);
        await page.goto('/pengaturan');
        await expect(page.getByText('06:00–09:00 WIB')).toBeVisible();
        await page.screenshot({ path: `${OUT}/f07-pengaturan-kepsek-${label}-${size.name}.png`, fullPage: true });
      });

      // F-09: Rekam Wajah guru dengan kamera tiruan Chromium, dan hasil ditolak (foto cetak).
      test(`F-09 rekam wajah ${scheme} ${size.name}`, async ({ browser }) => {
        const context = await browser.newContext({
          permissions: ['camera'],
          colorScheme: scheme,
          viewport: { width: size.width, height: size.height },
          locale: 'id-ID',
          timezoneId: 'Asia/Jakarta',
        });
        const page = await context.newPage();
        const user = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '198701012010011001' };
        await page.route('**/api/auth/me', (route) =>
          route.fulfill({ json: { ...user, face_enrolled: false, face_enrolled_at: null } }),
        );
        await page.route('**/api/teacher/face/enroll', (route) =>
          route.fulfill({
            status: 422,
            json: {
              detail: {
                code: 'liveness_failed',
                message: 'Gagal: Foto 2: Wajah terindikasi foto atau layar. Gunakan wajah asli langsung di depan kamera.',
                field: 'photos',
              },
            },
          }),
        );
        await page.addInitScript((u) => {
          window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
        }, user);
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.goto('/guru/wajah');
        await expect(page.getByText(/Wajah Anda belum direkam/)).toBeVisible();
        await page.screenshot({ path: `${OUT}/f09-wajah-awal-${label}-${size.name}.png`, fullPage: true });
        await page.getByRole('button', { name: 'Nyalakan kamera' }).click();
        await expect(page.getByRole('button', { name: 'Ambil 3 foto' })).toBeVisible();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${OUT}/f09-wajah-kamera-${label}-${size.name}.png`, fullPage: true });
        await page.getByRole('button', { name: 'Ambil 3 foto' }).click();
        await expect(page.getByRole('alert')).toContainText('Wajah terindikasi foto atau layar');
        await page.screenshot({ path: `${OUT}/f09-wajah-ditolak-${label}-${size.name}.png`, fullPage: true });
        await context.close();
      });

      // F-10: S02 Beranda Guru, S03 Absensi Guru (lokasi valid + kamera, dan di luar radius), Riwayat.
      test(`F-10 absen guru ${scheme} ${size.name}`, async ({ browser }) => {
        const school = { name: 'SD Bahari Muhammadiyah 9', latitude: -7.218542, longitude: 112.783415, radius_m: 100, max_accuracy_m: 100 };
        const today = {
          date: '2026-12-11',
          timezone: 'Asia/Jakarta',
          checkin_start: '06:00',
          checkin_end: '09:00',
          late_after: '07:00',
          face_enrolled: true,
          checked_in: false,
          attendance: null,
          school,
        };
        const user = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso, S.Pd.', role: 'guru', nip: '198701012010011001' };
        const label = scheme === 'light' ? 'terang' : 'gelap';
        const open = async (point: { latitude: number; longitude: number }) => {
          const context = await browser.newContext({
            permissions: ['camera', 'geolocation'],
            geolocation: { ...point, accuracy: 12 },
            colorScheme: scheme,
            viewport: { width: size.width, height: size.height },
            locale: 'id-ID',
            timezoneId: 'Asia/Jakarta',
          });
          const page = await context.newPage();
          await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
          await page.route('**/api/teacher/me', (route) =>
            route.fulfill({
              json: {
                teacher: { id: 3, full_name: user.full_name, nip: user.nip, face_enrolled: true, face_enrolled_at: '2026-12-01T00:00:00Z' },
                homeroom_classes: [{ id: 7, name: '4A' }],
                today,
              },
            }),
          );
          await page.route('**/api/teacher/attendance/today', (route) =>
            route.fulfill({ json: { ...today, nonce: 'n', nonce_expires_at: '2026-12-11T00:00:00Z' } }),
          );
          await page.route('**/api/teacher/attendance/history', (route) =>
            route.fulfill({
              json: {
                date_from: '2026-11-12',
                date_to: '2026-12-11',
                items: [
                  { date: '2026-12-11', check_in_at: '2026-12-10T23:45:00Z', status: 'hadir', distance_m: 30, source: 'online' },
                  { date: '2026-12-10', check_in_at: '2026-12-10T00:12:00Z', status: 'terlambat', distance_m: 18, source: 'online' },
                  { date: '2026-12-09', check_in_at: '2026-12-08T23:38:00Z', status: 'hadir', distance_m: 42, source: 'offline' },
                ],
              },
            }),
          );
          await page.addInitScript((u) => {
            window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
          }, user);
          return { page, context };
        };

        const near = await open({ latitude: school.latitude + 30 / 111_320, longitude: school.longitude });
        await near.page.goto('/guru');
        await expect(near.page.getByRole('main').getByRole('link', { name: 'Absen Masuk' })).toBeVisible();
        await near.page.screenshot({ path: `${OUT}/f10-s02-beranda-${label}-${size.name}.png`, fullPage: true });
        await near.page.getByRole('main').getByRole('link', { name: 'Absen Masuk' }).click();
        await expect(near.page.getByRole('button', { name: 'Ambil Foto' })).toBeVisible();
        await near.page.waitForTimeout(500);
        await near.page.screenshot({ path: `${OUT}/f10-s03-kamera-${label}-${size.name}.png`, fullPage: true });
        await near.page.goto('/guru/riwayat');
        await expect(near.page.getByText('Terlambat')).toBeVisible();
        await near.page.screenshot({ path: `${OUT}/f10-riwayat-${label}-${size.name}.png`, fullPage: true });
        await near.context.close();

        const far = await open({ latitude: school.latitude + 250 / 111_320, longitude: school.longitude });
        await far.page.goto('/guru/absen');
        await expect(far.page.getByRole('alert')).toBeVisible();
        await far.page.screenshot({ path: `${OUT}/f10-s03-luar-radius-${label}-${size.name}.png`, fullPage: true });
        await far.context.close();
      });

      // F-03: Akun Saya (ganti kata sandi) sebagai guru.
      test(`F-03 akun ${scheme} ${size.name}`, async ({ page }) => {
        const user = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '198701012010011001' };
        await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
        await page.addInitScript((u) => {
          window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600000, user: u }));
        }, user);
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto('/akun');
        await expect(page.getByRole('heading', { name: 'Akun Saya' })).toBeVisible();
        const label = scheme === 'light' ? 'terang' : 'gelap';
        await page.screenshot({ path: `${OUT}/f03-akun-${label}-${size.name}.png`, fullPage: true });
      });
    }
  }
});
