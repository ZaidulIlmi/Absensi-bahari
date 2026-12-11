// F-03: rute aplikasi — wajib login, beranda per peran, halaman dibatasi per peran (SB9-C-01).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { adminUser, guruUser, kepsekUser, loginReply, mockFetch, storeSession } from './test/fetchMock';
import { teacherReport } from './test/reportFixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

function visit(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

describe('App', () => {
  it('belum login: halaman mana pun diarahkan ke S01', async () => {
    visit('/laporan');
    expect(await screen.findByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/masuk');
  });

  it('login lalu kembali ke halaman yang tadi diminta', async () => {
    mockFetch({ 'POST /api/auth/login': loginReply(adminUser), 'GET /api/reports/teachers': { body: teacherReport() } });
    visit('/laporan');
    fireEvent.change(await screen.findByLabelText('Username atau NIP'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'rahasia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Laporan Rekap Kehadiran' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/laporan');
  });

  it.each([
    [adminUser, '/dashboard', 'Dashboard'],
    [kepsekUser, '/dashboard', 'Dashboard'],
    [guruUser, '/guru', 'Beranda'],
  ])('sudah login (%s.role): / membuka beranda perannya', async (user, path, heading) => {
    storeSession(user);
    mockFetch({ 'GET /api/auth/me': { body: user } });
    visit('/');
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(window.location.pathname).toBe(path);
  });

  it('guru membuka halaman admin: akses ditolak (pesan merah)', async () => {
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    visit('/data-master');
    expect(await screen.findByRole('heading', { level: 1, name: 'Akses ditolak' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Gagal: Anda tidak memiliki akses ke halaman ini');
  });

  it('kepala sekolah boleh melihat data master (Tabel 3.7: R) tapi tidak kartu QR', async () => {
    storeSession(kepsekUser);
    mockFetch({ 'GET /api/auth/me': { body: kepsekUser } });
    visit('/data-master');
    expect(await screen.findByRole('heading', { level: 1, name: 'Data Master' })).toBeInTheDocument();
    window.history.pushState({}, '', '/kartu-qr');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Akses ditolak' })).toBeInTheDocument();
  });

  it('menu menampilkan nama pengguna; tombol Keluar kembali ke S01', async () => {
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    visit('/guru');
    const nav = await screen.findByRole('navigation', { name: 'Menu utama' });
    expect(within(nav).getByText('Budi Santoso')).toBeInTheDocument();
    fireEvent.click(within(nav).getByRole('button', { name: 'Keluar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(window.localStorage.getItem('sb9-auth')).toBeNull();
  });

  it('sesi ditolak server: kembali ke S01 dengan pemberitahuan', async () => {
    storeSession(adminUser);
    mockFetch({
      'GET /api/auth/me': {
        status: 401,
        body: { detail: { code: 'token_expired', message: 'Gagal: Sesi berakhir, silakan masuk lagi' } },
      },
    });
    visit('/dashboard');
    expect(await screen.findByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Perhatian: Sesi berakhir, silakan masuk lagi'),
    );
  });

  it('F-04: kepala sekolah membuka Log Audit (data dari API-22)', async () => {
    storeSession(kepsekUser);
    mockFetch({
      'GET /api/auth/me': { body: kepsekUser },
      'GET /api/admin/audit-logs?limit=25&offset=0': {
        body: { items: [], total: 0, limit: 25, offset: 0, timezone: 'Asia/Jakarta', actions: [] },
      },
    });
    visit('/log-audit');
    expect(await screen.findByRole('heading', { level: 1, name: 'Log Audit' })).toBeInTheDocument();
    expect(await screen.findByText('Belum ada catatan yang cocok dengan filter')).toBeInTheDocument();
  });

  it('halaman pratinjau tema tetap bisa dibuka tanpa login', async () => {
    visit('/pratinjau');
    expect(
      await screen.findByRole('heading', { name: /Sistem Informasi Kehadiran Terintegrasi/ }),
    ).toBeInTheDocument();
  });

  it('alamat tak dikenal setelah login: halaman tidak ditemukan', async () => {
    storeSession(adminUser);
    mockFetch({ 'GET /api/auth/me': { body: adminUser } });
    visit('/tidak-ada');
    expect(await screen.findByRole('heading', { name: 'Halaman tidak ditemukan' })).toBeInTheDocument();
  });
});
