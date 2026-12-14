"""F-06: kelola kelas — API-10..13 (SB9-F-06; C200 UC-06; C300 Tabel 3.5, 3.2 classrooms)."""

from __future__ import annotations

import json
import time

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import AuditLog, Classroom
from tests.factories import auth_headers, insert, make_session, make_student, make_user

URL = "/api/admin/classes"


@pytest.fixture
def admin(conn) -> dict[str, str]:
    return auth_headers(conn, "admin")


def teacher(conn, name: str = "Ani Lestari", *, active: bool = True, role: str = "guru") -> int:
    user_id = make_user(conn, role=role, full_name=name, is_active=int(active))
    return insert(conn, "teacher_profiles", user_id=user_id, nip=f"NIP-{user_id}")


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id))
    return [{"actor": r.actor_user_id, **json.loads(r.detail)} for r in rows]


def create(client, admin, **overrides) -> dict:
    body = {"name": "4A", "grade": "4", **overrides}
    response = client.post(URL, headers=admin, json=body)
    assert response.status_code == 201, response.text
    return response.json()


# --- hak akses ---------------------------------------------------------------------------------


@pytest.mark.parametrize(("role", "status"), [("admin", 200), ("kepsek", 200), ("guru", 403)])
def test_api10_daftar_kelas_admin_dan_kepsek(api_client, conn, role, status):
    assert api_client.get(URL, headers=auth_headers(conn, role)).status_code == status


@pytest.mark.parametrize("role", ["kepsek", "guru"])
def test_api11_13_hanya_admin(api_client, conn, role):
    headers = auth_headers(conn, role)
    class_id = insert(conn, "classrooms", name="X1", grade="1", homeroom_teacher_id=teacher(conn))
    body = {"name": "1Z", "grade": "1", "homeroom_teacher_id": teacher(conn)}
    assert api_client.post(URL, headers=headers, json=body).status_code == 403
    assert (
        api_client.patch(f"{URL}/{class_id}", headers=headers, json={"name": "Y"}).status_code
        == 403
    )
    assert api_client.delete(f"{URL}/{class_id}", headers=headers).status_code == 403


# --- API-10 daftar -----------------------------------------------------------------------------


def test_api10_isi_jumlah_siswa_aktif_dan_urutan(api_client, conn, admin):
    ani = teacher(conn, "Ani Lestari")
    budi = teacher(conn, "Budi Santoso", active=False)
    kelas_5 = insert(conn, "classrooms", name="5A", grade="5", homeroom_teacher_id=ani)
    kelas_1b = insert(conn, "classrooms", name="1B", grade="1", homeroom_teacher_id=budi)
    kelas_1a = insert(conn, "classrooms", name="1A", grade="1", homeroom_teacher_id=ani)
    make_student(conn, classroom_id=kelas_5)
    make_student(conn, classroom_id=kelas_5)
    make_student(conn, classroom_id=kelas_5, is_active=0)

    items = api_client.get(URL, headers=admin).json()["items"]
    ids = [i["id"] for i in items]
    assert ids.index(kelas_1a) < ids.index(kelas_1b) < ids.index(kelas_5)
    item = next(i for i in items if i["id"] == kelas_5)
    assert item == {
        "id": kelas_5,
        "name": "5A",
        "grade": "5",
        "homeroom_teacher": {
            "id": ani,
            "full_name": "Ani Lestari",
            "nip": item["homeroom_teacher"]["nip"],
            "is_active": True,
        },
        "active_student_count": 2,
        "student_count": 3,
        "created_at": item["created_at"],
    }
    assert item["created_at"].endswith("Z")
    assert next(i for i in items if i["id"] == kelas_1b)["homeroom_teacher"]["is_active"] is False


def test_api10_total(api_client, conn, admin):
    insert(conn, "classrooms", name="6A", grade="6", homeroom_teacher_id=teacher(conn))
    body = api_client.get(URL, headers=admin).json()
    assert body["total"] == len(body["items"]) >= 1


# --- API-11 tambah -----------------------------------------------------------------------------


def test_api11_tambah_kelas_dan_audit(api_client, conn, session, admin):
    ani = teacher(conn)
    body = create(api_client, admin, name="  4A ", grade="4", homeroom_teacher_id=ani)
    assert body["name"] == "4A"
    assert body["grade"] == "4"
    assert body["homeroom_teacher"]["id"] == ani
    assert body["active_student_count"] == 0
    assert session.get(Classroom, body["id"]) is not None
    [entry] = audits(session, "classroom_created")
    assert entry["classroom_id"] == body["id"]
    assert entry["name"] == "4A"
    assert entry["homeroom_teacher_id"] == ani
    assert entry["actor"] is not None


