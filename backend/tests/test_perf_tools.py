"""F-18: alat uji kinerja dan kapasitas (backend/perf) — SB9-NF-01..04, SB9-NF-11.

Yang diuji di sini adalah alatnya, bukan angka kinerjanya. Angka diukur dengan Locust dan
`perf/bench_queries.py` terhadap server sungguhan, hasilnya di docs/backend/tasks/F-18.
- `perf.seed`: data satu tahun ajaran (≥ 100.000 data presensi), akun uji beban, reset hari ini,
  dan penjaga agar tidak pernah menimpa database asli.
- `perf.endpoints`: setiap endpoint yang dipanggil Locust/bench benar-benar ada (method, path, ID).
- `perf.report`: perbandingan beban ringan vs 50 pengguna (SB9-NF-04: naik ≤ 20%).
"""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path

import numpy as np
import pytest
import sb9_ml
from sqlalchemy import text

from app.api import API_ROUTERS
from app.core.security import verify_password
from perf import bench_queries, report
from perf.endpoints import ENDPOINTS, url
from perf.seed import Plan, check_target, reset_today, school_days, seed
from tests.test_security import real_routes

PERF_DIR = Path(__file__).resolve().parents[1] / "perf"
KEY = bytes(range(32))
TODAY = date(2026, 12, 11)  # Jumat


# --- penjaga database -----------------------------------------------------------------------------


@pytest.mark.parametrize(
    "url_",
    [
        "mysql+pymysql://u:p@127.0.0.1:3306/sb9",
        "mysql+pymysql://u:p@127.0.0.1:3306/sb9_prod",
        "mysql+pymysql://u:p@127.0.0.1:3306/",
    ],
)
def test_seed_menolak_database_yang_bukan_uji(url_):
    with pytest.raises(SystemExit, match="_test atau _perf"):
        check_target(url_)


def test_seed_menerima_database_uji():
    assert check_target("mysql+pymysql://u:p@127.0.0.1:3307/sb9_test") == "sb9_test"
    assert check_target("mysql+pymysql://u:p@127.0.0.1:3307/sb9_perf") == "sb9_perf"


# --- data satu tahun ajaran -----------------------------------------------------------------------


def test_hari_sekolah_hanya_senin_jumat_sebelum_hari_ini():
    days = school_days(TODAY, 7)
    assert days == [
        date(2026, 12, 2),
        date(2026, 12, 3),
        date(2026, 12, 4),
        date(2026, 12, 7),
        date(2026, 12, 8),
        date(2026, 12, 9),
        date(2026, 12, 10),
    ]
    assert len(school_days(TODAY, 200)) == 200
    assert all(d.weekday() < 5 and d < TODAY for d in school_days(TODAY, 200))


def test_rencana_bawaan_lebih_dari_100_ribu_data_presensi():
    plan = Plan()
    assert plan.presence_records >= 100_000  # SB9-NF-11
    assert plan.teachers >= 50  # 45 guru beban + cadangan
    assert plan.classes * plan.students_per_class == plan.students


@pytest.fixture
def seeded(conn):
    plan = Plan(teachers=6, classes=3, students_per_class=4, days=5)
    vector = np.linspace(-1, 1, 128).astype("float32")
    manifest = seed(
        conn,
        plan,
        today=TODAY,
        face_key=KEY,
        embedding=vector,
        password="sandi-uji-beban-123",
    )
    return plan, manifest, vector


def _count(conn, sql: str) -> int:
    return int(conn.execute(text(sql)).scalar())


