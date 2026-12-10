// F-03: status login di aplikasi (SB9-F-08). Token disimpan, diperiksa ulang, dan dihapus saat habis.
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminUser, guruUser, loginReply, mockFetch, storeSession } from '../test/fetchMock';
import { AuthProvider, useAuth } from './AuthProvider';
import { loadSession } from './session';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

let auth: ReturnType<typeof useAuth>;

function Probe() {
  auth = useAuth();
  return (
    <div>
      <p>pengguna: {auth.user?.username ?? '-'}</p>
      <p>pemberitahuan: {auth.notice ?? '-'}</p>
    </div>
  );
}

const renderAuth = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );

describe('AuthProvider', () => {
  it('useAuth di luar provider melempar error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/AuthProvider/);
    spy.mockRestore();
  });

  it('awalnya belum login', () => {
    renderAuth();
    expect(screen.getByText('pengguna: -')).toBeInTheDocument();
  });

  it('login menyimpan token dan pengguna', async () => {
    const { calls } = mockFetch({ 'POST /api/auth/login': loginReply(adminUser) });
    renderAuth();
    let returned;
    await act(async () => {
      returned = await auth.login('admin', 'rahasia');
    });
    expect(returned).toEqual(adminUser);
    expect(calls[0].body).toEqual({ username: 'admin', password: 'rahasia' });
    expect(screen.getByText('pengguna: admin')).toBeInTheDocument();
    expect(loadSession()?.token).toBe('token-admin');
    const expiresAt = loadSession()!.expiresAt;
    expect(expiresAt - Date.now()).toBeGreaterThan(28_790_000);
  });

  it('login gagal melempar ApiError dan tetap belum login', async () => {
    mockFetch({
      'POST /api/auth/login': {
        status: 401,
        body: { detail: { code: 'invalid_credentials', message: 'Gagal: Username/NIP atau kata sandi salah' } },
      },
    });
    renderAuth();
    await act(async () => {
      await expect(auth.login('admin', 'x')).rejects.toThrow('Gagal: Username/NIP atau kata sandi salah');
    });
    expect(screen.getByText('pengguna: -')).toBeInTheDocument();
    expect(loadSession()).toBeNull();
  });

  it('keluar menghapus sesi', async () => {
    storeSession(adminUser);
    mockFetch({ 'GET /api/auth/me': { body: adminUser } });
    renderAuth();
    expect(screen.getByText('pengguna: admin')).toBeInTheDocument();
    act(() => auth.logout());
    expect(screen.getByText('pengguna: -')).toBeInTheDocument();
    expect(loadSession()).toBeNull();
  });

  it('sesi tersimpan langsung dipakai lalu diperbarui dari /auth/me', async () => {
    storeSession({ ...guruUser, full_name: 'Nama Lama' });
    const { calls } = mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    renderAuth();
    expect(screen.getByText('pengguna: pak.budi')).toBeInTheDocument();
    await waitFor(() => expect(auth.user?.full_name).toBe('Budi Santoso'));
    expect(calls[0].headers.authorization).toBe('Bearer token-tersimpan');
    expect(loadSession()?.user.full_name).toBe('Budi Santoso');
  });

  it('token ditolak server (401): keluar dengan pemberitahuan', async () => {
    storeSession(adminUser);
    mockFetch({
      'GET /api/auth/me': {
        status: 401,
        body: { detail: { code: 'token_expired', message: 'Gagal: Sesi berakhir, silakan masuk lagi' } },
      },
    });
    renderAuth();
    await waitFor(() => expect(screen.getByText('pengguna: -')).toBeInTheDocument());
    expect(screen.getByText('pemberitahuan: Sesi berakhir, silakan masuk lagi')).toBeInTheDocument();
    expect(loadSession()).toBeNull();
  });

  it('tanpa internet: sesi tersimpan tetap dipakai', async () => {
    storeSession(adminUser);
    mockFetch({ 'GET /api/auth/me': 'network-error' });
    renderAuth();
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.getByText('pengguna: admin')).toBeInTheDocument();
    expect(loadSession()).not.toBeNull();
  });

  it('keluar otomatis saat masa berlaku token habis', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    storeSession(adminUser, 'token-pendek', 5_000);
    mockFetch({ 'GET /api/auth/me': { body: adminUser } });
    renderAuth();
    expect(screen.getByText('pengguna: admin')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(5_100);
    });
    expect(screen.getByText('pengguna: -')).toBeInTheDocument();
    expect(screen.getByText('pemberitahuan: Sesi berakhir, silakan masuk lagi')).toBeInTheDocument();
  });

  it('request: memakai token dan keluar bila 401', async () => {
    storeSession(adminUser);
    mockFetch({
      'GET /api/auth/me': { body: adminUser },
      'GET /api/rahasia': { status: 401, body: { detail: { code: 'invalid_token', message: 'Gagal: Sesi tidak sah' } } },
      'GET /api/boleh': { body: { isi: 1 } },
    });
    renderAuth();
    await act(async () => {
      await expect(auth.request('/boleh')).resolves.toEqual({ isi: 1 });
    });
    await act(async () => {
      await expect(auth.request('/rahasia')).rejects.toThrow('Gagal: Sesi tidak sah');
    });
    expect(screen.getByText('pengguna: -')).toBeInTheDocument();
  });

  it('F-13 download: berkas dengan token, keluar bila 401', async () => {
    storeSession(adminUser);
    const { calls } = mockFetch({
      'GET /api/auth/me': { body: adminUser },
      'GET /api/kartu.pdf': { raw: '%PDF', headers: { 'Content-Disposition': 'attachment; filename="kartu.pdf"' } },
      'GET /api/rahasia.pdf': { status: 401, body: { detail: { code: 'invalid_token', message: 'Gagal: Sesi tidak sah' } } },
    });
    renderAuth();
    await act(async () => {
      const file = await auth.download('/kartu.pdf');
      expect(file.filename).toBe('kartu.pdf');
    });
    expect(calls.find((c) => c.url.endsWith('/kartu.pdf'))?.headers.authorization).toBe('Bearer token-tersimpan');
    await act(async () => {
      await expect(auth.download('/rahasia.pdf')).rejects.toThrow('Gagal: Sesi tidak sah');
    });
    expect(screen.getByText('pengguna: -')).toBeInTheDocument();
  });

  it('login menghapus pemberitahuan lama', async () => {
    storeSession(adminUser);
    mockFetch({
      'GET /api/auth/me': { status: 401, body: { detail: { code: 'token_expired', message: 'Gagal: Sesi berakhir' } } },
      'POST /api/auth/login': loginReply(adminUser),
    });
    renderAuth();
    await waitFor(() => expect(auth.notice).toBe('Sesi berakhir'));
    await act(async () => {
      await auth.login('admin', 'x');
    });
    expect(auth.notice).toBeNull();
  });
});
