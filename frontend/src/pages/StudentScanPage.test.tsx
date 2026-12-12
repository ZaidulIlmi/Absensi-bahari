// F-12: S04 Pindai Kartu Siswa (SB9-F-03, SB9-NF-03, SB9-C-02, SDBM-UI-02, SDBM-UI-03, SDBM-UI-04).
// Kamera diganti tombol simulasi; logika pencocokan, antrean, dan API diuji sungguhan.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { saveBundle } from '../scan/bundle';
import { pendingScans } from '../scan/scanQueue';
import { guruUser, mockFetch, storeSession } from '../test/fetchMock';
import { setOnline } from '../test/offlineFixtures';
import {
  bundleResponse,
  counts,
  scanReply,
  SESSION_ID,
  sessionSummary,
  STUDENTS,
  teacherClasses,
} from '../test/scanFixtures';
import { StudentScanPage } from './StudentScanPage';

const feedback = vi.hoisted(() => ({ playFeedback: vi.fn(), unlockAudio: vi.fn() }));
vi.mock('../scan/feedback', () => feedback);

// Kamera tiruan: tombol yang "memindai" isi kotak teks.
vi.mock('../components/QrScanner', () => ({
  QrScanner: ({ onCode, paused }: { onCode: (text: string) => void; paused?: boolean }) => (
    <div role="region" aria-label="Kotak kamera pemindai" data-paused={paused ? 'ya' : 'tidak'}>
      <input aria-label="isi kartu" id="isi-kartu" />
      <button
        type="button"
        onClick={() => onCode((document.getElementById('isi-kartu') as HTMLInputElement).value)}
      >
        simulasi pindai
      </button>
    </div>
  ),
}));

const SESSION_URL = `/api/student-sessions/${SESSION_ID}`;

function Where() {
  const location = useLocation();
  return <p data-testid="lokasi">{location.pathname + location.search}</p>;
}

function renderAt(path: string) {
  storeSession(guruUser);
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/guru/pindai" element={<StudentScanPage />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </AuthProvider>,
  );
}

/** Pesan hasil pindai terakhir (di bawah kamera). */
async function feedbackMessage(role: 'status' | 'alert') {
  const box = await screen.findByTestId('umpan-balik');
  return within(box).findByRole(role);
}

async function scan(text: string) {
  fireEvent.change(screen.getByLabelText('isi kartu'), { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'simulasi pindai' }));
  });
}

beforeEach(() => {
  setOnline(true);
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T23:50:00Z')); // 06.50 WIB
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  feedback.playFeedback.mockClear();
  setOnline(true);
});

describe('S04 pilih kelas', () => {
  it('kelas wali di atas dengan penanda, kelas lain untuk guru pengganti', async () => {
    mockFetch({ 'GET /api/auth/me': { body: guruUser }, 'GET /api/teacher/classes': { body: teacherClasses } });
    renderAt('/guru/pindai');
    expect(screen.getByRole('heading', { level: 1, name: 'Pindai Kartu Siswa' })).toBeInTheDocument();
    const cards = await screen.findAllByRole('article');
    expect(within(cards[0]).getByRole('heading', { name: '4A' })).toBeInTheDocument();
    expect(within(cards[0]).getByText('Kelas wali')).toBeInTheDocument();
    expect(within(cards[0]).getByText('3 siswa')).toBeInTheDocument();
    expect(within(cards[1]).getByText(/Wali kelas: Sari Dewi/)).toBeInTheDocument();
    expect(within(cards[1]).getByText(/Sesi hari ini sudah ditutup/)).toBeInTheDocument();
    expect(within(cards[1]).getByRole('button', { name: 'Lihat hasil 5B' })).toBeInTheDocument();
  });

  it('"Mulai Pindai" membuka sesi (API-33) lalu pindah ke layar pindai', async () => {
    const { calls } = mockFetch({
      'GET /api/auth/me': { body: guruUser },
      'GET /api/teacher/classes': { body: teacherClasses },
      'POST /api/student-sessions/open': { status: 201, body: sessionSummary() },
      [`GET ${SESSION_URL}/offline-bundle`]: { body: await bundleResponse() },
    });
    renderAt('/guru/pindai');
    fireEvent.click(await screen.findByRole('button', { name: 'Mulai Pindai 4A' }));
    await waitFor(() => expect(screen.getByTestId('lokasi')).toHaveTextContent(`/guru/pindai?sesi=${SESSION_ID}`));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ classroom_id: 7 });
    expect(feedback.unlockAudio).toHaveBeenCalled();
    expect(await screen.findByRole('region', { name: 'Kotak kamera pemindai' })).toBeInTheDocument();
  });

  it('tanpa internet: sesi yang sudah diunduh hari ini bisa dilanjutkan', async () => {
    await saveBundle(await bundleResponse(), guruUser.id);
    setOnline(false);
    mockFetch({ 'GET /api/auth/me': 'network-error', 'GET /api/teacher/classes': 'network-error' });
    renderAt('/guru/pindai');
    const resume = await screen.findByRole('button', { name: 'Lanjutkan pindai 4A' });
    expect(screen.getByText(/Tidak ada internet. Lanjutkan sesi yang sudah tersimpan di HP/)).toBeInTheDocument();
    fireEvent.click(resume);
    await waitFor(() => expect(screen.getByTestId('lokasi')).toHaveTextContent(`?sesi=${SESSION_ID}`));
  });
});

