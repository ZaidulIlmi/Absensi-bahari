"""F-14: laporan rekap — API-39..43 (SB9-F-05, SB9-D-08, C200 Fitur 5 dan UC-05).

Data uji kecil dengan angka yang dihitung manual (lihat docstring fixture `data`), laporan JSON dan
unduhan (xlsx/pdf) harus sama dengan angka itu. Hak akses: guru hanya kelas walinya. Unduhan
tercatat di log audit. Kinerja: unduh rekap 1 tahun ≤ 4 detik.
"""

from __future__ import annotations

import io
import json
import time
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pypdfium2 as pdfium
import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.clock import get_now
from app.core.jwt import create_access_token
from app.db.models import AuditLog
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
NOW = datetime(2026, 12, 20, 10, 0, tzinfo=WIB).astimezone(UTC)
MSG_RANGE = "Gagal: Rentang tanggal awal tidak boleh melebihi tanggal akhir"
MSG_NO_DATA = "Data presensi tidak ditemukan"


def utc(day: int, hour: int, minute: int, month: int = 12) -> datetime:
    """Jam WIB → datetime UTC naif (D-20)."""
    local = datetime(2026, month, day, hour, minute, tzinfo=WIB)
    return local.astimezone(UTC).replace(tzinfo=None)


def headers(user_id: int, role: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}


@pytest.fixture
def client(session: Session, conn) -> TestClient:
    insert(conn, "school_settings", **SETTINGS_ROW)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_now] = lambda: NOW
    return TestClient(app)


def teacher(
    conn,
    name: str,
    *,
    active: bool = True,
    created: datetime | None = None,
    role: str = "guru",
):
    user_id = make_user(
        conn,
        role=role,
        full_name=name,
        is_active=1 if active else 0,
        created_at=created or utc(1, 0, 0, month=11),
    )
    teacher_id = insert(conn, "teacher_profiles", user_id=user_id, nip=f"19{user_id:06d}")
    return {"id": teacher_id, "user_id": user_id, "name": name, "headers": headers(user_id, role)}


def check_in(conn, teacher_id: int, day: int, hour: int, minute: int, status: str) -> None:
    insert(
        conn,
        "teacher_attendances",
        teacher_id=teacher_id,
        date=date(2026, 12, day),
        check_in_at=utc(day, hour, minute),
        status=status,
        method="face",
        source="online",
        client_event_id=f"t-{teacher_id}-{day}",
    )


def student(conn, name: str, classroom_id: int, *, active: bool = True) -> int:
    return insert(
        conn,
        "students",
        nis=f"N{classroom_id}-{name}"[:40],
        full_name=name,
        classroom_id=classroom_id,
        qr_token=f"qr-{name}-{classroom_id}",
        is_active=1 if active else 0,
    )


def session_row(conn, classroom_id: int, opener: int, day: date, status: str) -> int:
    opened = datetime.combine(day, datetime.min.time()).replace(hour=0)
    return insert(
        conn,
        "student_sessions",
        classroom_id=classroom_id,
        date=day,
        status=status,
        opened_by_teacher_id=opener,
        opened_at=opened,
        closed_at=opened + timedelta(hours=3) if status == "closed" else None,
    )


def mark(conn, session_id: int, student_id: int, status: str, method: str, at=None) -> None:
    insert(
        conn,
        "student_attendances",
        session_id=session_id,
        student_id=student_id,
        status=status,
        method=method,
        scanned_at=at,
        client_event_id=f"s-{session_id}-{student_id}",
    )


