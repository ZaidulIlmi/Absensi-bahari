"""F-03: API-01..03 login, profil, ganti kata sandi (SB9-F-08, SB9-C-01, C200 UC-01)."""

from __future__ import annotations

import json
import time
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import Settings
from app.core.jwt import create_access_token
from app.core.security import hash_password, verify_password
from app.db.models import AuditLog, User
from app.main import create_app
from tests.factories import insert, make_user

PASSWORD = "SandiBenar#2026"
PASSWORD_HASH = hash_password(PASSWORD)  # sekali saja: argon2 sengaja lambat

MSG_WRONG = "Gagal: Username/NBM atau kata sandi salah"
MSG_INACTIVE = "Gagal: Akun Anda tidak aktif, silakan hubungi Admin Tata Usaha"


@pytest.fixture
def client(session: Session) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    return TestClient(app)


@pytest.fixture
def client_ip_limit(session: Session) -> TestClient:
    """D-57: aplikasi dengan batas per-IP kecil, agar tes tidak perlu 100 percobaan gagal."""
    app = create_app(
        Settings(
            _env_file=None,
            login_ip_max_attempts=5,
            login_ip_lockout_minutes=5,
            jwt_secret="rahasia-uji-yang-cukup-panjang-32",
        )
    )
    app.dependency_overrides[get_db] = lambda: session
    return TestClient(app)


def add_user(conn, **overrides) -> int:
    values = {"password_hash": PASSWORD_HASH}
    values.update(overrides)
    return make_user(conn, **values)


def add_teacher(conn, nip: str, role: str = "guru", **overrides) -> int:
    user_id = add_user(conn, role=role, **overrides)
    insert(conn, "teacher_profiles", user_id=user_id, nip=nip)
    return user_id


def login(client: TestClient, username: str, password: str = PASSWORD):
    return client.post("/api/auth/login", json={"username": username, "password": password})


def audit(session: Session, action: str) -> list[AuditLog]:
    return list(session.scalars(select(AuditLog).where(AuditLog.action == action)))


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# --- API-01 login -----------------------------------------------------------------------------


def test_login_benar_dengan_username(client, conn):
    user_id = add_user(conn, username="tu.siti", full_name="Siti Aminah", role="admin")
    response = login(client, "tu.siti")
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 480 * 60
    assert body["access_token"].count(".") == 2
    assert body["user"] == {
        "id": user_id,
        "username": "tu.siti",
        "full_name": "Siti Aminah",
        "role": "admin",
        "nip": None,
        "face_enrolled": None,
        "face_enrolled_at": None,
    }


def test_login_benar_dengan_nip_guru(client, conn):
    user_id = add_teacher(conn, nip="198701012010011001", username="pak.budi")
    response = login(client, "198701012010011001")
    assert response.status_code == 200
    assert response.json()["user"]["id"] == user_id
    assert response.json()["user"]["nip"] == "198701012010011001"


def test_login_spasi_di_username_diabaikan(client, conn):
    add_user(conn, username="kepsek1", role="kepsek")
    assert login(client, "  kepsek1  ").status_code == 200


def test_login_kata_sandi_salah_401(client, conn):
    add_user(conn, username="guru.a")
    response = login(client, "guru.a", "salah-sekali")
    assert response.status_code == 401
    assert response.json()["detail"] == {"code": "invalid_credentials", "message": MSG_WRONG}


def test_login_username_tidak_ada_pesannya_sama(client):
    response = login(client, "tidak.ada")
    assert response.status_code == 401
    assert response.json()["detail"]["message"] == MSG_WRONG


def test_login_akun_nonaktif_403_hanya_jika_sandi_benar(client, conn):
    add_user(conn, username="guru.lama", is_active=0)
    response = login(client, "guru.lama")
    assert response.status_code == 403
    assert response.json()["detail"] == {"code": "account_inactive", "message": MSG_INACTIVE}
    # sandi salah: tidak membocorkan bahwa akun itu ada tapi nonaktif
    response = login(client, "guru.lama", "salah")
    assert response.status_code == 401
    assert response.json()["detail"]["message"] == MSG_WRONG


@pytest.mark.parametrize(
    "payload",
    [{}, {"username": "", "password": "x"}, {"username": "a", "password": ""}, {"username": "a"}],
)
def test_login_isian_kosong_422(client, payload):
    assert client.post("/api/auth/login", json=payload).status_code == 422


