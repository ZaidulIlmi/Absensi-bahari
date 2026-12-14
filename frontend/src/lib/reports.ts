// F-14: tipe dan alamat laporan rekap (API-39..43, docs/backend/api.md; SB9-F-05, SB9-D-08).
import type { StudentStatus } from './sessions';

export type ReportStatus = StudentStatus | 'belum';
export const REPORT_STATUSES: ReportStatus[] = ['hadir', 'terlambat', 'sakit', 'izin', 'alpa', 'belum'];
export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  hadir: 'Hadir',
  terlambat: 'Terlambat',
  sakit: 'Sakit',
  izin: 'Izin',
  alpa: 'Alpa',
  belum: 'Belum',
};
/** Warna teks status (token; selalu bersama teks, SDBM-UI-03). */
export const REPORT_STATUS_TEXT: Record<ReportStatus, string> = {
  hadir: 'text-success',
  terlambat: 'text-warning',
  sakit: 'text-primary',
  izin: 'text-primary',
  alpa: 'text-danger',
  belum: 'text-text-muted',
};

export interface ReportClass {
  id: number;
  name: string;
  grade: string;
  homeroom_teacher_name: string;
  active_student_count: number;
}

export interface TeacherRow {
  teacher_id: number;
  nip: string;
  full_name: string;
  is_active: boolean;
  days: number;
  hadir: number;
  terlambat: number;
  alpa: number;
  percent: number | null;
  average_check_in: string | null;
}

export interface TeacherDay {
  date: string;
  status: 'hadir' | 'terlambat' | 'alpa';
  check_in: string | null;
  source: 'online' | 'offline' | null;
}

export interface TeacherReport {
  date_from: string;
  date_to: string;
  timezone: string;
  school_days: string[];
  has_data: boolean;
  message: string | null;
  items: TeacherRow[];
  totals: { days: number; hadir: number; terlambat: number; alpa: number; percent: number | null };
  days: TeacherDay[] | null;
}

export type StatusCounts = Record<ReportStatus, number>;

export interface StudentRow {
  student_id: number;
  nis: string;
  full_name: string;
  is_active: boolean;
  statuses: (ReportStatus | null)[];
  counts: StatusCounts;
  days: number;
  percent: number | null;
}

export interface SessionDay {
  date: string;
  session_id: number;
  status: 'open' | 'closed';
  counts: StatusCounts;
}

export interface StudentReport {
  month: string;
  timezone: string;
  classroom: { id: number; name: string; grade: string; homeroom_teacher_name: string };
  days: SessionDay[];
  has_data: boolean;
  message: string | null;
  items: StudentRow[];
  totals: StatusCounts & { days: number; percent: number | null };
}

export type ExportFormat = 'xlsx' | 'pdf';

/** D-59: rekap guru (guru + Kepala Sekolah, bawaan) atau rekap karyawan. */
export type StaffGroup = 'guru' | 'karyawan';

export interface TeacherFilters {
  dateFrom?: string;
  dateTo?: string;
  teacherId?: string;
  /** Dikirim hanya untuk karyawan; tanpa `group` server memakai rekap guru. */
  group?: 'karyawan';
}

const MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/** 75 → "75,0%"; null → "-". */
export function percentText(value: number | null): string {
  return value === null ? '-' : `${value.toFixed(1).replace('.', ',')}%`;
}

/** "2026-12" → "Desember 2026". */
export function monthLabel(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${year}`;
}

/** "2026-12-03" → "03/12/2026". */
export function shortDate(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}

function query(params: [string, string | undefined][]): string {
  const search = new URLSearchParams();
  for (const [key, value] of params) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function teacherReportPath(f: TeacherFilters): string {
  return `/reports/teachers${query([
    ['date_from', f.dateFrom],
    ['date_to', f.dateTo],
    ['teacher_id', f.teacherId],
    ['group', f.group],
  ])}`;
}

export function teacherExportPath(format: ExportFormat, f: TeacherFilters): string {
  return `/reports/teachers/export${query([
    ['format', format],
    ['date_from', f.dateFrom],
    ['date_to', f.dateTo],
    ['teacher_id', f.teacherId],
    ['group', f.group],
  ])}`;
}

export function studentReportPath(classroomId: string, month: string): string {
  return `/reports/students${query([
    ['classroom_id', classroomId],
    ['month', month],
  ])}`;
}

export function studentExportPath(format: ExportFormat, month: string, classroomId: string): string {
  return `/reports/students/export${query([
    ['format', format],
    ['month', month],
    ['classroom_id', classroomId],
  ])}`;
}
