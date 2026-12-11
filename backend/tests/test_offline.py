"""F-11: absen guru tanpa internet — API-31 paket offline, API-30 sinkronisasi.

SB9-F-01/02/07 dicek ulang penuh di server saat sinkron; SB9-NF-05 (embedding terenkripsi di
paket); SB9-NF-07 (setiap kejadian tercatat dengan alasan). Status dihitung dari `captured_at`.
"""

from __future__ import annotations

import base64
import json
import uuid
from datetime import date, datetime, timedelta

import numpy as np
import pytest
import sb9_ml
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.clock import get_now
from app.core.config import Settings, get_settings
from app.core.jwt import create_access_token
from app.db.models import AuditLog, TeacherAttendance, TeacherNonce
from app.main import create_app
from tests.factories import insert, make_user
from tests.test_checkin import (
    FAR,
    KEY,
    NEAR,
    PHOTOS,
    SETTINGS_ROW,
    WIB,
    Clock,
    make_guru,
    wib,
)

PACK = "/api/teacher/offline-pack"
SYNC = "/api/teacher/attendance/sync"


@pytest.fixture
def clock() -> Clock:
    clock = Clock()
    clock.now = wib(7, 30)
    return clock


@pytest.fixture
def client(session: Session, conn, clock: Clock) -> TestClient:
    insert(conn, "school_settings", **SETTINGS_ROW)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_settings] = lambda: Settings(face_embedding_key=KEY)
    app.dependency_overrides[get_now] = clock
    return TestClient(app)


@pytest.fixture(scope="session")
def embeddings():
    def vector(name: str) -> list[float]:
        return [float(v) for v in sb9_ml.analyze((PHOTOS / name).read_bytes()).embedding]

    return {
        "enrolled": sb9_ml.analyze((PHOTOS / "obama_2005.jpg").read_bytes()).embedding,
        "same": vector("obama_2012.jpg"),
        "other": vector("biden_2021.jpg"),
    }


@pytest.fixture
def guru(conn, embeddings):
    return make_guru(conn, embeddings["enrolled"])


def pack_for(client: TestClient, headers: dict) -> dict:
    response = client.get(PACK, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def nonce_on(pack: dict, day: str) -> str:
    return next(n["nonce"] for n in pack["nonces"] if n["date"] == day)


def event(pack: dict, embeddings, *, captured: datetime, point=NEAR, **overrides) -> dict:
    local_day = captured.astimezone(WIB).date().isoformat()
    body = {
        "client_event_id": str(uuid.uuid4()),
        "nonce": nonce_on(pack, local_day),
        "captured_at": captured.isoformat().replace("+00:00", "Z"),
        "latitude": point[0],
        "longitude": point[1],
        "accuracy_m": 14.0,
        "embedding": embeddings["same"],
        "liveness": 0.93,
        "device_info": "Android 13; Chrome 128",
    }
    body.update(overrides)
    return body


def sync(client: TestClient, headers: dict, *events: dict) -> list[dict]:
    response = client.post(SYNC, headers=headers, json={"events": list(events)})
    assert response.status_code == 200, response.text
    return response.json()["results"]


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id))
    return [json.loads(r.detail) for r in rows]


def rows(session: Session, teacher_id: int) -> list[TeacherAttendance]:
    stmt = select(TeacherAttendance).where(TeacherAttendance.teacher_id == teacher_id)
    return list(session.scalars(stmt))


# --- hak akses ---------------------------------------------------------------------------------


@pytest.mark.parametrize("role", ["admin"])  # Kepala Sekolah boleh (punya profil NIP)
def test_api30_31_hanya_guru(client, conn, role):
    user_id = make_user(conn, role=role)
    headers = {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}
    assert client.get(PACK, headers=headers).status_code == 403
    assert client.post(SYNC, headers=headers, json={"events": []}).status_code == 403


# --- API-31 paket offline ----------------------------------------------------------------------


