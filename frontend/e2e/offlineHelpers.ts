// Pembantu tes absen tanpa internet (F-11): kamera tiruan berwajah, paket offline terenkripsi, API tiruan.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import type { Page } from '@playwright/test';
import { resizeBilinear } from '../src/ml/image';

const ML = fileURLToPath(new URL('../../ml', import.meta.url));
const fixture = JSON.parse(readFileSync(resolve(ML, 'tests/fixtures/parity.json'), 'utf-8'));
export const CAMERA = resolve(tmpdir(), 'sb9-kamera-obama.y4m');

/**
 * Piksel RGB → video Y4M 4:2:0 640×480 satu bingkai (format kamera tiruan Chromium). Foto diperkecil
 * tanpa mengubah rasio dan diletakkan di tengah latar abu-abu, agar Chromium tidak meregangkannya.
 */
function writeY4m(rgbPath: string, width: number, height: number, out: string) {
  const W = 640;
  const H = 480;
  const photo = resizeBilinear({ width, height, data: new Uint8ClampedArray(readFileSync(rgbPath)) }, Math.round((width * H) / height), H);
  const left = Math.floor((W - photo.width) / 2);
  const pixel = (row: number, col: number): [number, number, number] => {
    const x = col - left;
    if (x < 0 || x >= photo.width) return [128, 128, 128];
    const p = (row * photo.width + x) * 3;
    return [photo.data[p], photo.data[p + 1], photo.data[p + 2]];
  };
  const y = Buffer.alloc(W * H);
  const u = Buffer.alloc((W / 2) * (H / 2));
  const v = Buffer.alloc((W / 2) * (H / 2));
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  for (let row = 0; row < H; row++) {
    for (let col = 0; col < W; col++) {
      const [r, g, b] = pixel(row, col);
      y[row * W + col] = clamp(0.299 * r + 0.587 * g + 0.114 * b);
      if (row % 2 === 0 && col % 2 === 0) {
        const i = (row / 2) * (W / 2) + col / 2;
        u[i] = clamp(128 - 0.168736 * r - 0.331264 * g + 0.5 * b);
        v[i] = clamp(128 + 0.5 * r - 0.418688 * g - 0.081312 * b);
      }
    }
  }
  writeFileSync(out, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F15:1 Ip A1:1 C420jpeg\nFRAME\n`), y, u, v]));
}

/** Buat video kamera tiruan (dipanggil sekali per file tes, sebelum browser dibuka). */
export function prepareCamera() {
  const [camW, camH] = fixture.pipeline['obama_2012.jpg'].size;
  writeY4m(resolve(ML, 'tests/data/obama_2012.rgb'), camW, camH, CAMERA);
}

export const CAMERA_ARGS = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${CAMERA}`];

export const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };
export const SCHOOL = { name: 'SD Bahari Muhammadiyah 9', latitude: -7.218542, longitude: 112.783415, radius_m: 100, max_accuracy_m: 100 };
export const NEAR = { latitude: SCHOOL.latitude + 30 / 111_320, longitude: SCHOOL.longitude, accuracy: 12 };
export const NOW = new Date('2026-12-10T23:45:00Z'); // 06.45 WIB, 11 Desember 2026

async function offlinePack() {
  const subtle = webcrypto.subtle;
  const raw = webcrypto.getRandomValues(new Uint8Array(32));
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const vector = new Float32Array(fixture.pipeline['obama_2005.jpg'].embedding);
  const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('teacher:3') }, key, vector));
  const models = [
    ['detector', 'face_detection_yunet_2023mar.onnx', '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4'],
    ['recognizer', 'face_recognition_sface_2021dec.onnx', '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79'],
    ['liveness', 'MiniFASNetV2.onnx', 'b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907'],
  ].map(([k, filename, sha256]) => ({ key: k, filename, sha256, url: `/models/${filename}` }));
  return {
    teacher_id: 3,
    generated_at: NOW.toISOString(),
    expires_at: new Date(NOW.getTime() + 7 * 86_400_000).toISOString(),
    pack_key: Buffer.from(raw).toString('base64'),
    samples: [Buffer.concat([Buffer.from(iv), Buffer.from(sealed)]).toString('base64')],
    nonces: [{ date: '2026-12-11', nonce: 'off-e2e-11' }],
    settings: {
      school_name: SCHOOL.name,
      latitude: SCHOOL.latitude,
      longitude: SCHOOL.longitude,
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
    models,
  };
}

export async function mockApi(page: Page) {
  const synced: Record<string, unknown>[] = [];
  const pack = await offlinePack();
  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, guru);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: guru }));
  await page.route('**/api/teacher/me', (route) =>
    route.fulfill({
      json: {
        teacher: { id: 3, full_name: guru.full_name, nip: '1987', face_enrolled: true, face_enrolled_at: '2026-12-01T00:00:00Z' },
        homeroom_classes: [],
        today: {
          date: '2026-12-11',
          timezone: 'Asia/Jakarta',
          checkin_start: '06:00',
          checkin_end: '09:00',
          late_after: '07:00',
          face_enrolled: true,
          checked_in: false,
          attendance: null,
          school: SCHOOL,
        },
      },
    }),
  );
  await page.route('**/api/teacher/offline-pack', (route) => route.fulfill({ json: pack }));
  await page.route('**/api/teacher/attendance/sync', (route) => {
    const body = route.request().postDataJSON() as { events: Record<string, unknown>[] };
    synced.push(...body.events);
    return route.fulfill({
      json: {
        results: body.events.map((e) => ({
          client_event_id: e.client_event_id,
          result: 'accepted',
          code: 'accepted',
          message: 'Berhasil: Absen tanpa internet pukul 06.45 WIB tersimpan (Hadir)',
          attendance: null,
        })),
      },
    });
  });
  return { synced };
}

