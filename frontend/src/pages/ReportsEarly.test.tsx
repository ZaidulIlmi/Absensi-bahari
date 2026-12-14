// F-16: S08 tab "Paling Awal" (SB9-F-10 sementara, SB9-F-05, SDBM-UI-05; API-39/45/46, D-50).
// Grafik batang + tabel peringkat (badge pink), filter jenis/periode/bulan/kelas, unduh ≤ 2 klik.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { saveFile } from '../lib/download';
import { earlyReport } from '../test/earlyFixtures';
import { kepsekUser, mockFetch, storeSession } from '../test/fetchMock';
import { ThemeProvider } from '../theme/ThemeProvider';
import { fileReply, reportClasses, teacherReport } from '../test/reportFixtures';
import { ReportsPage } from './ReportsPage';

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }));

type Routes = Parameters<typeof mockFetch>[0];

const EARLY = '/api/reports/early-arrivals';
const TEACHERS = `${EARLY}?type=teacher&limit=100`;
const STUDENTS = `${EARLY}?type=student&limit=100`;

function setup(routes: Routes = {}, entry = '/laporan?tab=paling-awal') {
  storeSession(kepsekUser);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: kepsekUser },
    'GET /api/reports/teachers': { body: teacherReport() },
    'GET /api/reports/classes': { body: reportClasses },
    [`GET ${TEACHERS}`]: { body: earlyReport({ limit: 100 }) },
    [`GET ${STUDENTS}`]: { body: earlyReport({ type: 'student', limit: 100 }) },
    ...routes,
  });
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[entry]}>
        <AuthProvider>
          <ReportsPage />
        </AuthProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return fetchMock;
}

const urls = (calls: { url: string }[]) => calls.map((c) => c.url.replace(/^https?:\/\/[^/]+/, ''));

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:awal'), revokeObjectURL: vi.fn() }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(saveFile).mockClear();
});

