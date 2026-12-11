"""F-18 (SB9-NF-11, SB9-NF-04): data satu tahun ajaran untuk uji kinerja dan kapasitas.

    python -m perf.seed                  # hapus semua tabel, migrasi, isi data (bawaan 200 hari)
    python -m perf.seed --days 20        # data kecil (pembanding SB9-NF-11)
    python -m perf.seed --reset-today    # hapus absen/sesi HARI INI saja (sebelum uji beban ulang)

Database: `PERF_DATABASE_URL`, atau `TEST_DATABASE_URL` bila kosong. Nama database WAJIB berakhiran
`_test` atau `_perf` (semua tabelnya dihapus). Manifest akun dan kode kartu uji ditulis ke
`perf/out/manifest.json` (tidak di-commit). Semua data di sini rekaan; tidak ada data siswa asli.
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
import sys
import time
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Connection, make_url

from app.core.security import hash_password

BACKEND_DIR = Path(__file__).resolve().parents[1]
OUT_DIR = BACKEND_DIR / "perf" / "out"
PHOTOS = BACKEND_DIR.parent / "ml" / "tests" / "data"
ENROLL_PHOTO = "obama_2005.jpg"  # potret resmi domain publik (sama dengan tes F-09/F-10)

SCHOOL = {"latitude": -6.1086, "longitude": 106.8826}  # titik rekaan di Jakarta Utara
ZONE = ZoneInfo("Asia/Jakarta")
LATE_AFTER = "07:00"
CHUNK = 5_000


@dataclass(frozen=True)
class Plan:
    """Ukuran data. Bawaan: 25 kelas × 25 siswa × 200 hari + 60 guru × 200 hari = 137.000."""

    teachers: int = 60
    classes: int = 25
    students_per_class: int = 25
    days: int = 200

    @property
    def students(self) -> int:
        return self.classes * self.students_per_class

    @property
    def presence_records(self) -> int:
        """SB9-NF-11: status siswa per sesi + absen masuk guru."""
        return self.students * self.days + self.teachers * self.days


def check_target(url: str) -> str:
    """Tolak database yang bukan khusus uji: seed menghapus semua tabelnya."""
    database = make_url(url).database or ""
    if not database.endswith(("_test", "_perf")):
        raise SystemExit(
            f"Database uji beban harus berakhiran _test atau _perf, bukan '{database}'"
            " (semua tabel akan dihapus)."
        )
    return database


def school_days(today: date, count: int) -> list[date]:
    """`count` hari Senin–Jumat terakhir sebelum `today`, urut naik."""
    days: list[date] = []
    day = today - timedelta(days=1)
    while len(days) < count:
        if day.weekday() < 5:
            days.append(day)
        day -= timedelta(days=1)
    return days[::-1]


def _utc(day: date, minutes: int) -> datetime:
    """Jam sekolah (menit sejak 00.00 WIB) → datetime UTC tanpa zona (format kolom DATETIME)."""
    local = datetime(day.year, day.month, day.day, tzinfo=ZONE) + timedelta(minutes=minutes)
    return local.astimezone(UTC).replace(tzinfo=None)


def _late(minutes: int) -> bool:
    hours, mins = LATE_AFTER.split(":")
    return minutes > int(hours) * 60 + int(mins)


def _bulk(conn: Connection, sql: str, rows: list[dict]) -> None:
    for start in range(0, len(rows), CHUNK):
        conn.execute(text(sql), rows[start : start + CHUNK])


def _insert(conn: Connection, table: str, **values: object) -> int:
    columns = ", ".join(values)
    params = ", ".join(f":{k}" for k in values)
    return int(
        conn.execute(text(f"INSERT INTO {table} ({columns}) VALUES ({params})"), values).lastrowid
    )


def seed(
    conn: Connection,
    plan: Plan,
    *,
    today: date,
    face_key: bytes,
    embedding: np.ndarray,
    password: str,
) -> dict:
    """Isi database kosong (sudah dimigrasi) dengan data rekaan; kembalikan manifest uji beban."""
    import sb9_ml

    days = school_days(today, plan.days)
    password_hash = hash_password(password)  # sekali saja; semua akun uji memakai sandi yang sama
    enrolled_at = _utc(days[0], 6 * 60)

    conn.execute(
        text(
            "INSERT INTO school_settings (id, school_name, latitude, longitude,"
            " teacher_checkin_start, teacher_checkin_end, teacher_late_after, student_late_after)"
            " VALUES (1, 'SD Bahari Muhammadiyah 9 (data uji beban)', :lat, :lng,"
            " '00:00', '23:59', :late, :late)"
            " ON DUPLICATE KEY UPDATE latitude = :lat, longitude = :lng,"
            " teacher_checkin_start = '00:00', teacher_checkin_end = '23:59',"
            " teacher_late_after = :late, student_late_after = :late"
        ),
        {"lat": SCHOOL["latitude"], "lng": SCHOOL["longitude"], "late": LATE_AFTER},
    )
    admin = _insert(
        conn, "users", username="admin.beban", password_hash=password_hash,
        full_name="Admin TU Uji Beban", role="admin",
    )  # fmt: skip
    _insert(
        conn, "users", username="kepsek.beban", password_hash=password_hash,
        full_name="Kepala Sekolah Uji Beban", role="kepsek",
    )  # fmt: skip

    teachers: list[dict] = []
    for n in range(1, plan.teachers + 1):
        username = f"guru{n:03d}"
        user_id = _insert(
            conn, "users", username=username, password_hash=password_hash,
            full_name=f"Guru Uji {n:03d}", role="guru",
        )  # fmt: skip
        teacher_id = _insert(
            conn, "teacher_profiles", user_id=user_id, nip=f"19800101{n:010d}",
            face_enrolled=1, face_enrolled_at=enrolled_at,
        )  # fmt: skip
        token = sb9_ml.encrypt_embedding(
            embedding, face_key, associated_data=f"teacher:{teacher_id}".encode()
        )
        _insert(conn, "teacher_face_samples", teacher_id=teacher_id, embedding=token)
        teachers.append({"id": teacher_id, "username": username, "classroom_id": None})

    classes: list[dict] = []
    student_no = 0
    for c in range(plan.classes):
        homeroom = teachers[c % len(teachers)]
        name = f"{c // 5 + 1}{'ABCDE'[c % 5]}" if plan.classes <= 30 else f"K{c + 1:03d}"
        classroom_id = _insert(
            conn, "classrooms", name=name, grade=str(c // 5 % 6 + 1),
            homeroom_teacher_id=homeroom["id"],
        )  # fmt: skip
        if homeroom["classroom_id"] is None:
            homeroom["classroom_id"] = classroom_id
        students = []
        for _ in range(plan.students_per_class):
            student_no += 1
            token = secrets.token_urlsafe(24)
            student_id = _insert(
                conn, "students", nis=f"2026{student_no:05d}",
                full_name=f"Siswa Uji {student_no:04d}", classroom_id=classroom_id,
                qr_token=token,
            )  # fmt: skip
            students.append({"id": student_id, "token": token})
        classes.append(
            {"id": classroom_id, "name": name, "homeroom": homeroom, "students": students}
        )

    # absen masuk guru: jam datang 06.15–07.29 (sebagian terlambat), jam HP = jam server
    teacher_rows = []
    for i, day in enumerate(days):
        for t in teachers:
            minutes = 6 * 60 + 15 + (t["id"] * 7 + i * 13) % 75
            at = _utc(day, minutes)
            teacher_rows.append(
                {
                    "t": t["id"], "d": day, "at": at,
                    "s": "terlambat" if _late(minutes) else "hadir",
                    "e": f"beban-g-{t['id']}-{day.isoformat()}",
                }
            )  # fmt: skip
    _bulk(
        conn,
        "INSERT INTO teacher_attendances (teacher_id, date, check_in_at, captured_at, latitude,"
        " longitude, accuracy_m, distance_m, status, liveness_score, method, source,"
        f" client_event_id) VALUES (:t, :d, :at, :at, {SCHOOL['latitude']},"
        f" {SCHOOL['longitude']}, 12, 18, :s, 0.97, 'face', 'online', :e)",
        teacher_rows,
    )

    # sesi kelas per hari sekolah, lalu status setiap siswa
    _bulk(
        conn,
        "INSERT INTO student_sessions (classroom_id, date, status, opened_by_teacher_id,"
        " opened_at, closed_at) VALUES (:c, :d, 'closed', :t, :o, :x)",
        [
            {
                "c": k["id"], "d": day, "t": k["homeroom"]["id"],
                "o": _utc(day, 6 * 60 + 10), "x": _utc(day, 7 * 60 + 30),
            }
            for k in classes
            for day in days
        ],
    )  # fmt: skip
    session_ids = {
        (row[0], row[1]): row[2]
        for row in conn.execute(text("SELECT classroom_id, date, id FROM student_sessions"))
    }
    student_rows = []
    for i, day in enumerate(days):
        for k in classes:
            session_id = session_ids[(k["id"], day)]
            for s in k["students"]:
                roll = (s["id"] * 31 + i * 17) % 100
                if roll < 3:
                    status, method, at = "sakit", "manual", None
                elif roll < 5:
                    status, method, at = "izin", "manual", None
                elif roll < 8:
                    status, method, at = "alpa", "auto", None
                else:
                    minutes = 6 * 60 + 20 + (roll * 7) % 50
                    status = "terlambat" if _late(minutes) else "hadir"
                    method, at = "qr", _utc(day, minutes)
                student_rows.append(
                    {
                        "s": session_id, "st": s["id"], "status": status, "m": method,
                        "at": at, "by": k["homeroom"]["id"] if at else None,
                        "e": f"beban-s-{session_id}-{s['id']}",
                    }
                )  # fmt: skip
    _bulk(
        conn,
        "INSERT INTO student_attendances (session_id, student_id, status, method, scanned_at,"
        " scanned_by_teacher_id, client_event_id) VALUES (:s, :st, :status, :m, :at, :by, :e)",
        student_rows,
    )

    return {
        "password": password,
        "admin": "admin.beban",
        "kepsek": "kepsek.beban",
        "admin_user_id": admin,
        "teachers": [
            {"username": t["username"], "classroom_id": t["classroom_id"]} for t in teachers
        ],
        "classes": [
            {"id": k["id"], "name": k["name"], "qr_tokens": [s["token"] for s in k["students"]]}
            for k in classes
        ],
        "school": dict(SCHOOL),
        "today": today.isoformat(),
        "days": [days[0].isoformat(), days[-1].isoformat()],
    }


def reset_today(conn: Connection, today: date) -> dict[str, int]:
    """Hapus absen guru, nonce, dan sesi kelas HARI INI saja; data hari lain dan log audit tetap."""
    params = {"d": today}
    deleted = {
        "student_attendances": conn.execute(
            text(
                "DELETE sa FROM student_attendances sa"
                " JOIN student_sessions ss ON ss.id = sa.session_id WHERE ss.date = :d"
            ),
            params,
        ).rowcount,
        "student_sessions": conn.execute(
            text("DELETE FROM student_sessions WHERE date = :d"), params
        ).rowcount,
        "teacher_attendances": conn.execute(
            text("DELETE FROM teacher_attendances WHERE date = :d"), params
        ).rowcount,
        "teacher_nonces": conn.execute(
            text("DELETE FROM teacher_nonces WHERE date = :d"), params
        ).rowcount,
    }
    return deleted


# --- baris perintah -------------------------------------------------------------------------------


def _database_url() -> str:
    from app.core.config import Settings

    url = os.environ.get("PERF_DATABASE_URL") or Settings().test_database_url
    if not url:
        raise SystemExit("Isi PERF_DATABASE_URL atau TEST_DATABASE_URL di backend/.env")
    return url


def _rebuild(url: str) -> None:
    from alembic import command
    from alembic.config import Config

    engine = create_engine(url)
    with engine.begin() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 0"))
        for table in inspect(conn).get_table_names():
            conn.execute(text(f"DROP TABLE `{table}`"))
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 1"))
    engine.dispose()
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    command.upgrade(cfg, "head")


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--days", type=int, default=Plan.days)
    parser.add_argument("--teachers", type=int, default=Plan.teachers)
    parser.add_argument("--classes", type=int, default=Plan.classes)
    parser.add_argument("--students-per-class", type=int, default=Plan.students_per_class)
    parser.add_argument("--reset-today", action="store_true")
    parser.add_argument("--out", type=Path, default=OUT_DIR / "manifest.json")
    args = parser.parse_args(argv)

    url = _database_url()
    database = check_target(url)
    today = datetime.now(ZONE).date()
    if args.reset_today:
        engine = create_engine(url)
        with engine.begin() as conn:
            print(f"{database}: dihapus {reset_today(conn, today)}")
        return 0

    import sb9_ml

    from app.core.config import Settings

    key = Settings().face_key_bytes
    if key is None:
        raise SystemExit("FACE_EMBEDDING_KEY kosong: server tidak bisa membuka embedding guru.")
    plan = Plan(args.teachers, args.classes, args.students_per_class, args.days)
    started = time.perf_counter()
    _rebuild(url)
    embedding = sb9_ml.analyze((PHOTOS / ENROLL_PHOTO).read_bytes()).embedding
    engine = create_engine(url)
    with engine.begin() as conn:
        manifest = seed(
            conn,
            plan,
            today=today,
            face_key=key,
            embedding=embedding,
            password=secrets.token_urlsafe(12),
        )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(
        f"{database}: {plan.presence_records:,} data presensi ({plan.days} hari sekolah"
        f" {manifest['days'][0]}..{manifest['days'][1]}), {plan.teachers} guru,"
        f" {plan.students} siswa, {time.perf_counter() - started:.1f} detik. Manifest: {args.out}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
