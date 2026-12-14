"""Struktur tabel C300 3.2 (Template_C300_Sederhana kelompok 1, hal. 18–21) sebagai acuan tes.

Format kolom: nama -> (tipe, boleh NULL). Kolom yang di C300 tidak bertanda NOT NULL dianggap
boleh NULL, kecuali FK wajib yang dikunci NOT NULL berdasarkan kamus data C200
(docs/decisions.md D-17).
Penyimpangan lain dari C300 dicatat di docs/decisions.md D-16..D-20.
"""

INT, DT, DATE, BOOL, TEXT, FLOAT = "INT", "DATETIME", "DATE", "BOOLEAN", "TEXT", "FLOAT"


def vc(n: int) -> str:
    return f"VARCHAR({n})"


C300_TABLES: dict[str, dict[str, tuple[str, bool]]] = {
    "users": {
        "id": (INT, False),
        "username": (vc(80), False),
        "password_hash": (vc(255), False),
        "full_name": (vc(120), False),
        "role": (vc(20), False),
        "is_active": (BOOL, False),
        "created_at": (DT, False),
    },
    "teacher_profiles": {
        "id": (INT, False),
        "user_id": (INT, False),
        "nip": (vc(40), False),
        "face_enrolled": (BOOL, False),
        "face_enrolled_at": (DT, True),
        "created_at": (DT, False),
    },
    "teacher_face_samples": {
        "id": (INT, False),
        "teacher_id": (INT, False),
        "embedding": (TEXT, False),
        "created_at": (DT, False),
    },
    "classrooms": {
        "id": (INT, False),
        "name": (vc(80), False),
        "grade": (vc(20), False),
        "homeroom_teacher_id": (INT, False),
        "created_at": (DT, False),
    },
    "students": {
        "id": (INT, False),
        "nis": (vc(40), False),
        "full_name": (vc(120), False),
        "classroom_id": (INT, True),
        "qr_token": (vc(80), False),
        "is_active": (BOOL, False),
        "created_at": (DT, False),
    },
    "student_sessions": {
        "id": (INT, False),
        "classroom_id": (INT, False),
        "date": (DATE, False),
        "status": (vc(20), False),
        "opened_by_teacher_id": (INT, False),
        "opened_at": (DT, False),
        "closed_at": (DT, True),
        "created_at": (DT, False),
    },
    "student_attendances": {
        "id": (INT, False),
        "session_id": (INT, False),
        "student_id": (INT, False),
        "status": (vc(20), False),
        "method": (vc(20), False),
        "scanned_at": (DT, True),
        "scanned_by_teacher_id": (INT, True),
        "client_event_id": (vc(80), False),
        "device_info": (vc(255), True),
        "note": (vc(255), True),
        "synced_at": (DT, True),
        "synced_late": (BOOL, False),
        "created_at": (DT, False),
    },
    "teacher_attendances": {
        "id": (INT, False),
        "teacher_id": (INT, False),
        "date": (DATE, False),
        "check_in_at": (DT, False),
        "captured_at": (DT, True),
        "latitude": (FLOAT, True),
        "longitude": (FLOAT, True),
        "accuracy_m": (FLOAT, True),
        "distance_m": (FLOAT, True),
        "status": (vc(20), False),
        "liveness_score": (FLOAT, True),
        "method": (vc(20), False),
        "source": (vc(20), False),
        "client_event_id": (vc(80), False),
        "device_info": (vc(255), True),
        "note": (vc(255), True),
        "synced_at": (DT, True),
        "synced_late": (BOOL, False),
        "created_at": (DT, False),
    },
    "teacher_nonces": {
        "id": (INT, False),
        "teacher_id": (INT, False),
        "date": (DATE, False),
        "nonce": (vc(120), False),
        "used_at": (DT, True),
        "created_at": (DT, False),
    },
    "audit_logs": {
        "id": (INT, False),
        "actor_user_id": (INT, True),
        "action": (vc(80), False),
        "detail": (TEXT, True),
        "created_at": (DT, False),
    },
    "school_settings": {
        "id": (INT, False),
        "school_name": (vc(160), False),
        "latitude": (FLOAT, False),
        "longitude": (FLOAT, False),
        "radius_m": (INT, False),
        "max_accuracy_m": (INT, False),
        "teacher_checkin_start": (vc(5), False),
        "teacher_checkin_end": (vc(5), False),
        "teacher_late_after": (vc(5), False),
        "student_late_after": (vc(5), False),
        "face_threshold": (FLOAT, False),
        "liveness_threshold": (FLOAT, False),
        "unscanned_default_status": (vc(20), False),
        "max_sync_age_hours": (INT, False),
        "timezone": (vc(60), False),
        # Penutupan otomatis sesi absensi siswa (di luar C300).
        "session_auto_close_enabled": (BOOL, False),
        "session_auto_close_time": (vc(5), False),
        "updated_at": (DT, False),
    },
}

# UNIQUE satu kolom (C300) + teacher_profiles.nip (C200 SB9-F-09: NIP unik, D-18).
C300_UNIQUE_COLUMNS = {
    ("users", "username"),
    ("teacher_profiles", "user_id"),
    ("teacher_profiles", "nip"),
    ("classrooms", "name"),
    ("students", "nis"),
    ("students", "qr_token"),
    ("student_attendances", "client_event_id"),
    ("teacher_attendances", "client_event_id"),
    ("teacher_nonces", "nonce"),
}

