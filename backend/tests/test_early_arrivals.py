"""F-16: peringkat datang paling awal — API-45/46 (SB9-F-10 sementara, SB9-F-05, SB9-NF-11; D-50).

Aturan (BUILD_PLAN F-16, D-50):
- Datang awal = jam:menit datang tidak melewati batas terlambat (`teacher_late_after` /
  `student_late_after`), sama dengan aturan status hadir (D-44): tepat 07.00 masih awal.
- Jam datang guru = `captured_at` (absen tanpa internet) bila ada, selain itu `check_in_at`.
  Jam datang siswa = `scanned_at`, hanya `method = qr`.
- Peringkat: hari datang awal terbanyak; seri → rata-rata jam datang paling pagi; masih sama →
  peringkat sama (1, 2, 2, 4), urut nama. Hanya yang punya minimal 1 hari datang awal.
- Orang nonaktif tidak diperingkat.
"""

from __future__ import annotations

import io
import json
import time
from datetime import UTC, date, datetime, timedelta

import pypdfium2 as pdfium
import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.clock import get_now
from app.db.models import AuditLog
from app.main import create_app
from tests.factories import insert, make_user
from tests.test_reports import SETTINGS_ROW, WIB, headers, session_row, student, teacher

URL = "/api/reports/early-arrivals"
EXPORT = "/api/reports/early-arrivals/export"
MSG_NO_DATA = "Data presensi tidak ditemukan"


def wib(day: int, hour: int, minute: int, month: int = 12) -> datetime:
    """Jam WIB → datetime UTC naif (D-20)."""
    return datetime(2026, month, day, hour, minute, tzinfo=WIB).astimezone(UTC).replace(tzinfo=None)


@pytest.fixture
def clock() -> dict:
    """Bawaan: Jumat 4 Desember 2026 10.00 WIB."""
    return {"now": datetime(2026, 12, 4, 10, 0, tzinfo=WIB).astimezone(UTC)}


@pytest.fixture
def client(session: Session, conn, clock) -> TestClient:
    insert(conn, "school_settings", **SETTINGS_ROW)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_now] = lambda: clock["now"]
    return TestClient(app)


def arrive(
    conn,
    teacher_id: int,
    day: int,
    hour: int,
    minute: int,
    *,
    month: int = 12,
    captured: tuple[int, int] | None = None,
) -> None:
    """Absen guru; `captured` = jam di HP saat absen tanpa internet (check_in_at = jam sinkron)."""
    status = "terlambat" if (captured or (hour, minute)) > (7, 0) else "hadir"
    insert(
        conn,
        "teacher_attendances",
        teacher_id=teacher_id,
        date=date(2026, month, day),
        check_in_at=wib(day, hour, minute, month),
        captured_at=wib(day, *captured, month) if captured else None,
        status=status,
        method="face",
        source="offline" if captured else "online",
        client_event_id=f"e-{teacher_id}-{month}-{day}",
    )


def scan(
    conn,
    session_id: int,
    student_id: int,
    hour: int | None,
    minute: int = 0,
    *,
    method: str = "qr",
    status: str | None = None,
    day: int = 1,
) -> None:
    at = wib(day, hour, minute) if hour is not None else None
    insert(
        conn,
        "student_attendances",
        session_id=session_id,
        student_id=student_id,
        status=status or ("terlambat" if (hour or 0, minute) > (7, 0) else "hadir"),
        method=method,
        scanned_at=at,
        client_event_id=f"q-{session_id}-{student_id}",
    )


