// F-07: halaman Pengaturan sekolah (SB9-F-01, SB9-F-02, SB9-F-07) — API-20/21.
// Admin TU mengubah; Kepala Sekolah hanya melihat (Tabel 3.7 C300). Batas isian dari server.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { adminUser, kepsekUser, mockFetch, storeSession, type FetchCall, type MockReply } from '../test/fetchMock';
import { SettingsPage } from './SettingsPage';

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

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'geolocation');
});

function setup(user: object, routes: Routes = {}) {
  storeSession(user);
  const mock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/admin/settings': { body: SETTINGS },
    ...routes,
  });
  render(
    <AuthProvider>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  return mock;
}

async function openAdmin(routes: Routes = {}) {
  const mock = setup(adminUser, routes);
  const form = await screen.findByRole('form', { name: 'Pengaturan sekolah' });
  return { ...mock, form };
}

const field = (form: HTMLElement, label: string) => within(form).getByLabelText(label) as HTMLInputElement;
const puts = (calls: FetchCall[]) => calls.filter((c) => c.method === 'PUT');

function stubGeolocation(impl: (ok: PositionCallback, fail: PositionErrorCallback) => void) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => impl(ok, fail)) },
  });
}

function position(latitude: number, longitude: number, accuracy: number) {
  return { coords: { latitude, longitude, accuracy }, timestamp: Date.now() } as unknown as GeolocationPosition;
}