def test_api31_paket_berisi_embedding_terenkripsi_nonce_pengaturan_model(
    client, session, guru, embeddings
):
    _, teacher_id, headers = guru
    pack = pack_for(client, headers)
    assert pack["teacher_id"] == teacher_id
    assert pack["generated_at"] == "2026-12-11T00:30:00Z"
    assert pack["expires_at"] == "2026-12-18T00:30:00Z"
    # SB9-NF-05: embedding dikirim terenkripsi AES-256-GCM dengan kunci paket, terikat ke guru.
    key = base64.b64decode(pack["pack_key"])
    assert len(key) == 32
    assert len(pack["samples"]) == 1
    raw = base64.b64decode(pack["samples"][0])
    plain = AESGCM(key).decrypt(raw[:12], raw[12:], f"teacher:{teacher_id}".encode())
    vector = np.frombuffer(plain, dtype="<f4")
    np.testing.assert_allclose(vector, embeddings["enrolled"], atol=1e-6)
    with pytest.raises(Exception):  # noqa: B017 - tag GCM gagal untuk guru lain
        AESGCM(key).decrypt(raw[:12], raw[12:], b"teacher:999")
    # 7 nonce sekali pakai (satu per tanggal sekolah), berawalan "off-".
    days = [n["date"] for n in pack["nonces"]]
    assert days == [(date(2026, 12, 11) + timedelta(days=i)).isoformat() for i in range(7)]
    assert all(n["nonce"].startswith("off-") for n in pack["nonces"])
    stored = session.scalars(select(TeacherNonce).where(TeacherNonce.teacher_id == teacher_id))
    assert {n.nonce for n in stored} == {n["nonce"] for n in pack["nonces"]}
    assert pack["settings"] == {
        "school_name": "SD Bahari Muhammadiyah 9",
        "latitude": SETTINGS_ROW["latitude"],
        "longitude": SETTINGS_ROW["longitude"],
        "radius_m": 100,
        "max_accuracy_m": 100,
        "checkin_start": "06:00",
        "checkin_end": "09:00",
        "late_after": "07:00",
        "timezone": "Asia/Jakarta",
        "face_threshold": 0.6,
        "liveness_threshold": 0.5,
        "max_sync_age_hours": 24,
    }
    files = {m["key"]: m for m in pack["models"]}
    assert set(files) == {"detector", "recognizer", "liveness"}
    assert files["recognizer"]["url"] == "/models/face_recognition_sface_2021dec.onnx"
    assert files["recognizer"]["sha256"] == sb9_ml.assets.MODELS["recognizer"].sha256
    [log] = audits(session, "offline_pack_issued")
    assert log["teacher_id"] == teacher_id and log["nonces"] == 7
    assert "pack_key" not in json.dumps(log)


def test_api31_unduh_ulang_memakai_nonce_yang_sama_dan_kunci_baru(client, guru):
    first = pack_for(client, guru[2])
    second = pack_for(client, guru[2])
    assert second["nonces"] == first["nonces"]
    assert second["pack_key"] != first["pack_key"]


def test_api31_tanpa_wajah_ditolak(client, conn):
    _, _, headers = make_guru(conn)
    response = client.get(PACK, headers=headers)
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "face_not_enrolled"


# --- API-30 sinkron: diterima ------------------------------------------------------------------


def test_api30_diterima_source_offline_status_dari_captured_at(
    client, session, guru, embeddings, clock
):
    _, teacher_id, headers = guru
    pack = pack_for(client, headers)
    body = event(pack, embeddings, captured=wib(6, 45))
    [result] = sync(client, headers, body)
    assert result["result"] == "accepted"
    assert result["client_event_id"] == body["client_event_id"]
    assert result["attendance"]["status"] == "hadir"
    assert result["attendance"]["source"] == "offline"
    assert result["message"] == "Berhasil: Absen tanpa internet pukul 06.45 WIB tersimpan (Hadir)"
    [row] = rows(session, teacher_id)
    assert row.source == "offline" and row.method == "face"
    assert row.check_in_at == datetime(2026, 12, 10, 23, 45)
    assert row.captured_at == datetime(2026, 12, 10, 23, 45)
    assert row.synced_at == datetime(2026, 12, 11, 0, 30)
    assert row.synced_late is False
    assert row.liveness_score == pytest.approx(0.93)
    assert row.device_info == "Android 13; Chrome 128"
    used = session.scalar(select(TeacherNonce.used_at).where(TeacherNonce.nonce == body["nonce"]))
    assert used is not None
    [log] = audits(session, "teacher_checkin")
    assert log["source"] == "offline" and log["similarity"] >= 0.6


