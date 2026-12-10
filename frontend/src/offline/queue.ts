// Antrean absen tanpa internet dan sinkronisasi (F-11; API-30, SB9-NF-07, D-45).
// Kejadian dihapus dari antrean hanya setelah server menjawab (diterima, ganda, atau ditolak);
// bila tidak ada koneksi, antrean tetap utuh dan dicoba lagi saat online.
import { ApiError } from '../auth/api';
import { offlineDb } from './db';

export interface QueuedEvent {
  client_event_id: string;
  teacherId: number;
  userId: number;
  /** Tanggal sekolah kejadian (untuk "satu absen per hari" di HP). */
  date: string;
  nonce: string;
  captured_at: string;
  latitude: number;
  longitude: number;
  accuracy_m: number;
  embedding: number[];
  liveness: number;
  device_info: string;
}

export interface SyncNotice {
  client_event_id: string;
  result: 'accepted' | 'duplicate' | 'rejected';
  code: string;
  message: string;
  date: string;
  at: string;
}

interface SyncResult {
  client_event_id: string;
  result: SyncNotice['result'];
  code: string;
  message: string;
}

type Request = (path: string, init: { method: 'POST'; body: unknown }) => Promise<unknown>;

const BATCH = 20; // sama dengan batas API-30

export async function enqueue(event: QueuedEvent): Promise<void> {
  await offlineDb.queue.put(event);
}

export async function pendingEvents(): Promise<QueuedEvent[]> {
  return offlineDb.queue.orderBy('date').toArray();
}

/** Kirim antrean ke API-30. Mengembalikan ringkasan; error jaringan tidak dilempar. */
export async function syncQueue(request: Request): Promise<{ sent: number; accepted: number; rejected: number }> {
  const summary = { sent: 0, accepted: 0, rejected: 0 };
  const queued = await pendingEvents();
  for (let start = 0; start < queued.length; start += BATCH) {
    const batch = queued.slice(start, start + BATCH);
    const byId = new Map(batch.map((e) => [e.client_event_id, e]));
    let results: SyncResult[];
    try {
      const events = batch.map(({ teacherId: _t, userId: _u, date: _d, ...payload }) => payload);
      results = ((await request('/teacher/attendance/sync', { method: 'POST', body: { events } })) as { results: SyncResult[] }).results;
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) return summary; // belum ada internet
      throw error;
    }
    const at = new Date().toISOString();
    for (const result of results) {
      const event = byId.get(result.client_event_id);
      await offlineDb.notices.put({ ...result, date: event?.date ?? '', at });
      await offlineDb.queue.delete(result.client_event_id);
      summary.sent += 1;
      if (result.result === 'rejected') summary.rejected += 1;
      else summary.accepted += 1;
    }
  }
  return summary;
}
