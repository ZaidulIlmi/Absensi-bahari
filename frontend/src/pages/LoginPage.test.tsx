// F-03: layar S01 Halaman Masuk (SB9-F-08, SB9-F-09, SDBM-UI-01, SDBM-UI-03).
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { adminUser, guruUser, kepsekUser, loginReply, mockFetch, storeSession } from '../test/fetchMock';
import { ThemeProvider } from '../theme/ThemeProvider';
import { LoginPage } from './LoginPage';

afterEach(() => vi.unstubAllGlobals());

function Where() {
  const location = useLocation();
  return <p data-testid="lokasi">{location.pathname}</p>;
}

function renderLogin(entry: string | { pathname: string; state: unknown } = '/masuk') {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/masuk" element={<LoginPage />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
  );
}

function fillAndSubmit(username: string, password: string) {
  fireEvent.change(screen.getByLabelText('Username atau NIP'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
}

describe('S01 Halaman Masuk', () => {
  it('menampilkan logo, judul, nama sekolah, isian, dan tombol tema', () => {
    renderLogin();
    expect(screen.getByRole('img', { name: 'Logo SD Bahari Muhammadiyah 9' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(screen.getByText('SD Bahari Muhammadiyah 9')).toBeInTheDocument();
    expect(screen.getByText('Sistem Informasi Kehadiran Terintegrasi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ganti ke mode/ })).toBeInTheDocument();
  });

  it('isian memakai autocomplete yang benar dan wajib diisi', () => {
    renderLogin();
    const username = screen.getByLabelText('Username atau NIP');
    const password = screen.getByLabelText('Kata sandi');
    expect(username).toHaveAttribute('autocomplete', 'username');
    expect(username).toBeRequired();
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).toBeRequired();
  });

  it('tombol tampilkan/sembunyikan kata sandi', () => {
    renderLogin();
    const password = screen.getByLabelText('Kata sandi');
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan kata sandi' }));
    expect(password).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan kata sandi' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('isian kosong tidak dikirim', () => {
    const { fn } = mockFetch({});
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(fn).not.toHaveBeenCalled();
  });

  it.each([
    [adminUser, '/dashboard'],
    [kepsekUser, '/dashboard'],
    [guruUser, '/guru'],
  ])('login berhasil mengarahkan ke beranda sesuai peran (%s.role)', async (user, home) => {
    mockFetch({ 'POST /api/auth/login': loginReply(user) });
    renderLogin();
    fillAndSubmit(user.username, 'rahasia');
    await waitFor(() => expect(screen.getByTestId('lokasi')).toHaveTextContent(home));
  });

  it('kembali ke halaman yang tadi diminta bila perannya boleh', async () => {
    mockFetch({ 'POST /api/auth/login': loginReply(adminUser) });
    renderLogin({ pathname: '/masuk', state: { from: '/laporan' } });
    fillAndSubmit('admin', 'rahasia');
    await waitFor(() => expect(screen.getByTestId('lokasi')).toHaveTextContent('/laporan'));
  });

  it('halaman yang diminta bukan untuk perannya: ke beranda', async () => {
    mockFetch({ 'POST /api/auth/login': loginReply(guruUser) });
    renderLogin({ pathname: '/masuk', state: { from: '/data-master' } });
    fillAndSubmit('pak.budi', 'rahasia');
    await waitFor(() => expect(screen.getByTestId('lokasi')).toHaveTextContent('/guru'));
  });

  it('kredensial salah: pesan merah dari server, kata sandi dikosongkan', async () => {
    mockFetch({
      'POST /api/auth/login': {
        status: 401,
        body: { detail: { code: 'invalid_credentials', message: 'Gagal: Username/NIP atau kata sandi salah' } },
      },
    });
    renderLogin();
    fillAndSubmit('admin', 'salah');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Gagal: Username/NIP atau kata sandi salah');
    expect(alert.className).toMatch(/text-danger/);
    expect(screen.getByLabelText('Kata sandi')).toHaveValue('');
    expect(screen.getByLabelText('Username atau NIP')).toHaveValue('admin');
  });

  it('tombol dinonaktifkan selama memproses', async () => {
    let release!: () => void;
    mockFetch({
      'POST /api/auth/login': () =>
        new Promise((resolve) => {
          release = () => resolve(loginReply(adminUser));
        }),
    });
    renderLogin();
    fillAndSubmit('admin', 'rahasia');
    const button = await screen.findByRole('button', { name: 'Memproses…' });
    expect(button).toBeDisabled();
    release();
    await waitFor(() => expect(screen.getByTestId('lokasi')).toHaveTextContent('/dashboard'));
  });

  it('sudah login: langsung ke beranda', () => {
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    renderLogin();
    expect(screen.getByTestId('lokasi')).toHaveTextContent('/guru');
  });

  it('petunjuk lupa kata sandi', () => {
    renderLogin();
    expect(screen.getByText(/Lupa kata sandi\? Hubungi Admin Tata Usaha/)).toBeInTheDocument();
  });
});