def test_api30_terlambat_dihitung_dari_captured_at(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    [result] = sync(client, guru[2], event(pack, embeddings, captured=wib(7, 20)))
    assert result["attendance"]["status"] == "terlambat"


def test_api30_sinkron_setelah_jam_absen_ditandai_terlambat_sinkron(
    client, session, guru, embeddings, clock
):
    """Absen 06.50 tanpa internet, baru terkirim 10.00: status tetap hadir, synced_late = 1."""
    pack = pack_for(client, guru[2])
    clock.now = wib(10, 0)
    [result] = sync(client, guru[2], event(pack, embeddings, captured=wib(6, 50)))
    assert result["result"] == "accepted"
    assert result["attendance"]["status"] == "hadir"
    assert rows(session, guru[1])[0].synced_late is True


def test_api30_kiriman_ganda_tidak_menghasilkan_data_ganda(client, session, guru, embeddings):
    pack = pack_for(client, guru[2])
    body = event(pack, embeddings, captured=wib(6, 45))
    first, again = sync(client, guru[2], body, body)
    assert first["result"] == "accepted"
    assert again["result"] == "duplicate"
    assert again["attendance"]["id"] == first["attendance"]["id"]
    [later] = sync(client, guru[2], body)
    assert later["result"] == "duplicate"
    assert len(rows(session, guru[1])) == 1


def test_api30_beberapa_kejadian_diproses_sendiri_sendiri(client, session, guru, embeddings, clock):
    pack = pack_for(client, guru[2])
    clock.now = wib(6, 50, day=12)
    yesterday = event(pack, embeddings, captured=wib(8, 0))  # 22 jam 50 menit lalu
    far_today = event(pack, embeddings, captured=wib(6, 41, day=12), point=FAR)
    accepted, rejected = sync(client, guru[2], yesterday, far_today)
    assert accepted["result"] == "accepted"
    assert rejected["result"] == "rejected" and rejected["code"] == "outside_radius"
    assert len(rows(session, guru[1])) == 1


# --- API-30 sinkron: ditolak dengan alasan tercatat --------------------------------------------


def rejected(client, guru, body) -> dict:
    [result] = sync(client, guru[2], body)
    assert result["result"] == "rejected", result
    assert result["attendance"] is None
    return result


def test_api30_luar_radius_ditolak_dan_tercatat(client, session, guru, embeddings):
    pack = pack_for(client, guru[2])
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45), point=FAR))
    assert result["code"] == "outside_radius"
    assert "(Radius > 100m). Jarak Anda 250 m." in result["message"]
    [log] = audits(session, "teacher_checkin_failed")
    assert log["reason"] == "outside_radius" and log["source"] == "offline"
    assert log["client_event_id"]


def test_api30_lebih_dari_24_jam_ditolak(client, session, guru, embeddings, clock):
    pack = pack_for(client, guru[2])
    body = event(pack, embeddings, captured=wib(6, 45))
    clock.now = wib(6, 46, day=12)
    result = rejected(client, guru, body)
    assert result["code"] == "too_old"
    assert result["message"] == (
        "Gagal: Absen tanpa internet lebih dari 24 jam baru terkirim, tidak bisa diterima"
    )
    assert audits(session, "teacher_checkin_failed")[0]["reason"] == "too_old"


def test_api30_waktu_di_masa_depan_ditolak(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    assert rejected(client, guru, event(pack, embeddings, captured=wib(8, 0)))["code"] == (
        "captured_in_future"
    )


def test_api30_nonce_bekas_ditolak(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    first = event(pack, embeddings, captured=wib(6, 45), point=FAR)
    assert rejected(client, guru, first)["code"] == "outside_radius"
    retry = event(pack, embeddings, captured=wib(6, 50))
    assert retry["nonce"] == first["nonce"]
    assert rejected(client, guru, retry)["code"] == "nonce_used"


def test_api30_nonce_tanggal_lain_atau_online_ditolak(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    tomorrow = nonce_on(pack, "2026-12-12")
    body = event(pack, embeddings, captured=wib(6, 45), nonce=tomorrow)
    assert rejected(client, guru, body)["code"] == "invalid_nonce"
    online = client.get("/api/teacher/attendance/today", headers=guru[2]).json()["nonce"]
    body = event(pack, embeddings, captured=wib(6, 46), nonce=online)
    assert rejected(client, guru, body)["code"] == "invalid_nonce"


def test_api30_liveness_rendah_ditolak(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    body = event(pack, embeddings, captured=wib(6, 45), liveness=0.3)
    result = rejected(client, guru, body)
    assert result["code"] == "liveness_failed"
    assert result["message"] == (
        "Gagal: Terindikasi penggunaan media fisik/digital (Anti-spoofing Triggered)"
    )


def test_api30_wajah_tidak_cocok_ditolak(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    body = event(pack, embeddings, captured=wib(6, 45), embedding=embeddings["other"])
    assert rejected(client, guru, body)["code"] == "face_mismatch"


def test_api30_embedding_salinan_data_terdaftar_ditolak(client, guru, embeddings):
    """Mengirim ulang embedding dari paket offline (bukan tangkapan kamera) ditolak."""
    pack = pack_for(client, guru[2])
    copied = [float(v) for v in embeddings["enrolled"]]
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45), embedding=copied))
    assert result["code"] == "embedding_replayed"


def test_api30_sudah_absen_online_hari_itu(client, guru, embeddings, conn):
    pack = pack_for(client, guru[2])
    insert(
        conn,
        "teacher_attendances",
        teacher_id=guru[1],
        date=date(2026, 12, 11),
        check_in_at=datetime(2026, 12, 10, 23, 40),
        status="hadir",
        method="face",
        source="online",
        client_event_id="online-1",
    )
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45)))
    assert result["code"] == "already_checked_in"


