// F-09: halaman Rekam Wajah guru (SB9-F-09, SDBM-UI-04) — API-02 status, API-25 rekam, API-26 hapus.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { CAPTURE_COUNT, CAPTURE_INTERVAL_MS } from '../components/FaceCapture';
import { mockCamera, type CameraMock } from '../test/camera';
import { guruUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { FaceEnrollPage } from './FaceEnrollPage';

let camera: CameraMock | null = null;

afterEach(() => {
  camera?.restore();
  camera = null;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const NOT_ENROLLED = { ...guruUser, face_enrolled: false, face_enrolled_at: null };
const ENROLLED = { ...guruUser, face_enrolled: true, face_enrolled_at: '2026-12-10T01:00:00Z' };

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

function setup(me: object, routes: Routes = {}) {
  storeSession(guruUser);
  camera = mockCamera();
  const mock = mockFetch({ 'GET /api/auth/me': { body: me }, ...routes });
  render(
    <AuthProvider>
      <MemoryRouter>
        <FaceEnrollPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  return mock;
}

async function captureAll() {
  fireEvent.click(screen.getByRole('button', { name: 'Nyalakan kamera' }));
  await screen.findByRole('button', { name: `Ambil ${CAPTURE_COUNT} foto` });
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole('button', { name: `Ambil ${CAPTURE_COUNT} foto` }));
  for (let i = 0; i < CAPTURE_COUNT; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CAPTURE_INTERVAL_MS);
    });
  }
  vi.useRealTimers();
}

describe('Rekam Wajah (guru)', () => {
  it('belum direkam: peringatan kuning dan kamera', async () => {
    setup(NOT_ENROLLED);
    expect(screen.getByRole('heading', { level: 1, name: 'Rekam Wajah' })).toBeInTheDocument();
    expect(await screen.findByText(/Wajah Anda belum direkam/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Kotak kamera' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hapus data wajah saya' })).not.toBeInTheDocument();
  });

  it('rekam: 3 foto dikirim ke API-25, status berubah menjadi sudah direkam', async () => {
    let me: object = NOT_ENROLLED;
    const { calls } = setup(NOT_ENROLLED, {
      'GET /api/auth/me': () => ({ body: me }),
      'POST /api/teacher/face/enroll': () => {
        me = ENROLLED;
        return {
          body: { face_enrolled: true, face_enrolled_at: '2026-12-10T01:00:00Z', samples: 3, message: 'Berhasil: Data wajah tersimpan' },
        };
      },
    });
    await screen.findByText(/Wajah Anda belum direkam/);
    await captureAll();
    expect(await screen.findByText('Berhasil: Data wajah tersimpan')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST');
    expect((post?.body as { photos: string[] }).photos).toHaveLength(3);
    expect(await screen.findByText(/Wajah sudah direkam/)).toHaveTextContent('WIB');
  });

  it('sudah direkam: bisa hapus data wajah sendiri (API-26) dengan konfirmasi', async () => {
    let me: object = ENROLLED;
    const { calls } = setup(ENROLLED, {
      'GET /api/auth/me': () => ({ body: me }),
      'DELETE /api/teacher/face': () => {
        me = NOT_ENROLLED;
        return { body: { message: 'Berhasil: Data wajah dihapus' } };
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Hapus data wajah saya' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Hapus data wajah Anda?' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Ya, hapus/ }));
    expect(await screen.findByText('Berhasil: Data wajah dihapus')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
    expect(await screen.findByText(/Wajah Anda belum direkam/)).toBeInTheDocument();
  });
});
