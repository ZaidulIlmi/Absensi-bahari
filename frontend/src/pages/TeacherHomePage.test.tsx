// F-10: S02 Beranda Guru (SB9-F-01, SDBM-UI-02) — API-23 profil + status absen hari ini.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { guruUser, karyawanUser, mockFetch, storeSession } from '../test/fetchMock';
import { earlyReport, ME_GITA, ME_NOT_RANKED, ME_RUDI } from '../test/earlyFixtures';
import { ATTENDANCE, teacherMe } from '../test/teacherFixtures';
import { TeacherHomePage } from './TeacherHomePage';

afterEach(() => vi.unstubAllGlobals());

const EARLY_ME = '/api/reports/early-arrivals?type=teacher';
const EARLY_CLASS = '/api/reports/early-arrivals?type=student&classroom_id=7&limit=5';

function setup(me: object, routes: Parameters<typeof mockFetch>[0] = {}, user: object = guruUser) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/teacher/me': { body: me },
    [`GET ${EARLY_ME}`]: { body: earlyReport({ guru: true, me: ME_GITA }) },
    [`GET ${EARLY_CLASS}`]: { body: earlyReport({ type: 'student', classroom: { id: 7, name: '4A' }, limit: 5 }) },
    ...routes,
  });
  render(
    <AuthProvider>
      <MemoryRouter>
        <TeacherHomePage />
      </MemoryRouter>
    </AuthProvider>,
  );
  return fetchMock;
}

const urls = (calls: { url: string }[]) => calls.map((c) => c.url.replace(/^https?:\/\/[^/]+/, ''));

describe('S02 Beranda Guru', () => {
  it('belum absen: tombol besar "Absen Masuk" ke S03 dan jam absen', async () => {
    setup(teacherMe());
    expect(screen.getByRole('heading', { level: 1, name: 'Beranda' })).toBeInTheDocument();
    expect(await screen.findByText(/Budi Santoso/)).toBeInTheDocument();
    const button = screen.getByRole('link', { name: 'Absen Masuk' });
    expect(button).toHaveAttribute('href', '/guru/absen');
    expect(screen.getByText(/Belum absen masuk hari ini/)).toBeInTheDocument();
    expect(screen.getByText(/06\.00–09\.00 WIB/)).toBeInTheDocument();
    expect(screen.getByText(/terlambat setelah 07\.00/)).toBeInTheDocument();
    expect(screen.getByText('4A')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Riwayat Saya/ })).toHaveAttribute('href', '/guru/riwayat');
  });

  it('sudah absen: status hijau dengan jam dan tanpa tombol absen', async () => {
    setup(teacherMe({ checked_in: true, attendance: ATTENDANCE }));
    const status = await screen.findByText(/Sudah absen masuk pukul 06\.45 WIB/);
    expect(status).toHaveTextContent('Hadir');
    expect(screen.queryByRole('link', { name: 'Absen Masuk' })).not.toBeInTheDocument();
  });

  it('terlambat ditandai kuning', async () => {
    setup(teacherMe({ checked_in: true, attendance: { ...ATTENDANCE, status: 'terlambat', check_in_at: '2026-12-11T00:10:00Z' } }));
    expect(await screen.findByText(/Sudah absen masuk pukul 07\.10 WIB/)).toHaveTextContent('Terlambat');
  });

  it('karyawan (D-58): tanpa kelas wali dan tanpa tombol Pindai Kartu Siswa', async () => {
    setup({ ...teacherMe({}, { full_name: 'Rudi Hartono', nip: '1234567' }), homeroom_classes: [] }, {}, karyawanUser);
    expect(await screen.findByText(/Rudi Hartono/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Absen Masuk' })).toHaveAttribute('href', '/guru/absen');
    expect(screen.queryByRole('heading', { name: 'Kelas wali' })).not.toBeInTheDocument();
    expect(screen.queryByText('Bukan wali kelas.')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Pindai Kartu/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Riwayat Saya/ })).toHaveAttribute('href', '/guru/riwayat');
    expect(screen.getByRole('link', { name: /Rekam Wajah/ })).toHaveAttribute('href', '/guru/wajah');
    expect(screen.queryByText(/Jam siswa/)).not.toBeInTheDocument();
  });

  it('wajah belum direkam: arahkan ke Rekam Wajah', async () => {
    setup(teacherMe({ face_enrolled: false }, { face_enrolled: false }));
    expect(await screen.findByText(/Wajah belum direkam/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rekam Wajah sekarang' })).toHaveAttribute('href', '/guru/wajah');
    expect(screen.queryByRole('link', { name: 'Absen Masuk' })).not.toBeInTheDocument();
  });
});

