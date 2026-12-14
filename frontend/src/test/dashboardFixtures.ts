// Data tiruan F-15 (bentuk sama dengan API-44, docs/backend/api.md; angka dari backend/tests/test_dashboard.py).
const ZERO = { hadir: 0, terlambat: 0, sakit: 0, izin: 0, alpa: 0, belum: 0 };

const TREND = {
  month: '2026-12',
  days: [
    { date: '2026-12-01', teachers_percent: 100.0, employees_percent: 50.0, students_percent: 60.0 },
    { date: '2026-12-02', teachers_percent: 50.0, employees_percent: 0.0, students_percent: null },
    { date: '2026-12-03', teachers_percent: 0.0, employees_percent: 0.0, students_percent: 60.0 },
    { date: '2026-12-04', teachers_percent: 66.7, employees_percent: 50.0, students_percent: 50.0 },
  ],
};

const NO_EMPLOYEES = { total: 0, hadir: 0, terlambat: 0, alpa: 0, belum_absen: 0, percent: null, missing: [] };

/** 4 Desember dilihat sesudahnya (`today: false`) atau 4 Desember 07.30 saat jam absen masih buka.
 * Karyawan (D-60): Rudi terlambat, Sinta alpa/belum absen; `noEmployees` = sekolah tanpa karyawan. */
export function dashboardSummary(options: { today?: boolean; empty?: boolean; noEmployees?: boolean } = {}) {
  if (options.empty) {
    return {
      date: '2026-12-05',
      timezone: 'Asia/Jakarta',
      is_today: false,
      checkin_open: false,
      checkin_end: '09:00',
      school_day: false,
      has_data: false,
      message: 'Data presensi tidak ditemukan',
      teachers: { total: 3, hadir: 0, terlambat: 0, alpa: 0, belum_absen: 0, percent: null, missing: [] },
      employees: { ...NO_EMPLOYEES, total: 2 },
      students: { ...ZERO, total: 0, percent: null },
      sessions: { classes: 2, open: 0, closed: 0, not_opened: 2 },
      classes: [
        { id: 4, name: '4A', grade: '4', homeroom_teacher_name: 'Budi Santoso', active_students: 4, session_id: null, session_status: null, counts: ZERO, total: 0, percent: null },
        { id: 5, name: '5B', grade: '5', homeroom_teacher_name: 'Sari Dewi', active_students: 1, session_id: null, session_status: null, counts: ZERO, total: 0, percent: null },
      ],
      trend: TREND,
    };
  }
  const today = Boolean(options.today);
  return {
    date: '2026-12-04',
    timezone: 'Asia/Jakarta',
    is_today: today,
    checkin_open: today,
    checkin_end: '09:00',
    school_day: true,
    has_data: true,
    message: null,
    teachers: {
      total: 3,
      hadir: 2,
      terlambat: 0,
      alpa: today ? 0 : 1,
      belum_absen: today ? 1 : 0,
      percent: 66.7,
      missing: [{ teacher_id: 4, full_name: 'Dewi Lestari', status: today ? 'belum_absen' : 'alpa' }],
    },
    employees: options.noEmployees
      ? NO_EMPLOYEES
      : {
          total: 2,
          hadir: 0,
          terlambat: 1,
          alpa: today ? 0 : 1,
          belum_absen: today ? 1 : 0,
          percent: 50.0,
          missing: [{ teacher_id: 22, full_name: 'Sinta Maharani', status: today ? 'belum_absen' : 'alpa' }],
        },
    students: today
      ? { ...ZERO, hadir: 1, terlambat: 1, belum: 3, total: 5, percent: 40.0 }
      : { ...ZERO, hadir: 1, terlambat: 1, belum: 2, total: 4, percent: 50.0 },
    sessions: { classes: 2, open: 1, closed: 0, not_opened: 1 },
    classes: [
      {
        id: 4,
        name: '4A',
        grade: '4',
        homeroom_teacher_name: 'Budi Santoso',
        active_students: 4,
        session_id: 12,
        session_status: 'open',
        counts: { ...ZERO, hadir: 1, terlambat: 1, belum: 2 },
        total: 4,
        percent: 50.0,
      },
      {
        id: 5,
        name: '5B',
        grade: '5',
        homeroom_teacher_name: 'Sari Dewi',
        active_students: 1,
        session_id: null,
        session_status: null,
        counts: today ? { ...ZERO, belum: 1 } : ZERO,
        total: today ? 1 : 0,
        percent: today ? 0.0 : null,
      },
    ],
    trend: today ? { ...TREND, days: [...TREND.days.slice(0, 3), { ...TREND.days[3], students_percent: 40.0 }] } : TREND,
  };
}