@pytest.fixture
def data(conn, client) -> dict:
    """Data uji Desember 2026 (batas terlambat 07.00) dengan hasil yang dihitung manual.

    Guru (hari datang awal / hari hadir, rata-rata jam datang):
      Andi  01 06.30, 02 06.40, 03 07.10            → 2/3, (390+400+430)/3 = 406,7 → 06.47, 66,7%
      Budi  01 06.50, 02 06.20, 04 06.35            → 3/3, 395 → 06.35, 100,0%
            (+ 30 Nov 06.00: hanya masuk periode minggu dan semester)
      Citra 01 06.45, 02 06.55, 03 07.30            → 2/3, 423,3 → 07.03, 66,7%
      Dedi  01 tanpa internet: di HP 06.20, sinkron 09.30 (dipakai jam HP)
            02 tepat 07.00 (masih awal)             → 2/2, 400 → 06.40, 100,0%
      Gita  03 06.40, 04 06.40                      → 2/2, 400 → 06.40 (sama persis dengan Dedi)
      Eko   01 07.20                                → 0/1, tidak diperingkat
      Fani  (nonaktif) 01 06.00                     → tidak diperingkat
    Peringkat bulan Desember: 1 Budi; 2 Dedi, 2 Gita (seri penuh, urut nama); 4 Andi; 5 Citra.

    Siswa (kelas 4A wali Budi, 5B wali Citra), hanya pindai QR:
      Ani  (4A) 01 06.30, 02 06.50, 03 07.05        → 2/3, 408,3 → 06.48, 66,7%
      Bayu (4A) 01 06.40, 02 manual (tidak dihitung), 03 06.44 → 2/2, 402 → 06.42, 100,0%
      Cici (4A) 01 06.20, 02 06.25, 03 06.30        → 3/3, 385 → 06.25, 100,0%
      Dodi (4A, nonaktif) 01 06.00                  → tidak diperingkat
      Eka  (4A) 01 alpa otomatis, 02 sakit manual    → tidak hadir lewat QR
      Fajar (5B) 01 06.10                           → 1/1, 06.10
    Sekolah: 1 Cici, 2 Bayu, 3 Ani, 4 Fajar. Kelas 4A: 1 Cici, 2 Bayu, 3 Ani.
    """
    t = {
        name: teacher(conn, full)
        for name, full in [
            ("andi", "Andi Wijaya"),
            ("budi", "Budi Santoso"),
            ("citra", "Citra Lestari"),
            ("dedi", "Dedi Kurniawan"),
            ("gita", "Gita Pratiwi"),
            ("eko", "Eko Prasetyo"),
        ]
    }
    t["fani"] = teacher(conn, "Fani Rahma", active=False)
    arrive(conn, t["andi"]["id"], 1, 6, 30)
    arrive(conn, t["andi"]["id"], 2, 6, 40)
    arrive(conn, t["andi"]["id"], 3, 7, 10)
    arrive(conn, t["budi"]["id"], 30, 6, 0, month=11)
    arrive(conn, t["budi"]["id"], 1, 6, 50)
    arrive(conn, t["budi"]["id"], 2, 6, 20)
    arrive(conn, t["budi"]["id"], 4, 6, 35)
    arrive(conn, t["citra"]["id"], 1, 6, 45)
    arrive(conn, t["citra"]["id"], 2, 6, 55)
    arrive(conn, t["citra"]["id"], 3, 7, 30)
    arrive(conn, t["dedi"]["id"], 1, 9, 30, captured=(6, 20))
    arrive(conn, t["dedi"]["id"], 2, 7, 0)
    arrive(conn, t["gita"]["id"], 3, 6, 40)
    arrive(conn, t["gita"]["id"], 4, 6, 40)
    arrive(conn, t["eko"]["id"], 1, 7, 20)
    arrive(conn, t["fani"]["id"], 1, 6, 0)

    kelas_a = insert(conn, "classrooms", name="4A", grade="4", homeroom_teacher_id=t["budi"]["id"])
    kelas_b = insert(conn, "classrooms", name="5B", grade="5", homeroom_teacher_id=t["citra"]["id"])
    s = {
        "ani": student(conn, "Ani Rahma", kelas_a),
        "bayu": student(conn, "Bayu Saputra", kelas_a),
        "cici": student(conn, "Cici Amelia", kelas_a),
        "dodi": student(conn, "Dodi Kurnia", kelas_a, active=False),
        "eka": student(conn, "Eka Putri", kelas_a),
        "fajar": student(conn, "Fajar Nugroho", kelas_b),
    }
    opener = t["budi"]["id"]
    a1 = session_row(conn, kelas_a, opener, date(2026, 12, 1), "closed")
    a2 = session_row(conn, kelas_a, opener, date(2026, 12, 2), "closed")
    a3 = session_row(conn, kelas_a, opener, date(2026, 12, 3), "closed")
    b1 = session_row(conn, kelas_b, t["citra"]["id"], date(2026, 12, 1), "closed")
    scan(conn, a1, s["ani"], 6, 30, day=1)
    scan(conn, a2, s["ani"], 6, 50, day=2)
    scan(conn, a3, s["ani"], 7, 5, day=3)
    scan(conn, a1, s["bayu"], 6, 40, day=1)
    scan(conn, a2, s["bayu"], None, method="manual", status="hadir", day=2)
    scan(conn, a3, s["bayu"], 6, 44, day=3)
    scan(conn, a1, s["cici"], 6, 20, day=1)
    scan(conn, a2, s["cici"], 6, 25, day=2)
    scan(conn, a3, s["cici"], 6, 30, day=3)
    scan(conn, a1, s["dodi"], 6, 0, day=1)
    scan(conn, a1, s["eka"], None, method="auto", status="alpa", day=1)
    scan(conn, a2, s["eka"], None, method="manual", status="sakit", day=2)
    scan(conn, b1, s["fajar"], 6, 10, day=1)
    return {"t": t, "s": s, "kelas_a": kelas_a, "kelas_b": kelas_b}


