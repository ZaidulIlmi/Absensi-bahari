"""F-04: log audit (SB9-NF-07). Pencatat, tidak bisa diubah/dihapus lewat aplikasi, API-22."""

from __future__ import annotations

import json
from datetime import datetime

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.api import API_ROUTERS
from app.api.deps import get_db
from app.core.jwt import create_access_token
from app.core.security import hash_password
from app.db.models import AuditLog
from app.main import create_app
from app.services.audit import (
    ACTION_LABELS,
    AuditLogImmutableError,
    record_audit,
)
from tests.factories import insert, make_user

PASSWORD = "SandiBenar#2026"
PASSWORD_HASH = hash_password(PASSWORD)
URL = "/api/admin/audit-logs"


@pytest.fixture
def client(session: Session) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    return TestClient(app)


def token_for(conn, role: str, **overrides) -> str:
    user_id = make_user(conn, role=role, **overrides)
    return create_access_token(user_id=user_id, role=role)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def add_log(conn, action: str, created_at: datetime, actor_user_id=None, detail=None) -> int:
    return insert(
        conn,
        "audit_logs",
        action=action,
        actor_user_id=actor_user_id,
        detail=None if detail is None else json.dumps(detail),
        created_at=created_at,
    )


@pytest.fixture
def admin_headers(conn) -> dict[str, str]:
    return bearer(token_for(conn, "admin", username="tu.audit", full_name="Admin Audit"))


# --- pencatat -----------------------------------------------------------------------------------


def test_record_audit_menyimpan_detail_json(session, conn):
    user_id = make_user(conn)
    row = record_audit(session, "login_success", actor_user_id=user_id, detail={"ip": "10.0.0.1"})
    session.flush()
    stored = session.get(AuditLog, row.id)
    assert stored.actor_user_id == user_id
    assert json.loads(stored.detail) == {"ip": "10.0.0.1"}
    assert stored.created_at is not None


def test_record_audit_menolak_aksi_yang_belum_didaftarkan(session):
    with pytest.raises(ValueError, match="belum terdaftar"):
        record_audit(session, "aksi_baru_tanpa_label", actor_user_id=None, detail={})


def test_semua_aksi_punya_label_bahasa_indonesia():
    for action in [
        "login_success",
        "login_failed",
        "login_blocked",
        "password_changed",
        "password_change_failed",
        "seed_settings_created",
        "seed_admin_created",
    ]:
        assert ACTION_LABELS[action]
    assert all(label[0].isupper() for label in ACTION_LABELS.values())


# --- tidak bisa diubah / dihapus (SB9-NF-07: immutable) ----------------------------------------


def _one_log(session) -> AuditLog:
    row = record_audit(session, "login_success", actor_user_id=None, detail={"ip": "1.1.1.1"})
    session.flush()
    return row


def test_log_tidak_bisa_diubah_lewat_orm(session):
    row = _one_log(session)
    row.action = "login_failed"
    with pytest.raises(AuditLogImmutableError):
        session.flush()
    session.rollback()


def test_log_tidak_bisa_dihapus_lewat_orm(session):
    row = _one_log(session)
    session.delete(row)
    with pytest.raises(AuditLogImmutableError):
        session.flush()
    session.rollback()


def test_log_tidak_bisa_diubah_massal(session):
    _one_log(session)
    with pytest.raises(AuditLogImmutableError):
        session.execute(update(AuditLog).values(action="x"))


def test_log_tidak_bisa_dihapus_massal(session):
    _one_log(session)
    with pytest.raises(AuditLogImmutableError):
        session.execute(delete(AuditLog))


def test_modul_audit_tidak_punya_fungsi_ubah_atau_hapus():
    import app.services.audit as audit

    names = [n.lower() for n in dir(audit)]
    assert not [n for n in names if n.startswith(("update", "delete", "remove", "edit", "purge"))]


def test_tidak_ada_endpoint_ubah_atau_hapus_log():
    routes = [r for router in API_ROUTERS for r in router.routes if isinstance(r, APIRoute)]
    audit_routes = [r for r in routes if "audit" in r.path]
    assert audit_routes, "API-22 belum ada"
    for route in audit_routes:
        assert route.methods == {"GET"}, f"{route.path} {route.methods}"


def test_metode_selain_get_ke_api22_ditolak(client, admin_headers):
    for method in ["POST", "PUT", "PATCH", "DELETE"]:
        response = client.request(method, URL, headers=admin_headers)
        assert response.status_code == 405, method
    for method in ["PUT", "PATCH", "DELETE"]:
        assert client.request(method, f"{URL}/1", headers=admin_headers).status_code in (404, 405)


# --- API-22: hak akses -------------------------------------------------------------------------


@pytest.mark.parametrize(("role", "status"), [("admin", 200), ("kepsek", 200), ("guru", 403)])
def test_api22_hanya_admin_dan_kepsek(client, conn, role, status):
    assert client.get(URL, headers=bearer(token_for(conn, role))).status_code == status


