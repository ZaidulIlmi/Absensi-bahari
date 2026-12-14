// F-19: daftar semua layar aplikasi dengan backend tiruan, untuk uji aksesibilitas, ukuran sentuh,
// dan tata letak di setiap browser (SB9-NF-14, SB9-NF-15, SDBM-UI-01..05). Data contoh sintetis.
import type { Page } from '@playwright/test';
import { mockDashboardApi } from './dashboardHelpers';
import { mockEarlyApi } from './earlyHelpers';
import { mockQrCardsApi } from './qrCardsHelpers';
import { mockReportsApi, guru as reportGuru } from './reportsHelpers';
import { mockScanApi } from './scanHelpers';
import { expect } from './test';

export const admin = { id: 1, username: 'admin', full_name: 'Admin TU', role: 'admin', nip: null };
export const kepsek = { id: 3, username: 'kepsek', full_name: 'Ibu Kepala', role: 'kepsek', nip: null };
export const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };

const SCHOOL = { name: 'SD Bahari Muhammadiyah 9', latitude: -7.218542, longitude: 112.783415, radius_m: 100, max_accuracy_m: 100 };
export const NEAR = { latitude: SCHOOL.latitude + 30 / 111_320, longitude: SCHOOL.longitude, accuracy: 12 };

export async function signIn(page: Page, user: object) {
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, user);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
}

const NAMES = [
  'Ani Lestari, S.Pd.', 'Budi Santoso, S.Pd.', 'Citra Dewi', 'Dewi Kartika', 'Eko Prasetyo', 'Fitri Handayani',
  'Gilang Ramadhan', 'Hana Putri', 'Indra Wijaya', 'Joko Susilo', 'Kurnia Sari', 'Lina Marlina', 'Mira Lestari',
  'Nanda Pratama', 'Oki Setiawan', 'Putri Ayu', 'Rahmat Hidayat', 'Siti Aminah', 'Taufik Hidayat', 'Umi Kalsum',
  'Vina Anggraini', 'Wahyu Nugroho', 'Yusuf Maulana', 'Zahra Aulia', 'Agus Salim', 'Bayu Saputra', 'Cici Paramida',
  'Dodi Irawan', 'Elsa Fitriani', 'Fajar Nugroho',
];

/** API-05..09 (guru), API-10..13 (kelas), API-15 (siswa): 30 guru agar tabel harus berhalaman. */
async function mockMasterApi(page: Page) {
  const teachers = NAMES.map((full_name, i) => ({
    id: i + 1,
    user_id: 10 + i,
    username: `guru.${i + 1}`,
    full_name,
    nip: `19850101201001${String(1000 + i)}`,
    is_active: i !== 16,
    face_enrolled: i % 3 === 0,
    face_enrolled_at: i % 3 === 0 ? '2026-12-01T01:00:00Z' : null,
    homeroom_classes: i < 6 ? [{ id: i + 1, name: `${i + 1}A` }] : [],
    created_at: '2026-12-01T01:00:00Z',
  }));
  const classes = NAMES.slice(0, 6).map((nama, i) => ({
    id: i + 1,
    name: `${i + 1}A`,
    grade: String(i + 1),
    homeroom_teacher: { id: i + 1, full_name: nama, nip: teachers[i].nip, is_active: true },
    active_student_count: 28,
    student_count: 30,
    created_at: '2026-12-01T01:00:00Z',
  }));
  const students = Array.from({ length: 172 }, (_, i) => ({
    id: i + 1,
    nis: `2024${String(i + 1).padStart(3, '0')}`,
    full_name: `Siswa Contoh ${i + 1}`,
    classroom: { id: (i % 6) + 1, name: `${(i % 6) + 1}A` },
    is_active: true,
    created_at: '2026-12-01T01:00:00Z',
  }));
  await page.route('**/api/admin/teachers**', (route) => route.fulfill({ json: { items: teachers, total: teachers.length } }));
  await page.route('**/api/admin/classes', (route) => route.fulfill({ json: { items: classes, total: classes.length } }));
  await page.route('**/api/admin/students?**', (route) => {
    const q = new URL(route.request().url()).searchParams;
    const limit = Number(q.get('limit') ?? 25);
    const offset = Number(q.get('offset') ?? 0);
    return route.fulfill({ json: { items: students.slice(offset, offset + limit), total: students.length, limit, offset } });
  });
}

