"""F-12: sesi kelas dan pindai kartu siswa — API-24, API-32..38.

SB9-F-03 (pindai kartu, tutup sesi → yang belum dipindai `alpa`), SB9-NF-03 (≤ 1 detik/kartu),
SB9-NF-07 (pemindai dan perubahan tercatat), SB9-C-02 (siswa hanya lewat pemindaian guru).
Jam dikendalikan lewat dependency `get_now`.
"""

from __future__ import annotations

import hashlib
import json
import time
import uuid
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.clock import get_now
from app.core.jwt import create_access_token
from app.db.models import AuditLog, StudentAttendance, StudentSession
from app.main import create_app
from tests.factories import insert, make_user

WIB = ZoneInfo("Asia/Jakarta")
SETTINGS_ROW = {
    "id": 1,
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.218542,
    "longitude": 112.783415,
    "teacher_checkin_start": "06:00",
    "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00",
    "student_late_after": "07:00",
}
CLASSES = "/api/teacher/classes"
SESSIONS = "/api/student-sessions"


def wib(hour: int, minute: int, day: int = 11, second: int = 0) -> datetime:
    """Jam sekolah (WIB) pada Desember 2026 → datetime UTC."""
    return datetime(2026, 12, day, hour, minute, second, tzinfo=WIB).astimezone(UTC)


def iso(value: datetime) -> str:
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


class Clock:
    def __init__(self) -> None:
        self.now = wib(6, 50)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def client(session: Session, conn, clock: Clock) -> TestClient:
    insert(conn, "school_settings", **SETTINGS_ROW)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_now] = clock
    return TestClient(app)


def headers_for(user_id: int, role: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}


def make_guru(conn, name: str = "Budi Santoso") -> tuple[int, dict]:
    user_id = make_user(conn, role="guru", full_name=name)
    teacher_id = insert(conn, "teacher_profiles", user_id=user_id, nip=f"NIP-{user_id}")
    return teacher_id, headers_for(user_id, "guru")


def make_class(conn, name: str, homeroom: int) -> int:
    return insert(conn, "classrooms", name=name, grade=name[0], homeroom_teacher_id=homeroom)


def make_students(conn, classroom_id: int, count: int, prefix: str = "S") -> list[dict]:
    rows = []
    for n in range(count):
        token = f"tok-{prefix}-{classroom_id}-{n}-{uuid.uuid4().hex[:8]}"
        student_id = insert(
            conn,
            "students",
            nis=f"{prefix}{classroom_id}{n:03d}{uuid.uuid4().hex[:4]}",
            full_name=f"Siswa {prefix}{n:02d}",
            classroom_id=classroom_id,
            qr_token=token,
        )
        rows.append({"id": student_id, "token": token, "name": f"Siswa {prefix}{n:02d}"})
    return rows


@pytest.fixture
def school(conn):
    """Dua kelas: 1A (wali Budi, 5 siswa + 1 nonaktif) dan 2B (wali Sari, 3 siswa)."""
    budi, budi_h = make_guru(conn, "Budi Santoso")
    sari, sari_h = make_guru(conn, "Sari Dewi")
    class_a = make_class(conn, "1A", budi)
    class_b = make_class(conn, "2B", sari)
    students_a = make_students(conn, class_a, 5, "A")
    students_b = make_students(conn, class_b, 3, "B")
    inactive = make_students(conn, class_a, 1, "X")[0]
    conn.exec_driver_sql(f"UPDATE students SET is_active = 0 WHERE id = {inactive['id']}")
    admin_id = make_user(conn, role="admin", full_name="Admin TU")
    kepsek_id = make_user(conn, role="kepsek", full_name="Kepala Sekolah")
    return {
        "budi": budi,
        "budi_h": budi_h,
        "sari": sari,
        "sari_h": sari_h,
        "class_a": class_a,
        "class_b": class_b,
        "a": students_a,
        "b": students_b,
        "inactive": inactive,
        "admin_h": headers_for(admin_id, "admin"),
        "kepsek_h": headers_for(kepsek_id, "kepsek"),
    }


def open_session(client: TestClient, headers: dict, classroom_id: int):
    return client.post(f"{SESSIONS}/open", headers=headers, json={"classroom_id": classroom_id})


@pytest.fixture
def opened(client: TestClient, school) -> dict:
    response = open_session(client, school["budi_h"], school["class_a"])
    assert response.status_code == 201, response.text
    return response.json()