def test_api22_tanpa_token_401(client):
    assert client.get(URL).status_code == 401


# --- API-22: isi ----------------------------------------------------------------------------------


def test_api22_login_berhasil_dan_gagal_terlihat(client, conn, admin_headers):
    insert(
        conn,
        "users",
        username="guru.lihat",
        password_hash=PASSWORD_HASH,
        full_name="Bu Lihat",
        role="guru",
    )
    client.post("/api/auth/login", json={"username": "guru.lihat", "password": PASSWORD})
    client.post("/api/auth/login", json={"username": "guru.lihat", "password": "salah"})

    body = client.get(URL, headers=admin_headers).json()
    actions = [
        (item["action"], item["actor"] and item["actor"]["username"]) for item in body["items"]
    ]
    assert actions[:2] == [("login_failed", "guru.lihat"), ("login_success", "guru.lihat")]
    failed = body["items"][0]
    assert failed["action_label"] == "Masuk gagal"
    assert failed["detail"]["reason"] == "wrong_password"
    assert failed["detail"]["ip"] == "testclient"
    assert failed["actor"] == {
        "id": failed["actor"]["id"],
        "username": "guru.lihat",
        "full_name": "Bu Lihat",
        "role": "guru",
    }


def test_api22_bentuk_respons_dan_urutan_terbaru_dulu(client, conn, admin_headers):
    old = add_log(conn, "login_success", datetime(2026, 1, 5, 1, 0), detail={"ip": "a"})
    new = add_log(conn, "login_failed", datetime(2026, 1, 5, 2, 0), detail={"ip": "b"})
    body = client.get(
        URL, headers=admin_headers, params={"date_from": "2026-01-05", "date_to": "2026-01-05"}
    ).json()
    assert [item["id"] for item in body["items"]] == [new, old]
    assert body["total"] == 2
    assert body["limit"] == 50
    assert body["offset"] == 0
    assert body["timezone"] == "Asia/Jakarta"
    assert {"action": "login_failed", "label": "Masuk gagal"} in body["actions"]
    item = body["items"][0]
    assert item["created_at"] == "2026-01-05T02:00:00Z"
    assert item["actor"] is None


def test_api22_limit_bawaan_50_maksimal_200(client, conn, admin_headers):
    for i in range(205):
        add_log(conn, "login_success", datetime(2025, 3, 1, 1, 0, i % 60), detail={"n": i})
    params = {"date_from": "2025-03-01", "date_to": "2025-03-01"}
    body = client.get(URL, headers=admin_headers, params=params).json()
    assert len(body["items"]) == 50
    assert body["total"] == 205
    body = client.get(URL, headers=admin_headers, params={**params, "limit": 200}).json()
    assert len(body["items"]) == 200
    response = client.get(URL, headers=admin_headers, params={**params, "limit": 201})
    assert response.status_code == 422
    assert client.get(URL, headers=admin_headers, params={"limit": 0}).status_code == 422


def test_api22_offset_halaman_berikutnya(client, conn, admin_headers):
    ids = [add_log(conn, "login_success", datetime(2025, 4, 2, 3, 0, s)) for s in range(30)]
    params = {"date_from": "2025-04-02", "date_to": "2025-04-02", "limit": 25}
    first = client.get(URL, headers=admin_headers, params=params).json()
    second = client.get(URL, headers=admin_headers, params={**params, "offset": 25}).json()
    got = [i["id"] for i in first["items"]] + [i["id"] for i in second["items"]]
    assert got == list(reversed(ids))
    assert second["offset"] == 25
    assert client.get(URL, headers=admin_headers, params={"offset": -1}).status_code == 422


def test_api22_filter_aksi(client, conn, admin_headers):
    add_log(conn, "login_success", datetime(2025, 5, 1, 1))
    target = add_log(conn, "password_changed", datetime(2025, 5, 1, 2))
    body = client.get(
        URL,
        headers=admin_headers,
        params={"action": "password_changed", "date_from": "2025-05-01", "date_to": "2025-05-01"},
    ).json()
    assert [i["id"] for i in body["items"]] == [target]


def test_api22_filter_tanggal_memakai_zona_waktu_sekolah(client, conn, admin_headers):
    # 2025-06-01 23:30 UTC = 2025-06-02 06:30 WIB → termasuk tanggal 2 Juni (WIB)
    early_morning = add_log(conn, "login_success", datetime(2025, 6, 1, 23, 30))
    # 2025-06-01 16:59 UTC = 2025-06-01 23:59 WIB → tanggal 1 Juni
    late_night = add_log(conn, "login_success", datetime(2025, 6, 1, 16, 59))
    june2 = client.get(
        URL, headers=admin_headers, params={"date_from": "2025-06-02", "date_to": "2025-06-02"}
    )
    assert [i["id"] for i in june2.json()["items"]] == [early_morning]
    june1 = client.get(
        URL, headers=admin_headers, params={"date_from": "2025-06-01", "date_to": "2025-06-01"}
    )
    assert [i["id"] for i in june1.json()["items"]] == [late_night]


