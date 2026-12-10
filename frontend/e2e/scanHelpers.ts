// Pembantu tes pindai kartu siswa (F-12): kamera tiruan berisi kartu QR bergantian, API sesi tiruan.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import QRCode from 'qrcode';

export const SCAN_CAMERA = resolve(tmpdir(), 'sb9-kamera-kartu-qr.y4m');
export const SCAN_CAMERA_ARGS = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-video-capture=${SCAN_CAMERA}`,
];

export const guru = { id: 2, username: 'pak.budi', full_name: 'Budi Santoso', role: 'guru', nip: '1987' };
export const NOW = new Date('2026-12-10T23:50:00Z'); // 06.50 WIB, 11 Desember 2026
export const SESSION_ID = 12;

// Kode kartu berbentuk seperti buatan server (32 karakter acak, D-36).
export const STUDENTS = [
  { student_id: 101, nis: '2026001', full_name: 'Ahmad Fauzi', token: 'Ahm4d_Fz-7Qp2LkX9vRt0bYc3NwE6sUj' },
  { student_id: 102, nis: '2026002', full_name: 'Bunga Lestari', token: 'Bng4_Ls7-Hq1MzW8cTr5yKd0PfA2xVe' },
  { student_id: 103, nis: '2026003', full_name: 'Citra Ayu', token: 'C1tr4_Ay-Nm6Rq3LwZ9hTb2VfK8sDp0' },
];
export const FOREIGN_CARD = 'https://contoh.invalid/bukan-kartu-sekolah';

const W = 640;
const H = 480;
const FPS = 5;

/** Satu bingkai Y4M (4:2:0) abu-abu terang, dengan QR hitam-putih di tengah bila `text` ada. */
function frame(text: string | null): Buffer {
  const y = Buffer.alloc(W * H, 200);
  if (text) {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const quiet = 4;
    const cell = Math.floor(300 / (size + quiet * 2));
    const total = (size + quiet * 2) * cell;
    const left = Math.floor((W - total) / 2);
    const top = Math.floor((H - total) / 2);
    for (let row = 0; row < total; row++) {
      for (let col = 0; col < total; col++) {
        const r = Math.floor(row / cell) - quiet;
        const c = Math.floor(col / cell) - quiet;
        const dark = r >= 0 && c >= 0 && r < size && c < size && qr.modules.get(r, c);
        y[(top + row) * W + left + col] = dark ? 16 : 235;
      }
    }
  }
  const chroma = Buffer.alloc((W / 2) * (H / 2) * 2, 128);
  return Buffer.concat([Buffer.from('FRAME\n'), y, chroma]);
}

/**
 * Video kamera tiruan (diputar berulang oleh Chromium): kosong 2 detik (waktu untuk memutus internet
 * di tes offline), lalu kartu Ahmad, kosong, kartu Bunga, kosong, kartu dari luar sekolah, kosong.
 */
export function prepareScanCamera() {
  const blank = frame(null);
  const hold = (text: string, seconds: number) => Array(Math.round(seconds * FPS)).fill(frame(text));
  const pause = (seconds: number) => Array(Math.round(seconds * FPS)).fill(blank);
  const frames = [
    ...pause(2),
    ...hold(STUDENTS[0].token, 1.6),
    ...pause(0.8),
    ...hold(STUDENTS[1].token, 1.6),
    ...pause(0.8),
    ...hold(FOREIGN_CARD, 1.6),
    ...pause(0.8),
  ];
  writeFileSync(SCAN_CAMERA, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F${FPS}:1 Ip A1:1 C420jpeg\n`), ...frames]));
}

const hash = (token: string) => createHash('sha256').update(`sb9-session:${SESSION_ID}:${token}`).digest('hex');

