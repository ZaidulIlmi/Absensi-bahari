"""Pembuat data uji dengan SQL langsung, agar tes skema tidak bergantung pada kode aplikasi."""

from __future__ import annotations

from datetime import date, datetime
from itertools import count

from sqlalchemy import text
from sqlalchemy.engine import Connection

_seq = count(1)


def insert(conn: Connection, table: str, **values) -> int:
    columns = ", ".join(f"`{k}`" for k in values)
    params = ", ".join(f":{k}" for k in values)
    result = conn.execute(text(f"INSERT INTO `{table}` ({columns}) VALUES ({params})"), values)
    return int(result.lastrowid)


def make_user(conn: Connection, **overrides) -> int:
    n = next(_seq)
    values = {
        "username": f"user{n}",
        "password_hash": "x",
        "full_name": f"Pengguna {n}",
        "role": "guru",
    }
    values.update(overrides)
    return insert(conn, "users", **values)


def make_teacher(conn: Connection, **overrides) -> int:
    n = next(_seq)
    values = {"user_id": make_user(conn), "nip": f"NIP{n:06d}"}
    values.update(overrides)
    return insert(conn, "teacher_profiles", **values)


def make_classroom(conn: Connection, **overrides) -> int:
    n = next(_seq)
    values = {"name": f"Kelas {n}", "grade": "1", "homeroom_teacher_id": make_teacher(conn)}
    values.update(overrides)
    return insert(conn, "classrooms", **values)


def make_student(conn: Connection, **overrides) -> int:
    n = next(_seq)
    values = {
        "nis": f"NIS{n:06d}",
        "full_name": f"Siswa {n}",
        "classroom_id": make_classroom(conn),
        "qr_token": f"qr-{n}",
    }
    values.update(overrides)
    return insert(conn, "students", **values)


def make_session(conn: Connection, **overrides) -> int:
    values = {
        "classroom_id": make_classroom(conn),
        "date": date(2026, 10, 12),
        "status": "open",
        "opened_by_teacher_id": make_teacher(conn),
        "opened_at": datetime(2026, 10, 12, 0, 0),
    }
    values.update(overrides)
    return insert(conn, "student_sessions", **values)


def next_id() -> int:
    return next(_seq)


def auth_headers(conn: Connection, role: str) -> dict[str, str]:
    """Header Bearer untuk pengguna baru dengan peran `role`."""
    from app.core.jwt import create_access_token

    user_id = make_user(conn, role=role)
    return {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}