def test_seed_jumlah_data_sesuai_rencana(conn, seeded):
    plan, manifest, _ = seeded
    assert _count(conn, "SELECT COUNT(*) FROM users WHERE role = 'guru'") == 6
    assert _count(conn, "SELECT COUNT(*) FROM users WHERE role = 'admin'") == 1
    assert _count(conn, "SELECT COUNT(*) FROM users WHERE role = 'kepsek'") == 1
    assert _count(conn, "SELECT COUNT(*) FROM classrooms") == 3
    assert _count(conn, "SELECT COUNT(*) FROM students") == 12
    assert _count(conn, "SELECT COUNT(*) FROM student_sessions") == 3 * 5
    assert _count(conn, "SELECT COUNT(*) FROM student_attendances") == 12 * 5
    assert _count(conn, "SELECT COUNT(*) FROM teacher_attendances") == 6 * 5
    assert plan.presence_records == 12 * 5 + 6 * 5
    # semua data sebelum hari ini, jadi hari ini bebas untuk uji beban
    assert _count(conn, f"SELECT COUNT(*) FROM teacher_attendances WHERE date >= '{TODAY}'") == 0
    assert _count(conn, f"SELECT COUNT(*) FROM student_sessions WHERE date >= '{TODAY}'") == 0
    assert len(manifest["teachers"]) == 6
    assert [t["classroom_id"] is not None for t in manifest["teachers"]] == [True] * 3 + [False] * 3


def test_seed_status_dan_jam_bervariasi(conn, seeded):
    statuses = {
        row[0]
        for row in conn.execute(text("SELECT DISTINCT status FROM student_attendances")).all()
    }
    assert {"hadir", "terlambat"} <= statuses
    assert _count(conn, "SELECT COUNT(DISTINCT TIME(check_in_at)) FROM teacher_attendances") > 5


def test_seed_akun_bisa_login_dan_wajah_terdaftar(conn, seeded):
    _, manifest, vector = seeded
    row = conn.execute(
        text("SELECT password_hash FROM users WHERE username = :u"),
        {"u": manifest["teachers"][0]["username"]},
    ).one()
    assert verify_password(manifest["password"], row[0])
    assert _count(conn, "SELECT COUNT(*) FROM teacher_profiles WHERE face_enrolled = 0") == 0
    for teacher_id, token in conn.execute(
        text("SELECT teacher_id, embedding FROM teacher_face_samples")
    ).all():
        opened = sb9_ml.decrypt_embedding(
            token, KEY, associated_data=f"teacher:{teacher_id}".encode()
        )
        assert np.allclose(opened, vector)


def test_seed_jam_absen_dibuka_sepanjang_hari_untuk_uji_beban(conn, seeded):
    _, manifest, _ = seeded
    start, end = conn.execute(
        text("SELECT teacher_checkin_start, teacher_checkin_end FROM school_settings")
    ).one()
    assert (start, end) == ("00:00", "23:59")
    assert set(manifest["school"]) == {"latitude", "longitude"}


def test_seed_manifest_berisi_kode_kartu_setiap_kelas(conn, seeded):
    _, manifest, _ = seeded
    for kelas in manifest["classes"]:
        tokens = [
            r[0]
            for r in conn.execute(
                text("SELECT qr_token FROM students WHERE classroom_id = :c ORDER BY id"),
                {"c": kelas["id"]},
            )
        ]
        assert kelas["qr_tokens"] == tokens
        assert len(tokens) == 4


