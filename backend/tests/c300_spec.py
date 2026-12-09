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