@pytest.fixture
def admin(conn) -> dict[str, str]:
    return headers(make_user(conn, role="admin"), "admin")


@pytest.fixture
def kepsek(conn) -> dict[str, str]:
    return headers(make_user(conn, role="kepsek"), "kepsek")


def rows(body: dict) -> list[tuple]:
    return [
        (
            i["rank"],
            i["full_name"],
            i["early_days"],
            i["present_days"],
            i["early_percent"],
            i["average_arrival"],
        )
        for i in body["items"]
    ]


# --- guru ---------------------------------------------------------------------------------------


def test_api45_peringkat_guru_bulan_ini_sama_dengan_hitungan_manual(client, kepsek, data):
    response = client.get(URL, params={"type": "teacher"}, headers=kepsek)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["type"] == "teacher"
    assert body["period"] == "month"
    assert (body["date_from"], body["date_to"]) == ("2026-12-01", "2026-12-04")
    assert body["timezone"] == "Asia/Jakarta"
    assert body["late_after"] == "07:00"
    assert body["classroom"] is None
    assert body["has_data"] is True
    assert body["message"] is None
    assert body["total_ranked"] == 5
    assert body["me"] is None
    assert rows(body) == [
        (1, "Budi Santoso", 3, 3, 100.0, "06.35"),
        (2, "Dedi Kurniawan", 2, 2, 100.0, "06.40"),
        (2, "Gita Pratiwi", 2, 2, 100.0, "06.40"),
        (4, "Andi Wijaya", 2, 3, 66.7, "06.47"),
        (5, "Citra Lestari", 2, 3, 66.7, "07.03"),
    ]
    first = body["items"][0]
    assert first["id"] == data["t"]["budi"]["id"]
    assert first["code"] == f"19{data['t']['budi']['user_id']:06d}"  # NIP
    assert first["classroom_name"] is None


def test_api45_limit_memotong_daftar_tetapi_total_tetap(client, kepsek, data):
    body = client.get(URL, params={"type": "teacher", "limit": 2}, headers=kepsek).json()
    assert [i["full_name"] for i in body["items"]] == ["Budi Santoso", "Dedi Kurniawan"]
    assert body["total_ranked"] == 5


def test_api45_periode_minggu_dan_semester(client, kepsek, data):
    """Minggu = Senin–Minggu yang memuat hari ini (30 Nov – 4 Des, dipotong hari ini);
    semester ganjil = 1 Juli – 31 Desember. Absen Budi 30 November ikut dihitung."""
    week = client.get(URL, params={"type": "teacher", "period": "week"}, headers=kepsek).json()
    assert (week["date_from"], week["date_to"]) == ("2026-11-30", "2026-12-04")
    assert rows(week)[0] == (1, "Budi Santoso", 4, 4, 100.0, "06.26")  # (360+410+380+395)/4
    semester = client.get(URL, params={"type": "teacher", "period": "semester"}, headers=kepsek)
    body = semester.json()
    assert (body["date_from"], body["date_to"]) == ("2026-07-01", "2026-12-04")
    assert rows(body)[0][2:4] == (4, 4)


