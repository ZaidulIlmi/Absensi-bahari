"""F-02: constraint C300 ditegakkan database (UNIQUE, CHECK, FK, NOT NULL, nilai bawaan).

SB9-D-01..08: data master dan transaksi presensi tersimpan sesuai aturan.
"""

from datetime import date, datetime

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from tests.factories import (
    insert,
    make_classroom,
    make_session,
    make_student,
    make_teacher,
    make_user,
    next_id,
)


def rejected(conn, fn, *, mentions: str | None = None) -> None:
    """Pastikan perintah ditolak database; transaksi luar tetap bisa dipakai."""
    with pytest.raises(DBAPIError) as exc_info:
        with conn.begin_nested():
            fn()
    if mentions:
        assert mentions in str(exc_info.value.orig), str(exc_info.value.orig)


def scalar(conn, sql: str, **params):
    return conn.execute(text(sql), params).scalar_one()


# ----------------------------------------------------------------- users


def test_users_username_unique(conn):
    make_user(conn, username="sama")
    rejected(conn, lambda: make_user(conn, username="sama"), mentions="Duplicate")


@pytest.mark.parametrize("role", ["admin", "guru", "kepsek", "karyawan"])
def test_users_valid_roles_accepted(conn, role):
    make_user(conn, role=role)


@pytest.mark.parametrize("role", ["siswa", "Admin", ""])
def test_users_role_check(conn, role):
    rejected(conn, lambda: make_user(conn, role=role), mentions="ck_users_role")


def test_users_defaults(conn):
    uid = make_user(conn)
    row = conn.execute(
        text("SELECT is_active, created_at FROM users WHERE id=:i"), {"i": uid}
    ).one()
    assert row.is_active == 1
    assert isinstance(row.created_at, datetime)


def test_users_full_name_not_null(conn):
    rejected(conn, lambda: make_user(conn, full_name=None))


# ------------------------------------------------------- teacher_profiles


def test_teacher_profile_one_per_user(conn):
    uid = make_user(conn)
    make_teacher(conn, user_id=uid)
    rejected(conn, lambda: make_teacher(conn, user_id=uid), mentions="Duplicate")


def test_teacher_nip_unique(conn):
    make_teacher(conn, nip="1987")
    rejected(conn, lambda: make_teacher(conn, nip="1987"), mentions="Duplicate")


def test_teacher_profile_user_must_exist(conn):
    rejected(conn, lambda: make_teacher(conn, user_id=999_999), mentions="foreign key")


def test_teacher_profile_face_enrolled_default_false(conn):
    tid = make_teacher(conn)
    assert scalar(conn, "SELECT face_enrolled FROM teacher_profiles WHERE id=:i", i=tid) == 0


def test_user_with_teacher_profile_cannot_be_deleted(conn):
    uid = make_user(conn)
    make_teacher(conn, user_id=uid)
    rejected(conn, lambda: conn.execute(text("DELETE FROM users WHERE id=:i"), {"i": uid}))


# --------------------------------------------------- teacher_face_samples


def test_face_samples_deleted_with_teacher(conn):
    tid = make_teacher(conn)
    insert(conn, "teacher_face_samples", teacher_id=tid, embedding="terenkripsi")
    conn.execute(text("DELETE FROM teacher_profiles WHERE id=:i"), {"i": tid})
    count = scalar(conn, "SELECT COUNT(*) FROM teacher_face_samples WHERE teacher_id=:i", i=tid)
    assert count == 0


def test_face_sample_embedding_not_null(conn):
    tid = make_teacher(conn)
    rejected(conn, lambda: insert(conn, "teacher_face_samples", teacher_id=tid, embedding=None))


# ------------------------------------------------------------ classrooms


def test_classroom_name_unique(conn):
    make_classroom(conn, name="1A")
    rejected(conn, lambda: make_classroom(conn, name="1A"), mentions="Duplicate")


def test_classroom_needs_homeroom_teacher(conn):
    rejected(conn, lambda: make_classroom(conn, homeroom_teacher_id=None))


def test_homeroom_teacher_cannot_be_deleted(conn):
    tid = make_teacher(conn)
    make_classroom(conn, homeroom_teacher_id=tid)
    rejected(
        conn, lambda: conn.execute(text("DELETE FROM teacher_profiles WHERE id=:i"), {"i": tid})
    )


# -------------------------------------------------------------- students


def test_student_nis_unique(conn):
    make_student(conn, nis="2026001")
    rejected(conn, lambda: make_student(conn, nis="2026001"), mentions="Duplicate")


