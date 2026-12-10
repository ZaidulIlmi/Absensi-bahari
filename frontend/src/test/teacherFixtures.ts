// Data tiruan layar guru (F-10): API-23 /teacher/me dan API-27 /teacher/attendance/today.
export const SCHOOL = { name: 'SD Bahari Muhammadiyah 9', latitude: -7.218542, longitude: 112.783415, radius_m: 100, max_accuracy_m: 100 };
export const NEAR = { latitude: SCHOOL.latitude + 30 / 111_320, longitude: SCHOOL.longitude };
export const FAR = { latitude: SCHOOL.latitude + 250 / 111_320, longitude: SCHOOL.longitude };

export const ATTENDANCE = {
  id: 9,
  date: '2026-12-11',
  check_in_at: '2026-12-10T23:45:00Z',
  status: 'hadir',
  distance_m: 30,
  source: 'online',
};

export function today(overrides: object = {}) {
  return {
    date: '2026-12-11',
    timezone: 'Asia/Jakarta',
    checkin_start: '06:00',
    checkin_end: '09:00',
    late_after: '07:00',
    face_enrolled: true,
    checked_in: false,
    attendance: null,
    school: SCHOOL,
    ...overrides,
  };
}

export function todayWithNonce(nonce = 'nonce-1', overrides: object = {}) {
  return { ...today(overrides), nonce, nonce_expires_at: '2026-12-11T00:00:00Z' };
}

export function teacherMe(todayOverrides: object = {}, teacherOverrides: object = {}) {
  return {
    teacher: { id: 3, full_name: 'Budi Santoso', nip: '1987', face_enrolled: true, face_enrolled_at: '2026-12-01T00:00:00Z', ...teacherOverrides },
    homeroom_classes: [{ id: 7, name: '4A' }],
    today: today(todayOverrides),
  };
}
