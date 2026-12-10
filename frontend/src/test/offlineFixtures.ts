// Data tiruan absen tanpa internet (F-11): respons API-31 yang terenkripsi sungguhan (WebCrypto)
// dan kejadian antrean.
import type { PackResponse } from '../offline/pack';
import type { QueuedEvent } from '../offline/queue';

export const TEACHER_ID = 3;

export async function packResponse(vectors: number[][], overrides: Partial<PackResponse> = {}): Promise<PackResponse> {
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
  const samples = [];
  for (const v of vectors) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(`teacher:${TEACHER_ID}`) }, key, new Float32Array(v)),
    );
    const all = new Uint8Array(12 + sealed.length);
    all.set(iv);
    all.set(sealed, 12);
    samples.push(btoa(String.fromCharCode(...all)));
  }
  return {
    teacher_id: TEACHER_ID,
    generated_at: '2026-12-11T00:30:00Z',
    expires_at: '2026-12-18T00:30:00Z',
    pack_key: btoa(String.fromCharCode(...rawKey)),
    samples,
    nonces: [
      { date: '2026-12-11', nonce: 'off-a' },
      { date: '2026-12-12', nonce: 'off-b' },
    ],
    settings: {
      school_name: 'SD Bahari Muhammadiyah 9',
      latitude: -7.218542,
      longitude: 112.783415,
      radius_m: 100,
      max_accuracy_m: 100,
      checkin_start: '06:00',
      checkin_end: '09:00',
      late_after: '07:00',
      timezone: 'Asia/Jakarta',
      face_threshold: 0.6,
      liveness_threshold: 0.5,
      max_sync_age_hours: 24,
    },
    models: [{ key: 'detector', filename: 'a.onnx', sha256: '', url: '/models/a.onnx' }],
    ...overrides,
  };
}

export function queuedEvent(overrides: Partial<QueuedEvent> = {}): QueuedEvent {
  return {
    client_event_id: crypto.randomUUID(),
    teacherId: TEACHER_ID,
    userId: 2,
    date: '2026-12-11',
    nonce: 'off-a',
    captured_at: '2026-12-10T23:45:00.000Z',
    latitude: -7.21827,
    longitude: 112.78341,
    accuracy_m: 12,
    embedding: Array(128).fill(0.1),
    liveness: 0.93,
    device_info: 'tes',
    ...overrides,
  };
}

export function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}