def test_login_berhasil_dan_gagal_tercatat_di_log_audit(client, session, conn):
    user_id = add_user(conn, username="guru.log")
    login(client, "guru.log")
    login(client, "guru.log", "salah-123")
    login(client, "orang.asing", "apa-saja")

    ok = audit(session, "login_success")
    assert [row.actor_user_id for row in ok] == [user_id]
    assert json.loads(ok[0].detail)["ip"] == "testclient"

    failed = audit(session, "login_failed")
    details = [json.loads(row.detail) for row in failed]
    assert [(d["username"], d["reason"]) for d in details] == [
        ("guru.log", "wrong_password"),
        ("orang.asing", "unknown_user"),
    ]
    assert failed[0].actor_user_id == user_id
    assert failed[1].actor_user_id is None
    # kata sandi yang dicoba tidak pernah disimpan
    for row in failed:
        assert "salah-123" not in row.detail and "apa-saja" not in row.detail


def test_login_dikunci_setelah_5_kali_gagal(client, session, conn):
    add_user(conn, username="guru.kunci")
    for _ in range(5):
        assert login(client, "guru.kunci", "salah").status_code == 401
    # sandi benar pun ditolak selama terkunci
    response = login(client, "guru.kunci")
    assert response.status_code == 429
    assert response.json()["detail"]["code"] == "too_many_attempts"
    assert "15 menit" in response.json()["detail"]["message"]
    assert 0 < int(response.headers["Retry-After"]) <= 15 * 60
    assert len(audit(session, "login_blocked")) == 1
    # akun lain dari perangkat yang sama tidak ikut terkunci
    add_user(conn, username="guru.lain")
    assert login(client, "guru.lain").status_code == 200


def test_login_blocked_tidak_ditulis_untuk_setiap_permintaan(client, session, conn):
    """D-57: percobaan saat terkunci hanya dicatat pada penolakan ke-1, 10, 100, ... ."""
    add_user(conn, username="guru.banjir")
    for _ in range(5):
        assert login(client, "guru.banjir", "salah").status_code == 401
    for _ in range(20):
        assert login(client, "guru.banjir", "salah").status_code == 429
    # 1 penolakan (yang ke-1) + 1 penolakan ke-10; penolakan ke-2..9 dan 11..20 tidak dicatat.
    blocked = audit(session, "login_blocked")
    assert [json.loads(row.detail)["attempts"] for row in blocked] == [1, 10]
    assert all(json.loads(row.detail)["scope"] == "account" for row in blocked)


def test_login_dibatasi_per_ip_walau_username_diganti_ganti(client_ip_limit, session, conn):
    """D-57: mengganti username tidak boleh membuat percobaan gagal tercatat tanpa batas."""
    client = client_ip_limit
    for i in range(4):
        assert login(client, f"asing.{i}", "salah").status_code == 401
    assert login(client, "asing.baru", "salah").status_code == 401
    response = login(client, "asing.lagi", "salah")
    assert response.status_code == 429
    assert response.json()["detail"]["code"] == "too_many_attempts"
    assert 0 < int(response.headers["Retry-After"]) <= 5 * 60
    blocked = audit(session, "login_blocked")
    assert [json.loads(row.detail)["scope"] for row in blocked] == ["ip"]
    # akun yang benar-benar ada pun tertahan selama kunci IP berlaku (jaringan sedang dibanjiri)
    add_user(conn, username="guru.benar")
    assert login(client, "guru.benar").status_code == 429


def test_login_berhasil_mereset_hitungan_per_ip(client_ip_limit, conn):
    """D-57: login berhasil mengosongkan kunci IP, jadi salah sandi tidak menahan sekolah."""
    client = client_ip_limit
    add_user(conn, username="guru.ip")
    for _ in range(4):
        assert login(client, "guru.ip", "salah").status_code == 401
    assert login(client, "guru.ip").status_code == 200
    for _ in range(4):
        assert login(client, "guru.ip", "salah").status_code == 401
    assert login(client, "guru.ip").status_code == 200


def test_login_berhasil_mereset_hitungan_gagal(client, conn):
    add_user(conn, username="guru.reset")
    for _ in range(4):
        login(client, "guru.reset", "salah")
    assert login(client, "guru.reset").status_code == 200
    for _ in range(4):
        assert login(client, "guru.reset", "salah").status_code == 401
    assert login(client, "guru.reset").status_code == 200