def test_reset_hari_ini_hanya_menghapus_data_hari_ini(conn, seeded):
    _, manifest, _ = seeded
    teacher_id = conn.execute(text("SELECT MIN(id) FROM teacher_profiles")).scalar()
    classroom_id = manifest["classes"][0]["id"]
    student_id = conn.execute(
        text("SELECT MIN(id) FROM students WHERE classroom_id = :c"), {"c": classroom_id}
    ).scalar()
    conn.execute(
        text(
            "INSERT INTO teacher_attendances (teacher_id, date, check_in_at, status, method,"
            " source, client_event_id) VALUES (:t, :d, :d, 'hadir', 'face', 'online', 'hari-ini')"
        ),
        {"t": teacher_id, "d": TODAY},
    )
    conn.execute(
        text(
            "INSERT INTO teacher_nonces (teacher_id, date, nonce, created_at)"
            " VALUES (:t, :d, 'nonce-hari-ini', :d)"
        ),
        {"t": teacher_id, "d": TODAY},
    )
    session_id = conn.execute(
        text(
            "INSERT INTO student_sessions (classroom_id, date, status, opened_by_teacher_id,"
            " opened_at) VALUES (:c, :d, 'open', :t, :d)"
        ),
        {"c": classroom_id, "d": TODAY, "t": teacher_id},
    ).lastrowid
    conn.execute(
        text(
            "INSERT INTO student_attendances (session_id, student_id, status, method,"
            " client_event_id) VALUES (:s, :st, 'hadir', 'qr', 'pindai-hari-ini')"
        ),
        {"s": session_id, "st": student_id},
    )
    before = _count(conn, "SELECT COUNT(*) FROM student_attendances")

    deleted = reset_today(conn, TODAY)

    assert deleted == {
        "teacher_attendances": 1,
        "teacher_nonces": 1,
        "student_attendances": 1,
        "student_sessions": 1,
    }
    assert _count(conn, "SELECT COUNT(*) FROM student_attendances") == before - 1
    assert _count(conn, "SELECT COUNT(*) FROM teacher_attendances") == 6 * 5
    assert _count(conn, "SELECT COUNT(*) FROM student_sessions") == 3 * 5


# --- endpoint yang dipanggil alat ukur ------------------------------------------------------------


def test_setiap_endpoint_uji_beban_ada_di_aplikasi():
    routes = {(method, path): api_id for method, path, api_id in real_routes()}
    assert API_ROUTERS
    for key, (api_id, method, path) in ENDPOINTS.items():
        assert routes.get((method, path)) == api_id, f"{key}: {method} {path} bukan {api_id}"


def test_url_mengisi_parameter_jalur():
    assert url("scan", session_id=7) == "/api/student-sessions/7/sync"
    with pytest.raises(KeyError):
        url("scan")


def test_locustfile_tidak_menulis_alamat_api_langsung():
    source = (PERF_DIR / "locustfile.py").read_text(encoding="utf-8")
    assert not re.search(r"[\"']/api/", source), "pakai perf.endpoints agar tidak menyimpang"
    for key in re.findall(r"ep\(\s*\"([a-z_]+)\"", source):
        assert key in ENDPOINTS


def test_bench_memakai_endpoint_yang_ada_dan_ringkasan_benar():
    for item in bench_queries.QUERIES:
        assert item.endpoint in ENDPOINTS
    summary = bench_queries.summarize([0.1, 0.2, 0.3, 0.4, 1.0])
    assert summary == pytest.approx({"median": 0.3, "p95": 1.0, "max": 1.0, "mean": 0.4})


# --- laporan perbandingan (SB9-NF-04) -------------------------------------------------------------

HEADER = (
    "Type,Name,Request Count,Failure Count,Median Response Time,Average Response Time,"
    "Min Response Time,Max Response Time,Average Content Size,Requests/s,Failures/s,"
    "50%,66%,75%,80%,90%,95%,98%,99%,99.9%,99.99%,100%"
)


