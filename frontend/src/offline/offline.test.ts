// F-11 (SB9-F-01, SB9-F-02, SB9-NF-05, SB9-NF-07): paket offline, antrean absen, sinkronisasi.
// IndexedDB tiruan (fake-indexeddb), WebCrypto asli, Cache Storage tiruan.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../auth/api';
import { offlineDb, clearOfflineData } from './db';
import { packResponse, queuedEvent, TEACHER_ID as TEACHER } from '../test/offlineFixtures';
import { decryptSamples, ensureModels, loadPack, modelBytes, packNeedsRefresh, savePack, schoolClock } from './pack';
import { enqueue, pendingEvents, syncQueue } from './queue';

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fakeCaches() {
  const store = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (url: string) => store.get(url)?.clone()),
    put: vi.fn(async (url: string, response: Response) => void store.set(url, response)),
  };
  vi.stubGlobal('caches', { open: vi.fn(async () => cache), delete: vi.fn(async () => store.clear()) });
  return { store, cache };
}

const event = queuedEvent;

beforeEach(async () => {
  await clearOfflineData();
});

afterEach(() => vi.unstubAllGlobals());

describe('paket offline', () => {
  it('disimpan dengan kunci tidak bisa diekspor; embedding dibuka hanya untuk guru itu', async () => {
    const vector = Array.from({ length: 128 }, (_, i) => (i % 7) / 10);
    await savePack(await packResponse([vector]), 2);
    const pack = await loadPack();
    expect(pack?.teacherId).toBe(TEACHER);
    expect(pack?.userId).toBe(2);
    expect(pack?.key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', pack!.key)).rejects.toThrow();
    const [decoded] = await decryptSamples(pack!);
    expect(Array.from(decoded).map((v) => Math.round(v * 10) / 10)).toEqual(vector);
    await expect(decryptSamples({ ...pack!, teacherId: 99 })).rejects.toThrow();
  });

  it('perlu diperbarui bila belum ada, dibuat hari sebelumnya, atau hampir kedaluwarsa', async () => {
    expect(packNeedsRefresh(null, new Date('2026-12-11T01:00:00Z'))).toBe(true);
    await savePack(await packResponse([]), 2);
    const pack = (await loadPack())!;
    expect(packNeedsRefresh(pack, new Date('2026-12-11T05:00:00Z'))).toBe(false); // hari sama (WIB)
    expect(packNeedsRefresh(pack, new Date('2026-12-11T18:00:00Z'))).toBe(true); // 12 Des WIB
  });

  it('jam sekolah dari zona paket', () => {
    expect(schoolClock(new Date('2026-12-10T23:45:00Z'), 'Asia/Jakarta')).toEqual({ date: '2026-12-11', minutes: 6 * 60 + 45 });
  });

  it('model diunduh sekali, dicek SHA-256, lalu dibaca dari cache', async () => {
    const { cache } = fakeCaches();
    const bytes = new Uint8Array(new ArrayBuffer(4));
    bytes.set([1, 2, 3, 4]);
    const models = [{ key: 'detector' as const, filename: 'a.onnx', sha256: await sha256(bytes), url: '/models/a.onnx' }];
    const fetcher = vi.fn(async () => new Response(bytes));
    await ensureModels(models, fetcher);
    await ensureModels(models, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(cache.put).toHaveBeenCalledTimes(1);
    expect(Array.from(new Uint8Array(await modelBytes(models[0], fetcher)))).toEqual([1, 2, 3, 4]);
  });

  it('model dengan hash berbeda ditolak dan tidak disimpan', async () => {
    const { cache } = fakeCaches();
    const models = [{ key: 'detector' as const, filename: 'a.onnx', sha256: '0'.repeat(64), url: '/models/a.onnx' }];
    await expect(ensureModels(models, async () => new Response(new Uint8Array([9])))).rejects.toThrow(/SHA-256/);
    expect(cache.put).not.toHaveBeenCalled();
  });
});

describe('antrean dan sinkronisasi (API-30)', () => {
  it('diterima dan ganda dihapus dari antrean; pemberitahuan disimpan', async () => {
    const a = event();
    const b = event({ date: '2026-12-12', nonce: 'off-b' });
    await enqueue(a);
    await enqueue(b);
    const request = vi.fn(async (_path: string, _init: { method: 'POST'; body: unknown }): Promise<unknown> => ({
      results: [
        { client_event_id: a.client_event_id, result: 'accepted', code: 'accepted', message: 'Berhasil: Absen tanpa internet pukul 06.45 WIB tersimpan (Hadir)', attendance: null },
        { client_event_id: b.client_event_id, result: 'duplicate', code: 'duplicate', message: 'Sudah tersimpan sebelumnya', attendance: null },
      ],
    }));
    const summary = await syncQueue(request);
    expect(request).toHaveBeenCalledWith('/teacher/attendance/sync', expect.objectContaining({ method: 'POST' }));
    const sent = request.mock.calls[0][1] as { body: { events: Record<string, unknown>[] } };
    expect(sent.body.events).toHaveLength(2);
    expect(sent.body.events[0]).not.toHaveProperty('teacherId');
    expect(sent.body.events[0]).not.toHaveProperty('date');
    expect(summary).toEqual({ sent: 2, accepted: 2, rejected: 0 });
    expect(await pendingEvents()).toEqual([]);
    const notices = await offlineDb.notices.toArray();
    expect(notices.map((n) => n.result).sort()).toEqual(['accepted', 'duplicate']);
  });

  it('ditolak: dihapus dari antrean dengan alasan tersimpan', async () => {
    const a = event();
    await enqueue(a);
    await syncQueue(async (): Promise<unknown> => ({
      results: [{ client_event_id: a.client_event_id, result: 'rejected', code: 'outside_radius', message: 'Gagal: Anda berada di luar area', attendance: null }],
    }));
    expect(await pendingEvents()).toEqual([]);
    const [notice] = await offlineDb.notices.toArray();
    expect(notice).toMatchObject({ result: 'rejected', code: 'outside_radius', date: '2026-12-11' });
  });

  it('tanpa internet: antrean tetap utuh', async () => {
    await enqueue(event());
    const summary = await syncQueue(async () => {
      throw new ApiError(0, 'network_error', 'Gagal: Tidak dapat terhubung ke server');
    });
    expect(summary).toEqual({ sent: 0, accepted: 0, rejected: 0 });
    expect(await pendingEvents()).toHaveLength(1);
  });

  it('antrean kosong: tidak memanggil server', async () => {
    const request = vi.fn();
    await syncQueue(request);
    expect(request).not.toHaveBeenCalled();
  });

  it('dikirim per 20 kejadian', async () => {
    for (let i = 0; i < 23; i++) await enqueue(event());
    const request = vi.fn(async (_path: string, init: { body: { events: { client_event_id: string }[] } }) => ({
      results: init.body.events.map((e) => ({ client_event_id: e.client_event_id, result: 'accepted', code: 'accepted', message: 'ok', attendance: null })),
    }));
    await syncQueue(request as never);
    expect(request).toHaveBeenCalledTimes(2);
    expect(await pendingEvents()).toEqual([]);
  });

  it('hapus data offline saat keluar', async () => {
    await savePack(await packResponse([]), 2);
    await enqueue(event());
    await clearOfflineData();
    expect(await loadPack()).toBeNull();
    expect(await pendingEvents()).toEqual([]);
  });
});
