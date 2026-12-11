"""Penutupan otomatis sesi absensi siswa yang lupa ditutup guru.

- Diatur di Pengaturan (API-20/21): aktif/mati dan jamnya (bawaan aktif, 17:00 waktu sekolah).
- Sesi hari ini yang masih terbuka ditutup saat jam itu lewat; sesi hari sebelumnya yang masih
  terbuka langsung ditutup (mis. server mati pada jam tutup).
- Hasilnya sama dengan tutup manual (API-38): siswa yang belum dipindai diberi status bawaan
  (`unscanned_default_status`, metode `auto`), tercatat di log audit tanpa pelaku (sistem).
"""

from __future__ import annotations

import json
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select

import app.api  # noqa: F401 - muat paket API lebih dulu (hindari impor melingkar)
from app.db.models import AuditLog, StudentAttendance, StudentSession
from app.services.sessions import auto_close_due_sessions
from tests.factories import auth_headers, insert, make_classroom, make_student, make_teacher

WIB = ZoneInfo("Asia/Jakarta")
URL = "/api/admin/settings"
SETTINGS = {
    "id": 1,
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.218542,
    "longitude": 112.783415,
    "teacher_checkin_start": "06:00",
    "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00",
    "student_late_after": "07:00",
}
VALID = {
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.2405,
    "longitude": 112.7372,
    "radius_m": 80,
    "max_accuracy_m": 50,
    "teacher_checkin_start": "05:30",
    "teacher_checkin_end": "08:30",
    "teacher_late_after": "06:45",
    "student_late_after": "07:00",
    "face_threshold": 0.65,
    "liveness_threshold": 0.55,
    "max_sync_age_hours": 12,
    "timezone": "Asia/Jakarta",
}


def wib(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, day, hour, minute, tzinfo=WIB).astimezone(UTC)


@pytest.fixture
def settings_row(conn) -> None:
    insert(conn, "school_settings", **SETTINGS)


def open_session(conn, day: int, students: int = 2) -> tuple[int, list[int]]:
    kelas = make_classroom(conn)
    ids = [make_student(conn, classroom_id=kelas) for _ in range(students)]
    session_id = insert(
        conn,
        "student_sessions",
        classroom_id=kelas,
        date=date(2026, 12, day),
        status="open",
        opened_by_teacher_id=make_teacher(conn),
        opened_at=datetime(2026, 12, day, 0, 30),
    )
    return session_id, ids


# --- pengaturan --------------------------------------------------------------------------------


def test_bawaan_aktif_jam_17(api_client, conn, settings_row):
    body = api_client.get(URL, headers=auth_headers(conn, "admin")).json()
    assert body["session_auto_close_enabled"] is True
    assert body["session_auto_close_time"] == "17:00"


def test_admin_mengubah_jam_dan_mematikan_tercatat(api_client, conn, session, settings_row):
    admin = auth_headers(conn, "admin")
    body = {**VALID, "session_auto_close_enabled": False, "session_auto_close_time": "15:30"}
    response = api_client.put(URL, headers=admin, json=body)
    assert response.status_code == 200
    assert response.json()["session_auto_close_enabled"] is False
    assert response.json()["session_auto_close_time"] == "15:30"
    log = session.scalars(select(AuditLog).where(AuditLog.action == "settings_updated")).one()
    changes = json.loads(log.detail)["changes"]
    assert changes["session_auto_close_time"] == ["17:00", "15:30"]
    assert changes["session_auto_close_enabled"] == [True, False]


def test_tidak_dikirim_berarti_tidak_berubah(api_client, conn, settings_row):
    admin = auth_headers(conn, "admin")
    api_client.put(URL, headers=admin, json={**VALID, "session_auto_close_time": "16:00"})
    response = api_client.put(URL, headers=admin, json=VALID)
    assert response.json()["session_auto_close_time"] == "16:00"
    assert response.json()["session_auto_close_enabled"] is True


@pytest.mark.parametrize(
    ("value", "message"),
    [("", "Gagal: Kolom ini wajib diisi"), ("25:00", "Gagal: Format jam harus JJ:MM, mis. 07:00")],
)
def test_jam_tidak_valid_ditolak(api_client, conn, settings_row, value, message):
    admin = auth_headers(conn, "admin")
    response = api_client.put(URL, headers=admin, json={**VALID, "session_auto_close_time": value})
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": message,
        "field": "session_auto_close_time",
    }


# --- penutupan ---------------------------------------------------------------------------------


def test_sesi_hari_ini_belum_ditutup_sebelum_jamnya(conn, session, settings_row):
    session_id, _ = open_session(conn, 11)
    assert auto_close_due_sessions(session, wib(11, 16, 59)) == 0
    assert session.get(StudentSession, session_id).status == "open"


def test_sesi_hari_ini_ditutup_saat_jamnya_dan_siswa_belum_dipindai_jadi_alpa(
    conn, session, settings_row
):
    session_id, students = open_session(conn, 11, students=3)
    insert(
        conn,
        "student_attendances",
        session_id=session_id,
        student_id=students[0],
        status="hadir",
        method="qr",
        client_event_id="e-1",
        scanned_at=datetime(2026, 12, 11, 0, 40),
        synced_at=datetime(2026, 12, 11, 0, 40),
    )
    assert auto_close_due_sessions(session, wib(11, 17, 0)) == 1
    session.expire_all()
    closed = session.get(StudentSession, session_id)
    assert closed.status == "closed"
    rows = {
        r.student_id: r
        for r in session.scalars(
            select(StudentAttendance).where(StudentAttendance.session_id == session_id)
        )
    }
    assert rows[students[0]].status == "hadir"
    for student_id in students[1:]:
        assert rows[student_id].status == "alpa"
        assert rows[student_id].method == "auto"
    log = session.scalars(select(AuditLog).where(AuditLog.action == "student_session_closed")).one()
    assert log.actor_user_id is None
    detail = json.loads(log.detail)
    assert detail["session_id"] == session_id
    assert detail["auto_closed"] is True
    assert detail["auto_marked"] == 2


def test_sesi_hari_sebelumnya_langsung_ditutup(conn, session, settings_row):
    kemarin, _ = open_session(conn, 10)
    hari_ini, _ = open_session(conn, 11)
    assert auto_close_due_sessions(session, wib(11, 7, 0)) == 1
    session.expire_all()
    assert session.get(StudentSession, kemarin).status == "closed"
    assert session.get(StudentSession, hari_ini).status == "open"


def test_mati_tidak_menutup_apa_pun(conn, session, settings_row):
    conn.exec_driver_sql("UPDATE school_settings SET session_auto_close_enabled = 0")
    session_id, _ = open_session(conn, 10)
    assert auto_close_due_sessions(session, wib(11, 18, 0)) == 0
    assert session.get(StudentSession, session_id).status == "open"


def test_sesi_yang_sudah_ditutup_dan_tanpa_pengaturan_aman(conn, session):
    # Tanpa baris pengaturan (server baru sebelum seed) tidak error.
    assert auto_close_due_sessions(session, wib(11, 18, 0)) == 0
