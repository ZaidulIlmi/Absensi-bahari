"""F-05: kelola guru — API-04..07 (SB9-F-06, SB9-F-09; C200 UC-06, UC-07; C300 Tabel 3.5)."""

from __future__ import annotations

import json
import time
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.jwt import create_access_token
from app.core.security import verify_password
from app.db.models import AuditLog, TeacherProfile, User
from app.main import create_app
from tests.factories import insert, make_classroom, make_session, make_teacher, make_user

URL = "/api/admin/teachers"
MSG_USERNAME_FMT = (
    "Gagal: Username hanya boleh huruf, angka, titik, garis bawah, atau tanda minus (3–80 karakter)"
)
MSG_NIP_FMT = "Gagal: NBM hanya boleh angka, huruf, titik, atau tanda minus (maks. 40 karakter)"
MSG_USERNAME_IS_NIP = "Gagal: Username sudah dipakai sebagai NBM akun lain"
MSG_NIP_IS_USERNAME = "Gagal: NBM sudah dipakai sebagai username akun lain"
MSG_HOMEROOM = (
    "Gagal: Guru masih menjadi wali kelas 5B. Ganti wali kelas dulu, atau nonaktifkan guru"
)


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


def new_teacher(**overrides) -> dict:
    body = {
        "full_name": "Budi Santoso, S.Pd.",
        "nip": "198701012010011001",
        "username": "pak.budi",
        "password": "SandiAwal-2026",
    }
    body.update(overrides)
    return body


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id))
    return [{"actor": r.actor_user_id, **json.loads(r.detail)} for r in rows]


def teacher_with_user(conn, **user) -> tuple[int, int]:
    user_id = make_user(conn, role="guru", **user)
    teacher_id = insert(conn, "teacher_profiles", user_id=user_id, nip=f"NIP-{user_id}")
    return teacher_id, user_id


# --- hak akses ---------------------------------------------------------------------------------


@pytest.mark.parametrize(("role", "status"), [("admin", 200), ("kepsek", 200), ("guru", 403)])
def test_api04_daftar_guru_admin_dan_kepsek(client, conn, role, status):
    assert client.get(URL, headers=headers_for(conn, role)).status_code == status


@pytest.mark.parametrize("role", ["kepsek", "guru"])
def test_api05_07_hanya_admin(client, conn, role):
    headers = headers_for(conn, role)
    teacher_id = make_teacher(conn)
    assert client.post(URL, headers=headers, json=new_teacher()).status_code == 403
    assert (
        client.patch(f"{URL}/{teacher_id}", headers=headers, json={"full_name": "X"}).status_code
        == 403
    )
    assert client.delete(f"{URL}/{teacher_id}", headers=headers).status_code == 403


# --- API-04 daftar ------------------------------------------------------------------------------


def test_api04_isi_dan_urutan_nama(client, conn, admin):
    zaki, _ = teacher_with_user(conn, full_name="Zaki Guru", username="zaki")
    ani, ani_user = teacher_with_user(conn, full_name="Ani Guru", username="ani")
    make_classroom(conn, name="4A", homeroom_teacher_id=ani)
    make_user(conn, role="kepsek", full_name="Aaa Kepsek")  # bukan guru: tidak ikut

    items = client.get(URL, headers=admin).json()["items"]
    names = [i["full_name"] for i in items]
    assert names.index("Ani Guru") < names.index("Zaki Guru")
    assert "Aaa Kepsek" not in names
    ani_item = next(i for i in items if i["id"] == ani)
    assert ani_item == {
        "id": ani,
        "user_id": ani_user,
        "username": "ani",
        "full_name": "Ani Guru",
        "role": "guru",
        "nip": f"NIP-{ani_user}",
        "is_active": True,
        "face_enrolled": False,
        "face_enrolled_at": None,
        "homeroom_classes": [{"id": ani_item["homeroom_classes"][0]["id"], "name": "4A"}],
        "created_at": ani_item["created_at"],
    }
    assert ani_item["created_at"].endswith("Z")
    assert next(i for i in items if i["id"] == zaki)["homeroom_classes"] == []


def test_api04_cari_nama_username_nip(client, conn, admin):
    target, user_id = teacher_with_user(conn, full_name="Siti Cari", username="bu.siti.cari")
    teacher_with_user(conn, full_name="Orang Lain", username="lain")

    def ids(q: str) -> list[int]:
        return [i["id"] for i in client.get(URL, headers=admin, params={"q": q}).json()["items"]]

    assert ids("siti cari") == [target]
    assert ids("bu.siti") == [target]
    assert ids(f"NIP-{user_id}") == [target]