def test_api45_bulan_lampau_dan_semester_genap(client, kepsek, data):
    nov = client.get(URL, params={"type": "teacher", "month": "2026-11"}, headers=kepsek).json()
    assert (nov["date_from"], nov["date_to"]) == ("2026-11-01", "2026-11-30")
    assert rows(nov) == [(1, "Budi Santoso", 1, 1, 100.0, "06.00")]
    genap = client.get(
        URL, params={"type": "teacher", "period": "semester", "month": "2026-03"}, headers=kepsek
    ).json()
    assert (genap["date_from"], genap["date_to"]) == ("2026-01-01", "2026-06-30")
    assert genap["has_data"] is False
    assert genap["message"] == MSG_NO_DATA
    assert genap["items"] == []


def test_api45_guru_hanya_melihat_posisinya_sendiri(client, data):
    gita = client.get(URL, params={"type": "teacher"}, headers=data["t"]["gita"]["headers"]).json()
    assert gita["items"] == []
    assert gita["total_ranked"] == 5
    me = gita["me"]
    assert (me["rank"], me["full_name"], me["early_days"], me["average_arrival"]) == (
        2,
        "Gita Pratiwi",
        2,
        "06.40",
    )
    eko = client.get(URL, params={"type": "teacher"}, headers=data["t"]["eko"]["headers"]).json()
    assert eko["me"]["rank"] is None  # belum pernah datang awal
    assert (eko["me"]["early_days"], eko["me"]["present_days"]) == (0, 1)
    assert eko["me"]["early_percent"] == 0.0


@pytest.fixture
def staff(conn, data) -> dict:
    """D-60: karyawan Rudi (01 06.05) dan Sinta (01 07.20, tidak diperingkat), serta Kepala
    Sekolah yang punya profil guru (01 06.10, ikut peringkat guru, D-59)."""
    rudi = teacher(conn, "Rudi Hartono", role="karyawan")
    sinta = teacher(conn, "Sinta Maharani", role="karyawan")
    kepala = teacher(conn, "Ibu Kepala", role="kepsek")
    arrive(conn, rudi["id"], 1, 6, 5)
    arrive(conn, sinta["id"], 1, 7, 20)
    arrive(conn, kepala["id"], 1, 6, 10)
    return {"rudi": rudi, "sinta": sinta, "kepala": kepala}


def test_api45_peringkat_karyawan_terpisah_dari_guru(client, kepsek, data, staff):
    guru = client.get(URL, params={"type": "teacher"}, headers=kepsek).json()
    assert guru["total_ranked"] == 6
    names = [i["full_name"] for i in guru["items"]]
    assert "Rudi Hartono" not in names
    assert names[-1] == "Ibu Kepala"  # 1 hari datang awal, Kepala Sekolah tetap kelompok guru
    response = client.get(URL, params={"type": "employee"}, headers=kepsek)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["type"] == "employee"
    assert body["late_after"] == "07:00"
    assert body["total_ranked"] == 1
    assert rows(body) == [(1, "Rudi Hartono", 1, 1, 100.0, "06.05")]
    assert body["items"][0]["code"] == f"19{staff['rudi']['user_id']:06d}"  # NBM
    assert body["items"][0]["classroom_name"] is None