def event(token: str, scanned_at: datetime, **extra) -> dict:
    return {
        "client_event_id": str(uuid.uuid4()),
        "qr_token": token,
        "scanned_at": iso(scanned_at),
        **extra,
    }


def sync(client: TestClient, headers: dict, session_id: int, events: list[dict]):
    return client.post(f"{SESSIONS}/{session_id}/sync", headers=headers, json={"events": events})


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action)).all()
    return [json.loads(r.detail or "{}") for r in rows]


# --- API-24: kelas untuk guru ----------------------------------------------------------------


def test_teacher_classes_homeroom_first_with_today_session(client, school, opened):
    """API-24: kelas wali di atas; semua kelas tampil untuk guru pengganti (C200 UC-03)."""
    response = client.get(CLASSES, headers=school["sari_h"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["date"] == "2026-12-11"
    names = [c["name"] for c in body["items"]]
    assert names == ["2B", "1A"]
    by_name = {c["name"]: c for c in body["items"]}
    assert by_name["2B"]["is_homeroom"] is True
    assert by_name["1A"]["is_homeroom"] is False
    assert by_name["1A"]["student_count"] == 5  # siswa nonaktif tidak dihitung
    assert by_name["1A"]["session"] == {"id": opened["id"], "status": "open"}
    assert by_name["2B"]["session"] is None
    assert by_name["1A"]["homeroom_teacher_name"] == "Budi Santoso"


@pytest.mark.parametrize("role", ["admin", "kepsek"])
def test_teacher_classes_guru_only(client, conn, school, role):
    user_id = make_user(conn, role=role)
    assert client.get(CLASSES, headers=headers_for(user_id, role)).status_code == 403


# --- API-33: buka sesi ------------------------------------------------------------------------


def test_open_session_creates_today_session_and_audit(client, session, school):
    response = open_session(client, school["budi_h"], school["class_a"])
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "open"
    assert body["date"] == "2026-12-11"
    assert body["classroom"]["name"] == "1A"
    assert body["opened_by"] == "Budi Santoso"
    assert body["counts"]["belum"] == 5
    row = session.get(StudentSession, body["id"])
    assert row.opened_by_teacher_id == school["budi"]
    assert audits(session, "student_session_opened")[0]["classroom_id"] == school["class_a"]


def test_open_session_twice_returns_same_open_session(client, school, opened):
    """Dua HP/guru membuka kelas yang sama → sesi yang sama (UNIQUE kelas + tanggal)."""
    again = open_session(client, school["sari_h"], school["class_a"])
    assert again.status_code == 200
    assert again.json()["id"] == opened["id"]


def test_substitute_teacher_can_open_other_class(client, school):
    """C200 SB9-F-03/UC-03: guru pengganti memindai kelas lain saat wali berhalangan."""
    response = open_session(client, school["sari_h"], school["class_a"])
    assert response.status_code == 201
    assert response.json()["opened_by"] == "Sari Dewi"


def test_open_closed_session_rejected(client, school, opened):
    assert (
        client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["budi_h"]).status_code == 200
    )
    again = open_session(client, school["budi_h"], school["class_a"])
    assert again.status_code == 409
    assert again.json()["detail"]["code"] == "session_closed"


def test_open_session_unknown_class(client, school):
    response = open_session(client, school["budi_h"], 999_999)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "classroom_not_found"


def test_open_session_requires_classroom(client, school):
    response = client.post(f"{SESSIONS}/open", headers=school["budi_h"], json={})
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == "classroom_id"


def test_admin_cannot_open_or_scan(client, school, opened):
    """D-46: Admin TU (Tabel 3.7: R, U) tidak membuka sesi/memindai; opened_by NN guru."""
    assert open_session(client, school["admin_h"], school["class_b"]).status_code == 403
    scan = sync(
        client, school["admin_h"], opened["id"], [event(school["a"][0]["token"], wib(6, 51))]
    )
    assert scan.status_code == 403
    bundle = client.get(f"{SESSIONS}/{opened['id']}/offline-bundle", headers=school["admin_h"])
    assert bundle.status_code == 403


def test_kepsek_has_no_session_access(client, school, opened):
    h = school["kepsek_h"]
    assert client.get(SESSIONS, headers=h).status_code == 403
    assert client.get(f"{SESSIONS}/{opened['id']}", headers=h).status_code == 403


# --- API-36: pindai (online/offline) ---------------------------------------------------------


def test_scan_records_hadir_with_scanner_and_device(client, session, school, opened):
    s0 = school["a"][0]
    response = sync(
        client,
        school["budi_h"],
        opened["id"],
        [event(s0["token"], wib(6, 51), device_info="HP Budi")],
    )
    assert response.status_code == 200, response.text
    result = response.json()["results"][0]
    assert result["result"] == "recorded"
    assert result["code"] == "recorded"
    assert result["student"]["full_name"] == s0["name"]
    assert result["attendance"]["status"] == "hadir"
    assert "Berhasil" in result["message"]
    row = session.scalar(select(StudentAttendance).where(StudentAttendance.student_id == s0["id"]))
    assert row.method == "qr"
    assert row.scanned_by_teacher_id == school["budi"]  # SB9-NF-07: ID pemindai
    assert row.device_info == "HP Budi"
    assert row.synced_at is not None
    assert row.synced_late is False


def test_scan_after_student_late_after_is_terlambat(client, school, opened):
    client.app.dependency_overrides[get_now].now = wib(7, 10)
    s0 = school["a"][0]
    scan = sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(7, 1))])
    assert scan.json()["results"][0]["attendance"]["status"] == "terlambat"
    s1 = school["a"][1]
    edge = sync(client, school["budi_h"], opened["id"], [event(s1["token"], wib(7, 0, second=59))])
    assert edge.json()["results"][0]["attendance"]["status"] == "hadir"


