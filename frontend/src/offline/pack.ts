// Paket absen offline (F-11; API-31, SB9-NF-05, D-45). Kunci paket diimpor sebagai CryptoKey yang
// tidak bisa diekspor; embedding hanya dibuka di memori saat mencocokkan wajah. Model ONNX disimpan
// di Cache Storage setelah SHA-256-nya cocok dengan daftar dari server.
import { offlineDb } from './db';

export type ModelKey = 'detector' | 'recognizer' | 'liveness';

export interface PackSettings {
  school_name: string;
  latitude: number;
  longitude: number;
  radius_m: number;
  max_accuracy_m: number;
  checkin_start: string;
  checkin_end: string;
  late_after: string;
  timezone: string;
  face_threshold: number;
  liveness_threshold: number;
  max_sync_age_hours: number;
}

export interface PackModel {
  key: ModelKey;
  filename: string;
  sha256: string;
  url: string;
}

export interface PackResponse {
  teacher_id: number;
  generated_at: string;
  expires_at: string;
  pack_key: string;
  samples: string[];
  nonces: { date: string; nonce: string }[];
  settings: PackSettings;
  models: PackModel[];
}

export interface StoredPack {
  id: 'current';
  teacherId: number;
  userId: number;
  generatedAt: string;
  expiresAt: string;
  key: CryptoKey;
  samples: string[];
  nonces: { date: string; nonce: string }[];
  settings: PackSettings;
  models: PackModel[];
}

export const MODEL_CACHE = 'sb9-models';
const REFRESH_BEFORE_MS = 2 * 24 * 60 * 60 * 1000;

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Simpan paket dari API-31 untuk akun `userId`. Kunci mentah tidak disimpan. */
export async function savePack(response: PackResponse, userId: number): Promise<StoredPack> {
  const key = await crypto.subtle.importKey('raw', fromBase64(response.pack_key), 'AES-GCM', false, ['decrypt']);
  const pack: StoredPack = {
    id: 'current',
    teacherId: response.teacher_id,
    userId,
    generatedAt: response.generated_at,
    expiresAt: response.expires_at,
    key,
    samples: response.samples,
    nonces: response.nonces,
    settings: response.settings,
    models: response.models,
  };
  await offlineDb.pack.put(pack);
  return pack;
}

export async function loadPack(): Promise<StoredPack | null> {
  return (await offlineDb.pack.get('current')) ?? null;
}

/** Tanggal sekolah (YYYY-MM-DD) dan menit sejak tengah malam di zona `timeZone`. */
export function schoolClock(now: Date, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

/** Diperbarui sekali sehari (saat online) dan bila tersisa < 2 hari. */
export function packNeedsRefresh(pack: StoredPack | null, now: Date): boolean {
  if (!pack) return true;
  const tz = pack.settings.timezone;
  if (schoolClock(new Date(pack.generatedAt), tz).date !== schoolClock(now, tz).date) return true;
  return new Date(pack.expiresAt).getTime() - now.getTime() < REFRESH_BEFORE_MS;
}

/** SB9-NF-05: buka embedding terdaftar (hanya di memori). Gagal bila paket milik guru lain. */
export async function decryptSamples(pack: StoredPack): Promise<Float32Array[]> {
  const aad = new TextEncoder().encode(`teacher:${pack.teacherId}`);
  return Promise.all(
    pack.samples.map(async (sample) => {
      const raw = fromBase64(sample);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: aad }, pack.key, raw.slice(12));
      return new Float32Array(plain);
    }),
  );
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

type Fetcher = (url: string) => Promise<Response>;
const defaultFetch: Fetcher = (url) => fetch(url);

/** Unduh model yang belum ada di cache, cek SHA-256 (sama dengan server, D-40), lalu simpan. */
export async function ensureModels(models: PackModel[], fetcher: Fetcher = defaultFetch): Promise<void> {
  const cache = await caches.open(MODEL_CACHE);
  for (const model of models) {
    if (await cache.match(model.url)) continue;
    const response = await fetcher(model.url);
    if (!response.ok) throw new Error(`Model ${model.filename} tidak bisa diunduh (${response.status})`);
    const bytes = await response.arrayBuffer();
    if ((await sha256(bytes)) !== model.sha256) throw new Error(`SHA-256 ${model.filename} tidak cocok`);
    await cache.put(model.url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
  }
}

/** Isi model dari cache (tanpa internet), atau unduh bila belum ada. */
export async function modelBytes(model: PackModel, fetcher: Fetcher = defaultFetch): Promise<ArrayBuffer> {
  const cache = await caches.open(MODEL_CACHE);
  const cached = await cache.match(model.url);
  return (cached ?? (await fetcher(model.url))).arrayBuffer();
}
