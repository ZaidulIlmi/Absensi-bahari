"""F-15: dashboard Admin TU / Kepala Sekolah — API-44 (SB9-F-05, SB9-NF-04, C300 layar S05).

Ringkasan kehadiran satu tanggal (guru hadir/terlambat/alpa/belum absen, siswa per kelas, sesi) dan
tren persentase harian bulan itu. Angka dihitung manual dari data uji yang sama dengan F-14
(`tests/test_reports.py`), dengan aturan D-48 dan D-49.
"""

from __future__ import annotations

import time
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.clock import get_now
from app.main import create_app
from tests.factories import insert, make_user
from tests.test_reports import (
    SETTINGS_ROW,
    WIB,
    check_in,
    headers,
    mark,
    session_row,
    student,
    teacher,
    utc,
)

SUMMARY = "/api/dashboard/summary"
MSG_NO_DATA = "Data presensi tidak ditemukan"


def wib(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, day, hour, minute, tzinfo=WIB).astimezone(UTC)


@pytest.fixture
def clock() -> dict:
    """Jam server yang bisa diganti per tes; bawaan 20 Desember 2026 10.00 WIB."""
    return {"now": wib(20, 10)}


@pytest.fixture
def client(session: Session, conn, clock) -> TestClient:
    insert(conn, "school_settings", **SETTINGS_ROW)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_now] = lambda: clock["now"]
    return TestClient(app)


@pytest.fixture
def kepsek(conn) -> dict[str, str]:
    return headers(make_user(conn, role="kepsek"), "kepsek")