def test_scan_unknown_code_rejected_with_c200_message(client, session, school, opened):
    response = sync(
        client, school["budi_h"], opened["id"], [event("bukan-kode-sekolah", wib(6, 51))]
    )
    result = response.json()["results"][0]
    assert result["result"] == "rejected"
    assert result["code"] == "invalid_code"
    assert result["message"] == "Gagal: Kode barcode tidak valid atau tidak terdaftar"
    assert session.scalar(select(func.count()).select_from(StudentAttendance)) == 0


def test_scan_inactive_student_rejected(client, school, opened):
    result = sync(
        client, school["budi_h"], opened["id"], [event(school["inactive"]["token"], wib(6, 51))]
    ).json()["results"][0]
    assert result["code"] == "invalid_code"


def test_scan_student_from_other_class_rejected(client, school, opened):
    result = sync(
        client, school["budi_h"], opened["id"], [event(school["b"][0]["token"], wib(6, 51))]
    ).json()["results"][0]
    assert result["result"] == "rejected"
    assert result["code"] == "other_class"
    assert "2B" in result["message"]


def test_scan_same_student_twice_is_already_scanned(client, school, opened):
    """C200 UC-03 6e–6f: siswa sudah tercatat → pesan "sudah tercatat", tidak ganda."""
    s0 = school["a"][0]
    sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(6, 51))])
    second = sync(client, school["sari_h"], opened["id"], [event(s0["token"], wib(6, 52))])
    result = second.json()["results"][0]
    assert result["result"] == "duplicate"
    assert result["code"] == "already_scanned"
    assert "sudah tercatat" in result["message"]


def test_resend_same_event_is_idempotent(client, session, school, opened):
    ev = event(school["a"][0]["token"], wib(6, 51))
    first = sync(client, school["budi_h"], opened["id"], [ev])
    again = sync(client, school["budi_h"], opened["id"], [ev])
    assert first.json()["results"][0]["result"] == "recorded"
    result = again.json()["results"][0]
    assert result["result"] == "duplicate"
    assert result["code"] == "duplicate"
    assert result["attendance"]["status"] == "hadir"
    assert session.scalar(select(func.count()).select_from(StudentAttendance)) == 1


