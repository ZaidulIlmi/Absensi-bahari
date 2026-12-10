// Tipe data layar guru (F-10): API-23 /teacher/me, API-27 /teacher/attendance/today.
export interface Attendance {
  id: number;
  date: string;
  check_in_at: string;
  status: 'hadir' | 'terlambat';
  distance_m: number | null;
  source: string;
}

export interface SchoolPoint {
  name: string;
  latitude: number;
  longitude: number;
  radius_m: number;
  max_accuracy_m: number;
}

export interface Today {
  date: string;
  timezone: string;
  checkin_start: string;
  checkin_end: string;
  late_after: string;
  face_enrolled: boolean;
  checked_in: boolean;
  attendance: Attendance | null;
  school: SchoolPoint;
}

export interface TodayWithNonce extends Today {
  nonce: string | null;
  nonce_expires_at: string | null;
}

export interface TeacherMe {
  teacher: { id: number; full_name: string; nip: string; face_enrolled: boolean; face_enrolled_at: string | null };
  homeroom_classes: { id: number; name: string }[];
  today: Today;
}

export const STATUS_LABELS: Record<Attendance['status'], string> = { hadir: 'Hadir', terlambat: 'Terlambat' };