/** API tiruan untuk S02/S04 dengan status sesi yang ikut berubah (pindai, ubah manual, tutup). */
export async function mockScanApi(page: Page) {
  const synced: { client_event_id: string; qr_token: string; scanned_at: string }[] = [];
  const statuses = new Map<number, string>();
  let closed = false;
  const summary = () => {
    const counts = { hadir: 0, terlambat: 0, sakit: 0, izin: 0, alpa: 0, belum: 0, total: STUDENTS.length };
    for (const s of STUDENTS) {
      const st = statuses.get(s.student_id) as keyof typeof counts | undefined;
      if (st) counts[st] += 1;
      else counts.belum += 1;
    }
    return {
      id: SESSION_ID,
      date: '2026-12-11',
      status: closed ? 'closed' : 'open',
      classroom: { id: 7, name: '4A', grade: '4' },
      opened_by: guru.full_name,
      opened_at: '2026-12-10T23:45:00Z',
      closed_at: closed ? '2026-12-11T01:00:00Z' : null,
      counts,
    };
  };

  await page.addInitScript((u) => {
    window.localStorage.setItem('sb9-auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000, user: u }));
  }, guru);
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: guru }));
  await page.route('**/api/teacher/offline-pack', (route) =>
    route.fulfill({ status: 409, json: { detail: { code: 'face_not_enrolled', message: 'Gagal: Wajah belum direkam' } } }),
  );
  await page.route('**/api/teacher/me', (route) =>
    route.fulfill({
      json: {
        teacher: { id: 3, full_name: guru.full_name, nip: '1987', face_enrolled: false, face_enrolled_at: null },
        homeroom_classes: [{ id: 7, name: '4A' }],
        today: {
          date: '2026-12-11',
          timezone: 'Asia/Jakarta',
          checkin_start: '06:00',
          checkin_end: '09:00',
          late_after: '07:00',
          face_enrolled: false,
          checked_in: false,
          attendance: null,
          school: { name: 'SD Bahari Muhammadiyah 9', latitude: -7.218542, longitude: 112.783415, radius_m: 100, max_accuracy_m: 100 },
        },
      },
    }),
  );
  await page.route('**/api/teacher/classes', (route) =>
    route.fulfill({
      json: {
        date: '2026-12-11',
        items: [
          { id: 7, name: '4A', grade: '4', is_homeroom: true, homeroom_teacher_name: guru.full_name, student_count: 3, session: null },
          { id: 8, name: '5B', grade: '5', is_homeroom: false, homeroom_teacher_name: 'Sari Dewi', student_count: 28, session: null },
        ],
      },
    }),
  );
  await page.route('**/api/student-sessions/open', (route) => route.fulfill({ status: 201, json: summary() }));
  await page.route(`**/api/student-sessions/${SESSION_ID}/offline-bundle`, (route) =>
    route.fulfill({
      json: {
        session: summary(),
        timezone: 'Asia/Jakarta',
        student_late_after: '07:00',
        generated_at: NOW.toISOString(),
        hash: 'sha256(sb9-session:<session_id>:<qr_token>)',
        students: STUDENTS.map((s) => ({
          student_id: s.student_id,
          nis: s.nis,
          full_name: s.full_name,
          token_hash: hash(s.token),
          status: statuses.get(s.student_id) ?? null,
        })),
      },
    }),
  );
  await page.route(`**/api/student-sessions/${SESSION_ID}/sync`, (route) => {
    const body = route.request().postDataJSON() as { events: typeof synced };
    synced.push(...body.events);
    const results = body.events.map((e) => {
      const student = STUDENTS.find((s) => s.token === e.qr_token);
      if (!student) {
        return { client_event_id: e.client_event_id, result: 'rejected', code: 'invalid_code', message: 'Gagal: Kode barcode tidak valid atau tidak terdaftar', student: null, attendance: null };
      }
      const already = statuses.has(student.student_id);
      if (!already) statuses.set(student.student_id, 'hadir');
      return {
        client_event_id: e.client_event_id,
        result: already ? 'duplicate' : 'recorded',
        code: already ? 'already_scanned' : 'recorded',
        message: already ? `Peringatan: ${student.full_name} sudah tercatat hadir hari ini` : `Berhasil: ${student.full_name} tercatat hadir pukul 06.50 WIB`,
        student: { id: student.student_id, nis: student.nis, full_name: student.full_name },
        attendance: { status: statuses.get(student.student_id), method: 'qr', scanned_at: e.scanned_at },
      };
    });
    return route.fulfill({ json: { results, counts: summary().counts } });
  });
  await page.route(`**/api/student-sessions/${SESSION_ID}/attendance/*`, (route) => {
    const id = Number(route.request().url().split('/').pop());
    const { status } = route.request().postDataJSON() as { status: string };
    statuses.set(id, status);
    const s = STUDENTS.find((x) => x.student_id === id)!;
    return route.fulfill({
      json: { student_id: id, nis: s.nis, full_name: s.full_name, status, method: 'manual', scanned_at: null, scanned_by: guru.full_name, note: null },
    });
  });
  await page.route(`**/api/student-sessions/${SESSION_ID}/close`, (route) => {
    let marked = 0;
    for (const s of STUDENTS) {
      if (!statuses.has(s.student_id)) {
        statuses.set(s.student_id, 'alpa');
        marked += 1;
      }
    }
    closed = true;
    return route.fulfill({ json: { ...summary(), auto_marked: marked } });
  });
  return { synced, statuses };
}
