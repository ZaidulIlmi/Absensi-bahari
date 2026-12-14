// F-15: S05 Dashboard Admin TU / Kepala Sekolah (SB9-F-05, SB9-NF-14, SDBM-UI-05; API-44, D-49).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import { adminUser, kepsekUser, mockFetch, storeSession } from '../test/fetchMock';
import { dashboardSummary } from '../test/dashboardFixtures';
import { earlyReport } from '../test/earlyFixtures';
import { DashboardPage } from './DashboardPage';

const SUMMARY = '/api/dashboard/summary';
const EARLY_TEACHERS = '/api/reports/early-arrivals?type=teacher&limit=5';
const EARLY_STUDENTS = '/api/reports/early-arrivals?type=student&limit=5';
const EARLY_EMPLOYEES = '/api/reports/early-arrivals?type=employee&limit=5';

function setup(user: object = kepsekUser, routes: Parameters<typeof mockFetch>[0] = {}) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    [`GET ${SUMMARY}`]: { body: dashboardSummary() },
    [`GET ${EARLY_TEACHERS}`]: { body: earlyReport({ limit: 5 }) },
    [`GET ${EARLY_STUDENTS}`]: { body: earlyReport({ type: 'student', limit: 5 }) },
    [`GET ${EARLY_EMPLOYEES}`]: { body: earlyReport({ type: 'employee', limit: 5 }) },
    ...routes,
  });
  render(
    <ThemeProvider>
      <MemoryRouter>
        <AuthProvider>
          <DashboardPage />
        </AuthProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return fetchMock;
}

const urls = (calls: { url: string }[]) => calls.map((c) => c.url.replace(/^https?:\/\/[^/]+/, ''));
const card = (name: string) => screen.getByRole('region', { name });

afterEach(() => {
  vi.useRealTimers();
});