# "UNIQUE bersama ..." di C300.
C300_UNIQUE_TOGETHER = {
    ("student_sessions", ("classroom_id", "date")),
    ("student_attendances", ("session_id", "student_id")),
    ("teacher_attendances", ("teacher_id", "date")),
}

C300_FOREIGN_KEYS = {
    ("teacher_profiles", "user_id"): "users.id",
    ("teacher_face_samples", "teacher_id"): "teacher_profiles.id",
    ("classrooms", "homeroom_teacher_id"): "teacher_profiles.id",
    ("students", "classroom_id"): "classrooms.id",
    ("student_sessions", "classroom_id"): "classrooms.id",
    ("student_sessions", "opened_by_teacher_id"): "teacher_profiles.id",
    ("student_attendances", "session_id"): "student_sessions.id",
    ("student_attendances", "student_id"): "students.id",
    ("student_attendances", "scanned_by_teacher_id"): "teacher_profiles.id",
    ("teacher_attendances", "teacher_id"): "teacher_profiles.id",
    ("teacher_nonces", "teacher_id"): "teacher_profiles.id",
    ("audit_logs", "actor_user_id"): "users.id",
}

# CHECK di C300, dengan nama constraint yang dipakai.
C300_CHECKS = {
    "users": {"ck_users_role"},
    "student_sessions": {"ck_student_sessions_status"},
    "student_attendances": {"ck_student_attendances_status", "ck_student_attendances_method"},
    "teacher_attendances": {
        "ck_teacher_attendances_status",
        "ck_teacher_attendances_method",
        "ck_teacher_attendances_source",
    },
    "school_settings": {"ck_school_settings_single_row"},
}


# ---------------------------------------------------------------------------
# F-03: hak akses per endpoint. Sumber: Tabel 3.5 C300 (kolom "Pengguna"), lalu disesuaikan
# dengan Tabel 3.7 C300 (hak akses per peran) dan C200 SB9-F-05 (docs/decisions.md D-27):
# - Kepala Sekolah boleh MELIHAT data master, pengaturan, dan log audit (Tabel 3.7: R).
# - Guru wali kelas boleh melihat rekap siswa kelasnya (C200 SB9-F-05; Tabel 3.7: R rekap
#   kelas wali).
# API-00 (/api/health) dan API-01 (login) terbuka tanpa token.
# ---------------------------------------------------------------------------
# D-58: peran Karyawan (tenaga kependidikan) — absen masuk dan rekam wajah seperti guru, tetapi
# tidak memindai kartu siswa, tidak membuka sesi kelas, dan tidak punya kelas wali.
ADMIN, KEPSEK, GURU, KARYAWAN = "admin", "kepsek", "guru", "karyawan"
_ALL = frozenset({ADMIN, KEPSEK, GURU, KARYAWAN})
_AKG = frozenset({ADMIN, KEPSEK, GURU})
_A = frozenset({ADMIN})
_AK = frozenset({ADMIN, KEPSEK})
_G = frozenset({GURU})
_GA = frozenset({GURU, ADMIN})
_GKY = frozenset({GURU, KEPSEK, KARYAWAN})

C300_PUBLIC_APIS = {"API-00", "API-01"}

C300_API_ROLES: dict[str, frozenset[str]] = {
    "API-02": _ALL,  # GET /api/auth/me
    "API-03": _ALL,  # POST /api/auth/change-password
    "API-04": _AK,  # GET teachers (Tabel 3.7: kepsek R)
    "API-05": _A,
    "API-06": _A,
    "API-07": _A,
    "API-08": _A,
    "API-09": _A,
    "API-10": _AK,  # GET classes (Tabel 3.7: kepsek R)
    "API-11": _A,
    "API-12": _A,
    "API-13": _A,
    "API-14": _A,
    "API-15": _AK,  # GET students (Tabel 3.7: kepsek R)
    "API-16": _A,
    "API-17": _A,
    "API-18": _A,
    "API-19": _A,
    "API-20": _AK,  # GET settings (Tabel 3.7: kepsek R)
    "API-21": _A,
    "API-22": _AK,  # GET audit-logs (Tabel 3.7: kepsek R log audit)
    **{f"API-{n}": _G for n in range(23, 32)},
    # Kepala Sekolah dan Karyawan juga absen masuk dan rekam wajah seperti guru (punya profil NBM);
    # pindai kartu siswa (API-24) tetap guru.
    **{f"API-{n}": _GKY for n in (23, 25, 26, 27, 28, 29, 30, 31)},
    **{f"API-{n}": _GA for n in range(32, 39)},
    # D-46 (F-12): Tabel 3.7 Admin TU hanya R, U untuk kehadiran siswa; buka sesi dan pindai
    # hanya guru (student_sessions.opened_by_teacher_id NOT NULL, D-17).
    "API-33": _G,
    "API-35": _G,
    "API-36": _G,
    "API-39": _AKG,  # GET reports/classes (guru: kelas wali saja, dibatasi di F-14)
    "API-40": _AK,
    "API-41": _AK,
    "API-42": _AKG,  # GET reports/students (guru: kelas wali saja, F-14)
    "API-43": _AKG,
    "API-44": _AK,
    # F-16 (BUILD_PLAN, SB9-F-10 sementara, D-03/D-50): peringkat datang paling awal. Guru hanya
    # siswa kelas walinya dan posisinya sendiri; Karyawan hanya posisinya sendiri (dibatasi di
    # endpoint).
    "API-45": _ALL,
    "API-46": _ALL,
    # Kenaikan kelas: pindahkan siswa ke kelas tujuan atau luluskan (di luar Tabel 3.5 C300).
    "API-47": _A,
}
