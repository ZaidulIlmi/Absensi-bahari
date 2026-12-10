// F-12: hash kode kartu, status lokal, bundel, dan antrean pindai (SB9-F-03, SB9-NF-03, D-46).
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../auth/api';
import { offlineDb, clearOfflineData } from '../offline/db';
import { bundleResponse, SESSION_ID, STUDENTS } from '../test/scanFixtures';
import { findStudent, loadBundle, localStatus, saveBundle, todaysBundles, tokenHash } from './bundle';
import { enqueueScan, pendingScans, SCAN_RESULTS_EVENT, syncScans, type QueuedScan } from './scanQueue';

function queued(n: number, overrides: Partial<QueuedScan> = {}): QueuedScan {
  return {
    client_event_id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    sessionId: SESSION_ID,
    userId: 2,
    student_id: 100 + n,
    qr_token: `tok-${n}`,
    scanned_at: new Date(Date.UTC(2026, 11, 10, 23, 30, n)).toISOString(),
    device_info: 'HP uji',
    ...overrides,
  };
}

describe('tokenHash (D-46)', () => {
  it('sama dengan rumus server sha256("sb9-session:<id>:<kode>")', async () => {
    expect(await tokenHash(12, 'tok-abc')).toBe('5d1468e0cdec40e6c013d258415c4a72cd255b899c3ec4d46ad2142bda4e5bd1');
  });
});

describe('localStatus', () => {
  it('terlambat bila jam:menit sekolah lewat batas (07.00.59 masih hadir)', () => {
    expect(localStatus(new Date('2026-12-11T00:00:59Z'), '07:00', 'Asia/Jakarta')).toBe('hadir');
    expect(localStatus(new Date('2026-12-11T00:01:00Z'), '07:00', 'Asia/Jakarta')).toBe('terlambat');
    expect(localStatus(new Date('2026-12-10T23:30:00Z'), '07:00', 'Asia/Jakarta')).toBe('hadir');
  });
});

describe('bundel offline', () => {
  it('disimpan per sesi dan mencocokkan isi QR lewat hash', async () => {
    await saveBundle(await bundleResponse(), 2);
    const stored = await loadBundle(SESSION_ID);
    expect(stored?.userId).toBe(2);
    expect(stored?.students).toHaveLength(3);
    expect((await findStudent(stored!, STUDENTS[1].token))?.full_name).toBe('Bunga Lestari');
    expect(await findStudent(stored!, 'bukan-kode')).toBeNull();
    expect((await todaysBundles('2026-12-11')).map((b) => b.sessionId)).toEqual([SESSION_ID]);
    expect(await todaysBundles('2026-12-12')).toEqual([]);
  });

  it('kode kartu asli tidak ikut disimpan', async () => {
    await saveBundle(await bundleResponse(), 2);
    const raw = JSON.stringify(await offlineDb.scanBundles.toArray());
    expect(raw).not.toContain('tok-ahmad');
  });

  it('dihapus saat Keluar', async () => {
    await saveBundle(await bundleResponse(), 2);
    await enqueueScan(queued(1));
    await clearOfflineData();
    expect(await loadBundle(SESSION_ID)).toBeUndefined();
    expect(await pendingScans()).toEqual([]);
  });
});