describe('S05 Dashboard', () => {
  it('kartu ringkasan tanggal itu: guru, siswa, sesi (angka API-44)', async () => {
    const { calls } = setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(await screen.findByText('Jumat, 4 Desember 2026')).toBeInTheDocument();
    expect(within(card('Guru hadir')).getByText('2/3')).toBeInTheDocument();
    expect(within(card('Guru hadir')).getByText('0 terlambat · 66,7%')).toBeInTheDocument();
    expect(within(card('Guru alpa')).getByText('1')).toBeInTheDocument();
    expect(within(card('Guru alpa')).getByText('dari 3 guru')).toBeInTheDocument();
    expect(within(card('Siswa hadir')).getByText('2/4')).toBeInTheDocument();
    expect(within(card('Siswa hadir')).getByText('2 belum dipindai · 50,0%')).toBeInTheDocument();
    expect(within(card('Sesi kelas ditutup')).getByText('0/2')).toBeInTheDocument();
    expect(within(card('Sesi kelas ditutup')).getByText('1 masih dibuka · 1 belum dibuka')).toBeInTheDocument();
    expect(urls(calls)).toContain(SUMMARY);
  });

  it('progres per kelas, ringkasan siswa, dan guru yang belum absen', async () => {
    setup();
    const kelas = await screen.findByRole('region', { name: 'Progres per kelas' });
    const a = within(kelas).getByRole('listitem', { name: 'Kelas 4A' });
    expect(a).toHaveTextContent('Budi Santoso');
    expect(a).toHaveTextContent('Masih dibuka');
    expect(a).toHaveTextContent('1 hadir · 1 terlambat · 2 belum');
    expect(a).toHaveTextContent('50,0%');
    // Tanggal lewat: kelas tanpa sesi tidak dihitung (D-49).
    expect(within(kelas).getByRole('listitem', { name: 'Kelas 5B' })).toHaveTextContent('Tidak ada sesi');

    const siswa = card('Ringkasan siswa');
    expect(within(siswa).getByRole('listitem', { name: 'Belum dipindai: 2' })).toBeInTheDocument();
    expect(within(siswa).getByRole('listitem', { name: 'Hadir: 1' })).toBeInTheDocument();

    const guru = card('Guru belum absen');
    expect(within(guru).getByRole('listitem', { name: 'Dewi Lestari: Alpa' })).toBeInTheDocument();
  });

  it('hari ini saat jam absen buka: "belum absen", bukan alpa, dan keterangan jam', async () => {
    setup(kepsekUser, { [`GET ${SUMMARY}`]: { body: dashboardSummary({ today: true }) } });
    expect(await screen.findByText(/Jam absen guru dibuka sampai 09\.00/)).toBeInTheDocument();
    expect(within(card('Guru belum absen')).getByRole('listitem', { name: 'Dewi Lestari: Belum absen' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Guru alpa' })).not.toBeInTheDocument();
    const kelas = screen.getByRole('region', { name: 'Progres per kelas' });
    expect(within(kelas).getByRole('listitem', { name: 'Kelas 5B' })).toHaveTextContent('Belum dibuka');
    expect(within(screen.getByRole('region', { name: 'Guru belum absen hari ini' })).getByText('1')).toBeInTheDocument();
  });

  it('pilih tanggal lain → API-44 ?date=, tombol kembali ke hari ini', async () => {
    const { calls } = setup(kepsekUser, {
      [`GET ${SUMMARY}`]: { body: dashboardSummary({ today: true }) },
      [`GET ${SUMMARY}?date=2026-12-03`]: { body: { ...dashboardSummary(), date: '2026-12-03' } },
    });
    await screen.findByText('Jumat, 4 Desember 2026');
    expect(screen.getByLabelText('Tanggal')).toHaveAttribute('max', '2026-12-04');
    fireEvent.change(screen.getByLabelText('Tanggal'), { target: { value: '2026-12-03' } });
    expect(await screen.findByText('Kamis, 3 Desember 2026')).toBeInTheDocument();
    expect(urls(calls)).toContain(`${SUMMARY}?date=2026-12-03`);
    fireEvent.click(screen.getByRole('button', { name: 'Hari ini' }));
    expect(await screen.findByText('Jumat, 4 Desember 2026')).toBeInTheDocument();
  });

  it('tanggal tanpa kegiatan: pesan kuning, kartu bernilai 0', async () => {
    setup(kepsekUser, { [`GET ${SUMMARY}`]: { body: dashboardSummary({ empty: true }) } });
    expect(await screen.findByText(/Data presensi tidak ditemukan/)).toBeInTheDocument();
    expect(within(card('Guru hadir')).getByText('0/3')).toBeInTheDocument();
    expect(within(card('Guru belum absen')).getByText('Tidak ada guru yang perlu ditandai.')).toBeInTheDocument();
  });

  it('tren harian: angka per hari bisa dibuka sebagai tabel', async () => {
    setup();
    const tren = await screen.findByRole('region', { name: 'Tren kehadiran Desember 2026' });
    fireEvent.click(within(tren).getByText('Lihat angka per hari'));
    const table = within(tren).getByRole('table', { name: 'Tren kehadiran harian' });
    const row = within(table).getByRole('row', { name: /02\/12\/2026/ });
    expect(row).toHaveTextContent('50,0%');
    expect(row).toHaveTextContent('-');
  });

  it('karyawan terpisah dari guru (D-60): panel Karyawan dan yang belum absen', async () => {
    setup();
    const karyawan = await screen.findByRole('region', { name: 'Karyawan' });
    expect(within(karyawan).getByText('Hadir 1/2 · 1 terlambat · 50,0%')).toBeInTheDocument();
    expect(within(karyawan).getByRole('listitem', { name: 'Sinta Maharani: Alpa' })).toBeInTheDocument();
    expect(within(card('Guru belum absen')).queryByText('Sinta Maharani')).not.toBeInTheDocument();
    expect(within(card('Guru hadir')).getByText('2/3')).toBeInTheDocument();
  });

  it('karyawan saat jam absen buka: belum absen, bukan alpa', async () => {
    setup(kepsekUser, { [`GET ${SUMMARY}`]: { body: dashboardSummary({ today: true }) } });
    const karyawan = await screen.findByRole('region', { name: 'Karyawan' });
    expect(within(karyawan).getByRole('listitem', { name: 'Sinta Maharani: Belum absen' })).toBeInTheDocument();
    expect(screen.getByText(/Guru dan karyawan yang belum absen belum dihitung Alpa/)).toBeInTheDocument();
  });

  it('sekolah tanpa karyawan: keterangan kosong di panel Karyawan', async () => {
    setup(kepsekUser, { [`GET ${SUMMARY}`]: { body: dashboardSummary({ noEmployees: true }) } });
    const karyawan = await screen.findByRole('region', { name: 'Karyawan' });
    expect(within(karyawan).getByText('Belum ada karyawan yang dihitung pada tanggal ini.')).toBeInTheDocument();
  });

  it('tren harian: kolom Karyawan terpisah dari Guru', async () => {
    setup();
    const tren = await screen.findByRole('region', { name: 'Tren kehadiran Desember 2026' });
    fireEvent.click(within(tren).getByText('Lihat angka per hari'));
    const table = within(tren).getByRole('table', { name: 'Tren kehadiran harian' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Tanggal', 'Guru', 'Karyawan', 'Siswa']);
    const row = within(table).getByRole('row', { name: /01\/12\/2026/ });
    expect(within(row).getAllByRole('cell').map((c) => c.textContent)).toEqual(['01/12/2026', '100,0%', '50,0%', '60,0%']);
  });

  it('aksi cepat sesuai peran: Admin TU punya Kartu QR, Kepala Sekolah tidak', async () => {
    setup(adminUser);
    const aksi = await screen.findByRole('navigation', { name: 'Aksi cepat' });
    expect(within(aksi).getByRole('link', { name: /Kartu QR/ })).toHaveAttribute('href', '/kartu-qr');
    expect(within(aksi).getByRole('link', { name: /Laporan/ })).toHaveAttribute('href', '/laporan');
  });

  it('Kepala Sekolah: aksi cepat tanpa Kartu QR', async () => {
    setup(kepsekUser);
    const aksi = await screen.findByRole('navigation', { name: 'Aksi cepat' });
    expect(within(aksi).queryByRole('link', { name: /Kartu QR/ })).not.toBeInTheDocument();
    expect(within(aksi).getByRole('link', { name: /Log Audit/ })).toBeInTheDocument();
  });

  it('Muat ulang memanggil API-44 lagi', async () => {
    const { calls } = setup();
    await screen.findByText('Jumat, 4 Desember 2026');
    fireEvent.click(screen.getByRole('button', { name: 'Muat ulang' }));
    await waitFor(() => expect(urls(calls).filter((u) => u === SUMMARY)).toHaveLength(2));
  });

  it('hari ini dimuat ulang otomatis setiap 60 detik', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { calls } = setup(kepsekUser, { [`GET ${SUMMARY}`]: { body: dashboardSummary({ today: true }) } });
    await screen.findByText('Jumat, 4 Desember 2026');
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    vi.useRealTimers(); // waitFor memakai setInterval untuk memeriksa ulang
    await waitFor(() => expect(urls(calls).filter((u) => u === SUMMARY)).toHaveLength(2));
  });

  it('gagal dimuat → pesan merah', async () => {
    setup(kepsekUser, { [`GET ${SUMMARY}`]: 'network-error' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Tidak dapat terhubung ke server');
  });
});

// F-16: kartu "5 Guru Paling Awal" dan "5 Siswa Paling Awal" (API-45 limit 5; SB9-F-10 sementara, D-50).
describe('S05 Dashboard — paling awal', () => {
  it('lima guru dan lima siswa paling awal bulan ini, badge pink, tautan ke S08', async () => {
    const { calls } = setup();
    const guru = await screen.findByRole('region', { name: '5 Guru Paling Awal' });
    const rows = await within(guru).findAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Budi Santoso'),
      expect.stringContaining('Dedi Kurniawan'),
      expect.stringContaining('Gita Pratiwi'),
      expect.stringContaining('Andi Wijaya'),
      expect.stringContaining('Citra Lestari'),
    ]);
    expect(within(rows[0]).getByLabelText('Peringkat 1')).toHaveClass('bg-accent-soft', 'text-accent');
    expect(rows[0]).toHaveTextContent('3/3 hari datang awal (100,0%) · rata-rata 06.35');
    const siswa = await screen.findByRole('region', { name: '5 Siswa Paling Awal' });
    const first = (await within(siswa).findAllByRole('listitem'))[0];
    expect(first).toHaveTextContent('Cici Amelia');
    expect(first).toHaveTextContent('Kelas 4A');
    expect(within(siswa).getByText(/jam guru memindai kartu di kelas/)).toBeInTheDocument();
    expect(within(guru).getByRole('link', { name: 'Lihat semua peringkat' })).toHaveAttribute('href', '/laporan?tab=paling-awal');
    expect(urls(calls)).toEqual(expect.arrayContaining([EARLY_TEACHERS, EARLY_STUDENTS]));
  });

  it('lima karyawan paling awal terpisah dari guru (D-60)', async () => {
    const { calls } = setup();
    const karyawan = await screen.findByRole('region', { name: '5 Karyawan Paling Awal' });
    const rows = await within(karyawan).findAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Rudi Hartono');
    expect(rows[0]).toHaveTextContent('1/1 hari datang awal (100,0%) · rata-rata 06.05');
    const guru = screen.getByRole('region', { name: '5 Guru Paling Awal' });
    expect(within(guru).queryByText('Rudi Hartono')).not.toBeInTheDocument();
    expect(urls(calls)).toContain(EARLY_EMPLOYEES);
  });

  it('tanggal di bulan lain → peringkat bulan tanggal itu', async () => {
    const { calls } = setup(kepsekUser, {
      [`GET ${SUMMARY}?date=2026-11-20`]: { body: { ...dashboardSummary(), date: '2026-11-20' } },
      'GET /api/reports/early-arrivals?type=teacher&month=2026-11&limit=5': { body: earlyReport({ empty: true }) },
      'GET /api/reports/early-arrivals?type=student&month=2026-11&limit=5': { body: earlyReport({ type: 'student', empty: true }) },
      'GET /api/reports/early-arrivals?type=employee&month=2026-11&limit=5': { body: earlyReport({ type: 'employee', empty: true }) },
    });
    await screen.findByRole('region', { name: '5 Guru Paling Awal' });
    fireEvent.change(screen.getByLabelText('Tanggal'), { target: { value: '2026-11-20' } });
    await waitFor(() => expect(urls(calls)).toContain('/api/reports/early-arrivals?type=teacher&month=2026-11&limit=5'));
    const guru = screen.getByRole('region', { name: '5 Guru Paling Awal' });
    expect(await within(guru).findByText('Belum ada yang datang awal pada periode ini.')).toBeInTheDocument();
  });

  it('peringkat gagal dimuat → pesan merah di kartunya saja', async () => {
    setup(kepsekUser, { [`GET ${EARLY_STUDENTS}`]: 'network-error' });
    const siswa = await screen.findByRole('region', { name: '5 Siswa Paling Awal' });
    expect(await within(siswa).findByRole('alert')).toHaveTextContent('Gagal: Tidak dapat terhubung ke server');
    expect(within(card('Guru hadir')).getByText('2/3')).toBeInTheDocument();
  });
});