@pytest.fixture
def data(conn, client) -> dict:
    """Data uji Desember 2026 dengan hasil yang dihitung manual.

    Guru (rentang 1–5 Desember; hari efektif = tanggal yang punya absen guru atau sesi kelas
    = 1, 2, 3, 4 → 4 hari; tanggal 5 tanpa data bukan hari sekolah):
      Budi  01 hadir 06.50, 02 terlambat 07.05, 04 hadir 06.40       → H2 T1 A1, 75,0%, rata 06.52
      Sari  01 terlambat 07.15, 04 hadir 06.55                        → H1 T1 A2, 50,0%
      Andi  (nonaktif, tetap tampil karena punya absen) 01 hadir      → H1 T0 A3, 25,0%
      Dewi  (akun dibuat 3 Desember → dihitung 03, 04)                → H0 T0 A2, 0,0%
      Eko   (nonaktif tanpa absen) tidak tampil
      Total H4 T2 A8 dari 14 hari-guru → 42,9%

    Siswa kelas 4A (wali Budi), sesi 01 (tutup), 03 (tutup), 04 (masih buka); sesi November
    tidak dihitung:
      Ani    01 H, 03 H, 04 T                → H2 T1, 3 hari, 100,0%
      Bayu   01 T, 03 I, 04 belum             → T1 I1 B1, 3 hari, 33,3%
      Citra  01 A(auto), 03 H, 04 H           → H2 A1, 3 hari, 66,7%
      Dodi   (nonaktif) 01 S, 03 A, 04 —      → S1 A1, 2 hari, 0,0%
      Eka    (pindah masuk) 01 —, 03 H, 04 belum → H1 B1, 2 hari, 50,0%
      Total H5 T2 S1 I1 A2 B2
    """
    budi = teacher(conn, "Budi Santoso")
    sari = teacher(conn, "Sari Dewi")
    andi = teacher(conn, "Andi Wijaya", active=False)
    dewi = teacher(conn, "Dewi Lestari", created=utc(3, 8, 0))
    teacher(conn, "Eko Prasetyo", active=False)
    check_in(conn, budi["id"], 1, 6, 50, "hadir")
    check_in(conn, budi["id"], 2, 7, 5, "terlambat")
    check_in(conn, budi["id"], 4, 6, 40, "hadir")
    check_in(conn, sari["id"], 1, 7, 15, "terlambat")
    check_in(conn, sari["id"], 4, 6, 55, "hadir")
    check_in(conn, andi["id"], 1, 6, 45, "hadir")

    kelas_a = insert(conn, "classrooms", name="4A", grade="4", homeroom_teacher_id=budi["id"])
    kelas_b = insert(conn, "classrooms", name="5B", grade="5", homeroom_teacher_id=sari["id"])
    ani = student(conn, "Ani Rahma", kelas_a)
    bayu = student(conn, "Bayu Saputra", kelas_a)
    citra = student(conn, "Citra Ayu", kelas_a)
    dodi = student(conn, "Dodi Kurnia", kelas_a, active=False)
    eka = student(conn, "Eka Putri", kelas_a)
    lain = student(conn, "Fajar Lain", kelas_b)

    nov = session_row(conn, kelas_a, budi["id"], date(2026, 11, 28), "closed")
    mark(conn, nov, ani, "alpa", "auto")
    s1 = session_row(conn, kelas_a, budi["id"], date(2026, 12, 1), "closed")
    mark(conn, s1, ani, "hadir", "qr", utc(1, 6, 50))
    mark(conn, s1, bayu, "terlambat", "qr", utc(1, 7, 10))
    mark(conn, s1, citra, "alpa", "auto")
    mark(conn, s1, dodi, "sakit", "manual")
    s3 = session_row(conn, kelas_a, sari["id"], date(2026, 12, 3), "closed")
    mark(conn, s3, ani, "hadir", "qr", utc(3, 6, 45))
    mark(conn, s3, bayu, "izin", "manual")
    mark(conn, s3, citra, "hadir", "qr", utc(3, 6, 48))
    mark(conn, s3, dodi, "alpa", "auto")
    mark(conn, s3, eka, "hadir", "qr", utc(3, 6, 52))
    s4 = session_row(conn, kelas_a, budi["id"], date(2026, 12, 4), "open")
    mark(conn, s4, ani, "terlambat", "qr", utc(4, 7, 3))
    mark(conn, s4, citra, "hadir", "qr", utc(4, 6, 59))
    sb = session_row(conn, kelas_b, sari["id"], date(2026, 12, 1), "closed")
    mark(conn, sb, lain, "hadir", "qr", utc(1, 6, 30))
    return {
        "budi": budi,
        "sari": sari,
        "andi": andi,
        "dewi": dewi,
        "kelas_a": kelas_a,
        "kelas_b": kelas_b,
        "ids": {"ani": ani, "bayu": bayu, "citra": citra, "dodi": dodi, "eka": eka},
    }


def admin(conn) -> dict[str, str]:
    return headers(make_user(conn, role="admin"), "admin")


def kepsek(conn) -> dict[str, str]:
    return headers(make_user(conn, role="kepsek"), "kepsek")