def test_api30_di_luar_jam_absen(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    result = rejected(client, guru, event(pack, embeddings, captured=wib(5, 30)))
    assert result["code"] == "outside_checkin_hours"


def test_api30_gps_kurang_akurat(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    body = event(pack, embeddings, captured=wib(6, 45), accuracy_m=150.0)
    assert rejected(client, guru, body)["code"] == "gps_inaccurate"


@pytest.mark.parametrize(
    "override",
    [
        {"embedding": [0.1] * 64},
        {"embedding": [0.0] * 128},
        {"liveness": 1.5},
        {"latitude": 95},
        {"accuracy_m": 0},
        {"client_event_id": "x"},
    ],
)
def test_api30_isian_kejadian_tidak_valid(client, guru, embeddings, override):
    pack = pack_for(client, guru[2])
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45), **override))
    assert result["code"] == "invalid_event"


def test_api30_wajah_belum_direkam(client, conn, guru, embeddings):
    pack = pack_for(client, guru[2])
    conn.exec_driver_sql(f"DELETE FROM teacher_face_samples WHERE teacher_id = {guru[1]}")
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45)))
    assert result["code"] == "face_not_enrolled"


@pytest.mark.parametrize("count", [0, 21])
def test_api30_jumlah_kejadian_1_sampai_20(client, guru, count):
    response = client.post(SYNC, headers=guru[2], json={"events": [{}] * count})
    assert response.status_code == 422


def test_api30_id_kejadian_milik_guru_lain(client, conn, guru, embeddings):
    _, _, other_headers = make_guru(conn, embeddings["enrolled"], name="Guru Lain")
    pack_other = pack_for(client, other_headers)
    shared = event(pack_other, embeddings, captured=wib(6, 45))
    assert sync(client, other_headers, shared)[0]["result"] == "accepted"
    pack = pack_for(client, guru[2])
    mine = event(pack, embeddings, captured=wib(6, 46), client_event_id=shared["client_event_id"])
    assert rejected(client, guru, mine)["code"] == "invalid_event"
    assert len(rows_for_all(conn)) == 1


def rows_for_all(conn):
    return conn.exec_driver_sql("SELECT id FROM teacher_attendances").fetchall()


# --- cabang jarang (cakupan) -------------------------------------------------------------------


def test_api30_kejadian_tanpa_isian_ditolak(client, guru):
    [result] = sync(client, guru[2], {"client_event_id": "evt-kosong-01"})
    assert result["result"] == "rejected" and result["code"] == "invalid_event"


def test_api31_sampel_rusak_dilewati(client, conn, guru):
    insert(conn, "teacher_face_samples", teacher_id=guru[1], embedding="v1:rusak")
    assert len(pack_for(client, guru[2])["samples"]) == 1


def test_api30_semua_sampel_rusak_dianggap_belum_direkam(client, conn, guru, embeddings):
    pack = pack_for(client, guru[2])
    conn.exec_driver_sql(
        f"UPDATE teacher_face_samples SET embedding = 'v1:rusak' WHERE teacher_id = {guru[1]}"
    )
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45)))
    assert result["code"] == "face_not_enrolled"


def test_api30_31_kunci_belum_diatur(client, guru, embeddings):
    pack = pack_for(client, guru[2])
    client.app.dependency_overrides[get_settings] = lambda: Settings(face_embedding_key=None)
    assert client.get(PACK, headers=guru[2]).status_code == 503
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45)))
    assert result["code"] == "face_not_enrolled"


def test_api30_bentrok_unique_saat_simpan(client, session, guru, embeddings, monkeypatch):
    """Absen online tersimpan bersamaan: UNIQUE (teacher_id, date) → ditolak, bukan error 500."""
    from sqlalchemy.exc import IntegrityError

    pack = pack_for(client, guru[2])
    real_flush = session.flush

    def flush(*args, **kwargs):
        if any(isinstance(obj, TeacherAttendance) for obj in session.new):
            raise IntegrityError("INSERT", {}, Exception("duplicate"))
        return real_flush(*args, **kwargs)

    monkeypatch.setattr(session, "flush", flush)
    result = rejected(client, guru, event(pack, embeddings, captured=wib(6, 45)))
    assert result["code"] == "already_checked_in"
