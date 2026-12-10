// F-10: S03 Absensi Guru (SB9-F-01, SB9-F-02, SB9-F-07, SDBM-UI-02, SDBM-UI-03) — API-27, API-29.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { CAPTURE_INTERVAL_MS } from '../components/FaceCapture';
import { mockCamera, type CameraMock } from '../test/camera';
import { guruUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { ATTENDANCE, FAR, NEAR, todayWithNonce } from '../test/teacherFixtures';
import { TeacherCheckInPage } from './TeacherCheckInPage';

let camera: CameraMock | null = null;

afterEach(() => {
  camera?.restore();
  camera = null;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'geolocation');
});

type Routes = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

function stubGeolocation(point: { latitude: number; longitude: number } | null, accuracy = 12, code = 1) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => {
        if (point) ok({ coords: { ...point, accuracy }, timestamp: Date.now() } as unknown as GeolocationPosition);
        else fail({ code, message: 'gagal' } as GeolocationPositionError);
      }),
    },
  });
}

function setup(routes: Routes) {
  storeSession(guruUser);
  camera = mockCamera();
  const mock = mockFetch({ 'GET /api/auth/me': { body: guruUser }, ...routes });
  render(
    <AuthProvider>
      <MemoryRouter>
        <TeacherCheckInPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  return mock;
}

async function takePhoto() {
  const button = await screen.findByRole('button', { name: 'Ambil Foto' });
  vi.useFakeTimers();
  fireEvent.click(button);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(CAPTURE_INTERVAL_MS);
  });
  vi.useRealTimers();
}

const ok = { 'GET /api/teacher/attendance/today': { body: todayWithNonce() } };

describe('S03 Absensi Guru', () => {
  it('lokasi dibaca otomatis; di dalam radius → hijau dan kamera menyala sendiri', async () => {
    stubGeolocation(NEAR);
    setup(ok);
    expect(screen.getByRole('heading', { level: 1, name: 'Absen Masuk' })).toBeInTheDocument();
    expect(await screen.findByText(/Lokasi valid: 30 m dari sekolah \(batas 100 m\)/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Ambil Foto' })).toBeInTheDocument();
    expect(camera?.getUserMedia).toHaveBeenCalled();
  });

  it('berhasil: 1 foto + lokasi + nonce dikirim ke API-29, pesan hijau, layar terkunci', async () => {
    stubGeolocation(NEAR);
    const { calls } = setup({
      ...ok,
      'POST /api/teacher/attendance/check-in': {
        status: 201,
        body: { ...ATTENDANCE, message: 'Berhasil: Absen masuk tercatat pukul 06.45 WIB (Hadir)' },
      },
    });
    await takePhoto();
    expect(await screen.findByText('Berhasil: Absen masuk tercatat pukul 06.45 WIB (Hadir)')).toBeInTheDocument();
    const body = calls.find((c) => c.method === 'POST')?.body as Record<string, unknown>;
    expect(body.nonce).toBe('nonce-1');
    expect(body.latitude).toBeCloseTo(NEAR.latitude, 6);
    expect(body.longitude).toBeCloseTo(NEAR.longitude, 6);
    expect(body.accuracy_m).toBe(12);
    expect(body.photo).toBe('data:image/jpeg;base64,Rk9UTy1');
    expect(String(body.client_event_id)).toMatch(/^[0-9a-f-]{36}$/);
    expect(typeof body.captured_at).toBe('string');
    expect(screen.queryByRole('button', { name: 'Ambil Foto' })).not.toBeInTheDocument();
  });

  it('di luar radius: pesan merah C200, kamera tidak dibuka, bisa coba lagi', async () => {
    stubGeolocation(FAR);
    setup(ok);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Gagal: Anda berada di luar area SD Bahari Muhammadiyah 9 (Radius > 100m). Jarak Anda 250 m.');
    expect(screen.queryByRole('region', { name: 'Kotak kamera' })).not.toBeInTheDocument();
    expect(camera?.getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Ambil Lokasi Lagi' })).toBeInTheDocument();
  });

  it('akurasi GPS buruk: pesan merah', async () => {
    stubGeolocation(NEAR, 180);
    setup(ok);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sinyal GPS kurang akurat (±180 m, batas ±100 m)');
  });

  it('izin lokasi ditolak: minta aktifkan izin', async () => {
    stubGeolocation(null, 0, 1);
    setup(ok);
    expect(await screen.findByRole('alert')).toHaveTextContent('Izin lokasi ditolak');
  });

  it('wajah tidak cocok: pesan merah dari server, nonce baru diambil, bisa ulang', async () => {
    stubGeolocation(NEAR);
    let n = 0;
    const { calls } = setup({
      'GET /api/teacher/attendance/today': () => ({ body: todayWithNonce(`nonce-${++n}`) }),
      'POST /api/teacher/attendance/check-in': {
        status: 422,
        body: { detail: { code: 'face_mismatch', message: 'Gagal: Wajah tidak cocok dengan data induk terdaftar' } },
      },
    });
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Wajah tidak cocok dengan data induk terdaftar');
    expect(calls.filter((c) => c.url.endsWith('/attendance/today'))).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Ambil Foto' })).toBeEnabled();
  });

  it('sudah absen: layar terkunci dengan jam absen (C200 UC-02 2a)', async () => {
    stubGeolocation(NEAR);
    setup({
      'GET /api/teacher/attendance/today': {
        body: { ...todayWithNonce('x'), nonce: null, checked_in: true, attendance: ATTENDANCE },
      },
    });
    expect(await screen.findByText(/Anda sudah absen masuk hari ini pukul 06\.45 WIB/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Kotak kamera' })).not.toBeInTheDocument();
  });

  it('wajah belum direkam: arahkan ke Rekam Wajah', async () => {
    stubGeolocation(NEAR);
    setup({ 'GET /api/teacher/attendance/today': { body: { ...todayWithNonce('x'), nonce: null, face_enrolled: false } } });
    expect(await screen.findByRole('link', { name: 'Rekam Wajah sekarang' })).toHaveAttribute('href', '/guru/wajah');
  });
});