def audits(session: Session) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == "report_downloaded"))
    return [json.loads(r.detail) for r in rows]


TEACHER_RANGE = {"date_from": "2026-12-01", "date_to": "2026-12-05"}
STUDENT_MONTH = "2026-12"


# --- API-39 daftar kelas ------------------------------------------------------------------------


def test_api39_admin_dan_kepsek_melihat_semua_kelas(client, conn, data):
    for h in (admin(conn), kepsek(conn)):
        body = client.get("/api/reports/classes", headers=h).json()
        assert [c["name"] for c in body["items"]] == ["4A", "5B"]
        first = body["items"][0]
        assert first["homeroom_teacher_name"] == "Budi Santoso"
        assert first["active_student_count"] == 4


def test_api39_guru_hanya_kelas_walinya(client, data):
    body = client.get("/api/reports/classes", headers=data["budi"]["headers"]).json()
    assert [c["name"] for c in body["items"]] == ["4A"]
    body = client.get("/api/reports/classes", headers=data["dewi"]["headers"]).json()
    assert body["items"] == []


# --- API-40 rekap guru --------------------------------------------------------------------------


def test_api40_angka_rekap_guru_sama_dengan_hitungan_manual(client, conn, data):
    response = client.get("/api/reports/teachers", params=TEACHER_RANGE, headers=admin(conn))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["date_from"] == "2026-12-01"
    assert body["date_to"] == "2026-12-05"
    assert body["school_days"] == ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]
    assert body["has_data"] is True
    rows = {r["full_name"]: r for r in body["items"]}
    assert list(rows) == ["Andi Wijaya", "Budi Santoso", "Dewi Lestari", "Sari Dewi"]
    expected = {
        "Budi Santoso": (4, 2, 1, 1, 75.0, "06.52"),
        "Sari Dewi": (4, 1, 1, 2, 50.0, "07.05"),
        "Andi Wijaya": (4, 1, 0, 3, 25.0, "06.45"),
        "Dewi Lestari": (2, 0, 0, 2, 0.0, None),
    }
    for name, (days, hadir, terlambat, alpa, percent, average) in expected.items():
        row = rows[name]
        got = (
            row["days"],
            row["hadir"],
            row["terlambat"],
            row["alpa"],
            row["percent"],
            row["average_check_in"],
        )
        assert got == (days, hadir, terlambat, alpa, percent, average), name
    assert rows["Andi Wijaya"]["is_active"] is False
    assert body["totals"] == {"days": 14, "hadir": 4, "terlambat": 2, "alpa": 8, "percent": 42.9}


def test_api40_detail_harian_satu_guru(client, conn, data):
    params = {**TEACHER_RANGE, "teacher_id": data["budi"]["id"]}
    body = client.get("/api/reports/teachers", params=params, headers=kepsek(conn)).json()
    assert [r["full_name"] for r in body["items"]] == ["Budi Santoso"]
    assert body["days"] == [
        {"date": "2026-12-01", "status": "hadir", "check_in": "06.50", "source": "online"},
        {"date": "2026-12-02", "status": "terlambat", "check_in": "07.05", "source": "online"},
        {"date": "2026-12-03", "status": "alpa", "check_in": None, "source": None},
        {"date": "2026-12-04", "status": "hadir", "check_in": "06.40", "source": "online"},
    ]


def test_api40_rekap_harian_satu_tanggal(client, conn, data):
    params = {"date_from": "2026-12-04", "date_to": "2026-12-04"}
    body = client.get("/api/reports/teachers", params=params, headers=admin(conn)).json()
    rows = {r["full_name"]: (r["hadir"], r["terlambat"], r["alpa"]) for r in body["items"]}
    assert rows == {
        "Budi Santoso": (1, 0, 0),
        "Sari Dewi": (1, 0, 0),
        "Dewi Lestari": (0, 0, 1),
    }


def test_api40_bawaan_bulan_ini_sampai_hari_ini(client, conn, data):
    body = client.get("/api/reports/teachers", headers=admin(conn)).json()
    assert (body["date_from"], body["date_to"]) == ("2026-12-01", "2026-12-20")


def test_api40_rentang_terbalik_pesan_c200(client, conn, data):
    params = {"date_from": "2026-12-10", "date_to": "2026-12-01"}
    response = client.get("/api/reports/teachers", params=params, headers=admin(conn))
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "invalid_date_range"
    assert detail["message"] == MSG_RANGE
    assert detail["field"] == "date_from"


