// F-03: Akun Saya — profil dan ganti kata sandi sendiri (API-02, API-03; SB9-F-08).
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { guruUser, mockFetch, storeSession } from '../test/fetchMock';
import { AccountPage } from './AccountPage';

afterEach(() => vi.unstubAllGlobals());

function renderAccount() {
  return render(
    <AuthProvider>
      <MemoryRouter>
        <AccountPage />
      </MemoryRouter>
    </AuthProvider>,
  );
}

function submit(current: string, next: string, confirm = next) {
  fireEvent.change(screen.getByLabelText('Kata sandi lama'), { target: { value: current } });
  fireEvent.change(screen.getByLabelText('Kata sandi baru'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Ulangi kata sandi baru'), { target: { value: confirm } });
  fireEvent.click(screen.getByRole('button', { name: 'Simpan kata sandi' }));
}

describe('Akun Saya', () => {
  it('menampilkan profil pengguna', () => {
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    renderAccount();
    expect(screen.getByRole('heading', { level: 1, name: 'Akun Saya' })).toBeInTheDocument();
    expect(screen.getByText('Budi Santoso')).toBeInTheDocument();
    expect(screen.getByText('pak.budi')).toBeInTheDocument();
    expect(screen.getByText('Guru')).toBeInTheDocument();
    expect(screen.getByText('1987')).toBeInTheDocument();
    expect(screen.getByText('NBM')).toBeInTheDocument();
    expect(screen.queryByText('NIP')).not.toBeInTheDocument();
  });

  it('ganti kata sandi berhasil: pesan hijau dan isian dikosongkan', async () => {
    storeSession(guruUser);
    const { calls } = mockFetch({
      'GET /api/auth/me': { body: guruUser },
      'POST /api/auth/change-password': { body: { message: 'Berhasil: Kata sandi sudah diganti' } },
    });
    renderAccount();
    submit('lama-123', 'baru-12345');
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Berhasil: Kata sandi sudah diganti');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      current_password: 'lama-123',
      new_password: 'baru-12345',
    });
    expect(screen.getByLabelText('Kata sandi baru')).toHaveValue('');
  });

  it('ulangan kata sandi tidak sama: ditolak tanpa memanggil server', async () => {
    storeSession(guruUser);
    const { calls } = mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    renderAccount();
    submit('lama-123', 'baru-12345', 'baru-99999');
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Ulangan kata sandi baru tidak sama');
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('kata sandi baru kurang dari 8 karakter: ditolak di perangkat', async () => {
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    renderAccount();
    submit('lama-123', 'pendek');
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Kata sandi baru minimal 8 karakter');
  });

  it('kata sandi lama salah: pesan merah dari server', async () => {
    storeSession(guruUser);
    mockFetch({
      'GET /api/auth/me': { body: guruUser },
      'POST /api/auth/change-password': {
        status: 400,
        body: { detail: { code: 'wrong_current_password', message: 'Gagal: Kata sandi lama salah' } },
      },
    });
    renderAccount();
    submit('salah', 'baru-12345');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Gagal: Kata sandi lama salah'));
  });
});
