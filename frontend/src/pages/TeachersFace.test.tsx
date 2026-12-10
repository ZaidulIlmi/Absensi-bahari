// F-09: Admin TU merekam/mereset wajah guru dari S06 bagian Guru (API-08, API-09).
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { CAPTURE_COUNT, CAPTURE_INTERVAL_MS } from '../components/FaceCapture';
import { mockCamera, type CameraMock } from '../test/camera';
import { adminUser, kepsekUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { DataMasterPage } from './DataMasterPage';

let camera: CameraMock | null = null;

afterEach(() => {
  camera?.restore();
  camera = null;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function teacher(id: number, name: string, face_enrolled: boolean) {
  return {
    id,
    user_id: 100 + id,
    username: `guru.${id}`,
    full_name: name,
    nip: `NIP-${id}`,
    is_active: true,
    face_enrolled,
    face_enrolled_at: face_enrolled ? '2026-12-10T01:00:00Z' : null,
    homeroom_classes: [],
    created_at: '2026-12-01T01:00:00Z',
  };
}

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

function setup(user: object, routes: Routes = {}) {
  storeSession(user);
  camera = mockCamera();
  const list = [teacher(1, 'Ani Lestari', true), teacher(2, 'Budi Santoso', false)];
  const mock = mockFetch({
    'GET /api/auth/me': { body: user },
    'GET /api/admin/teachers': { body: { items: list, total: 2 } },
    ...routes,
  });
  render(
    <AuthProvider>
      <MemoryRouter>
        <DataMasterPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  return mock;
}

const rowOf = async (name: string) =>
  (await within(screen.getByRole('table', { name: /Daftar guru/ })).findByText(name)).closest('tr') as HTMLElement;

describe('S06 Guru — wajah oleh Admin TU', () => {
  it('rekam wajah guru lewat API-08', async () => {
    const { calls } = setup(adminUser, {
      'POST /api/admin/teachers/2/face': {
        body: { face_enrolled: true, face_enrolled_at: '2026-12-10T01:00:00Z', samples: 3, message: 'Berhasil: Data wajah tersimpan' },
      },
    });
    fireEvent.click(within(await rowOf('Budi Santoso')).getByRole('button', { name: 'Rekam wajah Budi Santoso' }));
    const panel = screen.getByRole('region', { name: 'Rekam wajah Budi Santoso' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Nyalakan kamera' }));
    await within(panel).findByRole('button', { name: `Ambil ${CAPTURE_COUNT} foto` });
    vi.useFakeTimers();
    fireEvent.click(within(panel).getByRole('button', { name: `Ambil ${CAPTURE_COUNT} foto` }));
    for (let i = 0; i < CAPTURE_COUNT; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CAPTURE_INTERVAL_MS);
      });
    }
    vi.useRealTimers();
    expect(await screen.findByText('Berhasil: Data wajah Budi Santoso tersimpan')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST');
    expect((post?.body as { photos: string[] }).photos).toHaveLength(3);
  });

  it('reset wajah guru lewat API-09 dengan konfirmasi', async () => {
    const { calls } = setup(adminUser, {
      'DELETE /api/admin/teachers/1/face': { body: { message: 'Berhasil: Data wajah guru direset' } },
    });
    expect(within(await rowOf('Budi Santoso')).queryByRole('button', { name: /Reset wajah/ })).not.toBeInTheDocument();
    fireEvent.click(within(await rowOf('Ani Lestari')).getByRole('button', { name: 'Reset wajah Ani Lestari' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Reset data wajah Ani Lestari?' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Ya, hapus/ }));
    expect(await screen.findByText('Berhasil: Data wajah guru direset')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/admin/teachers/1/face'))).toBe(true);
  });

  it('kepala sekolah tidak melihat tombol rekam/reset wajah', async () => {
    setup(kepsekUser);
    const row = await rowOf('Ani Lestari');
    expect(within(row).queryByRole('button', { name: /wajah/ })).not.toBeInTheDocument();
    expect(row).toHaveTextContent('Sudah direkam');
  });
});