def test_api40_rentang_maksimal_366_hari(client, conn, data):
    params = {"date_from": "2025-01-01", "date_to": "2026-12-01"}
    response = client.get("/api/reports/teachers", params=params, headers=admin(conn))
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_date_range"


def test_api40_guru_tidak_ada_404_dan_tanpa_data(client, conn, data):
    h = admin(conn)
    response = client.get("/api/reports/teachers", params={"teacher_id": 999_999}, headers=h)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "teacher_not_found"
    params = {"date_from": "2026-10-01", "date_to": "2026-10-31"}
    body = client.get("/api/reports/teachers", params=params, headers=h).json()
    assert body["has_data"] is False
    assert body["school_days"] == []
    assert body["message"] == MSG_NO_DATA


def test_api40_41_bukan_untuk_guru(client, data):
    h = data["budi"]["headers"]
    assert client.get("/api/reports/teachers", headers=h).status_code == 403
    assert client.get("/api/reports/teachers/export?format=xlsx", headers=h).status_code == 403


# --- API-42 rekap siswa -------------------------------------------------------------------------


def student_params(data, **extra) -> dict:
    return {"month": STUDENT_MONTH, "classroom_id": data["kelas_a"], **extra}


def test_api42_angka_rekap_siswa_sama_dengan_hitungan_manual(client, conn, data):
    response = client.get("/api/reports/students", params=student_params(data), headers=admin(conn))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["month"] == "2026-12"
    assert body["classroom"]["name"] == "4A"
    assert body["classroom"]["homeroom_teacher_name"] == "Budi Santoso"
    assert [d["date"] for d in body["days"]] == ["2026-12-01", "2026-12-03", "2026-12-04"]
    assert [d["status"] for d in body["days"]] == ["closed", "closed", "open"]
    rows = {r["full_name"]: r for r in body["items"]}
    assert list(rows) == ["Ani Rahma", "Bayu Saputra", "Citra Ayu", "Dodi Kurnia", "Eka Putri"]
    expected = {
        "Ani Rahma": ({"hadir": 2, "terlambat": 1}, 3, 100.0, ["hadir", "hadir", "terlambat"]),
        "Bayu Saputra": (
            {"terlambat": 1, "izin": 1, "belum": 1},
            3,
            33.3,
            ["terlambat", "izin", "belum"],
        ),
        "Citra Ayu": ({"hadir": 2, "alpa": 1}, 3, 66.7, ["alpa", "hadir", "hadir"]),
        "Dodi Kurnia": ({"sakit": 1, "alpa": 1}, 2, 0.0, ["sakit", "alpa", None]),
        "Eka Putri": ({"hadir": 1, "belum": 1}, 2, 50.0, [None, "hadir", "belum"]),
    }
    zero = dict.fromkeys(["hadir", "terlambat", "sakit", "izin", "alpa", "belum"], 0)
    for name, (counts, days, percent, statuses) in expected.items():
        row = rows[name]
        assert row["counts"] == {**zero, **counts}, name
        assert (row["days"], row["percent"]) == (days, percent), name
        assert row["statuses"] == statuses, name
    assert rows["Dodi Kurnia"]["is_active"] is False
    assert body["totals"] == {
        "hadir": 5,
        "terlambat": 2,
        "sakit": 1,
        "izin": 1,
        "alpa": 2,
        "belum": 2,
        "days": 13,
        "percent": 53.8,
    }
    per_day = [{k: v for k, v in d["counts"].items() if v} for d in body["days"]]
    assert per_day == [
        {"hadir": 1, "terlambat": 1, "sakit": 1, "alpa": 1},
        {"hadir": 3, "izin": 1, "alpa": 1},
        {"hadir": 1, "terlambat": 1, "belum": 2},
    ]
    assert all("qr_token" not in json.dumps(r) for r in body["items"])


def test_api42_guru_wali_boleh_kelas_lain_403(client, data):
    h = data["budi"]["headers"]
    assert (
        client.get("/api/reports/students", params=student_params(data), headers=h).status_code
        == 200
    )
    other = {"month": STUDENT_MONTH, "classroom_id": data["kelas_b"]}
    response = client.get("/api/reports/students", params=other, headers=h)
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "not_homeroom"
    export = client.get(
        "/api/reports/students/export", params={**other, "format": "xlsx"}, headers=h
    )
    assert export.status_code == 403