/** API-22 log audit: 60 baris, server membagi per halaman sesuai `limit`. */
async function mockAuditApi(page: Page) {
  const items = Array.from({ length: 60 }, (_, i) => ({
    id: 60 - i,
    created_at: new Date(Date.UTC(2026, 11, 9, 2, 0, 0) - i * 60_000).toISOString().replace('.000', ''),
    action: i % 3 === 0 ? 'login_failed' : 'login_success',
    action_label: i % 3 === 0 ? 'Masuk gagal' : 'Masuk berhasil',
    actor: i % 3 === 0 ? null : { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru' },
    detail: i % 3 === 0 ? { username: 'orang.asing', reason: 'unknown_user', ip: '10.0.0.9' } : { ip: '10.0.0.5' },
  }));
  await page.route('**/api/admin/audit-logs**', (route) => {
    const q = new URL(route.request().url()).searchParams;
    const limit = Number(q.get('limit') ?? 25);
    const offset = Number(q.get('offset') ?? 0);
    return route.fulfill({
      json: {
        items: items.slice(offset, offset + limit),
        total: items.length,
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

const SETTINGS = {
  school_name: 'SD Bahari Muhammadiyah 9',
  latitude: SCHOOL.latitude,
  longitude: SCHOOL.longitude,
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

const TODAY = {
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

/** S02/S03/Riwayat/Rekam Wajah: API-25..29 guru. */
async function mockTeacherApi(page: Page, options: { faceEnrolled?: boolean } = {}) {
  const enrolled = options.faceEnrolled ?? true;
  await page.route('**/api/teacher/me', (route) =>
    route.fulfill({
      json: {
        teacher: { id: 3, full_name: guru.full_name, nip: guru.nip, face_enrolled: enrolled, face_enrolled_at: enrolled ? '2026-12-01T00:00:00Z' : null },
        homeroom_classes: [{ id: 7, name: '4A' }],
        today: { ...TODAY, face_enrolled: enrolled },
      },
    }),
  );
  await page.route('**/api/teacher/offline-pack', (route) =>
    route.fulfill({ status: 409, json: { detail: { code: 'face_not_enrolled', message: 'Gagal: Wajah belum direkam' } } }),
  );
  await page.route('**/api/teacher/attendance/today', (route) =>
    route.fulfill({ json: { ...TODAY, nonce: 'n', nonce_expires_at: '2026-12-11T00:00:00Z' } }),
  );
  await page.route('**/api/teacher/attendance/history**', (route) =>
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
}

export interface Screen {
  /** Nama di laporan uji (kode layar C300 bila ada). */
  name: string;
  path: string;
  /** Pasang sesi dan backend tiruan. */
  setup: (page: Page) => Promise<void>;
  /** Tunggu sampai isi layar tampil. */
  ready: (page: Page) => Promise<void>;
  /** Butuh izin lokasi (S03). */
  geolocation?: boolean;
}

export const SCREENS: Screen[] = [
  {
    name: 'S01 Halaman Masuk',
    path: '/masuk',
    setup: async () => undefined,
    ready: (page) => expect(page.getByRole('button', { name: 'Masuk' })).toBeVisible(),
  },
  {
    name: 'S01 Halaman Masuk (pesan gagal)',
    path: '/masuk',
    setup: async (page) => {
      await page.route('**/api/auth/login', (route) =>
        route.fulfill({ status: 401, json: { detail: { code: 'invalid_credentials', message: 'Gagal: Username/NBM atau kata sandi salah' } } }),
      );
    },
    ready: async (page) => {
      await page.getByLabel('Username atau NBM').fill('admin');
      await page.getByLabel('Kata sandi', { exact: true }).fill('salah');
      await page.getByRole('button', { name: 'Masuk' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
    },
  },
  {
    name: 'S05 Dashboard',
    path: '/dashboard',
    setup: async (page) => void (await mockDashboardApi(page, kepsek)),
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
  {
    name: 'S06 Data Master — Guru',
    path: '/data-master',
    setup: async (page) => {
      await signIn(page, admin);
      await mockMasterApi(page);
    },
    ready: (page) => expect(page.getByText('Ani Lestari, S.Pd.').first()).toBeVisible(),
  },
  {
    name: 'S06 Data Master — formulir guru',
    path: '/data-master',
    setup: async (page) => {
      await signIn(page, admin);
      await mockMasterApi(page);
    },
    ready: async (page) => {
      await page.getByRole('button', { name: 'Tambah guru atau karyawan' }).click();
      await expect(page.getByRole('form', { name: 'Tambah guru atau karyawan' })).toBeVisible();
    },
  },
  {
    name: 'S06 Data Master — Kelas',
    path: '/data-master',
    setup: async (page) => {
      await signIn(page, admin);
      await mockMasterApi(page);
    },
    ready: async (page) => {
      await page.getByRole('tab', { name: 'Kelas' }).click();
      await expect(page.getByText('6A')).toBeVisible();
    },
  },
  {
    name: 'S06 Data Master — Siswa',
    path: '/data-master',
    setup: async (page) => {
      await signIn(page, admin);
      await mockMasterApi(page);
    },
    ready: async (page) => {
      await page.getByRole('tab', { name: 'Siswa' }).click();
      await expect(page.getByText('Siswa Contoh 1', { exact: true })).toBeVisible();
    },
  },
  {
    name: 'S07 Kartu QR',
    path: '/kartu-qr',
    setup: async (page) => void (await mockQrCardsApi(page)),
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
  {
    name: 'S08 Laporan',
    path: '/laporan',
    setup: async (page) => {
      await mockReportsApi(page);
      await mockEarlyApi(page);
    },
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
  {
    name: 'Log Audit',
    path: '/log-audit',
    setup: async (page) => {
      await signIn(page, kepsek);
      await mockAuditApi(page);
    },
    ready: (page) => expect(page.getByText('Budi Santoso').first()).toBeVisible(),
  },
  {
    name: 'Pengaturan',
    path: '/pengaturan',
    setup: async (page) => {
      await signIn(page, admin);
      await page.route('**/api/admin/settings', (route) => route.fulfill({ json: SETTINGS }));
    },
    ready: (page) => expect(page.getByRole('form', { name: 'Pengaturan sekolah' })).toBeVisible(),
  },
  {
    name: 'Akun Saya',
    path: '/akun',
    setup: (page) => signIn(page, guru),
    ready: (page) => expect(page.getByRole('heading', { name: 'Akun Saya' })).toBeVisible(),
  },
  {
    name: 'S02 Beranda Guru',
    path: '/guru',
    setup: async (page) => {
      await mockScanApi(page);
      await mockEarlyApi(page, { guru: true });
    },
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
  {
    name: 'S03 Absensi Guru',
    path: '/guru/absen',
    geolocation: true,
    setup: async (page) => {
      await signIn(page, guru);
      await mockTeacherApi(page);
    },
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
  {
    name: 'S04 Pindai Kartu',
    path: '/guru/pindai',
    setup: async (page) => void (await mockScanApi(page)),
    ready: (page) => expect(page.getByText('4A').first()).toBeVisible(),
  },
  {
    name: 'Riwayat Saya',
    path: '/guru/riwayat',
    setup: async (page) => {
      await signIn(page, guru);
      await mockTeacherApi(page);
    },
    ready: (page) => expect(page.getByText('Terlambat').first()).toBeVisible(),
  },
  {
    name: 'Rekap Kelas',
    path: '/guru/rekap',
    setup: async (page) => void (await mockReportsApi(page, reportGuru)),
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
  {
    name: 'Rekam Wajah',
    path: '/guru/wajah',
    setup: async (page) => {
      await page.addInitScript((u) => {
        window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
      }, guru);
      await page.route('**/api/auth/me', (route) => route.fulfill({ json: { ...guru, face_enrolled: false, face_enrolled_at: null } }));
      await mockTeacherApi(page, { faceEnrolled: false });
    },
    ready: (page) => expect(page.getByText(/Wajah Anda belum direkam/)).toBeVisible(),
  },
  {
    name: 'Absen tanpa internet',
    path: '/absen-offline',
    setup: async () => undefined,
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
  {
    name: 'Halaman tidak ditemukan',
    path: '/tidak-ada-halaman-ini',
    setup: (page) => signIn(page, admin),
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
];