def test_api04_filter_status_aktif(client, conn, admin):
    active, _ = teacher_with_user(conn, username="aktif.1")
    inactive, _ = teacher_with_user(conn, username="nonaktif.1", is_active=0)

    def ids(flag: str) -> list[int]:
        reply = client.get(URL, headers=admin, params={"is_active": flag})
        return [i["id"] for i in reply.json()["items"]]

    on, off = ids("true"), ids("false")
    assert active in on and inactive not in on
    assert inactive in off and active not in off


# --- API-05 tambah -----------------------------------------------------------------------------


def test_api05_tambah_guru_berhasil(client, session, admin):
    response = client.post(URL, headers=admin, json=new_teacher(username="  pak.budi  "))
    assert response.status_code == 201
    body = response.json()
    assert body["username"] == "pak.budi"
    assert body["nip"] == "198701012010011001"
    assert body["full_name"] == "Budi Santoso, S.Pd."
    assert body["is_active"] is True
    assert body["face_enrolled"] is False
    profile = session.get(TeacherProfile, body["id"])
    user = session.get(User, profile.user_id)
    assert user.role == "guru"
    assert verify_password("SandiAwal-2026", user.password_hash)
    assert "SandiAwal-2026" not in user.password_hash


def test_api05_guru_baru_bisa_login_dengan_nip(client, admin):
    client.post(URL, headers=admin, json=new_teacher())
    response = client.post(
        "/api/auth/login", json={"username": "198701012010011001", "password": "SandiAwal-2026"}
    )
    assert response.status_code == 200
    assert response.json()["user"]["role"] == "guru"


def test_api05_tercatat_di_log_audit_tanpa_kata_sandi(client, session, admin):
    body = client.post(URL, headers=admin, json=new_teacher()).json()
    [entry] = audits(session, "teacher_created")
    assert entry["teacher_id"] == body["id"]
    assert entry["username"] == "pak.budi"
    assert entry["nip"] == "198701012010011001"
    assert entry["actor"] is not None
    raw = session.scalar(select(AuditLog.detail).where(AuditLog.action == "teacher_created"))
    assert "SandiAwal-2026" not in raw and "password" not in raw


@pytest.mark.parametrize(
    ("first", "second", "field", "message"),
    [
        ({}, {"nip": "999"}, "username", "Gagal: Username sudah dipakai"),
        ({}, {"username": "PAK.BUDI", "nip": "999"}, "username", "Gagal: Username sudah dipakai"),
        ({}, {"username": "lain"}, "nip", "Gagal: NBM sudah terdaftar"),
        # login memakai "username atau NIP": keduanya tidak boleh tertukar (D-30)
        ({}, {"username": "198701012010011001", "nip": "999"}, "username", MSG_USERNAME_IS_NIP),
        ({}, {"username": "lain", "nip": "pak.budi"}, "nip", MSG_NIP_IS_USERNAME),
    ],
)
def test_api05_duplikat_ditolak_409(client, session, admin, first, second, field, message):
    assert client.post(URL, headers=admin, json=new_teacher(**first)).status_code == 201
    response = client.post(URL, headers=admin, json=new_teacher(**second))
    assert response.status_code == 409
    assert response.json()["detail"] == {"code": "duplicate", "message": message, "field": field}
    assert session.scalar(select(func.count()).select_from(TeacherProfile)) == 1


def test_api05_username_admin_yang_ada_juga_ditolak(client, conn, admin):
    make_user(conn, role="admin", username="tu.utama")
    response = client.post(URL, headers=admin, json=new_teacher(username="tu.utama"))
    assert response.status_code == 409
    assert response.json()["detail"]["field"] == "username"


@pytest.mark.parametrize(
    ("override", "field", "message"),
    [
        ({"full_name": "   "}, "full_name", "Gagal: Kolom ini wajib diisi"),
        ({"nip": ""}, "nip", "Gagal: Kolom ini wajib diisi"),
        ({"username": ""}, "username", "Gagal: Kolom ini wajib diisi"),
        ({"password": ""}, "password", "Gagal: Kolom ini wajib diisi"),
        ({"username": "pak budi"}, "username", MSG_USERNAME_FMT),
        ({"username": "ab"}, "username", MSG_USERNAME_FMT),
        ({"nip": "1987 0101"}, "nip", MSG_NIP_FMT),
        ({"nip": "1" * 41}, "nip", MSG_NIP_FMT),
        ({"full_name": "x" * 121}, "full_name", "Gagal: Nama maksimal 120 karakter"),
        ({"password": "pendek"}, "password", "Gagal: Kata sandi minimal 8 karakter"),
        ({"password": "x" * 129}, "password", "Gagal: Kata sandi maksimal 128 karakter"),
    ],
)
def test_api05_format_tidak_valid_422(client, admin, override, field, message):
    response = client.post(URL, headers=admin, json=new_teacher(**override))
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": message,
        "field": field,
    }