def test_api42_validasi(client, conn, data):
    h = admin(conn)
    missing = client.get("/api/reports/students", params={"month": "2026-12"}, headers=h)
    assert missing.status_code == 422
    assert missing.json()["detail"]["field"] == "classroom_id"
    bad = client.get(
        "/api/reports/students", params=student_params(data, month="2026-13"), headers=h
    )
    assert bad.status_code == 422
    assert bad.json()["detail"]["field"] == "month"
    unknown = client.get(
        "/api/reports/students", params={"month": "2026-12", "classroom_id": 999_999}, headers=h
    )
    assert unknown.status_code == 404
    assert unknown.json()["detail"]["code"] == "classroom_not_found"


def test_api42_bulan_tanpa_sesi(client, conn, data):
    params = student_params(data, month="2026-10")
    body = client.get("/api/reports/students", params=params, headers=admin(conn)).json()
    assert body["has_data"] is False
    assert body["days"] == []
    assert body["message"] == MSG_NO_DATA


# --- API-41 / API-43 unduhan --------------------------------------------------------------------


def test_api41_excel_guru_sama_dengan_json(client, conn, session, data):
    params = {**TEACHER_RANGE, "format": "xlsx"}
    response = client.get("/api/reports/teachers/export", params=params, headers=admin(conn))
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert response.headers["content-disposition"] == (
        'attachment; filename="rekap-guru-2026-12-01_2026-12-05.xlsx"'
    )
    assert response.headers["cache-control"] == "no-store"
    book = load_workbook(io.BytesIO(response.content))
    assert book.sheetnames == ["Rekap Guru", "Harian"]
    sheet = book["Rekap Guru"]
    values = [[c for c in row] for row in sheet.iter_rows(values_only=True)]
    header = values.index(
        [
            "No",
            "Nama",
            "NBM",
            "Hari efektif",
            "Hadir",
            "Terlambat",
            "Alpa",
            "% Kehadiran",
            "Rata-rata jam masuk",
        ]
    )
    budi = next(r for r in values[header + 1 :] if r[1] == "Budi Santoso")
    assert budi[3:9] == [4, 2, 1, 1, 75.0, "06.52"]
    total = next(r for r in values if r[1] == "Jumlah")
    assert total[3:8] == [14, 4, 2, 8, 42.9]
    daily = [list(r) for r in book["Harian"].iter_rows(values_only=True)]
    head = next(r for r in daily if r and r[0] == "Nama")
    assert head[1:] == ["01/12", "02/12", "03/12", "04/12"]
    budi_daily = next(r for r in daily if r[0] == "Budi Santoso")
    assert budi_daily[1:] == ["H", "T", "A", "H"]
    log = audits(session)
    assert len(log) == 1
    assert log[0]["report"] == "teachers"
    assert log[0]["format"] == "xlsx"
    assert log[0]["date_from"] == "2026-12-01"
    assert log[0]["rows"] == 4


def test_api41_pdf_guru(client, conn, session, data):
    params = {**TEACHER_RANGE, "format": "pdf"}
    response = client.get("/api/reports/teachers/export", params=params, headers=kepsek(conn))
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"].endswith('rekap-guru-2026-12-01_2026-12-05.pdf"')
    pdf = pdfium.PdfDocument(response.content)
    width, height = pdf[0].get_size()
    assert width > height  # A4 mendatar
    text = "\n".join(p.get_textpage().get_text_range() for p in pdf)
    assert "REKAP KEHADIRAN GURU" in text
    assert "01/12/2026 s.d. 05/12/2026" in text
    assert "Budi Santoso" in text
    assert "75,0%" in text
    assert "42,9%" in text
    assert audits(session)[0]["format"] == "pdf"


# --- rekap karyawan terpisah dari rekap guru (D-59) ----------------------------------------------

MSG_GROUP = "Gagal: Jenis rekap harus guru atau karyawan"


@pytest.fixture
def staff(conn, data) -> dict:
    """Karyawan Rudi: 01 hadir 06.30, 04 terlambat 07.10 → H1 T1 A2 dari 4 hari, 50,0%, rata 06.50.
    Kepala Sekolah tanpa absen ikut rekap guru (A4), bukan rekap karyawan."""
    rudi = teacher(conn, "Rudi Hartono", role="karyawan")
    check_in(conn, rudi["id"], 1, 6, 30, "hadir")
    check_in(conn, rudi["id"], 4, 7, 10, "terlambat")
    kepala = teacher(conn, "Ibu Kepala", role="kepsek")
    return {"rudi": rudi, "kepala": kepala}