describe('antrean pindai (API-36)', () => {
  it('20 pindaian offline → 20/20 terkirim, antrean kosong', async () => {
    for (let i = 1; i <= 20; i++) await enqueueScan(queued(i));
    const request = vi.fn(async (_path: string, init: { body: { events: { client_event_id: string }[] } }) => ({
      results: init.body.events.map((e) => ({
        client_event_id: e.client_event_id,
        result: 'recorded',
        code: 'recorded',
        message: 'Berhasil',
        student: null,
        attendance: { status: 'hadir', method: 'qr', scanned_at: null },
      })),
    }));
    const results = await syncScans(request);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe(`/student-sessions/${SESSION_ID}/sync`);
    const events = request.mock.calls[0][1].body.events;
    expect(events).toHaveLength(20);
    expect(Object.keys(events[0]).sort()).toEqual(['client_event_id', 'device_info', 'qr_token', 'scanned_at']);
    expect(results).toHaveLength(20);
    expect(await pendingScans()).toEqual([]);
  });

  it('dua pengiriman bersamaan (S04 + OfflineProvider) tidak mengirim pindaian dua kali; hasil disiarkan', async () => {
    await enqueueScan(queued(1));
    await enqueueScan(queued(2));
    const heard: string[] = [];
    const listener = (e: Event) => heard.push(...(e as CustomEvent<{ client_event_id: string }[]>).detail.map((r) => r.client_event_id));
    window.addEventListener(SCAN_RESULTS_EVENT, listener);
    const request = vi.fn(async (_path: string, init: { body: { events: { client_event_id: string }[] } }) => ({
      results: init.body.events.map((e) => ({ client_event_id: e.client_event_id, result: 'recorded', code: 'recorded', message: '', student: null, attendance: null })),
    }));
    const [a, b] = await Promise.all([syncScans(request), syncScans(request, SESSION_ID)]);
    window.removeEventListener(SCAN_RESULTS_EVENT, listener);
    expect(request).toHaveBeenCalledTimes(1);
    expect(a).toHaveLength(2);
    expect(b).toEqual([]);
    expect(heard).toHaveLength(2);
  });

  it('tanpa internet antrean tetap utuh', async () => {
    await enqueueScan(queued(1));
    const request = vi.fn(async () => {
      throw new ApiError(0, 'network_error', 'Gagal: Tidak ada internet');
    });
    expect(await syncScans(request)).toEqual([]);
    expect(await pendingScans()).toHaveLength(1);
  });

  it('dikirim per sesi, maksimal 100 per kiriman', async () => {
    for (let i = 1; i <= 101; i++) await enqueueScan(queued(i));
    await enqueueScan(queued(500, { sessionId: 99 }));
    const request = vi.fn(async (_path: string, init: { body: { events: { client_event_id: string }[] } }) => ({
      results: init.body.events.map((e) => ({ client_event_id: e.client_event_id, result: 'duplicate', code: 'duplicate', message: '', student: null, attendance: null })),
    }));
    await syncScans(request);
    const sizes = request.mock.calls.map((c) => [c[0], c[1].body.events.length]);
    expect(sizes).toEqual([
      [`/student-sessions/${SESSION_ID}/sync`, 100],
      [`/student-sessions/${SESSION_ID}/sync`, 1],
      ['/student-sessions/99/sync', 1],
    ]);
  });

  it('hanya sesi tertentu bila diminta', async () => {
    await enqueueScan(queued(1));
    await enqueueScan(queued(2, { sessionId: 99 }));
    const request = vi.fn(async (_path: string, init: { body: { events: { client_event_id: string }[] } }) => ({
      results: init.body.events.map((e) => ({ client_event_id: e.client_event_id, result: 'rejected', code: 'invalid_code', message: 'Gagal', student: null, attendance: null })),
    }));
    const results = await syncScans(request, 99);
    expect(results.map((r) => r.code)).toEqual(['invalid_code']);
    expect((await pendingScans()).map((s) => s.sessionId)).toEqual([SESSION_ID]);
  });

  it('sesi tidak ditemukan (404) → antrean sesi itu dibuang dengan hasil ditolak', async () => {
    await enqueueScan(queued(1));
    const request = vi.fn(async () => {
      throw new ApiError(404, 'session_not_found', 'Gagal: Sesi absensi tidak ditemukan');
    });
    const results = await syncScans(request);
    expect(results.map((r) => [r.result, r.code])).toEqual([['rejected', 'session_not_found']]);
    expect(await pendingScans()).toEqual([]);
  });
});
