// F-10: Riwayat Saya (SB9-F-05) — API-28 riwayat absen guru sendiri, bawaan 30 hari.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { guruUser, mockFetch, storeSession } from '../test/fetchMock';
import { TeacherHistoryPage } from './TeacherHistoryPage';

afterEach(() => vi.unstubAllGlobals());

const HISTORY = {
  date_from: '2026-11-12',
  date_to: '2026-12-11',
  items: [
    { date: '2026-12-11', check_in_at: '2026-12-10T23:45:00Z', status: 'hadir', distance_m: 30.4, source: 'online' },
    { date: '2026-12-10', check_in_at: '2026-12-10T00:12:00Z', status: 'terlambat', distance_m: 12, source: 'online' },
  ],
};

function setup() {
  storeSession(guruUser);
  const mock = mockFetch({
    'GET /api/auth/me': { body: guruUser },
    'GET /api/teacher/attendance/history': { body: HISTORY },
    'GET /api/teacher/attendance/history?date_from=2026-12-01&date_to=2026-12-10': {
      body: { date_from: '2026-12-01', date_to: '2026-12-10', items: [HISTORY.items[1]] },
    },
  });
  render(
    <AuthProvider>
      <MemoryRouter>
        <TeacherHistoryPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  return mock;
}

describe('Riwayat Saya', () => {
  it('tabel 30 hari terakhir: tanggal, jam masuk WIB, status, jarak', async () => {
    setup();
    const table = await screen.findByRole('table', { name: /Riwayat absen masuk/ });
    await within(table).findByText('Terlambat'); // tunggu data, bukan baris "Memuat…"
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('11 Desember 2026');
    expect(rows[1]).toHaveTextContent('06.45 WIB');
    expect(rows[1]).toHaveTextContent('Hadir');
    expect(rows[1]).toHaveTextContent('30 m');
    expect(rows[2]).toHaveTextContent('Terlambat');
    expect(screen.getByText(/12 November 2026 – 11 Desember 2026/)).toBeInTheDocument();
  });

  it('filter rentang tanggal dikirim ke API-28', async () => {
    const { calls } = setup();
    await screen.findByRole('table', { name: /Riwayat absen masuk/ });
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-12-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan' }));
    expect(await screen.findByText(/1 Desember 2026 – 10 Desember 2026/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('date_from=2026-12-01&date_to=2026-12-10'))).toBe(true);
  });
});