def test_student_qr_token_unique(conn):
    make_student(conn, qr_token="tok-sama")
    rejected(conn, lambda: make_student(conn, qr_token="tok-sama"), mentions="Duplicate")


def test_student_qr_token_case_sensitive(conn):
    # Token acak peka huruf besar/kecil (D-22): "AbC" dan "abc" adalah token berbeda.
    make_student(conn, qr_token="AbCdEf")
    make_student(conn, qr_token="abcdef")


def test_student_without_classroom_allowed(conn):
    make_student(conn, classroom_id=None)


def test_classroom_with_students_cannot_be_deleted(conn):
    cid = make_classroom(conn)
    make_student(conn, classroom_id=cid)
    rejected(conn, lambda: conn.execute(text("DELETE FROM classrooms WHERE id=:i"), {"i": cid}))


# ------------------------------------------------------ student_sessions


def test_one_session_per_classroom_per_day(conn):
    cid = make_classroom(conn)
    make_session(conn, classroom_id=cid, date=date(2026, 10, 12))
    rejected(
        conn,
        lambda: make_session(conn, classroom_id=cid, date=date(2026, 10, 12)),
        mentions="Duplicate",
    )
    make_session(conn, classroom_id=cid, date=date(2026, 10, 13))


def test_session_status_check(conn):
    rejected(
        conn, lambda: make_session(conn, status="paused"), mentions="ck_student_sessions_status"
    )


# --------------------------------------------------- student_attendances


def student_attendance(conn, **overrides) -> int:
    values = {
        "session_id": make_session(conn),
        "student_id": make_student(conn),
        "status": "hadir",
        "method": "qr",
        "client_event_id": f"evt-{next_id()}",
    }
    values.update(overrides)
    return insert(conn, "student_attendances", **values)


@pytest.mark.parametrize("status", ["hadir", "terlambat", "sakit", "izin", "alpa"])
def test_student_attendance_valid_status(conn, status):
    student_attendance(conn, status=status)


@pytest.mark.parametrize("status", ["bolos", "Hadir", "ALPA"])
def test_student_attendance_status_check(conn, status):
    # Kode status peka huruf (D-22): "Hadir" dari contoh C200 tidak sama dengan "hadir".
    rejected(
        conn,
        lambda: student_attendance(conn, status=status),
        mentions="ck_student_attendances_status",
    )


@pytest.mark.parametrize("method", ["qr", "manual", "auto"])
def test_student_attendance_valid_method(conn, method):
    student_attendance(conn, method=method)


def test_student_attendance_method_check(conn):
    rejected(
        conn,
        lambda: student_attendance(conn, method="face"),
        mentions="ck_student_attendances_method",
    )


def test_student_scanned_once_per_session(conn):
    sid, stid = make_session(conn), make_student(conn)
    student_attendance(conn, session_id=sid, student_id=stid)
    rejected(
        conn,
        lambda: student_attendance(conn, session_id=sid, student_id=stid),
        mentions="Duplicate",
    )


def test_student_client_event_id_unique(conn):
    # Kiriman ulang dari HP (sinkronisasi offline) tidak boleh menggandakan data.
    student_attendance(conn, client_event_id="evt-x")
    rejected(conn, lambda: student_attendance(conn, client_event_id="evt-x"), mentions="Duplicate")


def test_student_attendance_synced_late_default_false(conn):
    aid = student_attendance(conn)
    assert scalar(conn, "SELECT synced_late FROM student_attendances WHERE id=:i", i=aid) == 0


# --------------------------------------------------- teacher_attendances


def teacher_attendance(conn, **overrides) -> int:
    values = {
        "teacher_id": make_teacher(conn),
        "date": date(2026, 10, 12),
        "check_in_at": datetime(2026, 10, 11, 23, 48, 15),
        "status": "hadir",
        "method": "face",
        "source": "online",
        "client_event_id": f"evt-t-{next_id()}",
    }
    values.update(overrides)
    return insert(conn, "teacher_attendances", **values)


def test_teacher_one_check_in_per_day(conn):
    tid = make_teacher(conn)
    teacher_attendance(conn, teacher_id=tid)
    rejected(conn, lambda: teacher_attendance(conn, teacher_id=tid), mentions="Duplicate")


@pytest.mark.parametrize("status", ["hadir", "terlambat"])
def test_teacher_valid_status(conn, status):
    teacher_attendance(conn, status=status)