def test_api22_zona_waktu_dari_pengaturan_sekolah(client, conn, admin_headers):
    insert(
        conn,
        "school_settings",
        id=1,
        school_name="SD Uji",
        latitude=0,
        longitude=0,
        teacher_checkin_start="06:00",
        teacher_checkin_end="09:00",
        teacher_late_after="07:00",
        student_late_after="07:00",
        timezone="Asia/Makassar",  # WITA, UTC+8
    )
    row = add_log(conn, "login_success", datetime(2025, 7, 1, 16, 30))  # 00:30 WITA 2 Juli
    body = client.get(
        URL, headers=admin_headers, params={"date_from": "2025-07-02", "date_to": "2025-07-02"}
    ).json()
    assert body["timezone"] == "Asia/Makassar"
    assert [i["id"] for i in body["items"]] == [row]


def test_api22_rentang_tanggal_terbalik_422(client, admin_headers):
    response = client.get(
        URL, headers=admin_headers, params={"date_from": "2025-02-02", "date_to": "2025-02-01"}
    )
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_date_range",
        "message": "Gagal: Tanggal awal harus sebelum atau sama dengan tanggal akhir",
    }


def test_api22_cari_nama_username_atau_isi_detail(client, conn, admin_headers):
    budi = make_user(conn, username="pak.budi.cari", full_name="Budi Pencarian")
    by_actor = add_log(conn, "login_success", datetime(2025, 8, 1, 1), actor_user_id=budi)
    by_detail = add_log(
        conn, "login_failed", datetime(2025, 8, 1, 2), detail={"username": "budi_salah%ketik"}
    )
    add_log(conn, "login_success", datetime(2025, 8, 1, 3), detail={"username": "orang.lain"})
    params = {"date_from": "2025-08-01", "date_to": "2025-08-01"}

    def found(q: str) -> list[int]:
        body = client.get(URL, headers=admin_headers, params={**params, "q": q}).json()
        return [i["id"] for i in body["items"]]

    assert found("Pencarian") == [by_actor]
    assert found("budi") == [by_detail, by_actor]
    # karakter wildcard LIKE diperlakukan sebagai huruf biasa
    assert found("salah%ketik") == [by_detail]
    assert found("_") == [by_detail]


def test_api22_filter_pengguna(client, conn, admin_headers):
    one = make_user(conn)
    two = make_user(conn)
    mine = add_log(conn, "login_success", datetime(2025, 9, 1, 1), actor_user_id=one)
    add_log(conn, "login_success", datetime(2025, 9, 1, 2), actor_user_id=two)
    body = client.get(URL, headers=admin_headers, params={"actor_user_id": one}).json()
    assert [i["id"] for i in body["items"]] == [mine]


def test_api22_detail_bukan_json_tetap_tampil(client, conn, admin_headers):
    insert(
        conn,
        "audit_logs",
        action="login_success",
        detail="teks lama",
        created_at=datetime(2025, 10, 1),
    )
    insert(
        conn,
        "audit_logs",
        action="login_success",
        detail="[1, 2]",
        created_at=datetime(2025, 10, 1, 0, 1),
    )
    body = client.get(
        URL, headers=admin_headers, params={"date_from": "2025-10-01", "date_to": "2025-10-01"}
    ).json()
    assert [i["detail"] for i in body["items"]] == [{"teks": "[1, 2]"}, {"teks": "teks lama"}]


def test_api22_aksi_tak_dikenal_label_mentah(client, conn, admin_headers):
    add_log(conn, "aksi_lama", datetime(2025, 11, 1))
    body = client.get(
        URL, headers=admin_headers, params={"date_from": "2025-11-01", "date_to": "2025-11-01"}
    ).json()
    assert body["items"][0]["action_label"] == "aksi_lama"


def test_api22_membaca_log_tidak_menambah_log(client, session, admin_headers):
    before = len(session.scalars(select(AuditLog)).all())
    client.get(URL, headers=admin_headers)
    client.get(URL, headers=admin_headers)
    assert len(session.scalars(select(AuditLog)).all()) == before


def test_api22_zona_waktu_tidak_sah_kembali_ke_bawaan(client, conn, admin_headers):
    insert(
        conn,
        "school_settings",
        id=1,
        school_name="SD Uji",
        latitude=0,
        longitude=0,
        teacher_checkin_start="06:00",
        teacher_checkin_end="09:00",
        teacher_late_after="07:00",
        student_late_after="07:00",
        timezone="Bukan/Zona",
    )
    assert client.get(URL, headers=admin_headers).json()["timezone"] == "Asia/Jakarta"