def test_twenty_offline_scans_sync_without_duplicates(client, conn, session, school):
    """BUILD_PLAN F-12: 20 pindaian offline → 20/20 tersinkron tanpa duplikat."""
    class_c = make_class(conn, "3C", school["budi"])
    students = make_students(conn, class_c, 20, "C")
    opened = open_session(client, school["budi_h"], class_c).json()
    events = [event(s["token"], wib(6, 30 + i // 2)) for i, s in enumerate(students)]
    client.app.dependency_overrides[get_now].now = wib(
        9, 15
    )  # internet kembali setelah jam pelajaran dimulai
    first = sync(client, school["budi_h"], opened["id"], events[:12])
    # koneksi putus setelah tersimpan: HP mengirim ulang semuanya
    second = sync(client, school["budi_h"], opened["id"], events)
    assert [r["result"] for r in first.json()["results"]] == ["recorded"] * 12
    results = second.json()["results"]
    assert [r["result"] for r in results] == ["duplicate"] * 12 + ["recorded"] * 8
    count = (
        select(func.count())
        .select_from(StudentAttendance)
        .where(StudentAttendance.session_id == opened["id"])
    )
    assert session.scalar(count) == 20
    rows = session.scalars(
        select(StudentAttendance).where(StudentAttendance.session_id == opened["id"])
    ).all()
    assert {r.client_event_id for r in rows} == {e["client_event_id"] for e in events}
    # waktu pindai dari HP dipakai untuk status, bukan waktu sinkron
    assert {r.status for r in rows} == {"hadir"}


def test_sync_performance_one_second_per_card(client, school, opened):
    """SB9-NF-03: pencatatan ≤ 1 detik per kartu (di server, tanpa jaringan)."""
    s0, s1 = school["a"][0], school["a"][1]
    start = time.perf_counter()
    response = sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(6, 51))])
    single = time.perf_counter() - start
    assert response.status_code == 200
    assert single < 1.0
    start = time.perf_counter()
    sync(client, school["budi_h"], opened["id"], [event(s1["token"], wib(6, 52))])
    assert time.perf_counter() - start < 1.0


def test_scan_rejects_future_and_wrong_day(client, school, opened):
    s0, s1 = school["a"][0], school["a"][1]
    future = sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(7, 30))])
    assert future.json()["results"][0]["code"] == "scanned_in_future"
    other_day = sync(
        client, school["budi_h"], opened["id"], [event(s1["token"], wib(6, 50, day=10))]
    )
    assert other_day.json()["results"][0]["code"] == "wrong_date"


def test_scan_invalid_event_fields_rejected_per_event(client, school, opened):
    good = event(school["a"][0]["token"], wib(6, 51))
    bad = {"client_event_id": "x", "qr_token": "", "scanned_at": None}
    results = sync(client, school["budi_h"], opened["id"], [bad, good]).json()["results"]
    assert results[0]["result"] == "rejected"
    assert results[0]["code"] == "invalid_event"
    assert results[1]["result"] == "recorded"


@pytest.mark.parametrize("events", [[], [{}] * 101])
def test_sync_batch_size_limits(client, school, opened, events):
    response = sync(client, school["budi_h"], opened["id"], events)
    assert response.status_code == 422


def test_sync_records_one_audit_per_batch(client, session, school, opened):
    events = [event(s["token"], wib(6, 51)) for s in school["a"][:3]]
    events.append(event("palsu", wib(6, 52)))
    sync(client, school["budi_h"], opened["id"], events)
    detail = audits(session, "student_scan_synced")
    assert len(detail) == 1
    assert detail[0]["session_id"] == opened["id"]
    assert detail[0]["recorded"] == 3
    assert detail[0]["rejected"] == [
        {"client_event_id": events[3]["client_event_id"], "code": "invalid_code"}
    ]


def test_scan_unknown_session_404(client, school):
    response = sync(client, school["budi_h"], 999_999, [event("x", wib(6, 51))])
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "session_not_found"


# --- API-35: bundel offline ------------------------------------------------------------------


def test_offline_bundle_has_hashed_tokens_not_raw(client, school, opened):
    """D-46: bundel berisi hash kode kartu per sesi, bukan kode asli (D-36)."""
    response = client.get(f"{SESSIONS}/{opened['id']}/offline-bundle", headers=school["budi_h"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["session"]["id"] == opened["id"]
    assert body["student_late_after"] == "07:00"
    assert body["timezone"] == "Asia/Jakarta"
    assert body["hash"] == "sha256(sb9-session:<session_id>:<qr_token>)"
    roster = {s["student_id"]: s for s in body["students"]}
    assert set(roster) == {s["id"] for s in school["a"]}  # tanpa siswa nonaktif
    s0 = school["a"][0]
    expected = hashlib.sha256(f"sb9-session:{opened['id']}:{s0['token']}".encode()).hexdigest()
    assert roster[s0["id"]]["token_hash"] == expected
    assert s0["token"] not in response.text


def test_offline_bundle_includes_current_status(client, school, opened):
    s0 = school["a"][0]
    sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(6, 51))])
    body = client.get(f"{SESSIONS}/{opened['id']}/offline-bundle", headers=school["budi_h"]).json()
    roster = {s["student_id"]: s for s in body["students"]}
    assert roster[s0["id"]]["status"] == "hadir"
    assert roster[school["a"][1]["id"]]["status"] is None