def test_api45_46_karyawan_hanya_posisinya_sendiri(client, data, staff):
    """D-58/D-60: karyawan melihat posisinya sendiri di peringkat karyawan saja, tanpa peringkat
    guru dan siswa, dan tanpa unduhan."""
    rudi = staff["rudi"]["headers"]
    body = client.get(URL, params={"type": "employee"}, headers=rudi).json()
    assert body["items"] == []
    assert body["total_ranked"] == 1
    assert (body["me"]["rank"], body["me"]["full_name"]) == (1, "Rudi Hartono")
    sinta = client.get(URL, params={"type": "employee"}, headers=staff["sinta"]["headers"]).json()
    assert sinta["me"]["rank"] is None
    assert (sinta["me"]["early_days"], sinta["me"]["present_days"]) == (0, 1)
    guru = client.get(URL, params={"type": "teacher"}, headers=rudi)
    assert guru.status_code == 403
    assert guru.json()["detail"] == {
        "code": "other_group",
        "message": "Gagal: Anda hanya bisa melihat posisi Anda di peringkat karyawan",
    }
    siswa = client.get(URL, params={"type": "student"}, headers=rudi)
    assert siswa.status_code == 403
    assert siswa.json()["detail"]["code"] == "not_homeroom"
    kelas = client.get(
        URL, params={"type": "student", "classroom_id": data["kelas_a"]}, headers=rudi
    )
    assert kelas.status_code == 403
    for kind in ("teacher", "employee"):
        unduh = client.get(EXPORT, params={"type": kind, "format": "xlsx"}, headers=rudi)
        assert unduh.status_code == 403
    unduh_siswa = client.get(
        EXPORT,
        params={"type": "student", "format": "xlsx", "classroom_id": data["kelas_a"]},
        headers=rudi,
    )
    assert unduh_siswa.status_code == 403


def test_api45_46_guru_tidak_melihat_peringkat_karyawan(client, data, staff):
    budi = data["t"]["budi"]["headers"]
    response = client.get(URL, params={"type": "employee"}, headers=budi)
    assert response.status_code == 403
    assert response.json()["detail"] == {
        "code": "other_group",
        "message": "Gagal: Anda hanya bisa melihat posisi Anda di peringkat guru",
    }
    unduh = client.get(EXPORT, params={"type": "employee", "format": "pdf"}, headers=budi)
    assert unduh.status_code == 403


def test_api46_unduh_peringkat_karyawan(client, kepsek, session, data, staff):
    response = client.get(EXPORT, params={"type": "employee", "format": "xlsx"}, headers=kepsek)
    assert response.status_code == 200, response.text
    disposition = response.headers["content-disposition"]
    assert "paling-awal-karyawan-2026-12-01_2026-12-04.xlsx" in disposition
    ws = load_workbook(io.BytesIO(response.content)).active
    values = [c for row in ws.iter_rows(values_only=True) for c in row if c is not None]
    assert any("KARYAWAN" in str(v) for v in values)
    assert "NBM" in values
    assert "Rudi Hartono" in values
    assert "Budi Santoso" not in values
    assert audits(session)[-1]["type"] == "employee"
    pdf = client.get(EXPORT, params={"type": "employee", "format": "pdf"}, headers=kepsek)
    assert pdf.status_code == 200
    text_ = "".join(p.get_textpage().get_text_range() for p in pdfium.PdfDocument(pdf.content))
    assert "KARYAWAN" in text_
    assert "Rudi Hartono" in text_


# --- siswa --------------------------------------------------------------------------------------


def test_api45_peringkat_siswa_sekolah_dan_per_kelas(client, admin, data):
    body = client.get(URL, params={"type": "student"}, headers=admin).json()
    assert body["late_after"] == "07:00"
    assert rows(body) == [
        (1, "Cici Amelia", 3, 3, 100.0, "06.25"),
        (2, "Bayu Saputra", 2, 2, 100.0, "06.42"),
        (3, "Ani Rahma", 2, 3, 66.7, "06.48"),
        (4, "Fajar Nugroho", 1, 1, 100.0, "06.10"),
    ]
    assert [i["classroom_name"] for i in body["items"]] == ["4A", "4A", "4A", "5B"]
    assert body["items"][0]["code"] == f"N{data['kelas_a']}-Cici Amelia"  # NIS
    kelas = client.get(
        URL, params={"type": "student", "classroom_id": data["kelas_b"]}, headers=admin
    ).json()
    assert kelas["classroom"] == {"id": data["kelas_b"], "name": "5B"}
    assert rows(kelas) == [(1, "Fajar Nugroho", 1, 1, 100.0, "06.10")]


def test_api45_guru_wali_hanya_kelasnya(client, data):
    budi = data["t"]["budi"]["headers"]
    body = client.get(URL, params={"type": "student"}, headers=budi).json()
    assert body["classroom"]["name"] == "4A"  # kelas wali dipilih otomatis
    assert [i["full_name"] for i in body["items"]] == ["Cici Amelia", "Bayu Saputra", "Ani Rahma"]
    other = client.get(
        URL, params={"type": "student", "classroom_id": data["kelas_b"]}, headers=budi
    )
    assert other.status_code == 403
    assert other.json()["detail"]["code"] == "not_homeroom"
    bukan_wali = client.get(URL, params={"type": "student"}, headers=data["t"]["dedi"]["headers"])
    assert bukan_wali.status_code == 403
    assert bukan_wali.json()["detail"]["message"] == "Gagal: Anda belum menjadi wali kelas"