describe('S04 pindai kartu', () => {
  async function openSession(routes: Record<string, unknown> = {}, statuses = {}) {
    const bundle = await bundleResponse(statuses);
    return mockFetch({
      'GET /api/auth/me': { body: guruUser },
      [`GET ${SESSION_URL}/offline-bundle`]: { body: bundle },
      [`POST ${SESSION_URL}/sync`]: (init: RequestInit) => ({ body: scanReply(JSON.parse(String(init.body))) }),
      ...(routes as object),
    });
  }

  it('kartu terdaftar → centang hijau, nama + kelas, bunyi, dikirim (API-36), masuk daftar', async () => {
    const { calls } = await openSession();
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    expect(await screen.findByRole('heading', { level: 1, name: /Pindai Kartu Siswa: Kelas 4A/ })).toBeInTheDocument();
    await scan(STUDENTS[0].token);
    const status = await feedbackMessage('status');
    expect(status).toHaveTextContent('Berhasil: Ahmad Fauzi (4A) tercatat Hadir pukul 06.50 WIB');
    expect(status.className).toContain('text-success');
    expect(feedback.playFeedback).toHaveBeenCalledWith('success');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/sync'))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith('/sync'))!.body as { events: Record<string, string>[] };
    expect(sent.events[0].qr_token).toBe(STUDENTS[0].token);
    expect(sent.events[0].scanned_at).toMatch(/^2026-12-10T23:50:0\d\.\d{3}Z$/);
    const scanned = screen.getByRole('list', { name: 'Sudah dipindai' });
    expect(within(scanned).getByText('Ahmad Fauzi')).toBeInTheDocument();
    expect(screen.getByText('Hadir: 1')).toBeInTheDocument();
    expect(screen.getByText('Belum: 2')).toBeInTheDocument();
    await waitFor(async () => expect(await pendingScans()).toEqual([]));
  });

  // F-19 (SB9-NF-15): Safari 15.0–15.3 / iOS 14–15.3 belum punya crypto.randomUUID.
  it('peramban tanpa crypto.randomUUID → pindai tetap tercatat dengan id kejadian cadangan', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto), subtle: crypto.subtle });
    const { calls } = await openSession();
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    await screen.findByRole('heading', { level: 1, name: /Pindai Kartu Siswa: Kelas 4A/ });
    await scan(STUDENTS[0].token);
    expect(await feedbackMessage('status')).toHaveTextContent('Berhasil: Ahmad Fauzi (4A) tercatat Hadir');
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/sync'))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith('/sync'))!.body as { events: Record<string, string>[] };
    expect(sent.events[0].client_event_id).toMatch(/^[0-9a-f]{32}$/);
  });

  it('kode tidak terdaftar → alert merah C200, tidak dicatat, nada gagal', async () => {
    const { calls } = await openSession();
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    await screen.findByRole('region', { name: 'Kotak kamera pemindai' });
    await scan('kartu-palsu');
    const alert = await feedbackMessage('alert');
    expect(alert).toHaveTextContent('Gagal: Kode barcode tidak valid atau tidak terdaftar');
    expect(alert.className).toContain('text-danger');
    expect(feedback.playFeedback).toHaveBeenCalledWith('error');
    expect(calls.some((c) => c.url.endsWith('/sync'))).toBe(false);
  });

  it('siswa sudah tercatat → peringatan kuning "sudah tercatat" (UC-03 6e–6f)', async () => {
    await openSession({}, { 101: 'hadir' });
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    await screen.findByRole('region', { name: 'Kotak kamera pemindai' });
    await scan(STUDENTS[0].token);
    const status = await feedbackMessage('status');
    expect(status).toHaveTextContent('Peringatan: Ahmad Fauzi sudah tercatat Hadir');
    expect(status.className).toContain('text-warning');
    expect(feedback.playFeedback).toHaveBeenCalledWith('warning');
  });

  it('server menolak → status lokal dibatalkan dan pesan merah dari server', async () => {
    await openSession({
      [`POST ${SESSION_URL}/sync`]: (init: RequestInit) => ({
        body: scanReply(JSON.parse(String(init.body)), 'rejected', 'session_closed', 'Gagal: Sesi kelas ini sudah ditutup. Ubah status lewat daftar sesi.'),
      }),
    });
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    await screen.findByRole('region', { name: 'Kotak kamera pemindai' });
    await scan(STUDENTS[0].token);
    expect(await feedbackMessage('alert')).toHaveTextContent('Gagal: Sesi kelas ini sudah ditutup');
    await waitFor(() => expect(screen.getByText('Belum: 3')).toBeInTheDocument());
  });

  it('tanpa internet: tersimpan di HP (kuning), lalu terkirim otomatis saat online', async () => {
    await saveBundle(await bundleResponse(), guruUser.id);
    setOnline(false);
    const { calls } = mockFetch({
      'GET /api/auth/me': 'network-error',
      [`GET ${SESSION_URL}/offline-bundle`]: 'network-error',
      [`POST ${SESSION_URL}/sync`]: (init: RequestInit) => ({ body: scanReply(JSON.parse(String(init.body))) }),
    });
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    expect(await screen.findByText(/Tidak ada internet/)).toBeInTheDocument();
    await scan(STUDENTS[0].token);
    await scan(STUDENTS[1].token);
    const status = await feedbackMessage('status');
    expect(status).toHaveTextContent('Tersimpan di HP: Bunga Lestari (4A) tercatat Hadir');
    expect(status.className).toContain('text-warning');
    expect(feedback.playFeedback).toHaveBeenLastCalledWith('success');
    expect(await pendingScans()).toHaveLength(2);
    expect(screen.getByText('2 pindaian menunggu internet')).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/sync'))).toBe(false);

    setOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(async () => expect(await pendingScans()).toEqual([]));
    const sent = calls.filter((c) => c.url.endsWith('/sync')).flatMap((c) => (c.body as { events: unknown[] }).events);
    expect(sent).toHaveLength(2);
    await waitFor(() => expect(screen.queryByText(/menunggu internet/)).not.toBeInTheDocument());
  });

  it('tanpa internet dan sesi belum pernah diunduh → pesan jelas', async () => {
    setOnline(false);
    mockFetch({ 'GET /api/auth/me': 'network-error', [`GET ${SESSION_URL}/offline-bundle`]: 'network-error' });
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    expect(await screen.findByText(/Sesi ini belum tersimpan di HP/)).toBeInTheDocument();
  });

  it('ubah status manual (API-37) untuk siswa yang lupa membawa kartu', async () => {
    const { calls } = await openSession({
      [`PATCH ${SESSION_URL}/attendance/103`]: {
        body: { student_id: 103, nis: '2026003', full_name: 'Citra Ayu', status: 'sakit', method: 'manual', scanned_at: null, scanned_by: 'Budi Santoso', note: null },
      },
    });
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    const select = await screen.findByRole('combobox', { name: 'Status Citra Ayu' });
    await act(async () => {
      fireEvent.change(select, { target: { value: 'sakit' } });
    });
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'sakit' });
    expect(await screen.findByText('Status Citra Ayu diubah menjadi Sakit')).toBeInTheDocument();
    expect(screen.getByText('Sakit: 1')).toBeInTheDocument();
  });

  it('tutup sesi: konfirmasi jumlah belum dipindai → API-38 → yang belum jadi Alpa', async () => {
    const closed = sessionSummary({ status: 'closed', closed_at: '2026-12-11T01:00:00Z', counts: counts({ alpa: 3, belum: 0 }) });
    const openBundle = await bundleResponse();
    const closedBundle = await bundleResponse({ 101: 'alpa', 102: 'alpa', 103: 'alpa' }, { session: closed });
    let isClosed = false;
    const { calls } = mockFetch({
      'GET /api/auth/me': { body: guruUser },
      [`GET ${SESSION_URL}/offline-bundle`]: () => ({ body: isClosed ? closedBundle : openBundle }),
      [`POST ${SESSION_URL}/close`]: () => {
        isClosed = true;
        return { body: { ...closed, auto_marked: 3 } };
      },
    });
    renderAt(`/guru/pindai?sesi=${SESSION_ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Tutup Sesi' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('3 siswa belum dipindai akan ditandai Alpa');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, tutup sesi' }));
    });
    expect(await screen.findByText('Sesi ditutup. 3 siswa yang belum dipindai ditandai Alpa.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/close'))).toBe(true);
    await waitFor(() => expect(screen.getByText('Alpa: 3')).toBeInTheDocument());
    expect(screen.queryByRole('region', { name: 'Kotak kamera pemindai' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tutup Sesi' })).not.toBeInTheDocument();
  });
});
