// Tipe data sesi kelas dan pindai kartu siswa (F-12): API-24, API-32..38 (docs/backend/api.md).

export type StudentStatus = 'hadir' | 'terlambat' | 'sakit' | 'izin' | 'alpa';
export const STUDENT_STATUSES: StudentStatus[] = ['hadir', 'terlambat', 'sakit', 'izin', 'alpa'];

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  hadir: 'Hadir',
  terlambat: 'Terlambat',
  sakit: 'Sakit',
  izin: 'Izin',
  alpa: 'Alpa',
};

export interface Counts {
  hadir: number;
  terlambat: number;
  sakit: number;
  izin: number;
  alpa: number;
  belum: number;
  total: number;
}

export interface SessionSummary {
  id: number;
  date: string;
  status: 'open' | 'closed';
  classroom: { id: number; name: string; grade: string };
  opened_by: string;
  opened_at: string;
  closed_at: string | null;
  counts: Counts;
}

export interface TeacherClass {
  id: number;
  name: string;
  grade: string;
  is_homeroom: boolean;
  homeroom_teacher_name: string;
  student_count: number;
  session: { id: number; status: 'open' | 'closed' } | null;
}

export interface TeacherClasses {
  date: string;
  items: TeacherClass[];
}

export interface BundleStudent {
  student_id: number;
  nis: string;
  full_name: string;
  token_hash: string;
  status: StudentStatus | null;
}

export interface BundleResponse {
  session: SessionSummary;
  timezone: string;
  student_late_after: string;
  generated_at: string;
  hash: string;
  students: BundleStudent[];
}

export interface RosterItem {
  student_id: number;
  nis: string;
  full_name: string;
  status: StudentStatus | null;
  method: 'qr' | 'manual' | 'auto' | null;
  scanned_at: string | null;
  scanned_by: string | null;
  note: string | null;
}

export interface ScanResult {
  client_event_id: string;
  result: 'recorded' | 'duplicate' | 'rejected';
  code: string;
  message: string;
  student: { id: number; nis: string; full_name: string } | null;
  attendance: { status: StudentStatus; method: string; scanned_at: string | null } | null;
}

/** Hitung jumlah per status dari status siswa (null = belum dipindai). */
export function countStatuses(statuses: (StudentStatus | null)[]): Counts {
  const result: Counts = { hadir: 0, terlambat: 0, sakit: 0, izin: 0, alpa: 0, belum: 0, total: statuses.length };
  for (const status of statuses) {
    if (status) result[status] += 1;
    else result.belum += 1;
  }
  return result;
}