def test_api05_kolom_hilang_422(client, admin):
    body = new_teacher()
    del body["nip"]
    assert client.post(URL, headers=admin, json=body).status_code == 422


def test_api05_simpan_maksimal_1_detik(client, admin):
    """SB9-F-06: simpan data ≤ 1 detik per entri (10 guru)."""
    durations = []
    for i in range(10):
        start = time.perf_counter()
        response = client.post(
            URL, headers=admin, json=new_teacher(username=f"guru.{i}", nip=f"N{i}")
        )
        durations.append(time.perf_counter() - start)
        assert response.status_code == 201
    assert max(durations) <= 1.0
    print(f"\nsimpan guru: rata-rata {sum(durations) / 10:.3f} s, maks {max(durations):.3f} s")


# --- API-06 ubah -------------------------------------------------------------------------------


def created(client, admin, **overrides) -> dict:
    response = client.post(URL, headers=admin, json=new_teacher(**overrides))
    assert response.status_code == 201
    return response.json()


def test_api06_ubah_nama_dan_nip_tercatat(client, session, admin):
    teacher = created(client, admin)
    response = client.patch(
        f"{URL}/{teacher['id']}", headers=admin, json={"full_name": "Budi S.", "nip": "NIP-BARU"}
    )
    assert response.status_code == 200
    assert response.json()["full_name"] == "Budi S."
    assert response.json()["nip"] == "NIP-BARU"
    [entry] = audits(session, "teacher_updated")
    assert entry["teacher_id"] == teacher["id"]
    assert entry["changes"] == {
        "full_name": ["Budi Santoso, S.Pd.", "Budi S."],
        "nip": ["198701012010011001", "NIP-BARU"],
    }


def test_api06_tanpa_perubahan_tidak_dicatat(client, session, admin):
    teacher = created(client, admin)
    response = client.patch(
        f"{URL}/{teacher['id']}", headers=admin, json={"full_name": teacher["full_name"]}
    )
    assert response.status_code == 200
    assert audits(session, "teacher_updated") == []


def test_api06_nonaktifkan_guru_tidak_bisa_login(client, admin):
    teacher = created(client, admin)
    token = client.post(
        "/api/auth/login", json={"username": "pak.budi", "password": "SandiAwal-2026"}
    ).json()["access_token"]
    response = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"is_active": False})
    assert response.json()["is_active"] is False
    login = client.post(
        "/api/auth/login", json={"username": "pak.budi", "password": "SandiAwal-2026"}
    )
    assert login.status_code == 403
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 401


def test_api06_atur_ulang_kata_sandi(client, session, admin):
    teacher = created(client, admin)
    response = client.patch(
        f"{URL}/{teacher['id']}", headers=admin, json={"password": "SandiBaru-2027"}
    )
    assert response.status_code == 200
    ok = client.post("/api/auth/login", json={"username": "pak.budi", "password": "SandiBaru-2027"})
    assert ok.status_code == 200
    [entry] = audits(session, "teacher_updated")
    assert entry["changes"] == {"password": "diatur ulang"}
    raw = session.scalar(select(AuditLog.detail).where(AuditLog.action == "teacher_updated"))
    assert "SandiBaru-2027" not in raw


def test_api06_nip_duplikat_409(client, admin):
    created(client, admin)
    other = created(client, admin, username="bu.ani", nip="222")
    response = client.patch(
        f"{URL}/{other['id']}", headers=admin, json={"nip": "198701012010011001"}
    )
    assert response.status_code == 409
    assert response.json()["detail"]["field"] == "nip"


def test_api06_nip_sendiri_boleh_disimpan_ulang(client, admin):
    teacher = created(client, admin)
    response = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"nip": teacher["nip"]})
    assert response.status_code == 200


def test_api06_username_tidak_bisa_diubah(client, admin):
    teacher = created(client, admin)
    response = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"username": "baru"})
    assert response.status_code == 422


def test_api06_format_tidak_valid(client, admin):
    teacher = created(client, admin)
    response = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"full_name": ""})
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == "full_name"


