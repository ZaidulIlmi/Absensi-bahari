// F-11: absen masuk tanpa internet di HP (SB9-F-01, SB9-F-02, SB9-F-07). Mesin wajah browser dan
// kanvas ditiru (diuji sungguhan di src/ml/engine.test.ts dan e2e/offline.spec.ts).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import { CAPTURE_INTERVAL_MS } from '../components/FaceCapture';
import { FaceMismatchError } from '../ml/engine';
import { offlineDb } from '../offline/db';
import { OfflineProvider } from '../offline/OfflineProvider';
import { savePack } from '../offline/pack';
import { enqueue } from '../offline/queue';
import { mockCamera, type CameraMock } from '../test/camera';
import { guruUser, mockFetch, storeSession } from '../test/fetchMock';
import { packResponse, queuedEvent, setOnline } from '../test/offlineFixtures';
import { NEAR } from '../test/teacherFixtures';
import { OfflineCheckInPage } from './OfflineCheckInPage';
import { TeacherCheckInPage } from './TeacherCheckInPage';

const verify = vi.fn();
vi.mock('../offline/browser', () => ({
  dataUrlToRgb: vi.fn(async () => ({ width: 1, height: 1, data: new Uint8ClampedArray(3) })),
  loadFaceEngine: vi.fn(async () => ({ verify })),
}));

let camera: CameraMock | null = null;

function at(iso: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
}

function stubGeolocation(point = NEAR) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { ...point, accuracy: 12 }, timestamp: Date.now() } as unknown as GeolocationPosition) },
  });
}

beforeEach(async () => {
  setOnline(false);
  camera = mockCamera();
  stubGeolocation();
  verify.mockReset();
  at('2026-12-10T23:45:00Z'); // 06.45 WIB tanggal 11
});

afterEach(() => {
  camera?.restore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setOnline(true);
  Reflect.deleteProperty(navigator, 'geolocation');
});

function renderPage(page = <OfflineCheckInPage />) {
  mockFetch({ 'GET /api/auth/me': { body: guruUser } });
  render(
    <ThemeProvider>
    <AuthProvider>
      <OfflineProvider>
        <MemoryRouter>{page}</MemoryRouter>
      </OfflineProvider>
    </AuthProvider>
    </ThemeProvider>,
  );
}

async function takePhoto() {
  const button = await screen.findByRole('button', { name: 'Ambil Foto' });
  fireEvent.click(button);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, CAPTURE_INTERVAL_MS + 50));
  });
}

describe('Absen tanpa internet', () => {
  it('tanpa paket: pesan merah', async () => {
    renderPage();
    expect(await screen.findByText(/Belum ada data absen tanpa internet di HP ini/)).toBeInTheDocument();
  });

  it('berhasil: wajah dicek di HP, absen masuk antrean, pesan kuning', async () => {
    await savePack(await packResponse([Array(128).fill(0.3)]), guruUser.id);
    verify.mockResolvedValue({ liveness: 0.93, similarity: 0.82, embedding: Array(128).fill(0.25), face: {} });
    renderPage();
    expect(await screen.findByText(/Lokasi valid: 30 m dari sekolah/)).toBeInTheDocument();
    await takePhoto();
    expect(await screen.findByText('Tersimpan di HP pukul 06.45 WIB. Absen akan dikirim otomatis saat ada internet.')).toBeInTheDocument();
    const [samples, thresholds] = verify.mock.calls[0].slice(1);
    expect(Array.from(samples[0] as Float32Array)[0]).toBeCloseTo(0.3);
    expect(thresholds).toEqual({ liveness: 0.5, face: 0.6 });
    const [event] = await offlineDb.queue.toArray();
    expect(event).toMatchObject({ nonce: 'off-a', date: '2026-12-11', liveness: 0.93, teacherId: 3, accuracy_m: 12 });
    expect(event.embedding).toHaveLength(128);
    expect(event.captured_at).toBe('2026-12-10T23:45:00.000Z');
    expect(event.latitude).toBeCloseTo(NEAR.latitude, 6);
  });

  it('wajah tidak cocok di HP: pesan merah, tidak masuk antrean', async () => {
    await savePack(await packResponse([Array(128).fill(0.3)]), guruUser.id);
    verify.mockRejectedValue(new FaceMismatchError(0.2));
    renderPage();
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal: Wajah tidak cocok dengan data induk terdaftar');
    expect(await offlineDb.queue.count()).toBe(0);
  });

  it('mesin wajah gagal dimuat: pesan merah umum', async () => {
    await savePack(await packResponse([Array(128).fill(0.3)]), guruUser.id);
    verify.mockRejectedValue(new Error('wasm'));
    renderPage();
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent('Pengenalan wajah di HP tidak bisa dijalankan');
  });

  it('di luar jam absen (05.30): pesan merah tanpa kamera', async () => {
    at('2026-12-10T22:30:00Z');
    await savePack(await packResponse([]), guruUser.id);
    renderPage();
    expect(await screen.findByText('Gagal: Absen masuk hanya pukul 06.00–09.00 WIB')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Kotak kamera' })).not.toBeInTheDocument();
  });

  it('sudah ada absen tanpa internet hari ini: terkunci (kuning)', async () => {
    await savePack(await packResponse([]), guruUser.id);
    await enqueue(queuedEvent());
    renderPage();
    expect(await screen.findByText(/Absen tanpa internet hari ini sudah tersimpan di HP pukul 06\.45 WIB/)).toBeInTheDocument();
  });

  it('paket kedaluwarsa atau tidak mencakup hari ini', async () => {
    await savePack(await packResponse([], { expires_at: '2026-12-10T00:00:00Z' }), guruUser.id);
    renderPage();
    expect(await screen.findByText(/sudah kedaluwarsa/)).toBeInTheDocument();
  });

  it('tidak ada nonce untuk hari ini', async () => {
    await savePack(await packResponse([], { nonces: [{ date: '2026-12-12', nonce: 'off-b' }] }), guruUser.id);
    renderPage();
    expect(await screen.findByText(/tidak mencakup hari ini/)).toBeInTheDocument();
  });

  it('S03 tanpa internet: langsung memakai mode offline tanpa memanggil server', async () => {
    await savePack(await packResponse([]), guruUser.id);
    storeSession(guruUser);
    renderPage(<TeacherCheckInPage />);
    expect(await screen.findByText(/Tidak ada internet\. Absen dicek di HP/)).toBeInTheDocument();
    expect(await screen.findByText(/Lokasi valid/)).toBeInTheDocument();
  });

  it('S03 online tetapi server tidak terjangkau: tombol "Absen tanpa internet"', async () => {
    setOnline(true);
    await savePack(await packResponse([]), guruUser.id);
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser }, 'GET /api/teacher/attendance/today': 'network-error' });
    render(
      <ThemeProvider>
    <AuthProvider>
        <MemoryRouter>
          <TeacherCheckInPage />
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Absen tanpa internet' }));
    expect(await screen.findByText(/Tidak ada internet\. Absen dicek di HP/)).toBeInTheDocument();
  });
});