# --- validasi -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"type": "parent"}, "type"),
        ({"type": "karyawan"}, "type"),
        ({}, "type"),
        ({"type": "teacher", "period": "year"}, "period"),
        ({"type": "teacher", "month": "2026-13"}, "month"),
        ({"type": "teacher", "month": "2027-01"}, "month"),
        ({"type": "teacher", "limit": 0}, "limit"),
        ({"type": "teacher", "limit": 101}, "limit"),
        ({"type": "teacher", "limit": "abc"}, "limit"),
    ],
)
def test_api45_validasi(client, kepsek, params, field):
    response = client.get(URL, params=params, headers=kepsek)
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == field


def test_api45_kelas_tidak_ada(client, kepsek, data):
    response = client.get(URL, params={"type": "student", "classroom_id": 9999}, headers=kepsek)
    assert response.status_code == 404


# --- unduh (API-46) -----------------------------------------------------------------------------


def audits(session: Session) -> list[dict]:
    found = session.scalars(select(AuditLog).where(AuditLog.action == "report_downloaded"))
    return [json.loads(r.detail) for r in found]


def test_api46_excel_sama_dengan_json_dan_tercatat(client, kepsek, session, data):
    body = client.get(URL, params={"type": "teacher", "limit": 100}, headers=kepsek).json()
    response = client.get(EXPORT, params={"type": "teacher", "format": "xlsx"}, headers=kepsek)
    assert response.status_code == 200, response.text
    assert response.headers["content-disposition"] == (
        'attachment; filename="paling-awal-guru-2026-12-01_2026-12-04.xlsx"'
    )
    assert response.headers["cache-control"] == "no-store"
    sheet = load_workbook(io.BytesIO(response.content))["Paling Awal"]
    values = [list(r) for r in sheet.iter_rows(values_only=True)]
    assert values[0][0] == "PERINGKAT DATANG PALING AWAL — GURU"
    header = values.index(
        [
            "Peringkat",
            "Nama",
            "NBM",
            "Hari datang awal",
            "Hari hadir",
            "% datang awal",
            "Rata-rata jam datang",
        ]
    )
    data_rows = values[header + 1 : header + 1 + len(body["items"])]
    assert data_rows == [
        [
            i["rank"],
            i["full_name"],
            i["code"],
            i["early_days"],
            i["present_days"],
            i["early_percent"],
            i["average_arrival"],
        ]
        for i in body["items"]
    ]
    detail = audits(session)[-1]
    assert {
        k: detail.get(k)
        for k in (
            "report",
            "type",
            "format",
            "period",
            "date_from",
            "date_to",
            "classroom_id",
            "rows",
        )
    } == {
        "report": "early_arrivals",
        "type": "teacher",
        "format": "xlsx",
        "period": "month",
        "date_from": "2026-12-01",
        "date_to": "2026-12-04",
        "classroom_id": None,
        "rows": 5,
    }


def test_api46_pdf_siswa_kelas_dengan_keterangan_jam_pindai(client, data):
    budi = data["t"]["budi"]["headers"]
    response = client.get(EXPORT, params={"type": "student", "format": "pdf"}, headers=budi)
    assert response.status_code == 200, response.text
    assert response.headers["content-disposition"] == (
        'attachment; filename="paling-awal-siswa-4A-2026-12-01_2026-12-04.pdf"'
    )
    pdf = pdfium.PdfDocument(response.content)
    text_ = pdf[0].get_textpage().get_text_range()
    assert "PERINGKAT DATANG PALING AWAL" in text_
    assert "Cici Amelia" in text_
    assert "jam guru memindai kartu" in text_