def test_api06_guru_tidak_ada_404(client, admin):
    response = client.patch(f"{URL}/999999", headers=admin, json={"full_name": "X"})
    assert response.status_code == 404
    assert response.json()["detail"] == {
        "code": "teacher_not_found",
        "message": "Gagal: Data guru tidak ditemukan",
    }


# --- API-07 hapus ------------------------------------------------------------------------------


def test_api07_hapus_guru_yang_belum_dipakai(client, session, admin):
    teacher = created(client, admin)
    response = client.delete(f"{URL}/{teacher['id']}", headers=admin)
    assert response.status_code == 200
    assert response.json() == {"message": "Berhasil: Data guru dihapus"}
    assert session.get(TeacherProfile, teacher["id"]) is None
    assert session.get(User, teacher["user_id"]) is None
    [entry] = audits(session, "teacher_deleted")
    assert entry["username"] == "pak.budi" and entry["nip"] == "198701012010011001"


def test_api07_sampel_wajah_ikut_terhapus(client, conn, session, admin):
    teacher = created(client, admin)
    insert(conn, "teacher_face_samples", teacher_id=teacher["id"], embedding="terenkripsi")
    assert client.delete(f"{URL}/{teacher['id']}", headers=admin).status_code == 200


def test_api07_wali_kelas_ditolak(client, conn, admin):
    teacher = created(client, admin)
    make_classroom(conn, name="5B", homeroom_teacher_id=teacher["id"])
    response = client.delete(f"{URL}/{teacher['id']}", headers=admin)
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "teacher_is_homeroom",
        "message": MSG_HOMEROOM,
    }


def test_api07_punya_riwayat_absen_ditolak(client, conn, admin):
    teacher = created(client, admin)
    insert(
        conn,
        "teacher_attendances",
        teacher_id=teacher["id"],
        date=date(2026, 12, 1),
        check_in_at=datetime(2026, 12, 1, 0, 0),
        status="hadir",
        method="face",
        source="online",
        client_event_id=f"evt-{teacher['id']}",
    )
    response = client.delete(f"{URL}/{teacher['id']}", headers=admin)
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "teacher_has_history"


def test_api07_pernah_membuka_sesi_ditolak(client, conn, admin):
    teacher = created(client, admin)
    make_session(conn, opened_by_teacher_id=teacher["id"])
    assert client.delete(f"{URL}/{teacher['id']}", headers=admin).json()["detail"]["code"] == (
        "teacher_has_history"
    )


def test_api07_akun_pernah_dipakai_login_ditolak(client, admin):
    teacher = created(client, admin)
    client.post("/api/auth/login", json={"username": "pak.budi", "password": "SandiAwal-2026"})
    response = client.delete(f"{URL}/{teacher['id']}", headers=admin)
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "teacher_has_history",
        "message": "Gagal: Guru sudah punya riwayat di sistem. Nonaktifkan guru, jangan dihapus",
    }


def test_api07_guru_tidak_ada_404(client, admin):
    response = client.delete(f"{URL}/999999", headers=admin)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "teacher_not_found"


def test_api05_tabrakan_bersamaan_tetap_409(client, admin, monkeypatch):
    """Dua permintaan bersamaan bisa lolos cek awal; constraint unik database tetap menjawab 409."""
    from app.api import teachers

    created(client, admin)
    monkeypatch.setattr(teachers, "_check_username_free", lambda db, username: None)
    response = client.post(URL, headers=admin, json=new_teacher(nip="lain-nip"))
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "duplicate",
        "message": "Gagal: NBM/Username sudah terdaftar atau format data tidak valid",
    }
    assert client.get(URL, headers=admin).json()["total"] == 1


# --- peran Kepala Sekolah (akun dibuat Admin TU, bisa absen masuk seperti guru) -----------------


def test_api05_tambah_kepala_sekolah(client, session, admin):
    body = created(client, admin, role="kepsek")
    assert body["role"] == "kepsek"
    user = session.get(User, session.get(TeacherProfile, body["id"]).user_id)
    assert user.role == "kepsek"
    login = client.post(
        "/api/auth/login", json={"username": "pak.budi", "password": "SandiAwal-2026"}
    )
    assert login.json()["user"]["role"] == "kepsek"
    [entry] = audits(session, "teacher_created")
    assert entry["role"] == "kepsek"


def test_api05_peran_bawaan_guru_dan_peran_lain_ditolak(client, admin):
    assert created(client, admin)["role"] == "guru"
    response = client.post(
        URL, headers=admin, json=new_teacher(nip="NIP-X", username="admin.baru", role="admin")
    )
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": "Gagal: Peran harus Guru, Kepala Sekolah, atau Karyawan",
        "field": "role",
    }