# --- API-32 / API-34: daftar dan detail ------------------------------------------------------


def test_list_sessions_by_date_and_class(client, school, opened):
    open_session(client, school["sari_h"], school["class_b"])
    response = client.get(SESSIONS, headers=school["admin_h"], params={"date": "2026-12-11"})
    assert response.status_code == 200
    items = response.json()["items"]
    assert [i["classroom"]["name"] for i in items] == ["1A", "2B"]
    filtered = client.get(
        SESSIONS, headers=school["budi_h"], params={"classroom_id": school["class_a"]}
    ).json()["items"]
    assert [i["id"] for i in filtered] == [opened["id"]]  # tanggal bawaan = hari ini
    other_day = client.get(SESSIONS, headers=school["budi_h"], params={"date": "2026-12-10"})
    assert other_day.json()["items"] == []


def test_session_detail_roster_and_counts(client, school, opened):
    client.app.dependency_overrides[get_now].now = wib(7, 10)
    s0, s1 = school["a"][0], school["a"][1]
    sync(
        client,
        school["budi_h"],
        opened["id"],
        [event(s0["token"], wib(6, 51)), event(s1["token"], wib(7, 5))],
    )
    response = client.get(f"{SESSIONS}/{opened['id']}", headers=school["admin_h"])
    assert response.status_code == 200
    body = response.json()
    assert body["counts"] == {
        "hadir": 1,
        "terlambat": 1,
        "sakit": 0,
        "izin": 0,
        "alpa": 0,
        "belum": 3,
        "total": 5,
    }
    roster = {r["student_id"]: r for r in body["students"]}
    assert roster[s0["id"]]["status"] == "hadir"
    assert roster[s0["id"]]["method"] == "qr"
    assert roster[s0["id"]]["scanned_by"] == "Budi Santoso"
    assert roster[s0["id"]]["scanned_at"].endswith("Z")
    assert roster[school["a"][2]["id"]]["status"] is None
    assert "qr_token" not in response.text


def test_session_detail_404(client, school):
    response = client.get(f"{SESSIONS}/999999", headers=school["budi_h"])
    assert response.status_code == 404


# --- API-37: ubah status manual ---------------------------------------------------------------


def test_manual_status_creates_row_and_audits(client, session, school, opened):
    s2 = school["a"][2]
    response = client.patch(
        f"{SESSIONS}/{opened['id']}/attendance/{s2['id']}",
        headers=school["budi_h"],
        json={"status": "sakit", "note": "Surat dokter"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "sakit"
    row = session.scalar(select(StudentAttendance).where(StudentAttendance.student_id == s2["id"]))
    assert row.method == "manual"
    assert row.note == "Surat dokter"
    assert row.client_event_id.startswith("manual-")
    detail = audits(session, "student_attendance_updated")[0]
    assert detail == {
        "session_id": opened["id"],
        "student_id": s2["id"],
        "old_status": None,
        "new_status": "sakit",
        "note": "Surat dokter",
        "ip": "testclient",
        "user_agent": "testclient",
    }


def test_admin_corrects_scanned_status(client, session, school, opened):
    """Tabel 3.7: Admin TU R, U (koreksi status izin/sakit siswa)."""
    s0 = school["a"][0]
    sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(6, 51))])
    response = client.patch(
        f"{SESSIONS}/{opened['id']}/attendance/{s0['id']}",
        headers=school["admin_h"],
        json={"status": "izin"},
    )
    assert response.status_code == 200
    row = session.scalar(select(StudentAttendance).where(StudentAttendance.student_id == s0["id"]))
    assert row.status == "izin"
    assert row.method == "manual"
    assert audits(session, "student_attendance_updated")[0]["old_status"] == "hadir"


def test_manual_status_validation(client, school, opened):
    url = f"{SESSIONS}/{opened['id']}/attendance/{school['a'][0]['id']}"
    bad = client.patch(url, headers=school["budi_h"], json={"status": "bolos"})
    assert bad.status_code == 422
    assert bad.json()["detail"]["field"] == "status"
    long_note = client.patch(
        url, headers=school["budi_h"], json={"status": "izin", "note": "x" * 256}
    )
    assert long_note.status_code == 422
    assert long_note.json()["detail"]["field"] == "note"


