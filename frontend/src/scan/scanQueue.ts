// Antrean pindai kartu siswa (F-12; API-36, SB9-F-03, SB9-NF-07). Setiap pindaian masuk antrean
// dulu, lalu dikirim langsung bila online atau nanti saat internet kembali. Kejadian dihapus dari
// antrean hanya setelah server menjawab (tercatat, ganda, atau ditolak); `client_event_id` membuat
// kiriman ulang aman (server tidak membuat data ganda).
import { ApiError } from '../auth/api';
import { offlineDb } from '../offline/db';
import type { ScanResult } from '../lib/sessions';

export interface QueuedScan {
  client_event_id: string;
  sessionId: number;
  userId: number;
  student_id: number;
  /** Isi QR kartu; dikirim ke server untuk dicek ulang, dihapus setelah terkirim atau saat Keluar. */
  qr_token: string;
  scanned_at: string;
  device_info: string;
}

export interface ScanEventPayload {
  client_event_id: string;
  qr_token: string;
  scanned_at: string;
  device_info: string;
}

type Request = (path: string, init: { method: 'POST'; body: { events: ScanEventPayload[] } }) => Promise<unknown>;

export const SCAN_BATCH = 100; // sama dengan batas API-36

export async function enqueueScan(scan: QueuedScan): Promise<void> {
  await offlineDb.scanQueue.put(scan);
}

export async function pendingScans(sessionId?: number): Promise<QueuedScan[]> {
  const rows =
    sessionId === undefined
      ? await offlineDb.scanQueue.toArray()
      : await offlineDb.scanQueue.where('sessionId').equals(sessionId).toArray();
  return rows.sort((a, b) => a.scanned_at.localeCompare(b.scanned_at));
}

/** Nama event `window` berisi hasil server (`detail: ScanResult[]`), untuk layar S04 yang terbuka. */
export const SCAN_RESULTS_EVENT = 'sb9-scan-results';

let chain: Promise<unknown> = Promise.resolve();

/**
 * Kirim antrean (semua sesi, atau satu sesi). Error jaringan tidak dilempar; antrean tetap utuh.
 * Pengiriman dijalankan berurutan (S04 dan OfflineProvider bisa memanggil bersamaan saat internet
 * kembali), sehingga satu pindaian tidak dikirim dua kali. Hasil juga disiarkan lewat
 * `SCAN_RESULTS_EVENT`, karena yang memanggil belum tentu layar yang sedang menampilkan sesi itu.
 */
export function syncScans(request: Request, sessionId?: number): Promise<ScanResult[]> {
  const run = chain.then(() => sendQueue(request, sessionId));
  chain = run.catch(() => undefined);
  return run;
}

async function sendQueue(request: Request, sessionId?: number): Promise<ScanResult[]> {
  const queued = await pendingScans(sessionId);
  const bySession = new Map<number, QueuedScan[]>();
  for (const scan of queued) bySession.set(scan.sessionId, [...(bySession.get(scan.sessionId) ?? []), scan]);
  const results: ScanResult[] = [];
  for (const [id, scans] of bySession) {
    for (let start = 0; start < scans.length; start += SCAN_BATCH) {
      const batch = scans.slice(start, start + SCAN_BATCH);
      const events: ScanEventPayload[] = batch.map(({ client_event_id, qr_token, scanned_at, device_info }) => ({
        client_event_id,
        qr_token,
        scanned_at,
        device_info,
      }));
      let answer: ScanResult[];
      try {
        answer = ((await request(`/student-sessions/${id}/sync`, { method: 'POST', body: { events } })) as { results: ScanResult[] })
          .results;
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) return results; // belum ada internet
        if (error instanceof ApiError && error.status === 404) {
          // Sesi sudah tidak ada di server: pindaian tidak bisa dicatat, dibuang dengan alasan.
          answer = batch.map((s) => ({
            client_event_id: s.client_event_id,
            result: 'rejected',
            code: error.code,
            message: error.message,
            student: null,
            attendance: null,
          }));
        } else {
          throw error;
        }
      }
      for (const result of answer) {
        await offlineDb.scanQueue.delete(result.client_event_id);
        results.push(result);
      }
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SCAN_RESULTS_EVENT, { detail: answer }));
    }
  }
  return results;
}