@pytest.fixture
def data(conn, client) -> dict:
    """Data uji Desember 2026 (sama dengan F-14) dengan hasil yang dihitung manual.

    Guru: Budi (01 H, 02 T, 04 H), Sari (01 T, 04 H), Andi nonaktif (01 H), Dewi (akun dibuat
    03 Desember, tanpa absen), Eko nonaktif tanpa absen.
    Siswa 4A (wali Budi): Ani, Bayu, Citra, Eka aktif; Dodi nonaktif.
      sesi 01 tutup: Ani H, Bayu T, Citra A, Dodi S
      sesi 03 tutup: Ani H, Bayu I, Citra H, Dodi A, Eka H
      sesi 04 BUKA : Ani T, Citra H (Bayu, Eka belum)
    Siswa 5B (wali Sari): Fajar aktif; sesi 01 tutup: Fajar H. Tanggal 04 tanpa sesi.

    Ringkasan 4 Desember (dilihat 20 Desember, sudah lewat):
      guru: dihitung Budi, Sari, Dewi (Andi nonaktif tanpa absen hari itu, Eko nonaktif)
            → H2 T0 A1, 66,7%; belum absen: Dewi
      siswa: 4A sesi buka → H1 T1 belum 2 (4 siswa); 5B tanpa sesi → tidak dihitung (sudah lewat)
            → total 4, 50,0%; sesi: 2 kelas, 1 buka, 0 tutup, 1 belum dibuka
    Tren Desember s.d. 4 Desember (per hari, aturan yang sama dengan ringkasan harian):
      01: guru Budi H, Sari T, Andi H (punya absen) = 3/3 → 100,0;
          siswa 4A 2/4 + 5B 1/1 = 3/5 → 60,0
      02: guru Budi T, Sari A (Dewi belum terdaftar) = 1/2 → 50,0; siswa tanpa sesi → null
      03: guru Budi A, Sari A, Dewi A = 0/3 → 0,0; siswa 4A H3 I1 A1 = 3/5 → 60,0
      04: guru 2/3 → 66,7; siswa 2/4 → 50,0
      05 dan seterusnya: tidak ada kegiatan → bukan hari sekolah, tidak tampil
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
    fajar = student(conn, "Fajar Lain", kelas_b)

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
    mark(conn, sb, fajar, "hadir", "qr", utc(1, 6, 30))
    return {"budi": budi, "dewi": dewi, "kelas_a": kelas_a, "kelas_b": kelas_b, "s4": s4}


def zero_students() -> dict:
    return {"hadir": 0, "terlambat": 0, "sakit": 0, "izin": 0, "alpa": 0, "belum": 0}


# --- angka ringkasan ----------------------------------------------------------------------------


def test_api44_ringkasan_tanggal_lewat_sama_dengan_hitungan_manual(client, kepsek, data):
    response = client.get(SUMMARY, params={"date": "2026-12-04"}, headers=kepsek)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["date"] == "2026-12-04"
    assert body["timezone"] == "Asia/Jakarta"
    assert body["is_today"] is False
    assert body["checkin_open"] is False
    assert body["checkin_end"] == "09:00"
    assert body["school_day"] is True
    assert body["has_data"] is True
    assert body["message"] is None

    guru = body["teachers"]
    assert {k: guru[k] for k in ("total", "hadir", "terlambat", "alpa", "belum_absen")} == {
        "total": 3,
        "hadir": 2,
        "terlambat": 0,
        "alpa": 1,
        "belum_absen": 0,
    }
    assert guru["percent"] == 66.7
    assert guru["missing"] == [
        {"teacher_id": data["dewi"]["id"], "full_name": "Dewi Lestari", "status": "alpa"}
    ]

    siswa = body["students"]
    assert siswa == {
        **zero_students(),
        "hadir": 1,
        "terlambat": 1,
        "belum": 2,
        "total": 4,
        "percent": 50.0,
    }
    assert body["sessions"] == {"classes": 2, "open": 1, "closed": 0, "not_opened": 1}

    kelas_a, kelas_b = body["classes"]
    assert kelas_a == {
        "id": data["kelas_a"],
        "name": "4A",
        "grade": "4",
        "homeroom_teacher_name": "Budi Santoso",
        "active_students": 4,
        "session_id": data["s4"],
        "session_status": "open",
        "counts": {**zero_students(), "hadir": 1, "terlambat": 1, "belum": 2},
        "total": 4,
        "percent": 50.0,
    }
    assert kelas_b["name"] == "5B"
    assert kelas_b["session_id"] is None
    assert kelas_b["session_status"] is None
    assert kelas_b["counts"] == zero_students()
    assert kelas_b["total"] == 0
    assert kelas_b["percent"] is None


def test_api44_tren_harian_bulan_itu_sama_dengan_hitungan_manual(client, kepsek, data):
    body = client.get(SUMMARY, params={"date": "2026-12-04"}, headers=kepsek).json()
    assert body["trend"]["month"] == "2026-12"
    assert body["trend"]["days"] == [
        {"date": "2026-12-01", **pct(100.0, 60.0)},
        {"date": "2026-12-02", **pct(50.0, None)},
        {"date": "2026-12-03", **pct(0.0, 60.0)},
        {"date": "2026-12-04", **pct(66.7, 50.0)},
    ]


def pct(teachers, students, employees=None) -> dict:
    return {
        "teachers_percent": teachers,
        "employees_percent": employees,
        "students_percent": students,
    }


# --- karyawan terpisah dari guru (D-60) ---------------------------------------------------------


@pytest.fixture
def staff(conn, data) -> dict:
    """Karyawan Rudi (01 H, 04 T) dan Sinta (tanpa absen). Hitungan guru tidak berubah.

    4 Desember: karyawan dihitung 2 → H0 T1 A1, 50,0%; belum absen: Sinta.
    Tren karyawan: 01 Rudi H, Sinta A = 1/2 → 50,0; 02 dan 03 = 0/2 → 0,0; 04 = 1/2 → 50,0.
    """
    rudi = teacher(conn, "Rudi Hartono", role="karyawan")
    sinta = teacher(conn, "Sinta Maharani", role="karyawan")
    check_in(conn, rudi["id"], 1, 6, 30, "hadir")
    check_in(conn, rudi["id"], 4, 7, 10, "terlambat")
    return {"rudi": rudi, "sinta": sinta}


def test_api44_karyawan_tidak_dihitung_sebagai_guru(client, kepsek, data, staff):
    body = client.get(SUMMARY, params={"date": "2026-12-04"}, headers=kepsek).json()
    guru = body["teachers"]
    assert (guru["total"], guru["hadir"], guru["terlambat"], guru["alpa"]) == (3, 2, 0, 1)
    assert guru["percent"] == 66.7
    assert [m["full_name"] for m in guru["missing"]] == ["Dewi Lestari"]
    assert body["employees"] == {
        "total": 2,
        "hadir": 0,
        "terlambat": 1,
        "alpa": 1,
        "belum_absen": 0,
        "percent": 50.0,
        "missing": [
            {"teacher_id": staff["sinta"]["id"], "full_name": "Sinta Maharani", "status": "alpa"}
        ],
    }


def test_api44_tren_karyawan_terpisah(client, kepsek, data, staff):
    body = client.get(SUMMARY, params={"date": "2026-12-04"}, headers=kepsek).json()
    assert body["trend"]["days"] == [
        {"date": "2026-12-01", **pct(100.0, 60.0, 50.0)},
        {"date": "2026-12-02", **pct(50.0, None, 0.0)},
        {"date": "2026-12-03", **pct(0.0, 60.0, 0.0)},
        {"date": "2026-12-04", **pct(66.7, 50.0, 50.0)},
    ]
    assert body["trend"]["days"][-1]["employees_percent"] == body["employees"]["percent"]


def test_api44_karyawan_belum_absen_saat_jam_absen_buka(client, kepsek, data, staff, clock):
    clock["now"] = wib(4, 7, 30)
    body = client.get(SUMMARY, headers=kepsek).json()
    karyawan = body["employees"]
    assert (karyawan["terlambat"], karyawan["belum_absen"], karyawan["alpa"]) == (1, 1, 0)
    assert karyawan["missing"][0]["status"] == "belum_absen"
    assert body["teachers"]["belum_absen"] == 1  # Dewi saja


def test_api44_tanpa_karyawan(client, kepsek, data):
    body = client.get(SUMMARY, params={"date": "2026-12-04"}, headers=kepsek).json()
    assert body["employees"] == {
        "total": 0,
        "hadir": 0,
        "terlambat": 0,
        "alpa": 0,
        "belum_absen": 0,
        "percent": None,
        "missing": [],
    }


def test_api44_tren_hari_terakhir_sama_dengan_kartu_ringkasan(client, kepsek, data):
    """Titik tren tanggal yang dilihat = angka kartu (satu aturan untuk keduanya)."""
    body = client.get(SUMMARY, params={"date": "2026-12-03"}, headers=kepsek).json()
    last = body["trend"]["days"][-1]
    assert last["date"] == "2026-12-03"
    assert last["teachers_percent"] == body["teachers"]["percent"] == 0.0
    assert last["students_percent"] == body["students"]["percent"] == 60.0
    assert body["students"]["izin"] == 1
    assert body["students"]["total"] == 5  # Dodi nonaktif tetap dihitung karena punya catatan


def test_api44_hari_ini_saat_jam_absen_masih_buka(client, kepsek, data, clock):
    """4 Desember 07.30 WIB: Dewi 'belum absen' (bukan alpa); 5B belum membuka sesi → siswanya
    dihitung 'belum'. Tanpa ?date= dipakai hari ini."""
    clock["now"] = wib(4, 7, 30)
    body = client.get(SUMMARY, headers=kepsek).json()
    assert body["date"] == "2026-12-04"
    assert body["is_today"] is True
    assert body["checkin_open"] is True
    guru = body["teachers"]
    assert (guru["hadir"], guru["alpa"], guru["belum_absen"], guru["percent"]) == (2, 0, 1, 66.7)
    assert guru["missing"][0]["status"] == "belum_absen"
    siswa = body["students"]
    assert (siswa["belum"], siswa["total"], siswa["percent"]) == (3, 5, 40.0)
    kelas_b = body["classes"][1]
    assert kelas_b["counts"]["belum"] == 1
    assert kelas_b["total"] == 1
    assert body["sessions"]["not_opened"] == 1
    assert body["trend"]["days"][-1]["students_percent"] == 40.0


def test_api44_hari_ini_setelah_jam_absen_tutup_jadi_alpa(client, kepsek, data, clock):
    clock["now"] = wib(4, 9, 0)  # batas teacher_checkin_end 09:00 (school_settings)
    body = client.get(SUMMARY, headers=kepsek).json()
    assert body["checkin_open"] is False
    assert (body["teachers"]["alpa"], body["teachers"]["belum_absen"]) == (1, 0)


def test_api44_hari_ini_pagi_sebelum_ada_kegiatan(client, kepsek, data, clock):
    """5 Desember 06.10: belum ada absen/sesi, tetapi jam absen buka → semua guru belum absen,
    semua siswa aktif belum dipindai. Bukan 'tidak ada data'."""
    clock["now"] = wib(5, 6, 10)
    body = client.get(SUMMARY, headers=kepsek).json()
    assert body["has_data"] is True
    guru = body["teachers"]
    assert (guru["total"], guru["belum_absen"], guru["alpa"], guru["percent"]) == (3, 3, 0, 0.0)
    assert [m["full_name"] for m in guru["missing"]] == [
        "Budi Santoso",
        "Dewi Lestari",
        "Sari Dewi",
    ]
    assert body["students"]["belum"] == 5
    assert body["sessions"] == {"classes": 2, "open": 0, "closed": 0, "not_opened": 2}


def test_api44_tanggal_tanpa_kegiatan_bukan_hari_sekolah(client, kepsek, data):
    """5 Desember dilihat 20 Desember: tanpa absen/sesi → bukan hari sekolah (D-48), tanpa alpa."""
    body = client.get(SUMMARY, params={"date": "2026-12-05"}, headers=kepsek).json()
    assert body["school_day"] is False
    assert body["has_data"] is False
    assert body["message"] == MSG_NO_DATA
    guru = body["teachers"]
    assert (guru["hadir"], guru["alpa"], guru["belum_absen"], guru["percent"]) == (0, 0, 0, None)
    assert guru["missing"] == []
    assert body["students"]["total"] == 0
    assert body["students"]["percent"] is None
    assert len(body["trend"]["days"]) == 4  # tren tetap menampilkan hari sekolah bulan itu


def test_api44_tanpa_kelas_dan_guru(client, kepsek, clock):
    body = client.get(SUMMARY, headers=kepsek).json()
    assert body["has_data"] is False
    assert body["classes"] == []
    assert body["teachers"]["total"] == 0
    assert body["trend"]["days"] == []


# --- validasi dan hak akses ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "message"),
    [
        ("2026-12-21", "Gagal: Tanggal tidak boleh melewati hari ini"),
        ("04-12-2026", "Gagal: Tanggal harus berformat YYYY-MM-DD, mis. 2026-12-04"),
        ("2026-02-30", "Gagal: Tanggal harus berformat YYYY-MM-DD, mis. 2026-12-04"),
        ("20261204", "Gagal: Tanggal harus berformat YYYY-MM-DD, mis. 2026-12-04"),
    ],
)
def test_api44_tanggal_tidak_valid(client, kepsek, value, message):
    response = client.get(SUMMARY, params={"date": value}, headers=kepsek)
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["field"] == "date"
    assert detail["message"] == message


def test_api44_admin_boleh_guru_tidak(client, conn, data):
    admin = headers(make_user(conn, role="admin"), "admin")
    assert client.get(SUMMARY, headers=admin).status_code == 200
    assert client.get(SUMMARY, headers=data["budi"]["headers"]).status_code == 403
    assert client.get(SUMMARY).status_code == 401


def test_api44_tidak_disimpan_di_cache(client, kepsek, data):
    response = client.get(SUMMARY, params={"date": "2026-12-04"}, headers=kepsek)
    assert response.headers["cache-control"] == "no-store"


# --- kinerja (SB9-NF-04) ------------------------------------------------------------------------


def test_api44_data_sekolah_satu_bulan_cepat(client, conn, kepsek, clock):
    """30 guru, 12 kelas × 28 siswa (336), 22 hari sekolah: 660 absen guru, 264 sesi, 7.392 status
    siswa. Satu permintaan dashboard ≤ 0,5 detik agar 50 pengguna bersamaan tetap ringan."""
    clock["now"] = wib(31, 10)
    teachers = [teacher(conn, f"Guru {n:02d}") for n in range(30)]
    days = [
        d for d in (date(2026, 12, 1) + timedelta(days=i) for i in range(31)) if d.weekday() < 5
    ]
    days = days[:22]
    rows = []
    for t in teachers:
        for d in days:
            local = datetime(d.year, d.month, d.day, 6, 30, tzinfo=WIB)
            local += timedelta(minutes=t["id"] % 45)
            at = local.astimezone(UTC)
            rows.append(
                {
                    "teacher_id": t["id"],
                    "date": d,
                    "check_in_at": at.replace(tzinfo=None),
                    "status": "terlambat" if local.hour >= 7 else "hadir",
                    "method": "face",
                    "source": "online",
                    "client_event_id": f"p-{t['id']}-{d}",
                }
            )
    conn.execute(
        text(
            "INSERT INTO teacher_attendances (teacher_id, date, check_in_at, status, method,"
            " source, client_event_id) VALUES (:teacher_id, :date, :check_in_at, :status,"
            " :method, :source, :client_event_id)"
        ),
        rows,
    )
    marks = []
    for c in range(12):
        kelas = insert(
            conn,
            "classrooms",
            name=f"{c // 2 + 1}{'AB'[c % 2]}",
            grade=str(c // 2 + 1),
            homeroom_teacher_id=teachers[c]["id"],
        )
        ids = [student(conn, f"S{c:02d}-{n:02d}", kelas) for n in range(28)]
        for d in days:
            sid = session_row(conn, kelas, teachers[c]["id"], d, "closed")
            for n, st in enumerate(ids):
                marks.append(
                    {
                        "session_id": sid,
                        "student_id": st,
                        "status": "hadir" if n % 9 else "alpa",
                        "method": "qr",
                        "client_event_id": f"m-{sid}-{st}",
                    }
                )
    conn.execute(
        text(
            "INSERT INTO student_attendances (session_id, student_id, status, method,"
            " client_event_id) VALUES (:session_id, :student_id, :status, :method,"
            " :client_event_id)"
        ),
        marks,
    )
    client.get(SUMMARY, headers=kepsek)  # pemanasan (impor, koneksi)
    timings = []
    for _ in range(5):
        start = time.perf_counter()
        response = client.get(SUMMARY, params={"date": str(days[-1])}, headers=kepsek)
        timings.append(time.perf_counter() - start)
        assert response.status_code == 200, response.text
    body = response.json()
    assert body["teachers"]["total"] == 30
    assert body["students"]["total"] == 336
    assert len(body["trend"]["days"]) == 22
    average = sum(timings) / len(timings)
    print(f"\nWAKTU API-44 rata-rata {average:.3f} detik, terlama {max(timings):.3f} detik")
    assert max(timings) < 0.5
