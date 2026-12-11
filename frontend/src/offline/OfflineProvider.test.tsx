// F-11: penyiapan paket offline, sinkronisasi otomatis saat online, status di S02, link di S01,
// dan "Keluar" menghapus data offline (SB9-NF-05, SB9-NF-07).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import { RequireAuth } from '../auth/guards';
import { LoginPage } from '../pages/LoginPage';
import { guruUser, mockFetch, storeSession, type MockReply } from '../test/fetchMock';
import { packResponse, queuedEvent, setOnline } from '../test/offlineFixtures';
import { offlineDb } from './db';
import { OfflineProvider } from './OfflineProvider';
import { OfflineStatusCard } from './OfflineStatusCard';
import { loadPack, savePack } from './pack';
import { enqueue, pendingEvents } from './queue';
import { Route, Routes } from 'react-router';

type Routes_ = Record<string, MockReply | ((init: RequestInit) => MockReply)>;

beforeEach(() => {
  setOnline(true);
  vi.stubGlobal('caches', { open: vi.fn(async () => ({ match: vi.fn(async () => new Response('x')), put: vi.fn() })) });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setOnline(true);
});

function renderCard(routes: Routes_, user: object | null = guruUser) {
  if (user) storeSession(user);
  const mock = mockFetch({ 'GET /api/auth/me': { body: user }, ...routes });
  render(
    <ThemeProvider>
    <AuthProvider>
      <OfflineProvider>
        <MemoryRouter>
          <OfflineStatusCard />
        </MemoryRouter>
      </OfflineProvider>
    </AuthProvider>
    </ThemeProvider>,
  );
  return mock;
}