def test_api40_rekap_guru_tanpa_karyawan_dan_rekap_karyawan_terpisah(client, conn, staff):
    h = admin(conn)
    guru = client.get("/api/reports/teachers", params=TEACHER_RANGE, headers=h).json()
    names = [r["full_name"] for r in guru["items"]]
    assert names == ["Andi Wijaya", "Budi Santoso", "Dewi Lestari", "Ibu Kepala", "Sari Dewi"]
    assert guru["totals"] == {"days": 18, "hadir": 4, "terlambat": 2, "alpa": 12, "percent": 33.3}
    explicit = client.get(
        "/api/reports/teachers", params={**TEACHER_RANGE, "group": "guru"}, headers=h
    ).json()
    assert explicit["items"] == guru["items"]

    body = client.get(
        "/api/reports/teachers", params={**TEACHER_RANGE, "group": "karyawan"}, headers=h
    ).json()
    assert body["school_days"] == ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]
    [rudi] = body["items"]
    assert rudi["full_name"] == "Rudi Hartono"
    got = (rudi["days"], rudi["hadir"], rudi["terlambat"], rudi["alpa"], rudi["percent"])
    assert got == (4, 1, 1, 2, 50.0)
    assert rudi["average_check_in"] == "06.50"
    assert body["totals"] == {"days": 4, "hadir": 1, "terlambat": 1, "alpa": 2, "percent": 50.0}


def test_api40_detail_karyawan_hanya_di_rekap_karyawan(client, conn, staff):
    h = admin(conn)
    rudi = staff["rudi"]["id"]
    salah = client.get("/api/reports/teachers", params={"teacher_id": rudi}, headers=h)
    assert salah.status_code == 404
    assert salah.json()["detail"] == {
        "code": "teacher_not_found",
        "message": "Gagal: Data guru tidak ditemukan",
    }
    params = {**TEACHER_RANGE, "teacher_id": rudi, "group": "karyawan"}
    body = client.get("/api/reports/teachers", params=params, headers=h).json()
    assert [d["status"] for d in body["days"]] == ["hadir", "alpa", "alpa", "terlambat"]
    guru_di_karyawan = client.get(
        "/api/reports/teachers",
        params={"teacher_id": staff["kepala"]["id"], "group": "karyawan"},
        headers=h,
    )
    assert guru_di_karyawan.status_code == 404
    assert guru_di_karyawan.json()["detail"]["message"] == "Gagal: Data karyawan tidak ditemukan"


@pytest.mark.parametrize("path", ["/api/reports/teachers", "/api/reports/teachers/export"])
def test_api40_41_jenis_rekap_divalidasi(client, conn, data, path):
    params = {"group": "siswa", "format": "xlsx"}
    response = client.get(path, params=params, headers=admin(conn))
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": MSG_GROUP,
        "field": "group",
    }


def test_api41_unduh_rekap_karyawan_excel_dan_pdf(client, conn, session, staff):
    params = {**TEACHER_RANGE, "group": "karyawan", "format": "xlsx"}
    response = client.get("/api/reports/teachers/export", params=params, headers=admin(conn))
    assert response.status_code == 200, response.text
    assert response.headers["content-disposition"] == (
        'attachment; filename="rekap-karyawan-2026-12-01_2026-12-05.xlsx"'
    )
    book = load_workbook(io.BytesIO(response.content))
    assert book.sheetnames == ["Rekap Karyawan", "Harian"]
    values = [list(r) for r in book["Rekap Karyawan"].iter_rows(values_only=True)]
    assert values[0][0] == "REKAP KEHADIRAN KARYAWAN"
    names = [r[1] for r in values if isinstance(r[0], int)]
    assert names == ["Rudi Hartono"]
    [entry] = audits(session)
    assert (entry["report"], entry["group"], entry["rows"]) == ("teachers", "karyawan", 1)

    params["format"] = "pdf"
    pdf_response = client.get("/api/reports/teachers/export", params=params, headers=kepsek(conn))
    assert pdf_response.headers["content-disposition"].endswith(
        'rekap-karyawan-2026-12-01_2026-12-05.pdf"'
    )
    pdf = pdfium.PdfDocument(pdf_response.content)
    text = "\n".join(p.get_textpage().get_text_range() for p in pdf)
    assert "REKAP KEHADIRAN KARYAWAN" in text
    assert "Rudi Hartono" in text
    assert "Budi Santoso" not in text


