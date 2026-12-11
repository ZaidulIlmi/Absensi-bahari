// Data tiruan F-14 (bentuk sama dengan API-39..42, docs/backend/api.md; angka dari backend/tests/test_reports.py).
import type { MockReply } from './fetchMock';

const ZERO = { hadir: 0, terlambat: 0, sakit: 0, izin: 0, alpa: 0, belum: 0 };

export const reportClasses = {
  items: [
    { id: 4, name: '4A', grade: '4', homeroom_teacher_name: 'Budi Santoso', active_student_count: 4 },
    { id: 5, name: '5B', grade: '5', homeroom_teacher_name: 'Sari Dewi', active_student_count: 1 },
  ],
};

const TEACHERS = [
  { teacher_id: 3, nip: '19000003', full_name: 'Andi Wijaya', is_active: false, days: 4, hadir: 1, terlambat: 0, alpa: 3, percent: 25.0, average_check_in: '06.45' },
  { teacher_id: 1, nip: '19000001', full_name: 'Budi Santoso', is_active: true, days: 4, hadir: 2, terlambat: 1, alpa: 1, percent: 75.0, average_check_in: '06.52' },
  { teacher_id: 4, nip: '19000004', full_name: 'Dewi Lestari', is_active: true, days: 2, hadir: 0, terlambat: 0, alpa: 2, percent: 0.0, average_check_in: null },
  { teacher_id: 2, nip: '19000002', full_name: 'Sari Dewi', is_active: true, days: 4, hadir: 1, terlambat: 1, alpa: 2, percent: 50.0, average_check_in: '07.05' },
];

export function teacherReport(options: { single?: boolean; empty?: boolean } = {}) {
  if (options.empty) {
    return {
      date_from: '2026-10-01',
      date_to: '2026-10-31',
      timezone: 'Asia/Jakarta',
      school_days: [],
      has_data: false,
      message: 'Data presensi tidak ditemukan',
      items: TEACHERS.filter((t) => t.is_active).map((t) => ({ ...t, days: 0, hadir: 0, terlambat: 0, alpa: 0, percent: null, average_check_in: null })),
      totals: { days: 0, hadir: 0, terlambat: 0, alpa: 0, percent: null },
      days: null,
    };
  }
  return {
    date_from: '2026-12-01',
    date_to: '2026-12-05',
    timezone: 'Asia/Jakarta',
    school_days: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
    has_data: true,
    message: null,
    items: options.single ? [TEACHERS[1]] : TEACHERS,
    totals: options.single
      ? { days: 4, hadir: 2, terlambat: 1, alpa: 1, percent: 75.0 }
      : { days: 14, hadir: 4, terlambat: 2, alpa: 8, percent: 42.9 },
    days: options.single
      ? [
          { date: '2026-12-01', status: 'hadir', check_in: '06.50', source: 'online' },
          { date: '2026-12-02', status: 'terlambat', check_in: '07.05', source: 'offline' },
          { date: '2026-12-03', status: 'alpa', check_in: null, source: null },
          { date: '2026-12-04', status: 'hadir', check_in: '06.40', source: 'online' },
        ]
      : null,
  };
}

function student(id: number, nis: string, full_name: string, statuses: (string | null)[], percent: number | null, is_active = true) {
  const counts = { ...ZERO };
  for (const s of statuses) if (s) counts[s as keyof typeof ZERO] += 1;
  return { student_id: id, nis, full_name, is_active, statuses, counts, days: statuses.filter(Boolean).length, percent };
}

export function studentReport(options: { empty?: boolean } = {}) {
  const classroom = { id: 4, name: '4A', grade: '4', homeroom_teacher_name: 'Budi Santoso' };
  if (options.empty) {
    return {
      month: '2026-11',
      timezone: 'Asia/Jakarta',
      classroom,
      days: [],
      has_data: false,
      message: 'Data presensi tidak ditemukan',
      items: [],
      totals: { ...ZERO, days: 0, percent: null },
    };
  }
  return {
    month: '2026-12',
    timezone: 'Asia/Jakarta',
    classroom,
    days: [
      { date: '2026-12-01', session_id: 11, status: 'closed', counts: { ...ZERO, hadir: 1, terlambat: 1, sakit: 1, alpa: 1 } },
      { date: '2026-12-03', session_id: 12, status: 'closed', counts: { ...ZERO, hadir: 3, izin: 1, alpa: 1 } },
      { date: '2026-12-04', session_id: 13, status: 'open', counts: { ...ZERO, hadir: 1, terlambat: 1, belum: 2 } },
    ],
    has_data: true,
    message: null,
    items: [
      student(1, '2024001', 'Ani Rahma', ['hadir', 'hadir', 'terlambat'], 100.0),
      student(2, '2024002', 'Bayu Saputra', ['terlambat', 'izin', 'belum'], 33.3),
      student(3, '2024003', 'Citra Ayu', ['alpa', 'hadir', 'hadir'], 66.7),
      student(4, '2024004', 'Dodi Kurnia', ['sakit', 'alpa', null], 0.0, false),
      student(5, '2024005', 'Eka Putri', [null, 'hadir', 'belum'], 50.0),
    ],
    totals: { hadir: 5, terlambat: 2, sakit: 1, izin: 1, alpa: 2, belum: 2, days: 13, percent: 53.8 },
  };
}

const roster = (student_id: number, nis: string, full_name: string, status: string | null) => ({
  student_id,
  nis,
  full_name,
  status,
  method: status ? 'qr' : null,
  scanned_at: null,
  scanned_by: null,
  note: null,
});

export const sessionDetail = {
  id: 12,
  date: '2026-12-03',
  status: 'closed',
  classroom: { id: 4, name: '4A', grade: '4' },
  opened_by: 'Sari Dewi',
  opened_at: '2026-12-02T23:30:00Z',
  closed_at: '2026-12-03T03:00:00Z',
  counts: { hadir: 3, terlambat: 0, sakit: 0, izin: 1, alpa: 1, belum: 0, total: 5 },
  timezone: 'Asia/Jakarta',
  student_late_after: '07:00',
  students: [
    roster(1, '2024001', 'Ani Rahma', 'hadir'),
    roster(2, '2024002', 'Bayu Saputra', 'izin'),
    roster(3, '2024003', 'Citra Ayu', 'hadir'),
    roster(4, '2024004', 'Dodi Kurnia', 'alpa'),
    roster(5, '2024005', 'Eka Putri', 'hadir'),
  ],
};

export function fileReply(name: string): MockReply {
  const pdf = name.endsWith('.pdf');
  return {
    raw: pdf ? '%PDF-1.4' : 'PK',
    headers: {
      'Content-Type': pdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  };
}
