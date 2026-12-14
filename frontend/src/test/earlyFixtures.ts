// F-16: data tiruan API-45 peringkat datang paling awal (docs/backend/api.md; SB9-F-10 sementara, D-50).
// Angka sama dengan data uji backend tests/test_early_arrivals.py (Desember 2026, batas 07.00).
import type { EarlyItem, EarlyReport } from '../lib/earlyArrivals';

function item(rank: number | null, id: number, full_name: string, early: number, present: number, average: string | null, extra: Partial<EarlyItem> = {}): EarlyItem {
  return {
    rank,
    id,
    full_name,
    code: `19${String(id).padStart(6, '0')}`,
    classroom_name: null,
    early_days: early,
    present_days: present,
    early_percent: present ? Math.round((early / present) * 1000) / 10 : null,
    average_arrival: average,
    ...extra,
  };
}

export const TEACHER_ITEMS: EarlyItem[] = [
  item(1, 2, 'Budi Santoso', 3, 3, '06.35'),
  item(2, 4, 'Dedi Kurniawan', 2, 2, '06.40'),
  item(2, 5, 'Gita Pratiwi', 2, 2, '06.40'),
  item(4, 1, 'Andi Wijaya', 2, 3, '06.47'),
  item(5, 3, 'Citra Lestari', 2, 3, '07.03'),
];

/** D-60: peringkat karyawan terpisah (Rudi 01 06.05; Sinta datang 07.20, tidak diperingkat). */
export const EMPLOYEE_ITEMS: EarlyItem[] = [item(1, 21, 'Rudi Hartono', 1, 1, '06.05')];

const student = (rank: number, id: number, name: string, room: string, early: number, present: number, average: string) =>
  item(rank, id, name, early, present, average, { code: `N-${name}`, classroom_name: room });

export const STUDENT_ITEMS: EarlyItem[] = [
  student(1, 13, 'Cici Amelia', '4A', 3, 3, '06.25'),
  student(2, 12, 'Bayu Saputra', '4A', 2, 2, '06.42'),
  student(3, 11, 'Ani Rahma', '4A', 2, 3, '06.48'),
  student(4, 16, 'Fajar Nugroho', '5B', 1, 1, '06.10'),
];

interface Options {
  type?: 'teacher' | 'employee' | 'student';
  period?: 'week' | 'month' | 'semester';
  limit?: number;
  classroom?: { id: number; name: string } | null;
  empty?: boolean;
  me?: EarlyItem | null;
  guru?: boolean;
}

export function earlyReport(options: Options = {}): EarlyReport {
  const type = options.type ?? 'teacher';
  const all = type === 'teacher' ? TEACHER_ITEMS : type === 'employee' ? EMPLOYEE_ITEMS : STUDENT_ITEMS;
  const room = options.classroom ?? null;
  const ranked = options.empty ? [] : room ? all.filter((i) => i.classroom_name === room.name) : all;
  const ranges = {
    week: ['2026-11-30', '2026-12-04'],
    month: ['2026-12-01', '2026-12-04'],
    semester: ['2026-07-01', '2026-12-04'],
  } as const;
  const [from, to] = ranges[options.period ?? 'month'];
  return {
    type,
    period: options.period ?? 'month',
    date_from: from,
    date_to: to,
    timezone: 'Asia/Jakarta',
    late_after: '07:00',
    classroom: room,
    has_data: ranked.length > 0,
    message: ranked.length > 0 ? null : 'Data presensi tidak ditemukan',
    total_ranked: ranked.length,
    items: options.guru ? [] : ranked.slice(0, options.limit ?? 10),
    me: options.me ?? null,
  };
}

/** Posisi guru sendiri (Guru, `type=teacher`). */
export const ME_GITA: EarlyItem = TEACHER_ITEMS[2];
/** Posisi karyawan sendiri (Karyawan, `type=employee`, D-60). */
export const ME_RUDI: EarlyItem = EMPLOYEE_ITEMS[0];
export const ME_NOT_RANKED: EarlyItem = item(null, 6, 'Eko Prasetyo', 0, 1, '07.20');