def test_api43_excel_dan_pdf_siswa_sama_dengan_json(client, conn, session, data):
    h = admin(conn)
    params = student_params(data, format="xlsx")
    response = client.get("/api/reports/students/export", params=params, headers=h)
    assert response.status_code == 200, response.text
    assert response.headers["content-disposition"] == (
        'attachment; filename="rekap-siswa-4A-2026-12.xlsx"'
    )
    book = load_workbook(io.BytesIO(response.content))
    rows = [list(r) for r in book["Rekap Siswa"].iter_rows(values_only=True)]
    head = next(r for r in rows if r and r[0] == "No")
    assert head[:6] == ["No", "NIS", "Nama", "01", "03", "04"]
    assert head[6:] == ["H", "T", "S", "I", "A", "Belum", "% Kehadiran"]
    bayu = next(r for r in rows if r[2] == "Bayu Saputra")
    assert bayu[3:] == ["T", "I", "-", 0, 1, 0, 1, 0, 1, 33.3]
    eka = next(r for r in rows if r[2] == "Eka Putri")
    assert eka[3:6] == [None, "H", "-"]
    total = next(r for r in rows if r[2] == "Jumlah")
    assert total[6:] == [5, 2, 1, 1, 2, 2, 53.8]

    pdf_params = student_params(data, format="pdf")
    pdf = client.get("/api/reports/students/export", params=pdf_params, headers=h)
    assert pdf.status_code == 200
    text = "\n".join(p.get_textpage().get_text_range() for p in pdfium.PdfDocument(pdf.content))
    assert "REKAP KEHADIRAN SISWA" in text
    assert "Kelas 4A" in text
    assert "Desember 2026" in text
    assert "Bayu Saputra" in text
    assert "33,3%" in text
    log = audits(session)
    assert [(e["report"], e["format"]) for e in log] == [("students", "xlsx"), ("students", "pdf")]
    assert log[0]["classroom_id"] == data["kelas_a"]
    assert log[0]["month"] == "2026-12"


def test_api41_43_tanpa_data_berkas_tidak_dibuat(client, conn, session, data):
    """C200 UC-05 4a–4b: "Data presensi tidak ditemukan", berkas tidak dibuat."""
    h = admin(conn)
    teachers = client.get(
        "/api/reports/teachers/export",
        params={"date_from": "2026-10-01", "date_to": "2026-10-31", "format": "pdf"},
        headers=h,
    )
    assert teachers.status_code == 404
    assert teachers.json()["detail"] == {"code": "no_data", "message": MSG_NO_DATA}
    students = client.get(
        "/api/reports/students/export",
        params=student_params(data, month="2026-10", format="xlsx"),
        headers=h,
    )
    assert students.status_code == 404
    assert audits(session) == []


def test_api41_43_format_dan_rentang_divalidasi(client, conn, data):
    h = admin(conn)
    bad = client.get("/api/reports/teachers/export", params={"format": "csv"}, headers=h)
    assert bad.status_code == 422
    assert bad.json()["detail"]["field"] == "format"
    reversed_range = client.get(
        "/api/reports/teachers/export",
        params={"date_from": "2026-12-10", "date_to": "2026-12-01", "format": "xlsx"},
        headers=h,
    )
    assert reversed_range.status_code == 422
    assert reversed_range.json()["detail"]["message"] == MSG_RANGE


def test_excel_nama_berawalan_sama_dengan_tetap_teks(client, conn, data):
    """Nama "=HYPERLINK(...)" tidak boleh menjadi rumus di Excel (CSV/formula injection)."""
    evil = teacher(conn, '=HYPERLINK("http://contoh.invalid","klik")')
    check_in(conn, evil["id"], 1, 6, 30, "hadir")
    params = {**TEACHER_RANGE, "format": "xlsx"}
    content = client.get("/api/reports/teachers/export", params=params, headers=admin(conn)).content
    sheet = load_workbook(io.BytesIO(content))["Rekap Guru"]
    cells = [c for row in sheet.iter_rows() for c in row if isinstance(c.value, str)]
    target = next(c for c in cells if "HYPERLINK" in c.value)
    assert target.data_type == "s"
    assert target.value == '=HYPERLINK("http://contoh.invalid","klik")'


