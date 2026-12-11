// F-14: Rekap Kelas untuk guru wali (SB9-F-05, Tabel 3.7 "rekap kelas wali"): API-39 hanya kelas walinya.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { saveFile } from '../lib/download';
import { guruUser, mockFetch, storeSession } from '../test/fetchMock';
import { fileReply, reportClasses, studentReport } from '../test/reportFixtures';
import { ClassRecapPage } from './ClassRecapPage';

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }));

function setup(routes: Parameters<typeof mockFetch>[0]) {
  storeSession(guruUser);
  const fetchMock = mockFetch({ 'GET /api/auth/me': { body: guruUser }, ...routes });
  render(
    <MemoryRouter>
      <AuthProvider>
        <ClassRecapPage />
      </AuthProvider>
    </MemoryRouter>,
  );
  return fetchMock;
}

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:rekap'), revokeObjectURL: vi.fn() }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(saveFile).mockClear();
});

describe('Rekap Kelas (guru wali)', () => {
  it('satu kelas wali langsung dipilih; unduh Excel = 2 klik dari menu', async () => {
    setup({
      'GET /api/reports/classes': { body: { items: [reportClasses.items[0]] } },
      'GET /api/reports/students?classroom_id=4': { body: studentReport() },
      'GET /api/reports/students/export?format=xlsx&month=2026-12&classroom_id=4': fileReply('rekap-siswa-4A-2026-12.xlsx'),
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Rekap Kelas' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: /Rekap kehadiran siswa kelas 4A/ });
    expect(within(table).getByRole('row', { name: /Ani Rahma/ })).toHaveTextContent('100,0%');
    // Guru wali boleh mengoreksi status di kelasnya (API-37: Guru).
    expect(screen.getByRole('button', { name: 'Koreksi 01/12/2026' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unduh Excel' }));
    expect(await screen.findByText('Berhasil: rekap-siswa-4A-2026-12.xlsx diunduh')).toBeInTheDocument();
  });

  it('bukan wali kelas: pesan penjelasan, tanpa tabel', async () => {
    setup({ 'GET /api/reports/classes': { body: { items: [] } } });
    expect(await screen.findByText('Anda belum menjadi wali kelas. Rekap kelas hanya untuk wali kelas.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('daftar kelas gagal dimuat', async () => {
    setup({ 'GET /api/reports/classes': 'network-error' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Tidak dapat terhubung ke server');
  });
});