describe('OfflineProvider', () => {
  it('guru online: paket offline diunduh dan disimpan, status siap', async () => {
    const pack = await packResponse([Array(128).fill(0.2)]);
    const { calls } = renderCard({ 'GET /api/teacher/offline-pack': { body: pack } });
    expect(await screen.findByText(/Siap dipakai tanpa internet sampai Jumat, 18 Desember 2026/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/teacher/offline-pack'))).toBe(true);
    const stored = await loadPack();
    expect(stored?.teacherId).toBe(3);
    expect(stored?.userId).toBe(guruUser.id);
  });

  it('antrean dikirim otomatis saat online; hasil ditampilkan (hijau diterima, merah ditolak)', async () => {
    // Jam dipatok ke hari sesudah paket dibuat (fixture 11-12-2026) agar paket pasti diperbarui;
    // tanpa ini tes gagal bila dijalankan tepat pada 11-12-2026 (paket masih dianggap baru).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T01:00:00Z'));
    await savePack(await packResponse([]), guruUser.id);
    const ok = queuedEvent();
    const bad = queuedEvent({ date: '2026-12-12', nonce: 'off-b' });
    await enqueue(ok);
    await enqueue(bad);
    const pack = await packResponse([]);
    const { calls } = renderCard({
      'GET /api/teacher/offline-pack': { body: pack },
      'POST /api/teacher/attendance/sync': {
        body: {
          results: [
            { client_event_id: ok.client_event_id, result: 'accepted', code: 'accepted', message: 'Berhasil: Absen tanpa internet pukul 06.45 WIB tersimpan (Hadir)', attendance: null },
            { client_event_id: bad.client_event_id, result: 'rejected', code: 'outside_radius', message: 'Gagal: Anda berada di luar area sekolah', attendance: null },
          ],
        },
      },
    });
    expect(await screen.findByText('Berhasil: Absen tanpa internet pukul 06.45 WIB tersimpan (Hadir)')).toBeInTheDocument();
    expect(screen.getByText('Absen tanpa internet 12 Desember 2026 ditolak: Anda berada di luar area sekolah')).toBeInTheDocument();
    expect(await pendingEvents()).toEqual([]);
    const syncCall = calls.findIndex((c) => c.url.endsWith('/attendance/sync'));
    const packCall = calls.findIndex((c) => c.url.endsWith('/offline-pack'));
    expect(syncCall).toBeLessThan(packCall); // kirim antrean dulu, baru perbarui paket
  });

  // F-19 (SB9-NF-15, D-53): onnxruntime-web butuh WebAssembly SIMD (iOS 16.4+, Chrome 91+, Firefox 89+).
  it('perangkat tanpa WebAssembly SIMD: paket tidak diunduh, pesan kuning jelas', async () => {
    const validate = vi.spyOn(WebAssembly, 'validate').mockReturnValue(false);
    try {
      const { calls } = renderCard({ 'GET /api/teacher/offline-pack': { body: await packResponse([]) } });
      expect(
        await screen.findByText(
          'HP ini belum bisa absen tanpa internet (perlu iOS 16.4 atau lebih baru, atau Chrome versi terbaru). Absen saat ada internet tetap bisa.',
        ),
      ).toBeInTheDocument();
      expect(calls.some((c) => c.url.endsWith('/teacher/offline-pack'))).toBe(false);
    } finally {
      validate.mockRestore();
    }
  });

  it('tanpa internet: tidak memanggil server, antrean ditampilkan menunggu', async () => {
    setOnline(false);
    await savePack(await packResponse([]), guruUser.id);
    await enqueue(queuedEvent());
    const { calls } = renderCard({});
    expect(await screen.findByText(/1 absen tanpa internet menunggu dikirim/)).toBeInTheDocument();
    expect(calls.filter((c) => c.url.includes('/teacher/'))).toHaveLength(0);
  });

  it('koneksi kembali: antrean langsung dikirim', async () => {
    setOnline(false);
    await savePack(await packResponse([]), guruUser.id);
    const event = queuedEvent();
    await enqueue(event);
    renderCard({
      'GET /api/teacher/offline-pack': { body: await packResponse([]) },
      'POST /api/teacher/attendance/sync': {
        body: { results: [{ client_event_id: event.client_event_id, result: 'accepted', code: 'accepted', message: 'Berhasil: terkirim', attendance: null }] },
      },
    });
    await screen.findByText(/menunggu dikirim/);
    setOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByText('Berhasil: terkirim')).toBeInTheDocument();
  });

  it('wajah belum direkam: status kuning', async () => {
    renderCard({
      'GET /api/teacher/offline-pack': { status: 409, body: { detail: { code: 'face_not_enrolled', message: 'Gagal: Wajah belum direkam' } } },
    });
    expect(await screen.findByText('Rekam wajah dulu agar bisa absen tanpa internet.')).toBeInTheDocument();
  });

  it('HP dipakai akun lain: data offline akun sebelumnya dihapus', async () => {
    await savePack(await packResponse([]), 999);
    await enqueue(queuedEvent());
    renderCard({ 'GET /api/teacher/offline-pack': { body: await packResponse([]) } });
    await waitFor(async () => expect((await loadPack())?.userId).toBe(guruUser.id));
    expect(await pendingEvents()).toEqual([]);
  });

  it('gagal menyiapkan (bukan masalah jaringan): pesan merah', async () => {
    renderCard({ 'GET /api/teacher/offline-pack': { status: 500, body: {} } });
    expect(await screen.findByText(/Data absen tanpa internet belum bisa disiapkan/)).toBeInTheDocument();
  });
});

describe('Keluar dan halaman masuk', () => {
  it('"Keluar" menghapus paket dan antrean dari HP', async () => {
    setOnline(false);
    await savePack(await packResponse([]), guruUser.id);
    await enqueue(queuedEvent());
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser } });
    render(
      <ThemeProvider>
    <AuthProvider>
        <OfflineProvider>
          <MemoryRouter initialEntries={['/guru']}>
            <Routes>
              <Route path="/masuk" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route path="/guru" element={<p>beranda</p>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </OfflineProvider>
      </AuthProvider>
    </ThemeProvider>,
    );
    fireEvent.click((await screen.findAllByRole('button', { name: 'Keluar' }))[0]);
    expect(await screen.findByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(await loadPack()).toBeNull();
    expect(await offlineDb.queue.count()).toBe(0);
    expect(screen.queryByRole('link', { name: 'Absen tanpa internet' })).not.toBeInTheDocument();
  });

  it('S01: tombol "Absen tanpa internet" bila HP punya paket offline', async () => {
    await savePack(await packResponse([]), guruUser.id);
    mockFetch({});
    render(
      <ThemeProvider>
    <AuthProvider>
        <OfflineProvider>
          <MemoryRouter>
            <LoginPage />
          </MemoryRouter>
        </OfflineProvider>
      </AuthProvider>
    </ThemeProvider>,
    );
    expect(await screen.findByRole('link', { name: 'Absen tanpa internet' })).toHaveAttribute('href', '/absen-offline');
  });
});

describe('S02 tanpa internet', () => {
  it('Beranda tetap menampilkan tombol Absen Masuk dan antrean saat API tidak terjangkau', async () => {
    const { TeacherHomePage } = await import('../pages/TeacherHomePage');
    setOnline(false);
    await savePack(await packResponse([]), guruUser.id);
    await enqueue(queuedEvent());
    storeSession(guruUser);
    mockFetch({ 'GET /api/auth/me': { body: guruUser }, 'GET /api/teacher/me': 'network-error' });
    render(
      <ThemeProvider>
        <AuthProvider>
          <OfflineProvider>
            <MemoryRouter>
              <TeacherHomePage />
            </MemoryRouter>
          </OfflineProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText(/Tidak ada internet\. Anda tetap bisa absen tanpa internet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Absen Masuk' })).toHaveAttribute('href', '/guru/absen');
    expect(await screen.findByText(/1 absen tanpa internet menunggu dikirim/)).toBeInTheDocument();
  });
});
