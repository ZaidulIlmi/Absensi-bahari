"""Kenaikan kelas — API-47 POST /api/admin/classes/{id}/promote (Admin TU).

Siswa terpilih dipindah ke kelas tujuan; tanpa kelas tujuan = lulus (nonaktif, tanpa kelas).
Siswa yang tidak dipilih (tinggal kelas) tetap di kelas asal.
"""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.jwt import create_access_token
from app.db.models import AuditLog, Student
from app.main import create_app
from tests.factories import make_classroom, make_student, make_user


@pytest.fixture
def client(session: Session) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    return TestClient(app)


def headers_for(conn, role: str) -> dict[str, str]:
    user_id = make_user(conn, role=role)
    return {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}


@pytest.fixture
def admin(conn) -> dict[str, str]:
    return headers_for(conn, "admin")


def url(classroom_id: int) -> str:
    return f"/api/admin/classes/{classroom_id}/promote"


def students_in(conn, classroom_id: int, n: int) -> list[int]:
    return [make_student(conn, classroom_id=classroom_id) for _ in range(n)]


@pytest.mark.parametrize("role", ["kepsek", "guru"])
def test_hanya_admin(client, conn, role):
    kelas = make_classroom(conn)
    [siswa] = students_in(conn, kelas, 1)
    body = {"target_classroom_id": None, "student_ids": [siswa]}
    assert client.post(url(kelas), headers=headers_for(conn, role), json=body).status_code == 403


def test_naik_kelas_sebagian_siswa_tinggal(client, conn, session, admin):
    asal = make_classroom(conn, name="4A", grade="4")
    tujuan = make_classroom(conn, name="5A", grade="5")
    naik1, naik2, tinggal = students_in(conn, asal, 3)
    response = client.post(
        url(asal),
        headers=admin,
        json={"target_classroom_id": tujuan, "student_ids": [naik1, naik2]},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["moved"] == 2
    assert body["graduated"] is False
    assert body["target"] == {"id": tujuan, "name": "5A"}
    assert body["remaining"] == 1
    assert "2 siswa naik ke kelas 5A" in body["message"]
    session.expire_all()
    assert session.get(Student, naik1).classroom_id == tujuan
    assert session.get(Student, naik2).classroom_id == tujuan
    assert session.get(Student, tinggal).classroom_id == asal
    log = session.scalars(select(AuditLog).where(AuditLog.action == "students_promoted")).one()
    detail = json.loads(log.detail)
    assert detail["from_classroom_id"] == asal
    assert detail["to_classroom_id"] == tujuan
    assert sorted(detail["student_ids"]) == sorted([naik1, naik2])


def test_lulus_tanpa_kelas_tujuan(client, conn, session, admin):
    asal = make_classroom(conn, name="6A", grade="6")
    siswa = students_in(conn, asal, 2)
    response = client.post(
        url(asal), headers=admin, json={"target_classroom_id": None, "student_ids": siswa}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["graduated"] is True
    assert body["target"] is None
    assert body["remaining"] == 0
    assert "2 siswa lulus" in body["message"]
    session.expire_all()
    for student_id in siswa:
        student = session.get(Student, student_id)
        assert student.is_active is False
        assert student.classroom_id is None


def test_kelas_tujuan_masih_berisi_perlu_konfirmasi(client, conn, session, admin):
    asal = make_classroom(conn, name="4B", grade="4")
    tujuan = make_classroom(conn, name="5B", grade="5")
    [siswa] = students_in(conn, asal, 1)
    students_in(conn, tujuan, 2)
    body = {"target_classroom_id": tujuan, "student_ids": [siswa]}
    response = client.post(url(asal), headers=admin, json=body)
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "target_not_empty"
    assert "5B masih berisi 2 siswa" in response.json()["detail"]["message"]
    session.expire_all()
    assert session.get(Student, siswa).classroom_id == asal

    ok = client.post(url(asal), headers=admin, json={**body, "confirm_nonempty": True})
    assert ok.status_code == 200
    assert ok.json()["moved"] == 1


@pytest.mark.parametrize(
    ("make_body", "field", "message"),
    [
        (
            lambda s, o, t: {"target_classroom_id": t, "student_ids": []},
            "student_ids",
            "Gagal: Pilih minimal satu siswa",
        ),
        (
            lambda s, o, t: {"target_classroom_id": t, "student_ids": [o]},
            "student_ids",
            "Gagal: Ada siswa yang bukan anggota aktif kelas ini",
        ),
        (
            lambda s, o, t: {"target_classroom_id": 999999, "student_ids": [s]},
            "target_classroom_id",
            "Gagal: Kelas tujuan tidak ditemukan",
        ),
        (
            lambda s, o, t: {"target_classroom_id": "asal", "student_ids": [s]},
            "target_classroom_id",
            "Gagal: Kelas tujuan harus berbeda dari kelas asal",
        ),
    ],
)
def test_isian_tidak_valid(client, conn, admin, make_body, field, message):
    asal = make_classroom(conn)
    tujuan = make_classroom(conn)
    [siswa] = students_in(conn, asal, 1)
    [orang_lain] = students_in(conn, tujuan, 1)
    body = make_body(siswa, orang_lain, tujuan)
    if body["target_classroom_id"] == "asal":
        body["target_classroom_id"] = asal
    response = client.post(url(asal), headers=admin, json=body)
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": message,
        "field": field,
    }


def test_kelas_asal_tidak_ada_404(client, admin):
    body = {"target_classroom_id": None, "student_ids": [1]}
    assert client.post(url(999999), headers=admin, json=body).status_code == 404