def test_api11_satu_guru_boleh_wali_dua_kelas(api_client, conn, admin):
    ani = teacher(conn)
    create(api_client, admin, name="2A", grade="2", homeroom_teacher_id=ani)
    create(api_client, admin, name="2B", grade="2", homeroom_teacher_id=ani)


@pytest.mark.parametrize("name", ["4A", "4a", " 4A "])
def test_api11_nama_ganda_409(api_client, conn, session, admin, name):
    ani = teacher(conn)
    create(api_client, admin, name="4A", homeroom_teacher_id=ani)
    response = api_client.post(
        URL, headers=admin, json={"name": name, "grade": "4", "homeroom_teacher_id": ani}
    )
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "duplicate",
        "message": "Gagal: Nama kelas sudah dipakai",
        "field": "name",
    }


@pytest.mark.parametrize(
    ("override", "field", "message"),
    [
        ({"name": " "}, "name", "Gagal: Kolom ini wajib diisi"),
        ({"name": "x" * 81}, "name", "Gagal: Nama kelas maksimal 80 karakter"),
        ({"grade": ""}, "grade", "Gagal: Kolom ini wajib diisi"),
        ({"grade": "7"}, "grade", "Gagal: Tingkat kelas harus 1 sampai 6"),
        ({"grade": "satu"}, "grade", "Gagal: Tingkat kelas harus 1 sampai 6"),
        ({"homeroom_teacher_id": None}, "homeroom_teacher_id", "Gagal: Kolom ini wajib diisi"),
        ({"homeroom_teacher_id": 999999}, "homeroom_teacher_id", "Gagal: Guru tidak ditemukan"),
    ],
)
def test_api11_isian_tidak_valid_422(api_client, conn, admin, override, field, message):
    body = {"name": "3A", "grade": "3", "homeroom_teacher_id": teacher(conn), **override}
    response = api_client.post(URL, headers=admin, json=body)
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": message,
        "field": field,
    }


def test_api11_wali_kelas_harus_guru_aktif(api_client, conn, admin):
    body = {"name": "3A", "grade": "3", "homeroom_teacher_id": teacher(conn, active=False)}
    response = api_client.post(URL, headers=admin, json=body)
    assert response.status_code == 422
    assert response.json()["detail"]["message"] == "Gagal: Wali kelas harus guru yang aktif"


MSG_KARYAWAN_WALI = "Gagal: Wali kelas harus guru, bukan karyawan"


def test_api11_12_karyawan_tidak_bisa_jadi_wali_kelas(api_client, conn, admin):
    """D-58: karyawan tidak memindai kartu siswa, jadi tidak bisa menjadi wali kelas."""
    karyawan = teacher(conn, "Rudi Hartono", role="karyawan")
    body = {"name": "3A", "grade": "3", "homeroom_teacher_id": karyawan}
    response = api_client.post(URL, headers=admin, json=body)
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": MSG_KARYAWAN_WALI,
        "field": "homeroom_teacher_id",
    }
    kelas = create(api_client, admin, homeroom_teacher_id=teacher(conn))
    response = api_client.patch(
        f"{URL}/{kelas['id']}", headers=admin, json={"homeroom_teacher_id": karyawan}
    )
    assert response.status_code == 422
    assert response.json()["detail"]["message"] == MSG_KARYAWAN_WALI


def test_api11_simpan_maksimal_1_detik(api_client, conn, admin):
    """SB9-F-06: simpan data kelas ≤ 1 detik per entri."""
    ani = teacher(conn)
    durations = []
    for i in range(6):
        start = time.perf_counter()
        create(api_client, admin, name=f"{i + 1}C", grade=str(i + 1), homeroom_teacher_id=ani)
        durations.append(time.perf_counter() - start)
    assert max(durations) <= 1.0


# --- API-12 ubah -------------------------------------------------------------------------------


def test_api12_ganti_nama_tingkat_wali_tercatat(api_client, conn, session, admin):
    ani, budi = teacher(conn, "Ani"), teacher(conn, "Budi")
    kelas = create(api_client, admin, name="4A", grade="4", homeroom_teacher_id=ani)
    response = api_client.patch(
        f"{URL}/{kelas['id']}",
        headers=admin,
        json={"name": "5A", "grade": "5", "homeroom_teacher_id": budi},
    )
    assert response.status_code == 200
    assert response.json()["homeroom_teacher"]["full_name"] == "Budi"
    [entry] = audits(session, "classroom_updated")
    assert entry["changes"] == {
        "name": ["4A", "5A"],
        "grade": ["4", "5"],
        "homeroom_teacher_id": [ani, budi],
    }