// F-16: peringkat datang paling awal di S02 (API-45; SB9-F-10 sementara, D-50). Guru hanya melihat
// posisinya sendiri di antara guru, dan lima siswa paling awal kelas walinya.
describe('S02 Beranda Guru — paling awal', () => {
  it('posisi sendiri bulan ini dan lima siswa paling awal kelas wali', async () => {
    const { calls } = setup(teacherMe());
    const section = await screen.findByRole('region', { name: 'Datang paling awal bulan ini' });
    expect(await within(section).findByText('Peringkat 2 dari 5 guru')).toBeInTheDocument();
    expect(within(section).getByText('2/2 hari datang awal (100,0%) · rata-rata 06.40')).toBeInTheDocument();
    const kelas = await within(section).findByRole('list', { name: 'Siswa paling awal kelas 4A' });
    const rows = within(kelas).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Cici Amelia');
    expect(within(rows[0]).getByLabelText('Peringkat 1')).toHaveClass('bg-accent-soft', 'text-accent');
    expect(within(section).getByText(/jam Anda memindai kartu di kelas/)).toBeInTheDocument();
    // Nama guru lain tidak pernah ditampilkan di layar guru.
    expect(within(section).queryByText('Budi Santoso')).not.toBeInTheDocument();
    expect(urls(calls)).toEqual(expect.arrayContaining([EARLY_ME, EARLY_CLASS]));
  });

  it('belum pernah datang awal dan bukan wali kelas: tanpa daftar siswa', async () => {
    const { calls } = setup({ ...teacherMe(), homeroom_classes: [] }, {
      [`GET ${EARLY_ME}`]: { body: earlyReport({ guru: true, me: ME_NOT_RANKED }) },
    });
    const section = await screen.findByRole('region', { name: 'Datang paling awal bulan ini' });
    expect(
      await within(section).findByText('Belum masuk peringkat: belum pernah datang paling lambat batas terlambat'),
    ).toBeInTheDocument();
    expect(within(section).queryByRole('list')).not.toBeInTheDocument();
    expect(urls(calls).some((u) => u.includes('type=student'))).toBe(false);
  });

  it('karyawan (D-60): posisinya di peringkat karyawan, bukan peringkat guru', async () => {
    const { calls } = setup({ ...teacherMe({}, { full_name: 'Rudi Hartono', nip: '1234567' }), homeroom_classes: [] }, {
      'GET /api/reports/early-arrivals?type=employee': { body: earlyReport({ type: 'employee', guru: true, me: ME_RUDI }) },
    }, karyawanUser);
    const section = await screen.findByRole('region', { name: 'Datang paling awal bulan ini' });
    expect(await within(section).findByText('Peringkat 1 dari 1 karyawan')).toBeInTheDocument();
    expect(urls(calls)).toContain('/api/reports/early-arrivals?type=employee');
    expect(urls(calls)).not.toContain(EARLY_ME);
  });

  it('kelas wali tanpa pindaian bulan ini → keterangan kosong', async () => {
    setup(teacherMe(), {
      [`GET ${EARLY_CLASS}`]: { body: earlyReport({ type: 'student', classroom: { id: 7, name: '4A' }, empty: true }) },
    });
    const section = await screen.findByRole('region', { name: 'Datang paling awal bulan ini' });
    expect(await within(section).findByText('Kelas 4A: belum ada siswa yang datang awal pada periode ini.')).toBeInTheDocument();
  });
});