# --- kinerja (SB9-F-05: ≤ 4 detik) --------------------------------------------------------------


def test_unduh_rekap_guru_1_tahun_maksimal_4_detik(client, conn):
    """30 guru × 250 hari sekolah = 7.500 absen dalam rentang 1 tahun."""
    teachers = [teacher(conn, f"Guru {n:02d}") for n in range(30)]
    days = [date(2026, 1, 1) + timedelta(days=d) for d in range(365)]
    school_days = [d for d in days if d.weekday() < 5][:250]
    rows = [
        {
            "teacher_id": t["id"],
            "date": d,
            "check_in_at": datetime(d.year, d.month, d.day, 0, (i * 7 + n) % 30),
            "status": "terlambat" if (i + n) % 9 == 0 else "hadir",
            "method": "face",
            "source": "online",
            "client_event_id": f"perf-{t['id']}-{d.isoformat()}",
        }
        for n, t in enumerate(teachers)
        for i, d in enumerate(school_days)
        if (i + n) % 11 != 0
    ]
    from sqlalchemy import text

    conn.execute(
        text(
            "INSERT INTO teacher_attendances (teacher_id, date, check_in_at, status, method, "
            "source, client_event_id) VALUES (:teacher_id, :date, :check_in_at, :status, "
            ":method, :source, :client_event_id)"
        ),
        rows,
    )
    h = admin(conn)
    params = {"date_from": "2026-01-01", "date_to": "2026-12-31"}
    for fmt in ("xlsx", "pdf"):
        start = time.perf_counter()
        response = client.get(
            "/api/reports/teachers/export", params={**params, "format": fmt}, headers=h
        )
        elapsed = time.perf_counter() - start
        assert response.status_code == 200, response.text
        print(f"\nWAKTU {fmt}: {elapsed:.3f} detik")
        assert elapsed < 4.0, f"{fmt}: {elapsed:.2f} detik"


def test_unduh_rekap_siswa_kelas_besar_maksimal_4_detik(client, conn):
    """Kelas 40 siswa dengan riwayat 1 tahun (200 sesi = 8.000 baris); unduh satu bulan."""
    wali = teacher(conn, "Wali Besar")
    kelas = insert(conn, "classrooms", name="6A", grade="6", homeroom_teacher_id=wali["id"])
    ids = [student(conn, f"Murid {n:02d}", kelas) for n in range(40)]
    days = [date(2026, 1, 5) + timedelta(days=d) for d in range(350)]
    school_days = [d for d in days if d.weekday() < 5][:200]
    from sqlalchemy import text

    for d in school_days:
        sid = session_row(conn, kelas, wali["id"], d, "closed")
        conn.execute(
            text(
                "INSERT INTO student_attendances (session_id, student_id, status, method, "
                "client_event_id) VALUES (:session_id, :student_id, :status, 'qr', :cid)"
            ),
            [
                {
                    "session_id": sid,
                    "student_id": s,
                    "status": ("hadir", "terlambat", "sakit", "izin", "alpa")[(s + d.day) % 5],
                    "cid": f"p-{sid}-{s}",
                }
                for s in ids
            ],
        )
    h = admin(conn)
    for fmt in ("xlsx", "pdf"):
        start = time.perf_counter()
        response = client.get(
            "/api/reports/students/export",
            params={"month": "2026-06", "classroom_id": kelas, "format": fmt},
            headers=h,
        )
        elapsed = time.perf_counter() - start
        assert response.status_code == 200, response.text
        print(f"\nWAKTU {fmt}: {elapsed:.3f} detik")
        assert elapsed < 4.0, f"{fmt}: {elapsed:.2f} detik"


def test_api42_bawaan_bulan_ini_dan_guru_tanpa_profil(client, conn, data):
    params = {"classroom_id": data["kelas_a"]}
    body = client.get("/api/reports/students", params=params, headers=admin(conn)).json()
    assert body["month"] == "2026-12"
    lonely = headers(make_user(conn, role="guru"), "guru")
    assert client.get("/api/reports/classes", headers=lonely).json() == {"items": []}
    response = client.get("/api/reports/students", params=params, headers=lonely)
    assert response.status_code == 403