describe('Pengaturan — tampilan', () => {
  it('admin: formulir terisi nilai dari API-20', async () => {
    const { form } = await openAdmin();
    expect(screen.getByRole('heading', { level: 1, name: 'Pengaturan' })).toBeInTheDocument();
    expect(field(form, 'Nama sekolah').value).toBe('SD Bahari Muhammadiyah 9');
    expect(field(form, 'Lintang (latitude)').value).toBe('-7.218542');
    expect(field(form, 'Bujur (longitude)').value).toBe('112.783415');
    expect(field(form, 'Radius absen (meter)').value).toBe('100');
    expect(field(form, 'Batas akurasi GPS (meter)').value).toBe('100');
    expect(field(form, 'Jam buka absen guru').value).toBe('06:00');
    expect(field(form, 'Jam tutup absen guru').value).toBe('09:00');
    expect(field(form, 'Guru terlambat setelah').value).toBe('07:00');
    expect(field(form, 'Siswa terlambat setelah').value).toBe('07:00');
    expect(field(form, 'Ambang kemiripan wajah').value).toBe('0,60');
    expect(field(form, 'Ambang liveness').value).toBe('0,50');
    expect(field(form, 'Batas umur absen offline (jam)').value).toBe('24');
    expect(field(form, 'Zona waktu').value).toBe('Asia/Jakarta');
    // Batas dari server ditampilkan sebagai petunjuk (tidak ditulis sendiri di frontend).
    expect(within(form).getByText(/^Antara 10 dan 100 meter\./)).toBeInTheDocument();
    expect(within(form).getByText(/Antara 0,60 dan 0,99/)).toBeInTheDocument();
    expect(within(form).getByText(/Siswa yang tidak dipindai saat sesi ditutup dicatat/)).toHaveTextContent('Alpa');
    expect(screen.getByText(/Terakhir diubah/)).toHaveTextContent('WIB');
  });

  it('tautan "Lihat di peta" membuka OpenStreetMap di tab baru', async () => {
    const { form } = await openAdmin();
    const link = within(form).getByRole('link', { name: /Lihat di peta/ });
    expect(link).toHaveAttribute('href', 'https://www.openstreetmap.org/?mlat=-7.218542&mlon=112.783415#map=18/-7.218542/112.783415');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('kepala sekolah: hanya melihat, tanpa tombol simpan', async () => {
    setup(kepsekUser);
    expect(await screen.findByText('SD Bahari Muhammadiyah 9')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Pengaturan sekolah' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan pengaturan' })).not.toBeInTheDocument();
    expect(screen.getByText(/hanya Admin TU yang bisa mengubah/)).toBeInTheDocument();
    expect(screen.getByText('100 meter')).toBeInTheDocument();
    expect(screen.getByText('0,60')).toBeInTheDocument();
    expect(screen.getByText('06:00–09:00 WIB')).toBeInTheDocument();
    expect(screen.getByText('Aktif, jam 17:00 WIB')).toBeInTheDocument();
  });

  it('gagal memuat diberi pesan merah', async () => {
    setup(adminUser, { 'GET /api/admin/settings': { status: 500, body: {} } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Terjadi kesalahan di server (kode 500)');
  });
});

describe('Pengaturan — pemeriksaan di perangkat', () => {
  it.each([
    ['Radius absen (meter)', '150', 'Radius harus antara 10 dan 100 meter'],
    ['Radius absen (meter)', '50,5', 'Radius harus bilangan bulat'],
    ['Ambang kemiripan wajah', '0,55', 'Ambang kemiripan wajah harus antara 0,60 dan 0,99'],
    ['Ambang liveness', '0.4', 'Ambang liveness harus antara 0,50 dan 0,99'],
    ['Batas akurasi GPS (meter)', '0', 'Batas akurasi GPS harus antara 5 dan 100 meter'],
    ['Batas umur absen offline (jam)', '100', 'Batas umur absen offline harus antara 1 dan 72 jam'],
    ['Lintang (latitude)', '95', 'Lintang harus antara -90 dan 90'],
    ['Lintang (latitude)', 'abc', 'Isi angka, mis. -7.2185'],
    ['Nama sekolah', ' ', 'Kolom ini wajib diisi'],
  ])('%s = "%s" ditolak tanpa memanggil server', async (label, value, message) => {
    const { form, calls } = await openAdmin();
    fireEvent.change(field(form, label), { target: { value } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan pengaturan' }));
    expect(within(form).getByText(message)).toBeInTheDocument();
    expect(field(form, label)).toHaveAttribute('aria-invalid', 'true');
    expect(within(form).getByRole('alert')).toHaveTextContent('Gagal: Periksa kembali kolom yang ditandai merah');
    expect(puts(calls)).toHaveLength(0);
  });

  it('jam tutup sebelum jam buka dan batas terlambat di luar jam absen ditolak', async () => {
    const { form, calls } = await openAdmin();
    fireEvent.change(field(form, 'Jam tutup absen guru'), { target: { value: '05:00' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan pengaturan' }));
    expect(within(form).getByText('Jam tutup absen guru harus setelah jam buka')).toBeInTheDocument();
    fireEvent.change(field(form, 'Jam tutup absen guru'), { target: { value: '09:00' } });
    fireEvent.change(field(form, 'Guru terlambat setelah'), { target: { value: '09:30' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan pengaturan' }));
    expect(within(form).getByText('Batas terlambat guru harus di antara jam buka dan jam tutup absen')).toBeInTheDocument();
    expect(puts(calls)).toHaveLength(0);
  });

  it('menempel "lintang, bujur" dari peta mengisi kedua kolom', async () => {
    const { form } = await openAdmin();
    fireEvent.change(field(form, 'Lintang (latitude)'), { target: { value: '-7.2405, 112.7372' } });
    expect(field(form, 'Lintang (latitude)').value).toBe('-7.2405');
    expect(field(form, 'Bujur (longitude)').value).toBe('112.7372');
  });
});

describe('Pengaturan — simpan (API-21)', () => {
  it('berhasil: semua kolom dikirim sebagai angka, pesan hijau, nilai baru tampil', async () => {
    const saved = { ...SETTINGS, radius_m: 80, face_threshold: 0.65, updated_at: '2026-12-10T02:00:00Z' };
    const { form, calls } = await openAdmin({ 'PUT /api/admin/settings': { body: saved } });
    fireEvent.change(field(form, 'Radius absen (meter)'), { target: { value: '80' } });
    fireEvent.change(field(form, 'Ambang kemiripan wajah'), { target: { value: '0,65' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan pengaturan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Berhasil: Pengaturan sekolah disimpan');
    expect(puts(calls)[0].body).toEqual({
      school_name: 'SD Bahari Muhammadiyah 9',
      latitude: -7.218542,
      longitude: 112.783415,
      radius_m: 80,
      max_accuracy_m: 100,
      teacher_checkin_start: '06:00',
      teacher_checkin_end: '09:00',
      teacher_late_after: '07:00',
      student_late_after: '07:00',
      face_threshold: 0.65,
      liveness_threshold: 0.5,
      max_sync_age_hours: 24,
      timezone: 'Asia/Jakarta',
      session_auto_close_enabled: true,
      session_auto_close_time: '17:00',
    });
    // Formulir diisi ulang dari jawaban server (updated_at baru).
    const refreshed = screen.getByRole('form', { name: 'Pengaturan sekolah' });
    expect(field(refreshed, 'Ambang kemiripan wajah').value).toBe('0,65');
  });

  it('tutup otomatis sesi siswa: bisa dimatikan dan jamnya diubah', async () => {
    const { form, calls } = await openAdmin({ 'PUT /api/admin/settings': { body: SETTINGS } });
    const toggle = within(form).getByRole('checkbox', { name: 'Tutup sesi absensi siswa otomatis' });
    const jam = field(form, 'Jam tutup otomatis');
    expect(toggle).toBeChecked();
    expect(jam.value).toBe('17:00');
    fireEvent.change(jam, { target: { value: '15:30' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan pengaturan' }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0].body).toMatchObject({ session_auto_close_enabled: true, session_auto_close_time: '15:30' });

    const form2 = screen.getByRole('form', { name: 'Pengaturan sekolah' });
    fireEvent.click(within(form2).getByRole('checkbox', { name: 'Tutup sesi absensi siswa otomatis' }));
    expect(field(form2, 'Jam tutup otomatis')).toBeDisabled();
    fireEvent.click(within(form2).getByRole('button', { name: 'Simpan pengaturan' }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    expect(puts(calls)[1].body).toMatchObject({ session_auto_close_enabled: false });
  });

  it('jam tutup otomatis tidak valid ditolak tanpa memanggil server', async () => {
    const { form, calls } = await openAdmin();
    fireEvent.change(field(form, 'Jam tutup otomatis'), { target: { value: '' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan pengaturan' }));
    expect(field(form, 'Jam tutup otomatis')).toHaveAttribute('aria-invalid', 'true');
    expect(puts(calls)).toHaveLength(0);
  });

  it('server menolak satu kolom: kolom ditandai, isian tetap', async () => {
    const { form } = await openAdmin({
      'PUT /api/admin/settings': {
        status: 422,
        body: { detail: { code: 'invalid_field', message: 'Gagal: Radius harus antara 10 dan 100 meter', field: 'radius_m' } },
      },
    });
    fireEvent.change(field(form, 'Radius absen (meter)'), { target: { value: '90' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Simpan pengaturan' }));
    expect(await within(form).findByText('Radius harus antara 10 dan 100 meter')).toBeInTheDocument();
    expect(within(form).getByRole('alert')).toHaveTextContent('Gagal: Radius harus antara 10 dan 100 meter');
    expect(field(form, 'Radius absen (meter)').value).toBe('90');
  });

  it('"Kembalikan" mengisi ulang nilai yang tersimpan', async () => {
    const { form } = await openAdmin();
    fireEvent.change(field(form, 'Radius absen (meter)'), { target: { value: '150' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Kembalikan' }));
    expect(field(form, 'Radius absen (meter)').value).toBe('100');
  });
});

describe('Pengaturan — pakai lokasi saya sekarang', () => {
  it('mengisi koordinat dari GPS perangkat (6 angka desimal)', async () => {
    stubGeolocation((ok) => ok(position(-7.24051234, 112.73721234, 12)));
    const { form } = await openAdmin();
    fireEvent.click(within(form).getByRole('button', { name: 'Pakai lokasi saya sekarang' }));
    await waitFor(() => expect(field(form, 'Lintang (latitude)').value).toBe('-7.240512'));
    expect(field(form, 'Bujur (longitude)').value).toBe('112.737212');
    expect(within(form).getByText(/Lokasi terbaca \(akurasi ±12 m\)/)).toBeInTheDocument();
  });

  it('akurasi buruk tetap diisi tetapi diberi peringatan kuning', async () => {
    stubGeolocation((ok) => ok(position(-7.2405, 112.7372, 150)));
    const { form } = await openAdmin();
    fireEvent.click(within(form).getByRole('button', { name: 'Pakai lokasi saya sekarang' }));
    expect(await within(form).findByText(/akurasi ±150 m kurang tepat/)).toBeInTheDocument();
    expect(field(form, 'Lintang (latitude)').value).toBe('-7.2405');
  });

  it('izin lokasi ditolak: pesan merah, kolom tidak berubah', async () => {
    stubGeolocation((_ok, fail) => fail({ code: 1, message: 'denied' } as GeolocationPositionError));
    const { form } = await openAdmin();
    fireEvent.click(within(form).getByRole('button', { name: 'Pakai lokasi saya sekarang' }));
    expect(await within(form).findByText(/Izin lokasi ditolak/)).toBeInTheDocument();
    expect(field(form, 'Lintang (latitude)').value).toBe('-7.218542');
  });

  it('browser tanpa GPS: pesan merah', async () => {
    const { form } = await openAdmin();
    fireEvent.click(within(form).getByRole('button', { name: 'Pakai lokasi saya sekarang' }));
    expect(await within(form).findByText(/tidak mendukung lokasi/)).toBeInTheDocument();
  });
});
