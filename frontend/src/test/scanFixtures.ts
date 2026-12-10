// Data tiruan sesi kelas dan pindai kartu (F-12): respons API-24, API-33..38.
import type { BundleResponse, SessionSummary, TeacherClasses } from '../lib/sessions';

export const SESSION_ID = 12;

export const STUDENTS = [
  { student_id: 101, nis: '2026001', full_name: 'Ahmad Fauzi', token: 'tok-ahmad' },
  { student_id: 102, nis: '2026002', full_name: 'Bunga Lestari', token: 'tok-bunga' },
  { student_id: 103, nis: '2026003', full_name: 'Citra Ayu', token: 'tok-citra' },
];

export function counts(overrides: Partial<SessionSummary['counts']> = {}): SessionSummary['counts'] {
  return { hadir: 0, terlambat: 0, sakit: 0, izin: 0, alpa: 0, belum: 3, total: 3, ...overrides };
}

export function sessionSummary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: SESSION_ID,
    date: '2026-12-11',
    status: 'open',
    classroom: { id: 7, name: '4A', grade: '4' },
    opened_by: 'Budi Santoso',
    opened_at: '2026-12-10T23:40:00Z',
    closed_at: null,
    counts: counts(),
    ...overrides,
  };
}

export const teacherClasses: TeacherClasses = {
  date: '2026-12-11',
  items: [
    {
      id: 7,
      name: '4A',
      grade: '4',
      is_homeroom: true,
      homeroom_teacher_name: 'Budi Santoso',
      student_count: 3,
      session: null,
    },
    {
      id: 8,
      name: '5B',
      grade: '5',
      is_homeroom: false,
      homeroom_teacher_name: 'Sari Dewi',
      student_count: 28,
      session: { id: 40, status: 'closed' },
    },
  ],
};

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Respons API-35 dengan hash kode kartu yang sungguhan (sama dengan rumus server, D-46). */
export async function bundleResponse(
  statuses: Partial<Record<number, string>> = {},
  overrides: Partial<BundleResponse> = {},
): Promise<BundleResponse> {
  const students = [];
  for (const s of STUDENTS) {
    students.push({
      student_id: s.student_id,
      nis: s.nis,
      full_name: s.full_name,
      token_hash: await sha256Hex(`sb9-session:${SESSION_ID}:${s.token}`),
      status: (statuses[s.student_id] ?? null) as BundleResponse['students'][number]['status'],
    });
  }
  return {
    session: sessionSummary(),
    timezone: 'Asia/Jakarta',
    student_late_after: '07:00',
    generated_at: '2026-12-10T23:41:00Z',
    hash: 'sha256(sb9-session:<session_id>:<qr_token>)',
    students,
    ...overrides,
  };
}

/** Jawaban API-36 untuk satu kejadian. */
export function scanReply(
  body: { events: { client_event_id: string; qr_token: string; scanned_at: string }[] },
  result: 'recorded' | 'duplicate' | 'rejected' = 'recorded',
  code: string = result,
  message = 'Berhasil',
) {
  return {
    results: body.events.map((e) => {
      const student = STUDENTS.find((s) => s.token === e.qr_token);
      return {
        client_event_id: e.client_event_id,
        result,
        code,
        message,
        student: student ? { id: student.student_id, nis: student.nis, full_name: student.full_name } : null,
        attendance: result === 'rejected' ? null : { status: 'hadir', method: 'qr', scanned_at: e.scanned_at },
      };
    }),
    counts: counts(),
  };
}