def test_login_kunci_tidak_peduli_huruf_besar_kecil(client, conn):
    add_user(conn, username="guru.besar")
    for name in ["guru.besar", "GURU.BESAR", "Guru.Besar", "guru.BESAR", "GURU.besar"]:
        login(client, name, "salah")
    assert login(client, "guru.besar").status_code == 429


def test_login_waktu_respons_maksimal_2_detik(client, conn):
    """SB9-F-08: validasi kredensial ≤ 2 detik (20 percobaan)."""
    add_user(conn, username="guru.cepat")
    durations = []
    for _ in range(20):
        start = time.perf_counter()
        assert login(client, "guru.cepat").status_code == 200
        durations.append(time.perf_counter() - start)
    assert max(durations) <= 2.0
    print(f"\nlogin: rata-rata {sum(durations) / 20:.3f} s, maks {max(durations):.3f} s")


# --- token & API-02 /me -----------------------------------------------------------------------


def test_me_tanpa_token_401(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert response.json()["detail"]["code"] == "not_authenticated"


def test_me_dengan_token_dari_login(client, conn):
    add_teacher(conn, nip="NIP-ME-1", username="guru.me", full_name="Bu Rina")
    token = login(client, "guru.me").json()["access_token"]
    response = client.get("/api/auth/me", headers=bearer(token))
    assert response.status_code == 200
    body = response.json()
    assert body["username"] == "guru.me"
    assert body["full_name"] == "Bu Rina"
    assert body["role"] == "guru"
    assert body["nip"] == "NIP-ME-1"
    # F-09: status rekam wajah guru (halaman Rekam Wajah).
    assert body["face_enrolled"] is False
    assert body["face_enrolled_at"] is None


def test_me_menampilkan_status_wajah_setelah_rekam(client, conn):
    user_id = add_teacher(conn, nip="NIP-ME-2", username="guru.wajah")
    conn.exec_driver_sql(
        "UPDATE teacher_profiles SET face_enrolled = 1, face_enrolled_at = '2026-12-10 01:00:00' "
        f"WHERE user_id = {user_id}"
    )
    token = login(client, "guru.wajah").json()["access_token"]
    body = client.get("/api/auth/me", headers=bearer(token)).json()
    assert body["face_enrolled"] is True
    assert body["face_enrolled_at"] == "2026-12-10T01:00:00Z"


def test_me_kepsek_menampilkan_nip_dan_status_wajah(client, conn):
    """F-03/F-09: Kepala Sekolah adalah akun guru — API-02 mengirim NIP dan status wajahnya."""
    user_id = add_teacher(
        conn,
        nip="NIP-KEPSEK-1",
        role="kepsek",
        username="kepsek.wajah",
        full_name="Bu Kepala Sekolah",
    )
    conn.exec_driver_sql(
        "UPDATE teacher_profiles SET face_enrolled = 1, face_enrolled_at = '2026-12-10 01:00:00' "
        f"WHERE user_id = {user_id}"
    )
    token = create_access_token(user_id=user_id, role="kepsek")
    body = client.get("/api/auth/me", headers=bearer(token)).json()
    assert body["role"] == "kepsek"
    assert body["full_name"] == "Bu Kepala Sekolah"
    assert body["nip"] == "NIP-KEPSEK-1"
    assert body["face_enrolled"] is True
    assert body["face_enrolled_at"] == "2026-12-10T01:00:00Z"


def test_login_kepsek_mengirim_profil_guru(client, conn):
    """F-03/F-09: login Kepala Sekolah membawa NIP dan status rekam wajah dari profil."""
    add_teacher(conn, nip="NIP-KEPSEK-2", role="kepsek", username="kepsek.login")
    response = login(client, "kepsek.login")
    assert response.status_code == 200
    user = response.json()["user"]
    assert user["role"] == "kepsek"
    assert user["nip"] == "NIP-KEPSEK-2"
    assert user["face_enrolled"] is False
    assert user["face_enrolled_at"] is None


def test_login_karyawan_dengan_nbm_mengirim_profil(client, conn):
    """D-58: Karyawan punya profil NBM; boleh masuk dengan NBM dan /auth/me mengirim NBM-nya."""
    user_id = add_teacher(conn, nip="1234567", role="karyawan", username="karyawan.tu")
    response = login(client, "1234567")
    assert response.status_code == 200
    user = response.json()["user"]
    assert (user["role"], user["nip"], user["face_enrolled"]) == ("karyawan", "1234567", False)
    token = create_access_token(user_id=user_id, role="karyawan")
    assert client.get("/api/auth/me", headers=bearer(token)).json()["nip"] == "1234567"


def test_token_kedaluwarsa_401(client, conn):
    user_id = add_user(conn, role="admin")
    old = datetime.now(UTC) - timedelta(hours=9)
    token = create_access_token(user_id=user_id, role="admin", now=old)
    response = client.get("/api/auth/me", headers=bearer(token))
    assert response.status_code == 401
    assert response.json()["detail"] == {
        "code": "token_expired",
        "message": "Gagal: Sesi berakhir, silakan masuk lagi",
    }


@pytest.mark.parametrize("header", ["Bearer xxx.yyy.zzz", "Basic abc", "Bearer", "token-saja"])
def test_token_rusak_401(client, header):
    response = client.get("/api/auth/me", headers={"Authorization": header})
    assert response.status_code == 401


def test_token_pengguna_yang_dinonaktifkan_langsung_ditolak(client, session, conn):
    user_id = add_user(conn, role="admin")
    token = create_access_token(user_id=user_id, role="admin")
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 200
    session.get(User, user_id).is_active = False
    session.flush()
    response = client.get("/api/auth/me", headers=bearer(token))
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "account_inactive"


def test_peran_diambil_dari_database_bukan_dari_token(client, conn):
    # token lama bertuliskan admin, padahal perannya di database guru
    user_id = add_user(conn, role="guru")
    token = create_access_token(user_id=user_id, role="admin")
    assert client.get("/api/auth/me", headers=bearer(token)).json()["role"] == "guru"


def test_token_pengguna_yang_tidak_ada_401(client):
    token = create_access_token(user_id=999_999, role="admin")
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 401


# --- API-03 ganti kata sandi ------------------------------------------------------------------


def change(client, token, current, new):
    return client.post(
        "/api/auth/change-password",
        headers=bearer(token),
        json={"current_password": current, "new_password": new},
    )


def test_ganti_kata_sandi_berhasil(client, session, conn):
    user_id = add_user(conn, username="guru.ganti")
    token = create_access_token(user_id=user_id, role="guru")
    response = change(client, token, PASSWORD, "SandiBaru-2027")
    assert response.status_code == 200
    assert response.json() == {"message": "Berhasil: Kata sandi sudah diganti"}
    stored = session.get(User, user_id).password_hash
    assert verify_password("SandiBaru-2027", stored)
    assert "SandiBaru-2027" not in stored
    assert login(client, "guru.ganti").status_code == 401
    assert login(client, "guru.ganti", "SandiBaru-2027").status_code == 200
    assert [row.actor_user_id for row in audit(session, "password_changed")] == [user_id]


def test_ganti_kata_sandi_lama_salah_400(client, session, conn):
    user_id = add_user(conn)
    token = create_access_token(user_id=user_id, role="guru")
    response = change(client, token, "bukan-ini", "SandiBaru-2027")
    assert response.status_code == 400
    assert response.json()["detail"] == {
        "code": "wrong_current_password",
        "message": "Gagal: Kata sandi lama salah",
    }
    assert len(audit(session, "password_change_failed")) == 1


@pytest.mark.parametrize(
    ("new", "message"),
    [
        ("pendek", "Gagal: Kata sandi baru minimal 8 karakter"),
        ("x" * 129, "Gagal: Kata sandi baru maksimal 128 karakter"),
        (PASSWORD, "Gagal: Kata sandi baru harus berbeda dari kata sandi lama"),
    ],
)
def test_ganti_kata_sandi_baru_tidak_memenuhi_syarat_422(client, conn, new, message):
    user_id = add_user(conn)
    token = create_access_token(user_id=user_id, role="guru")
    response = change(client, token, PASSWORD, new)
    assert response.status_code == 422
    assert response.json()["detail"] == {"code": "invalid_new_password", "message": message}


def test_ganti_kata_sandi_lama_salah_berulang_dikunci(client, conn):
    user_id = add_user(conn)
    token = create_access_token(user_id=user_id, role="guru")
    for _ in range(5):
        assert change(client, token, "salah", "SandiBaru-2027").status_code == 400
    assert change(client, token, PASSWORD, "SandiBaru-2027").status_code == 429


def test_ganti_kata_sandi_perlu_login(client):
    response = client.post(
        "/api/auth/change-password", json={"current_password": "a", "new_password": "b" * 10}
    )
    assert response.status_code == 401