def test_api04_daftar_menampilkan_peran(client, admin):
    created(client, admin, role="kepsek")
    [item] = client.get(URL, headers=admin).json()["items"]
    assert item["role"] == "kepsek"


def test_api06_ubah_peran_tercatat(client, session, admin):
    teacher = created(client, admin)
    response = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"role": "kepsek"})
    assert response.status_code == 200
    assert response.json()["role"] == "kepsek"
    [entry] = audits(session, "teacher_updated")
    assert entry["changes"] == {"role": ["guru", "kepsek"]}
    bad = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"role": "admin"})
    assert bad.status_code == 422


def test_kepala_sekolah_bisa_absen_dan_rekam_wajah_tapi_tidak_pindai(client, admin):
    created(client, admin, role="kepsek")
    token = client.post(
        "/api/auth/login", json={"username": "pak.budi", "password": "SandiAwal-2026"}
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    # Hak akses lolos (bukan 403); isi jawaban sendiri diuji di tes absen guru.
    for method, path in (
        ("GET", "/api/teacher/me"),
        ("GET", "/api/teacher/attendance/today"),
        ("GET", "/api/teacher/attendance/history"),
        ("GET", "/api/teacher/offline-pack"),
        ("DELETE", "/api/teacher/face"),
    ):
        assert client.request(method, path, headers=headers).status_code != 403, path
    assert client.get("/api/teacher/classes", headers=headers).status_code == 403


def test_kepala_sekolah_tanpa_profil_mendapat_pesan_jelas(client, conn):
    response = client.get("/api/teacher/me", headers=headers_for(conn, "kepsek"))
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "teacher_profile_not_found"


# --- peran Karyawan (D-58: absen masuk seperti guru, tanpa pindai kartu siswa) -------------------


def test_api05_tambah_karyawan_dan_masuk_dengan_nbm(client, session, admin):
    body = created(client, admin, role="karyawan", nip="NBM-1234567")
    assert body["role"] == "karyawan"
    user = session.get(User, session.get(TeacherProfile, body["id"]).user_id)
    assert user.role == "karyawan"
    login = client.post(
        "/api/auth/login", json={"username": "NBM-1234567", "password": "SandiAwal-2026"}
    )
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "karyawan"
    assert login.json()["user"]["nip"] == "NBM-1234567"
    [entry] = audits(session, "teacher_created")
    assert entry["role"] == "karyawan"


def test_karyawan_bisa_absen_dan_rekam_wajah_tapi_tidak_pindai_atau_laporan(client, admin):
    created(client, admin, role="karyawan")
    token = client.post(
        "/api/auth/login", json={"username": "pak.budi", "password": "SandiAwal-2026"}
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    # Hak akses lolos (bukan 403); isi jawaban sendiri diuji di tes absen guru.
    for method, path in (
        ("GET", "/api/teacher/me"),
        ("GET", "/api/teacher/attendance/today"),
        ("GET", "/api/teacher/attendance/history"),
        ("GET", "/api/teacher/offline-pack"),
        ("DELETE", "/api/teacher/face"),
    ):
        assert client.request(method, path, headers=headers).status_code != 403, path
    for method, path in (
        ("GET", "/api/teacher/classes"),
        ("GET", "/api/student-sessions"),
        ("POST", "/api/student-sessions/open"),
        ("GET", "/api/reports/classes"),
        ("GET", "/api/reports/students"),
        ("GET", "/api/admin/teachers"),
    ):
        assert client.request(method, path, headers=headers).status_code == 403, path


def test_api06_guru_wali_kelas_tidak_bisa_diubah_jadi_karyawan(client, conn, session, admin):
    teacher = created(client, admin)
    insert(conn, "classrooms", name="5B", grade="5", homeroom_teacher_id=teacher["id"])
    response = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"role": "karyawan"})
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "teacher_is_homeroom",
        "message": "Gagal: Karyawan tidak bisa menjadi wali kelas. Ganti wali kelas 5B dulu",
    }
    assert session.get(User, session.get(TeacherProfile, teacher["id"]).user_id).role == "guru"


def test_api06_guru_bukan_wali_bisa_diubah_jadi_karyawan(client, session, admin):
    teacher = created(client, admin)
    response = client.patch(f"{URL}/{teacher['id']}", headers=admin, json={"role": "karyawan"})
    assert response.status_code == 200
    assert response.json()["role"] == "karyawan"
    [entry] = audits(session, "teacher_updated")
    assert entry["changes"] == {"role": ["guru", "karyawan"]}