def test_api12_ganti_wali_membuat_guru_lama_bisa_dihapus(api_client, conn, admin):
    """Alur F-05 + F-06: guru yang bukan lagi wali kelas boleh dihapus bila belum punya riwayat."""
    ani, budi = teacher(conn, "Ani"), teacher(conn, "Budi")
    kelas = create(api_client, admin, homeroom_teacher_id=ani)
    assert api_client.delete(f"/api/admin/teachers/{ani}", headers=admin).status_code == 409
    api_client.patch(f"{URL}/{kelas['id']}", headers=admin, json={"homeroom_teacher_id": budi})
    assert api_client.delete(f"/api/admin/teachers/{ani}", headers=admin).status_code == 200


def test_api12_tanpa_perubahan_tidak_dicatat(api_client, conn, session, admin):
    kelas = create(api_client, admin, homeroom_teacher_id=teacher(conn))
    response = api_client.patch(f"{URL}/{kelas['id']}", headers=admin, json={"name": "4A"})
    assert response.status_code == 200
    assert audits(session, "classroom_updated") == []


def test_api12_nama_ganda_409_dan_nama_sendiri_boleh(api_client, conn, admin):
    ani = teacher(conn)
    create(api_client, admin, name="4A", homeroom_teacher_id=ani)
    other = create(api_client, admin, name="4B", homeroom_teacher_id=ani)
    dup = api_client.patch(f"{URL}/{other['id']}", headers=admin, json={"name": "4a"})
    assert dup.status_code == 409
    assert dup.json()["detail"]["field"] == "name"
    same = api_client.patch(f"{URL}/{other['id']}", headers=admin, json={"name": "4B"})
    assert same.status_code == 200


def test_api12_wali_nonaktif_ditolak(api_client, conn, admin):
    kelas = create(api_client, admin, homeroom_teacher_id=teacher(conn))
    response = api_client.patch(
        f"{URL}/{kelas['id']}",
        headers=admin,
        json={"homeroom_teacher_id": teacher(conn, active=False)},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == "homeroom_teacher_id"


def test_api12_kelas_tidak_ada_404(api_client, admin):
    response = api_client.patch(f"{URL}/999999", headers=admin, json={"name": "X"})
    assert response.status_code == 404
    assert response.json()["detail"] == {
        "code": "classroom_not_found",
        "message": "Gagal: Data kelas tidak ditemukan",
    }


# --- API-13 hapus ------------------------------------------------------------------------------


def test_api13_hapus_kelas_kosong(api_client, conn, session, admin):
    kelas = create(api_client, admin, homeroom_teacher_id=teacher(conn))
    response = api_client.delete(f"{URL}/{kelas['id']}", headers=admin)
    assert response.status_code == 200
    assert response.json() == {"message": "Berhasil: Kelas 4A dihapus"}
    assert session.get(Classroom, kelas["id"]) is None
    [entry] = audits(session, "classroom_deleted")
    assert entry["name"] == "4A"


def test_api13_masih_ada_siswa_ditolak_termasuk_nonaktif(api_client, conn, admin):
    kelas = create(api_client, admin, homeroom_teacher_id=teacher(conn))
    make_student(conn, classroom_id=kelas["id"])
    make_student(conn, classroom_id=kelas["id"], is_active=0)
    response = api_client.delete(f"{URL}/{kelas['id']}", headers=admin)
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "classroom_has_students",
        "message": "Gagal: Kelas 4A masih punya 2 siswa. Pindahkan atau hapus siswanya dulu",
    }


def test_api13_punya_riwayat_sesi_ditolak(api_client, conn, admin):
    kelas = create(api_client, admin, homeroom_teacher_id=teacher(conn))
    make_session(conn, classroom_id=kelas["id"])
    response = api_client.delete(f"{URL}/{kelas['id']}", headers=admin)
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "classroom_has_history",
        "message": "Gagal: Kelas 4A sudah punya riwayat sesi absensi, tidak bisa dihapus",
    }


def test_api13_kelas_tidak_ada_404(api_client, admin):
    response = api_client.delete(f"{URL}/999999", headers=admin)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "classroom_not_found"