@pytest.mark.parametrize("status", ["pulang", "alpa", "izin"])
def test_teacher_status_check(conn, status):
    rejected(
        conn,
        lambda: teacher_attendance(conn, status=status),
        mentions="ck_teacher_attendances_status",
    )


@pytest.mark.parametrize("method", ["qr", "Face", "face_recognition"])
def test_teacher_method_only_face(conn, method):
    rejected(
        conn,
        lambda: teacher_attendance(conn, method=method),
        mentions="ck_teacher_attendances_method",
    )


@pytest.mark.parametrize("source", ["online", "offline"])
def test_teacher_valid_source(conn, source):
    teacher_attendance(conn, source=source)


def test_teacher_source_check(conn):
    rejected(
        conn,
        lambda: teacher_attendance(conn, source="sms"),
        mentions="ck_teacher_attendances_source",
    )


def test_teacher_client_event_id_unique(conn):
    teacher_attendance(conn, client_event_id="evt-t")
    rejected(conn, lambda: teacher_attendance(conn, client_event_id="evt-t"), mentions="Duplicate")


def test_teacher_gps_coordinates_keep_six_decimals(conn):
    # D-19: FLOAT(53) menyimpan koordinat contoh C200 tanpa kehilangan presisi.
    aid = teacher_attendance(conn, latitude=-7.218542, longitude=112.783415)
    row = conn.execute(
        text("SELECT latitude, longitude FROM teacher_attendances WHERE id=:i"), {"i": aid}
    ).one()
    assert round(row.latitude, 6) == -7.218542
    assert round(row.longitude, 6) == 112.783415


# -------------------------------------------------------- teacher_nonces


def test_client_event_id_case_sensitive(conn):
    student_attendance(conn, client_event_id="Evt-1")
    student_attendance(conn, client_event_id="evt-1")


def test_nonce_unique(conn):
    tid = make_teacher(conn)
    insert(conn, "teacher_nonces", teacher_id=tid, date=date(2026, 10, 12), nonce="n-1")
    rejected(
        conn,
        lambda: insert(
            conn, "teacher_nonces", teacher_id=tid, date=date(2026, 10, 12), nonce="n-1"
        ),
        mentions="Duplicate",
    )


# ------------------------------------------------------------ audit_logs


def test_audit_log_without_actor_allowed(conn):
    # Login gagal dengan username tak dikenal tetap dicatat (F-04).
    insert(conn, "audit_logs", actor_user_id=None, action="login_failed", detail="username=x")


def test_user_with_audit_logs_cannot_be_deleted(conn):
    uid = make_user(conn)
    insert(conn, "audit_logs", actor_user_id=uid, action="login_success")
    rejected(conn, lambda: conn.execute(text("DELETE FROM users WHERE id=:i"), {"i": uid}))


# -------------------------------------------------------- school_settings

SETTINGS_REQUIRED = {
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.218542,
    "longitude": 112.783415,
    "teacher_checkin_start": "06:00",
    "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00",
    "student_late_after": "07:00",
}


def test_school_settings_defaults_follow_c200(conn):
    conn.execute(text("DELETE FROM school_settings"))
    insert(conn, "school_settings", id=1, **SETTINGS_REQUIRED)
    row = conn.execute(text("SELECT * FROM school_settings WHERE id=1")).mappings().one()
    assert row["radius_m"] == 100  # C200 SB9-F-01 (C300 menulis 200, D-16)
    assert row["max_accuracy_m"] == 100
    assert row["face_threshold"] == pytest.approx(0.60)  # C200 SB9-F-02 (C300 menulis 0,78, D-16)
    assert row["liveness_threshold"] == pytest.approx(0.50)  # SB9-F-07
    assert row["unscanned_default_status"] == "alpa"
    assert row["max_sync_age_hours"] == 24
    assert row["timezone"] == "Asia/Jakarta"
    assert isinstance(row["updated_at"], datetime)


def test_school_settings_only_one_row(conn):
    conn.execute(text("DELETE FROM school_settings"))
    insert(conn, "school_settings", id=1, **SETTINGS_REQUIRED)
    rejected(
        conn,
        lambda: insert(conn, "school_settings", id=2, **SETTINGS_REQUIRED),
        mentions="ck_school_settings_single_row",
    )


def test_school_settings_coordinates_required(conn):
    conn.execute(text("DELETE FROM school_settings"))
    values = {**SETTINGS_REQUIRED, "latitude": None}
    rejected(conn, lambda: insert(conn, "school_settings", id=1, **values))
