// F-10: S02 Beranda Guru (SB9-F-01, SDBM-UI-02) — API-23 profil + status absen hari ini.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { guruUser, mockFetch, storeSession } from '../test/fetchMock';
import { ATTENDANCE, teacherMe } from '../test/teacherFixtures';
import { TeacherHomePage } from './TeacherHomePage';

afterEach(() => vi.unstubAllGlobals());

function setup(me: object) {
  storeSession(guruUser);
  mockFetch({ 'GET /api/auth/me': { body: guruUser }, 'GET /api/teacher/me': { body: me } });
  render(
    <AuthProvider>
      <MemoryRouter>
        <TeacherHomePage />
      </MemoryRouter>
    </AuthProvider>,
  );
}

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

  it('wajah belum direkam: arahkan ke Rekam Wajah', async () => {
    setup(teacherMe({ face_enrolled: false }, { face_enrolled: false }));
    expect(await screen.findByText(/Wajah belum direkam/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rekam Wajah sekarang' })).toHaveAttribute('href', '/guru/wajah');
    expect(screen.queryByRole('link', { name: 'Absen Masuk' })).not.toBeInTheDocument();
  });
});