def test_manual_status_student_not_in_session(client, school, opened):
    url = f"{SESSIONS}/{opened['id']}/attendance/{school['b'][0]['id']}"
    response = client.patch(url, headers=school["budi_h"], json={"status": "izin"})
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "student_not_in_session"


# --- API-38: tutup sesi -----------------------------------------------------------------------


def test_close_marks_unscanned_as_alpa(client, session, school, opened):
    """BUILD_PLAN F-12 / C300 API-38: tutup sesi → yang belum dipindai jadi `alpa` (auto)."""
    s0, s1 = school["a"][0], school["a"][1]
    sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(6, 51))])
    client.patch(
        f"{SESSIONS}/{opened['id']}/attendance/{s1['id']}",
        headers=school["budi_h"],
        json={"status": "izin"},
    )
    client.app.dependency_overrides[get_now].now = wib(8, 0)
    response = client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["budi_h"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "closed"
    assert body["closed_at"].endswith("Z")
    assert body["auto_marked"] == 3
    assert body["counts"]["alpa"] == 3
    assert body["counts"]["belum"] == 0
    rows = session.scalars(
        select(StudentAttendance).where(StudentAttendance.session_id == opened["id"])
    ).all()
    auto = [r for r in rows if r.method == "auto"]
    assert len(auto) == 3
    assert {r.status for r in auto} == {"alpa"}
    assert all(r.scanned_by_teacher_id is None and r.scanned_at is None for r in auto)
    assert {r.status for r in rows if r.method != "auto"} == {"hadir", "izin"}
    assert audits(session, "student_session_closed")[0]["auto_marked"] == 3


def test_close_uses_unscanned_default_status_setting(client, conn, school, opened):
    """AGENTS.md 6.2: status bawaan diambil dari `school_settings.unscanned_default_status`."""
    conn.exec_driver_sql("UPDATE school_settings SET unscanned_default_status = 'alpa'")
    body = client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["budi_h"]).json()
    assert body["counts"]["alpa"] == 5


def test_close_twice_rejected(client, school, opened):
    client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["budi_h"])
    again = client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["admin_h"])
    assert again.status_code == 409
    assert again.json()["detail"]["code"] == "session_closed"


def test_offline_scan_before_close_replaces_auto_alpa(client, session, school, opened):
    """Pindaian offline yang direkam sebelum sesi ditutup tetap masuk (ganti `alpa` otomatis)."""
    s0 = school["a"][0]
    client.app.dependency_overrides[get_now].now = wib(8, 0)
    client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["sari_h"])
    client.app.dependency_overrides[get_now].now = wib(10, 0)
    result = sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(6, 55))])
    body = result.json()["results"][0]
    assert body["result"] == "recorded", body
    row = session.scalar(select(StudentAttendance).where(StudentAttendance.student_id == s0["id"]))
    assert row.status == "hadir"
    assert row.method == "qr"
    assert row.synced_late is True


def test_scan_after_close_rejected(client, school, opened):
    s0 = school["a"][0]
    client.app.dependency_overrides[get_now].now = wib(8, 0)
    client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["budi_h"])
    client.app.dependency_overrides[get_now].now = wib(8, 5)
    result = sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(8, 4))])
    assert result.json()["results"][0]["code"] == "session_closed"


def test_scan_after_close_does_not_override_manual(client, school, opened):
    s0 = school["a"][0]
    client.patch(
        f"{SESSIONS}/{opened['id']}/attendance/{s0['id']}",
        headers=school["budi_h"],
        json={"status": "sakit"},
    )
    client.app.dependency_overrides[get_now].now = wib(8, 0)
    client.post(f"{SESSIONS}/{opened['id']}/close", headers=school["budi_h"])
    result = sync(client, school["budi_h"], opened["id"], [event(s0["token"], wib(6, 55))])
    assert result.json()["results"][0]["code"] == "already_scanned"


def test_alpa_is_not_hardcoded_in_close():
    """AGENTS.md 6.2: kode tutup sesi membaca status bawaan dari pengaturan."""
    from pathlib import Path

    source = (Path(__file__).resolve().parents[1] / "app" / "services" / "sessions.py").read_text(
        encoding="utf-8"
    )
    assert "unscanned_default_status" in source
