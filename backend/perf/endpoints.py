"""F-18: satu daftar endpoint yang dipanggil Locust dan bench (dicek tes terhadap rute asli).

Nama permintaan di laporan = "<ID API> <keterangan>", agar cocok dengan C300 Tabel 3.5.
"""

from __future__ import annotations

ENDPOINTS: dict[str, tuple[str, str, str]] = {
    # kunci: (ID API C300, method, path)
    "login": ("API-01", "POST", "/api/auth/login"),
    "teacher_me": ("API-23", "GET", "/api/teacher/me"),
    "teacher_classes": ("API-24", "GET", "/api/teacher/classes"),
    "today": ("API-27", "GET", "/api/teacher/attendance/today"),
    "history": ("API-28", "GET", "/api/teacher/attendance/history"),
    "check_in": ("API-29", "POST", "/api/teacher/attendance/check-in"),
    "sessions": ("API-32", "GET", "/api/student-sessions"),
    "open_session": ("API-33", "POST", "/api/student-sessions/open"),
    "session_detail": ("API-34", "GET", "/api/student-sessions/{session_id}"),
    "scan": ("API-36", "POST", "/api/student-sessions/{session_id}/sync"),
    "close_session": ("API-38", "POST", "/api/student-sessions/{session_id}/close"),
    "audit_logs": ("API-22", "GET", "/api/admin/audit-logs"),
    "report_classes": ("API-39", "GET", "/api/reports/classes"),
    "report_teachers": ("API-40", "GET", "/api/reports/teachers"),
    "report_teachers_export": ("API-41", "GET", "/api/reports/teachers/export"),
    "report_students": ("API-42", "GET", "/api/reports/students"),
    "report_students_export": ("API-43", "GET", "/api/reports/students/export"),
    "dashboard": ("API-44", "GET", "/api/dashboard/summary"),
    "early": ("API-45", "GET", "/api/reports/early-arrivals"),
}

LABELS: dict[str, str] = {
    "login": "login",
    "teacher_me": "profil guru",
    "teacher_classes": "kelas guru",
    "today": "status hari ini + nonce",
    "history": "riwayat absen",
    "check_in": "absen masuk (GPS + wajah)",
    "sessions": "daftar sesi",
    "open_session": "buka sesi",
    "session_detail": "detail sesi",
    "scan": "pindai kartu",
    "close_session": "tutup sesi",
    "audit_logs": "log audit",
    "report_classes": "daftar kelas laporan",
    "report_teachers": "rekap guru",
    "report_teachers_export": "unduh rekap guru",
    "report_students": "rekap siswa",
    "report_students_export": "unduh rekap siswa",
    "dashboard": "dashboard",
    "early": "peringkat paling awal",
}

# SB9-NF-04 menyebut "permintaan presensi": absen masuk guru dan pindai kartu siswa.
PRESENCE = {"today", "check_in", "open_session", "scan"}

# Batas mutlak p95 (ms) dari C200: SB9-F-08 login → beranda ≤ 2 s; SB9-NF-01 validasi lokasi ≤ 2 s
# pada 95% (absen masuk); SB9-NF-03 pindai ≤ 1 s/kartu; SB9-F-05 lihat ≤ 2 s, unduh ≤ 4 s.
DEFAULT_LIMIT_MS = 2000
LIMIT_MS = {
    "scan": 1000,
    "report_teachers_export": 4000,
    "report_students_export": 4000,
}


def key_for(stat_name: str) -> str | None:
    """Nama statistik "API-29 ..." → kunci endpoint ("check_in"), lewat ID API."""
    api_id = stat_name.split(" ", 1)[0]
    return next((k for k, (a, _, _) in ENDPOINTS.items() if a == api_id), None)


def url(key: str, **params: object) -> str:
    """Path endpoint dengan parameter jalur terisi; parameter kurang → KeyError."""
    return ENDPOINTS[key][2].format(**params)


def name(key: str) -> str:
    """Nama permintaan di statistik Locust, mis. "API-29 absen masuk (GPS + wajah)"."""
    return f"{ENDPOINTS[key][0]} {LABELS[key]}"