def _csv(tmp_path: Path, name: str, rows: list[tuple]) -> Path:
    path = tmp_path / f"{name}_stats.csv"
    lines = [HEADER]
    for kind, label, count, fails, avg, p95 in rows:
        lines.append(
            f"{kind},{label},{count},{fails},{avg},{avg},1,{p95},100,1.0,0.0,"
            f"{avg},{avg},{avg},{avg},{p95},{p95},{p95},{p95},{p95},{p95},{p95}"
        )
    lines.append(f",Aggregated,{sum(r[2] for r in rows)},0,10,10,1,10,100,1,0" + ",10" * 11)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def test_laporan_membandingkan_rata_rata_dan_menandai_yang_lewat_batas(tmp_path):
    base = _csv(
        tmp_path,
        "ringan",
        [
            ("POST", "API-29 absen masuk", 30, 0, 400.0, 500),
            ("POST", "API-36 pindai kartu", 100, 0, 50.0, 80),
            ("GET", "API-44 dashboard", 20, 0, 10.0, 15),
        ],
    )
    load = _csv(
        tmp_path,
        "beban",
        [
            ("POST", "API-29 absen masuk", 45, 0, 460.0, 700),  # +15% → lulus
            ("POST", "API-36 pindai kartu", 600, 0, 75.0, 120),  # +50% dan +25 ms → gagal
            ("GET", "API-44 dashboard", 200, 0, 25.0, 40),  # +150% tetapi hanya +15 ms → lulus
            ("GET", "API-45 peringkat", 10, 0, 30.0, 40),  # tidak ada pembanding
        ],
    )
    rows = report.compare(report.load_stats(base), report.load_stats(load))
    by_name = {r.name: r for r in rows}
    assert by_name["API-29 absen masuk"].ratio == pytest.approx(1.15)
    assert by_name["API-29 absen masuk"].ok is True
    assert by_name["API-36 pindai kartu"].ok is False
    assert by_name["API-44 dashboard"].ok is True
    assert by_name["API-45 peringkat"].ratio is None
    assert by_name["API-45 peringkat"].ok is True
    assert report.overall(rows) is False
    table = report.markdown(rows)
    assert (
        "| API-36 pindai kartu | presensi | 50 | 75 | 1,50 | 120 | 1.000 | 0,0% | **Gagal** |"
        in table
    )
    assert "| API-44 dashboard | batas | 10 | 25 | 2,50 | 40 | 2.000 | 0,0% | Lulus |" in table


def test_laporan_nf04_menilai_rasio_hanya_untuk_permintaan_presensi(tmp_path):
    """C200 SB9-NF-04: "permintaan presensi" (API-27/29/33/36) naik ≤ 20%. Permintaan lain dinilai
    terhadap batas mutlak C200 (login ≤ 2 s, lihat ≤ 2 s, unduh ≤ 4 s, pindai ≤ 1 s)."""
    base = _csv(
        tmp_path,
        "ringan",
        [
            ("POST", "API-01 login", 20, 0, 100.0, 150),
            ("GET", "API-32 daftar sesi", 5, 0, 40.0, 60),
            ("GET", "API-41 unduh rekap guru", 5, 0, 200.0, 250),
            ("POST", "API-29 absen masuk", 20, 0, 150.0, 200),
        ],
    )
    load = _csv(
        tmp_path,
        "beban",
        [
            ("POST", "API-01 login", 60, 0, 300.0, 1900),  # rasio 3, p95 < 2 s → lulus
            ("GET", "API-32 daftar sesi", 10, 0, 250.0, 2500),  # p95 > 2 s → gagal
            ("GET", "API-41 unduh rekap guru", 10, 0, 600.0, 3900),  # < 4 s → lulus
            ("POST", "API-29 absen masuk", 60, 0, 160.0, 2100),  # rasio ok, p95 > 2 s → gagal
        ],
    )
    rows = {r.name: r for r in report.compare(report.load_stats(base), report.load_stats(load))}
    assert rows["API-01 login"].presence is False
    assert rows["API-01 login"].ok is True
    assert rows["API-32 daftar sesi"].ok is False
    assert rows["API-41 unduh rekap guru"].limit_ms == 4000
    assert rows["API-41 unduh rekap guru"].ok is True
    assert rows["API-29 absen masuk"].presence is True
    assert rows["API-29 absen masuk"].limit_ms == 2000  # SB9-NF-01: ≤ 2 detik pada 95%
    assert rows["API-29 absen masuk"].ok is False


def test_laporan_gagal_bila_ada_permintaan_gagal_lebih_dari_1_persen(tmp_path):
    base = _csv(tmp_path, "ringan", [("POST", "API-29 absen masuk", 30, 0, 400.0, 500)])
    load = _csv(tmp_path, "beban", [("POST", "API-29 absen masuk", 100, 2, 400.0, 500)])
    rows = report.compare(report.load_stats(base), report.load_stats(load))
    assert rows[0].failure_pct == pytest.approx(2.0)
    assert rows[0].ok is False