def test_api46_tanpa_data_404_dan_guru_tidak_boleh_unduh_peringkat_guru(client, kepsek, data):
    empty = client.get(
        EXPORT,
        params={"type": "teacher", "format": "pdf", "month": "2026-10"},
        headers=kepsek,
    )
    assert empty.status_code == 404
    assert empty.json()["detail"]["code"] == "no_data"
    guru = client.get(
        EXPORT, params={"type": "teacher", "format": "xlsx"}, headers=data["t"]["budi"]["headers"]
    )
    assert guru.status_code == 403
    salah = client.get(EXPORT, params={"type": "teacher", "format": "csv"}, headers=kepsek)
    assert salah.status_code == 422


# --- kinerja (100.000 data) ---------------------------------------------------------------------


def test_api45_100_ribu_data_maksimal_2_detik(client, conn, kepsek, clock):
    """20 kelas × 25 siswa × 200 sesi = 100.000 status siswa; 100 guru × 200 hari = 20.000 absen."""
    clock["now"] = datetime(2026, 12, 31, 10, 0, tzinfo=WIB).astimezone(UTC)
    teachers = [teacher(conn, f"Guru {n:03d}") for n in range(100)]
    days = [
        d for d in (date(2026, 1, 1) + timedelta(days=i) for i in range(365)) if d.weekday() < 5
    ]
    days = days[:200]
    conn.execute(
        text(
            "INSERT INTO teacher_attendances (teacher_id, date, check_in_at, status, method,"
            " source, client_event_id) VALUES (:t, :d, :at, 'hadir', 'face', 'online', :e)"
        ),
        [
            {
                "t": tch["id"],
                "d": d,
                "at": datetime(d.year, d.month, d.day, 23, (tch["id"] + i) % 60)
                - timedelta(days=1),
                "e": f"k-{tch['id']}-{d}",
            }
            for tch in teachers
            for i, d in enumerate(days)
        ],
    )
    marks = []
    for c in range(20):
        kelas = insert(
            conn,
            "classrooms",
            name=f"K{c:02d}",
            grade=str(c % 6 + 1),
            homeroom_teacher_id=teachers[c]["id"],
        )
        ids = [student(conn, f"P{c:02d}-{n:02d}", kelas) for n in range(25)]
        sessions = [
            insert(
                conn,
                "student_sessions",
                classroom_id=kelas,
                date=d,
                status="closed",
                opened_by_teacher_id=teachers[c]["id"],
                opened_at=datetime(d.year, d.month, d.day, 0, 0),
            )
            for d in days
        ]
        for sid, d in zip(sessions, days, strict=True):
            for n, st in enumerate(ids):
                marks.append(
                    {
                        "s": sid,
                        "st": st,
                        "at": datetime(d.year, d.month, d.day, 23, n) - timedelta(days=1),
                        "e": f"z-{sid}-{st}",
                    }
                )
    conn.execute(
        text(
            "INSERT INTO student_attendances (session_id, student_id, status, method, scanned_at,"
            " client_event_id) VALUES (:s, :st, 'hadir', 'qr', :at, :e)"
        ),
        marks,
    )
    assert len(marks) == 100_000
    client.get(URL, params={"type": "teacher"}, headers=kepsek)  # pemanasan
    for params in (
        {"type": "student", "period": "semester", "month": "2026-12"},
        {"type": "student", "period": "semester", "month": "2026-03"},
        {"type": "teacher", "period": "semester", "month": "2026-03"},
    ):
        start = time.perf_counter()
        response = client.get(URL, params=params, headers=kepsek)
        elapsed = time.perf_counter() - start
        assert response.status_code == 200, response.text
        assert response.json()["total_ranked"] > 0
        print(f"\nWAKTU API-45 {params}: {elapsed:.3f} detik")
        assert elapsed < 2.0
    for fmt in ("xlsx", "pdf"):  # SB9-F-05: unduh ≤ 4 detik (500 siswa diperingkat)
        start = time.perf_counter()
        response = client.get(
            EXPORT,
            params={"type": "student", "period": "semester", "month": "2026-03", "format": fmt},
            headers=kepsek,
        )
        elapsed = time.perf_counter() - start
        assert response.status_code == 200, response.text
        print(f"\nWAKTU API-46 siswa semester {fmt}: {elapsed:.3f} detik")
        assert elapsed < 4.0