describe('S08 Laporan — tab Paling Awal', () => {
  it('?tab=paling-awal membuka tab langsung: peringkat guru bulan ini, badge pink, seri sama nomor', async () => {
    const { calls } = setup();
    expect(screen.getByRole('tab', { name: 'Paling Awal' })).toHaveAttribute('aria-selected', 'true');
    const table = await screen.findByRole('table', { name: /Peringkat datang paling awal guru/ });
    const budi = within(table).getByRole('row', { name: /Budi Santoso/ });
    const badge = within(budi).getByLabelText('Peringkat 1');
    expect(badge).toHaveClass('bg-accent-soft', 'text-accent');
    expect(within(budi).getByText('100,0%')).toBeInTheDocument();
    expect(within(budi).getByText('06.35')).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /Dedi Kurniawan/ })).toContainElement(
      within(within(table).getByRole('row', { name: /Dedi Kurniawan/ })).getByLabelText('Peringkat 2'),
    );
    expect(within(within(table).getByRole('row', { name: /Gita Pratiwi/ })).getByLabelText('Peringkat 2')).toBeInTheDocument();
    expect(screen.getByText(/Datang awal = absen paling lambat pukul 07\.00 WIB/)).toBeInTheDocument();
    // Recharts dimuat terpisah (React.lazy); impor pertama di jsdom bisa lebih dari 1 detik.
    expect(await screen.findByTestId('grafik-paling-awal', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(urls(calls)).toContain(TEACHERS);
  });

  it('jenis Siswa: kolom kelas, keterangan jam pindai, filter kelas', async () => {
    const { calls } = setup({
      [`GET ${EARLY}?type=student&classroom_id=5&limit=100`]: {
        body: earlyReport({ type: 'student', classroom: { id: 5, name: '5B' }, limit: 100 }),
      },
    });
    await screen.findByRole('table', { name: /Peringkat datang paling awal guru/ });
    fireEvent.change(screen.getByLabelText('Jenis peringkat'), { target: { value: 'student' } });
    const table = await screen.findByRole('table', { name: /Peringkat datang paling awal siswa/ });
    expect(within(table).getByRole('columnheader', { name: 'Kelas' })).toBeInTheDocument();
    expect(within(within(table).getByRole('row', { name: /Fajar Nugroho/ })).getByText('5B')).toBeInTheDocument();
    expect(screen.getByText(/Jam siswa = jam guru memindai kartu di kelas/)).toBeInTheDocument();
    const kelas = screen.getByLabelText('Kelas');
    expect(within(kelas).getByRole('option', { name: 'Semua kelas' })).toBeInTheDocument();
    fireEvent.change(kelas, { target: { value: '5' } });
    await waitFor(() => expect(urls(calls)).toContain(`${EARLY}?type=student&classroom_id=5&limit=100`));
    const only = await screen.findByRole('table', { name: /siswa kelas 5B/ });
    expect(within(only).queryByText('Cici Amelia')).not.toBeInTheDocument();
  });

  it('jenis Karyawan (D-60): peringkat terpisah dari guru, kolom NBM, unduhan type=employee', async () => {
    const { calls } = setup({
      [`GET ${EARLY}?type=employee&limit=100`]: { body: earlyReport({ type: 'employee', limit: 100 }) },
      [`GET ${EARLY}/export?type=employee&format=xlsx&period=month`]: fileReply('paling-awal-karyawan-2026-12-01_2026-12-04.xlsx'),
    });
    await screen.findByRole('table', { name: /Peringkat datang paling awal guru/ });
    const jenis = screen.getByLabelText('Jenis peringkat');
    expect(within(jenis).getAllByRole('option').map((o) => o.textContent)).toEqual(['Guru', 'Karyawan', 'Siswa']);
    fireEvent.change(jenis, { target: { value: 'employee' } });
    const table = await screen.findByRole('table', { name: 'Peringkat datang paling awal karyawan (1 orang)' });
    expect(within(table).getByRole('columnheader', { name: 'NBM' })).toBeInTheDocument();
    expect(within(table).queryByRole('columnheader', { name: 'Kelas' })).not.toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /Rudi Hartono/ })).toBeInTheDocument();
    expect(within(table).queryByText('Budi Santoso')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Kelas')).not.toBeInTheDocument();
    expect(urls(calls)).toContain(`${EARLY}?type=employee&limit=100`);
    fireEvent.click(screen.getByRole('button', { name: 'Unduh Excel' }));
    expect(await screen.findByText('Berhasil: paling-awal-karyawan-2026-12-01_2026-12-04.xlsx diunduh')).toBeInTheDocument();
  });

  it('periode dan bulan dikirim ke API-45, rentang tanggal ditampilkan', async () => {
    const { calls } = setup({
      [`GET ${EARLY}?type=teacher&period=semester&limit=100`]: { body: earlyReport({ period: 'semester', limit: 100 }) },
      [`GET ${EARLY}?type=teacher&period=semester&month=2026-11&limit=100`]: {
        body: earlyReport({ period: 'semester', limit: 100 }),
      },
    });
    await screen.findByText('1 Desember 2026 – 4 Desember 2026');
    fireEvent.change(screen.getByLabelText('Periode'), { target: { value: 'semester' } });
    expect(await screen.findByText('1 Juli 2026 – 4 Desember 2026')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Bulan'), { target: { value: '2026-11' } });
    await waitFor(() => expect(urls(calls)).toContain(`${EARLY}?type=teacher&period=semester&month=2026-11&limit=100`));
  });

  it('unduh Excel ≤ 2 klik memakai filter yang tampil', async () => {
    const { calls } = setup({
      [`GET ${EARLY}/export?type=teacher&format=xlsx&period=month`]: fileReply('paling-awal-guru-2026-12-01_2026-12-04.xlsx'),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Unduh Excel' }));
    expect(await screen.findByText('Berhasil: paling-awal-guru-2026-12-01_2026-12-04.xlsx diunduh')).toBeInTheDocument();
    expect(saveFile).toHaveBeenCalledWith('blob:awal', 'paling-awal-guru-2026-12-01_2026-12-04.xlsx');
    expect(urls(calls)).toContain(`${EARLY}/export?type=teacher&format=xlsx&period=month`);
  });

  it('tanpa data → pesan kuning, tombol unduh tidak aktif, tanpa grafik', async () => {
    setup({ [`GET ${TEACHERS}`]: { body: earlyReport({ empty: true }) } });
    expect(await screen.findByText(/Data presensi tidak ditemukan pada periode ini/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unduh PDF' })).toBeDisabled();
    expect(screen.queryByTestId('grafik-paling-awal')).not.toBeInTheDocument();
  });

  it('panah kanan/kiri berpindah di antara empat tab (Karyawan, D-59)', async () => {
    setup({}, '/laporan');
    const guru = screen.getByRole('tab', { name: 'Guru' });
    guru.focus();
    fireEvent.keyDown(guru, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Paling Awal' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Paling Awal' }), { key: 'ArrowRight' });
    expect(guru).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(guru, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Karyawan' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Karyawan' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Siswa' })).toHaveAttribute('aria-selected', 'true');
  });
});
