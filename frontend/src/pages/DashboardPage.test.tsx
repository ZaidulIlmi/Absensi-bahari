// F-15: S05 Dashboard Admin TU / Kepala Sekolah (SB9-F-05, SB9-NF-14, SDBM-UI-05; API-44, D-49).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import { adminUser, kepsekUser, mockFetch, storeSession } from '../test/fetchMock';
import { dashboardSummary } from '../test/dashboardFixtures';
import { DashboardPage } from './DashboardPage';

const SUMMARY = '/api/dashboard/summary';

function setup(user: object = kepsekUser, routes: Parameters<typeof mockFetch>[0] = {}) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    [`GET ${SUMMARY}`]: { body: dashboardSummary() },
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
