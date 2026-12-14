// F-15: tipe jawaban API-44 (docs/backend/api.md) dan warna grafik tren dari token (SB9-F-05, SB9-NF-14).
import type { Theme } from '../theme/ThemeProvider';
import { darkTokens, lightTokens } from '../theme/tokens';
import type { ReportStatus, StatusCounts } from './reports';

export interface MissingTeacher {
  teacher_id: number;
  full_name: string;
  status: 'alpa' | 'belum_absen';
}

export interface ClassSummary {
  id: number;
  name: string;
  grade: string;
  homeroom_teacher_name: string;
  active_students: number;
  session_id: number | null;
  session_status: 'open' | 'closed' | null;
  counts: StatusCounts;
  total: number;
  percent: number | null;
}

export interface TrendDay {
  date: string;
  teachers_percent: number | null;
  employees_percent: number | null; // D-60
  students_percent: number | null;
}

/** Ringkasan guru atau karyawan satu tanggal (bentuk sama, D-60). */
export interface StaffSummary {
  total: number;
  hadir: number;
  terlambat: number;
  alpa: number;
  belum_absen: number;
  percent: number | null;
  missing: MissingTeacher[];
}

export interface DashboardSummary {
  date: string;
  timezone: string;
  is_today: boolean;
  checkin_open: boolean;
  checkin_end: string;
  school_day: boolean;
  has_data: boolean;
  message: string | null;
  teachers: StaffSummary;
  employees: StaffSummary;
  students: StatusCounts & { total: number; percent: number | null };
  sessions: { classes: number; open: number; closed: number; not_opened: number };
  classes: ClassSummary[];
  trend: { month: string; days: TrendDay[] };
}

/** `?date=` hanya bila memilih tanggal lain; tanpa itu server memakai hari ini. */
export function summaryPath(day: string): string {
  return day ? `/dashboard/summary?date=${day}` : '/dashboard/summary';
}

/** Label jumlah per status di progres kelas, hanya yang bukan nol: "1 hadir · 2 belum". */
export const COUNT_ORDER: ReportStatus[] = ['hadir', 'terlambat', 'sakit', 'izin', 'alpa', 'belum'];

export function countsText(counts: StatusCounts): string {
  return COUNT_ORDER.filter((s) => counts[s] > 0)
    .map((s) => `${counts[s]} ${s}`)
    .join(' · ');
}

/** Warna garis grafik tren: guru = primary, siswa = accent (penanda), karyawan = text-muted (netral,
 * dibedakan juga oleh pola titik-titik), dari token mode aktif. */
export function trendColors(theme: Theme) {
  const tokens = theme === 'dark' ? darkTokens : lightTokens;
  return {
    teachers: tokens.primary,
    employees: tokens['text-muted'],
    students: tokens.accent,
    grid: tokens['primary-soft'],
    text: tokens['text-muted'],
  };
}
