// F-14: S08 Laporan Rekap Kehadiran (SB9-F-05, SB9-D-08, SDBM-UI-05, C200 Fitur 5 dan UC-05).
// Tab Guru (API-40/41) dan Siswa (API-39/42/43); unduh ≤ 2 klik; koreksi status siswa (Admin, API-34/37).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { saveFile } from '../lib/download';
import { adminUser, kepsekUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { teacherReport, studentReport, reportClasses, fileReply, sessionDetail } from '../test/reportFixtures';
import { ReportsPage } from './ReportsPage';

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }));

type Routes = Parameters<typeof mockFetch>[0];

function setup(user: object = kepsekUser, routes: Routes = {}) {
  storeSession(user);
  const fetchMock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/reports/teachers': { body: teacherReport() },
    'GET /api/reports/classes': { body: reportClasses },
    ...routes,
  });
  render(
    <MemoryRouter>
      <AuthProvider>
        <ReportsPage />
      </AuthProvider>
    </MemoryRouter>,
  );
  return fetchMock;
}

const urls = (calls: { url: string }[]) => calls.map((c) => c.url.replace(/^https?:\/\/[^/]+/, ''));

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:rekap'), revokeObjectURL: vi.fn() }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(saveFile).mockClear();
});

describe('S08 Laporan — tab Guru', () => {
  it('langsung menampilkan rekap bulan ini: ringkasan, tabel 25 baris, persen format Indonesia', async () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Laporan Rekap Kehadiran' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Guru' })).toHaveAttribute('aria-selected', 'true');
    const table = await screen.findByRole('table', { name: /Rekap kehadiran guru/ });
    const budi = within(table).getByRole('row', { name: /Budi Santoso/ });
    expect(within(budi).getByText('75,0%')).toBeInTheDocument();
    expect(within(budi).getByText('06.52')).toBeInTheDocument();
    expect(within(table).getByText('nonaktif')).toBeInTheDocument();
    expect(screen.getByText('1 Desember 2026 – 5 Desember 2026')).toBeInTheDocument();
    expect(screen.getByText('Hari efektif: 4 hari')).toBeInTheDocument();
    const summary = screen.getByRole('list', { name: 'Ringkasan guru' });
    expect(within(summary).getByText('Kehadiran: 42,9%')).toBeInTheDocument();
    expect(within(summary).getByText('Alpa: 8')).toBeInTheDocument();
  });

  it('C200 Fitur 5: tanggal awal > tanggal akhir ditolak sebelum memanggil server', async () => {
    const { calls } = setup();
    await screen.findByRole('table', { name: /Rekap kehadiran guru/ });
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan' }));
    expect(await screen.findByText('Gagal: Rentang tanggal awal tidak boleh melebihi tanggal akhir')).toBeInTheDocument();
    expect(urls(calls).filter((u) => u.startsWith('/api/reports/teachers'))).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Unduh Excel' })).toBeDisabled();
  });

  it('rentang dan guru dipilih → detail harian satu guru', async () => {
    const { calls } = setup(kepsekUser, {
      'GET /api/reports/teachers?date_from=2026-12-01&date_to=2026-12-05': { body: teacherReport() },
      'GET /api/reports/teachers?date_from=2026-12-01&date_to=2026-12-05&teacher_id=1': {
        body: teacherReport({ single: true }),
      },
    });
    await screen.findByRole('table', { name: /Rekap kehadiran guru/ });
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-12-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan' }));
    await waitFor(() =>
      expect(urls(calls)).toContain('/api/reports/teachers?date_from=2026-12-01&date_to=2026-12-05'),
    );
    fireEvent.change(await screen.findByLabelText('Guru'), { target: { value: '1' } });
    const daily = await screen.findByRole('table', { name: /Kehadiran harian Budi Santoso/ });
    const alpa = within(daily).getByRole('row', { name: /03\/12\/2026/ });
    expect(within(alpa).getByText('Alpa')).toBeInTheDocument();
    expect(urls(calls)).toContain('/api/reports/teachers?date_from=2026-12-01&date_to=2026-12-05&teacher_id=1');
  });

  it('unduh Excel ≤ 2 klik: memakai filter yang tampil, berkas disimpan, pesan berhasil', async () => {
    const { calls } = setup(kepsekUser, {
      'GET /api/reports/teachers/export?format=xlsx&date_from=2026-12-01&date_to=2026-12-05': fileReply(
        'rekap-guru-2026-12-01_2026-12-05.xlsx',
      ),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Unduh Excel' }));
    expect(
      await screen.findByText('Berhasil: rekap-guru-2026-12-01_2026-12-05.xlsx diunduh'),
    ).toBeInTheDocument();
    expect(saveFile).toHaveBeenCalledWith('blob:rekap', 'rekap-guru-2026-12-01_2026-12-05.xlsx');
    expect(urls(calls)).toContain('/api/reports/teachers/export?format=xlsx&date_from=2026-12-01&date_to=2026-12-05');
  });

  it('unduh gagal → pesan merah dari server', async () => {
    setup(kepsekUser, {
      'GET /api/reports/teachers/export?format=pdf&date_from=2026-12-01&date_to=2026-12-05': {
        status: 404,
        body: { detail: { code: 'no_data', message: 'Data presensi tidak ditemukan' } },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Unduh PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Data presensi tidak ditemukan');
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('UC-05 4a: periode tanpa data → pesan kuning, tombol unduh tidak aktif', async () => {
    setup(kepsekUser, { 'GET /api/reports/teachers': { body: teacherReport({ empty: true }) } });
    expect(await screen.findByText(/Data presensi tidak ditemukan/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unduh Excel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Unduh PDF' })).toBeDisabled();
  });
});

describe('S08 Laporan — tab', () => {
  it('panah kanan/kiri berpindah tab (pola tab WAI-ARIA)', async () => {
    setup();
    await screen.findByRole('table', { name: /Rekap kehadiran guru/ });
    const tablist = screen.getByRole('tablist', { name: 'Jenis laporan' });
    expect(within(tablist).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Guru', 'Karyawan', 'Siswa', 'Paling Awal']);
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Karyawan' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Siswa' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Siswa' })).toHaveFocus();
    expect(await screen.findByLabelText('Kelas')).toBeInTheDocument();
    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Guru' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('S08 Laporan — tab Karyawan (D-59)', () => {
  const KARYAWAN = '/api/reports/teachers?group=karyawan';
  const RUDI = {
    teacher_id: 9,
    nip: '1234567',
    full_name: 'Rudi Hartono',
    is_active: true,
    days: 4,
    hadir: 1,
    terlambat: 1,
    alpa: 2,
    percent: 50.0,
    average_check_in: '06.50',
  };
  const karyawanReport = {
    ...teacherReport(),
    items: [RUDI],
    totals: { days: 4, hadir: 1, terlambat: 1, alpa: 2, percent: 50.0 },
  };

  it('rekap karyawan terpisah: dimuat saat tab dibuka, dengan pilihan karyawan dan ringkasan sendiri', async () => {
    const { calls } = setup(kepsekUser, { [`GET ${KARYAWAN}`]: { body: karyawanReport } });
    await screen.findByRole('table', { name: /Rekap kehadiran guru/ });
    expect(urls(calls)).not.toContain(KARYAWAN);
    fireEvent.click(screen.getByRole('tab', { name: 'Karyawan' }));
    const panel = screen.getByRole('tabpanel', { name: 'Rekap karyawan' });
    const table = await within(panel).findByRole('table', { name: /Rekap kehadiran karyawan \(1 karyawan\)/ });
    expect(within(table).getByRole('row', { name: /Rudi Hartono/ })).toHaveTextContent('50,0%');
    expect(within(panel).getByRole('list', { name: 'Ringkasan karyawan' })).toHaveTextContent('Alpa: 2');
    const select = within(panel).getByLabelText('Karyawan');
    await waitFor(() =>
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Semua karyawan', 'Rudi Hartono']),
    );
    expect(within(panel).getByRole('form', { name: 'Filter rekap karyawan' })).toBeInTheDocument();
  });

  it('unduh Excel rekap karyawan memakai group=karyawan', async () => {
    const exportPath = '/api/reports/teachers/export?format=xlsx&date_from=2026-12-01&date_to=2026-12-05&group=karyawan';
    const { calls } = setup(kepsekUser, {
      [`GET ${KARYAWAN}`]: { body: karyawanReport },
      [`GET ${exportPath}`]: fileReply('rekap-karyawan-2026-12-01_2026-12-05.xlsx'),
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Karyawan' }));
    const panel = screen.getByRole('tabpanel', { name: 'Rekap karyawan' });
    await within(panel).findByRole('table', { name: /Rekap kehadiran karyawan/ });
    fireEvent.click(within(panel).getByRole('button', { name: 'Unduh Excel' }));
    expect(await within(panel).findByText('Berhasil: rekap-karyawan-2026-12-01_2026-12-05.xlsx diunduh')).toBeInTheDocument();
    expect(urls(calls)).toContain(exportPath);
  });
});

describe('S08 Laporan — tab Siswa', () => {
  const STUDENTS = '/api/reports/students?classroom_id=4';

  async function openStudents() {
    fireEvent.click(screen.getByRole('tab', { name: 'Siswa' }));
    fireEvent.change(await screen.findByLabelText('Kelas'), { target: { value: '4' } });
  }

  it('pilih kelas → rekap per siswa dan per tanggal sesi', async () => {
    const { calls } = setup(kepsekUser, { [`GET ${STUDENTS}`]: { body: studentReport() } });
    await openStudents();
    const table = await screen.findByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ });
    const bayu = within(table).getByRole('row', { name: /Bayu Saputra/ });
    expect(within(bayu).getByText('33,3%')).toBeInTheDocument();
    expect(screen.getByText('Desember 2026 · Wali kelas: Budi Santoso')).toBeInTheDocument();
    const perDay = screen.getByRole('table', { name: 'Kehadiran per tanggal sesi' });
    const open = within(perDay).getByRole('row', { name: /04\/12\/2026/ });
    expect(within(open).getByText('Masih dibuka')).toBeInTheDocument();
    expect(urls(calls)).toContain(STUDENTS);
    // Kepala Sekolah hanya melihat (Tabel 3.7): tidak ada tombol koreksi.
    expect(screen.queryByRole('button', { name: /Koreksi/ })).not.toBeInTheDocument();
  });

  it('unduh PDF rekap siswa memakai bulan dan kelas yang tampil', async () => {
    const { calls } = setup(kepsekUser, {
      [`GET ${STUDENTS}`]: { body: studentReport() },
      'GET /api/reports/students/export?format=pdf&month=2026-12&classroom_id=4': fileReply('rekap-siswa-4A-2026-12.pdf'),
    });
    await openStudents();
    await screen.findByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ });
    fireEvent.click(screen.getByRole('button', { name: 'Unduh PDF' }));
    expect(await screen.findByText('Berhasil: rekap-siswa-4A-2026-12.pdf diunduh')).toBeInTheDocument();
    expect(urls(calls)).toContain('/api/reports/students/export?format=pdf&month=2026-12&classroom_id=4');
  });

  it('ganti bulan → rekap bulan itu', async () => {
    const { calls } = setup(kepsekUser, {
      [`GET ${STUDENTS}`]: { body: studentReport() },
      'GET /api/reports/students?classroom_id=4&month=2026-11': { body: studentReport({ empty: true }) },
    });
    await openStudents();
    await screen.findByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ });
    fireEvent.change(screen.getByLabelText('Bulan'), { target: { value: '2026-11' } });
    expect(await screen.findByText(/Data presensi tidak ditemukan/)).toBeInTheDocument();
    expect(urls(calls)).toContain('/api/reports/students?classroom_id=4&month=2026-11');
  });

  it('Admin TU mengoreksi status siswa di satu tanggal sesi (API-34 + API-37), rekap dimuat ulang', async () => {
    let patched: unknown = null;
    const { calls } = setup(adminUser, {
      [`GET ${STUDENTS}`]: { body: studentReport() },
      'GET /api/student-sessions/12': { body: sessionDetail },
      'PATCH /api/student-sessions/12/attendance/2': (init): MockReply => {
        patched = JSON.parse(String(init.body));
        return {
          body: { ...sessionDetail.students[1], status: 'sakit', method: 'manual' },
        };
      },
    });
    await openStudents();
    fireEvent.click(await screen.findByRole('button', { name: 'Koreksi 03/12/2026' }));
    const panel = await screen.findByRole('region', { name: 'Koreksi status 03/12/2026' });
    fireEvent.change(within(panel).getByLabelText('Status Bayu Saputra'), { target: { value: 'sakit' } });
    expect(await within(panel).findByText('Berhasil: Status Bayu Saputra diubah menjadi Sakit')).toBeInTheDocument();
    expect(patched).toEqual({ status: 'sakit' });
    await waitFor(() => expect(urls(calls).filter((u) => u === STUDENTS)).toHaveLength(2));
    fireEvent.click(within(panel).getByRole('button', { name: 'Tutup koreksi' }));
    expect(screen.queryByRole('region', { name: 'Koreksi status 03/12/2026' })).not.toBeInTheDocument();
  });

  it('koreksi gagal → pesan merah, status kembali', async () => {
    setup(adminUser, {
      [`GET ${STUDENTS}`]: { body: studentReport() },
      'GET /api/student-sessions/12': { body: sessionDetail },
      'PATCH /api/student-sessions/12/attendance/2': {
        status: 422,
        body: { detail: { code: 'invalid_field', message: 'Gagal: Status tidak dikenal', field: 'status' } },
      },
    });
    await openStudents();
    fireEvent.click(await screen.findByRole('button', { name: 'Koreksi 03/12/2026' }));
    const panel = await screen.findByRole('region', { name: 'Koreksi status 03/12/2026' });
    const select = within(panel).getByLabelText('Status Bayu Saputra');
    fireEvent.change(select, { target: { value: 'sakit' } });
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Gagal: Status tidak dikenal');
    expect(select).toHaveValue('izin');
  });
});
