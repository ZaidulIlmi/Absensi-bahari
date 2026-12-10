// Bundel sesi kelas di HP (F-12; API-35, SB9-F-03, SB9-NF-03, D-46): daftar siswa dengan hash kode
// kartu per sesi. Isi QR yang dipindai di-hash dengan rumus yang sama untuk menampilkan nama siswa
// seketika, juga tanpa internet. Kode kartu asli tidak pernah disimpan di bundel.
import { offlineDb } from '../offline/db';
import type { BundleResponse, BundleStudent } from '../lib/sessions';

export interface StoredBundle extends BundleResponse {
  sessionId: number;
  userId: number;
  /** Tanggal sesi (indeks untuk daftar "lanjutkan tanpa internet"). */
  date: string;
  savedAt: string;
}

/** D-46: sha256("sb9-session:<session_id>:<isi QR>") dalam heksadesimal — sama dengan server. */
export async function tokenHash(sessionId: number, token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sb9-session:${sessionId}:${token}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function saveBundle(bundle: BundleResponse, userId: number): Promise<StoredBundle> {
  const stored: StoredBundle = {
    ...bundle,
    sessionId: bundle.session.id,
    userId,
    date: bundle.session.date,
    savedAt: new Date().toISOString(),
  };
  await offlineDb.scanBundles.put(stored);
  return stored;
}

export async function loadBundle(sessionId: number): Promise<StoredBundle | undefined> {
  return offlineDb.scanBundles.get(sessionId);
}

/** Bundel sesi yang tersimpan untuk tanggal sekolah `date`, urut nama kelas. */
export async function todaysBundles(date: string): Promise<StoredBundle[]> {
  const rows = await offlineDb.scanBundles.where('date').equals(date).toArray();
  return rows.sort((a, b) => a.session.classroom.name.localeCompare(b.session.classroom.name, 'id'));
}

/** Siswa pemilik kartu, atau null bila kode tidak terdaftar di kelas ini. */
export async function findStudent(bundle: StoredBundle, text: string): Promise<BundleStudent | null> {
  const hash = await tokenHash(bundle.sessionId, text);
  return bundle.students.find((s) => s.token_hash === hash) ?? null;
}

function zonedMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  const value = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return value('hour') * 60 + value('minute');
}

/** Tanggal sekolah (YYYY-MM-DD) di zona waktu sekolah. */
export function schoolDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Status yang akan dicatat server: terlambat bila jam:menit sekolah > `student_late_after`. */
export function localStatus(at: Date, lateAfter: string, timeZone: string): 'hadir' | 'terlambat' {
  const [hours, minutes] = lateAfter.split(':').map(Number);
  return zonedMinutes(at, timeZone) > hours * 60 + minutes ? 'terlambat' : 'hadir';
}
