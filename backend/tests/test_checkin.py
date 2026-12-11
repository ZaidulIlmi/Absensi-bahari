"""F-10: absen masuk guru online — API-23, API-27, API-28, API-29.

SB9-F-01 (radius ≤ 100 m, akurasi GPS), SB9-F-02 (cosine ≥ 0,60), SB9-F-07 (liveness ≥ 0,50),
SB9-NF-01/02, SB9-NF-07 (setiap percobaan tercatat). Hanya absen masuk (AGENTS.md 6.8).
Memakai paket ML asli dan foto uji publik; jam dikendalikan lewat dependency `get_now`.
"""

from __future__ import annotations

import base64
import json
import time
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
import sb9_ml
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.clock import get_now
from app.core.config import Settings, get_settings
from app.core.jwt import create_access_token
from app.db.models import AuditLog, TeacherAttendance, TeacherNonce
from app.main import create_app
from app.services.geo import distance_m
from tests.factories import insert, make_user

PHOTOS = Path(__file__).resolve().parents[2] / "ml" / "tests" / "data"
KEY_BYTES = bytes(range(32))
KEY = base64.b64encode(KEY_BYTES).decode()
WIB = ZoneInfo("Asia/Jakarta")
SCHOOL = (-7.218542, 112.783415)
NEAR = (SCHOOL[0] + 30 / 111_320, SCHOOL[1])  # ±30 m ke utara
FAR = (SCHOOL[0] + 250 / 111_320, SCHOOL[1])  # ±250 m
SETTINGS_ROW = {
    "id": 1,
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": SCHOOL[0],
    "longitude": SCHOOL[1],
    "teacher_checkin_start": "06:00",
    "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00",
    "student_late_after": "07:00",
}
TODAY = "/api/teacher/attendance/today"
CHECK_IN = "/api/teacher/attendance/check-in"
HISTORY = "/api/teacher/attendance/history"
ME = "/api/teacher/me"


def wib(hour: int, minute: int, day: int = 11, second: int = 0) -> datetime:
    """Jam sekolah (WIB) pada Desember 2026 → datetime UTC."""
    return datetime(2026, 12, day, hour, minute, second, tzinfo=WIB).astimezone(UTC)


def photo(name: str) -> str:
    path = PHOTOS / name
    if not path.exists():
        pytest.fail(f"{path} belum ada. Jalankan di ml/: python -m sb9_ml.download --test-data")
    return base64.b64encode(path.read_bytes()).decode()


class Clock:
    def __init__(self) -> None:
        self.now = wib(6, 45)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def client(session: Session, conn, clock: Clock) -> TestClient:
    insert(conn, "school_settings", **SETTINGS_ROW)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_settings] = lambda: Settings(face_embedding_key=KEY)
    app.dependency_overrides[get_now] = clock
    return TestClient(app)


@pytest.fixture(scope="session")
def obama_embedding():
    return sb9_ml.analyze((PHOTOS / "obama_2005.jpg").read_bytes()).embedding


def make_guru(conn, embedding=None, name: str = "Budi Santoso") -> tuple[int, int, dict]:
    user_id = make_user(conn, role="guru", full_name=name)
    teacher_id = insert(conn, "teacher_profiles", user_id=user_id, nip=f"NIP-{user_id}")
    if embedding is not None:
        token = sb9_ml.encrypt_embedding(
            embedding, KEY_BYTES, associated_data=f"teacher:{teacher_id}".encode()
        )
        insert(conn, "teacher_face_samples", teacher_id=teacher_id, embedding=token)
        conn.exec_driver_sql(
            "UPDATE teacher_profiles SET face_enrolled = 1,"
            f" face_enrolled_at = '2026-12-01 00:00:00' WHERE id = {teacher_id}"
        )
    headers = {"Authorization": f"Bearer {create_access_token(user_id=user_id, role='guru')}"}
    return user_id, teacher_id, headers


@pytest.fixture
def guru(conn, obama_embedding):
    return make_guru(conn, obama_embedding)


def nonce_for(client: TestClient, headers: dict) -> str:
    response = client.get(TODAY, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["nonce"]


def payload(nonce: str, *, point=NEAR, accuracy=15.0, image="obama_2012.jpg", **extra) -> dict:
    return {
        "nonce": nonce,
        "latitude": point[0],
        "longitude": point[1],
        "accuracy_m": accuracy,
        "photo": photo(image),
        "client_event_id": str(uuid.uuid4()),
        "captured_at": "2026-12-10T23:44:58Z",
        **extra,
    }


def check_in(client: TestClient, headers: dict, **kwargs):
    return client.post(
        CHECK_IN, headers=headers, json=payload(nonce_for(client, headers), **kwargs)
    )


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id))
    return [{"actor": r.actor_user_id, **json.loads(r.detail)} for r in rows]


def attendances(session: Session, teacher_id: int) -> list[TeacherAttendance]:
    stmt = select(TeacherAttendance).where(TeacherAttendance.teacher_id == teacher_id)
    return list(session.scalars(stmt))


# --- jarak (haversine) -------------------------------------------------------------------------


def test_haversine_jarak_nol_dan_jarak_dikenal():
    assert distance_m(*SCHOOL, *SCHOOL) == pytest.approx(0.0, abs=1e-6)
    assert distance_m(*SCHOOL, *NEAR) == pytest.approx(30.0, abs=0.5)
    assert distance_m(*SCHOOL, *FAR) == pytest.approx(250.0, abs=1.0)
    # Monas → Bundaran HI (Jakarta) ±2,2 km menurut peta.
    assert distance_m(-6.175392, 106.827153, -6.194979, 106.823032) == pytest.approx(2225, rel=0.02)


# --- hak akses ---------------------------------------------------------------------------------


@pytest.mark.parametrize("role", ["admin"])  # Kepala Sekolah boleh (punya profil NIP)
def test_api23_27_28_29_hanya_guru(client, conn, role):
    user_id = make_user(conn, role=role)
    headers = {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}
    assert client.get(ME, headers=headers).status_code == 403
    assert client.get(TODAY, headers=headers).status_code == 403
    assert client.get(HISTORY, headers=headers).status_code == 403
    assert client.post(CHECK_IN, headers=headers, json={}).status_code == 403


# --- API-27 status hari ini + nonce ------------------------------------------------------------


def test_api27_status_belum_absen_dan_nonce_sekali_pakai(client, session, guru):
    _, teacher_id, headers = guru
    body = client.get(TODAY, headers=headers).json()
    assert body["date"] == "2026-12-11"
    assert body["checked_in"] is False
    assert body["attendance"] is None
    assert body["face_enrolled"] is True
    assert len(body["nonce"]) >= 32
    assert body["nonce_expires_at"].endswith("Z")
    assert body["school"] == {
        "name": "SD Bahari Muhammadiyah 9",
        "latitude": SCHOOL[0],
        "longitude": SCHOOL[1],
        "radius_m": 100,
        "max_accuracy_m": 100,
    }
    assert body["checkin_start"] == "06:00"
    assert body["checkin_end"] == "09:00"
    assert body["late_after"] == "07:00"
    assert body["timezone"] == "Asia/Jakarta"
    stored = session.scalar(select(TeacherNonce).where(TeacherNonce.nonce == body["nonce"]))
    assert stored.teacher_id == teacher_id
    assert stored.date == date(2026, 12, 11)
    assert stored.used_at is None
    assert client.get(TODAY, headers=headers).json()["nonce"] != body["nonce"]


def test_api27_tanpa_wajah_tidak_diberi_nonce(client, conn):
    _, _, headers = make_guru(conn)
    body = client.get(TODAY, headers=headers).json()
    assert body["face_enrolled"] is False
    assert body["nonce"] is None


def test_api27_tanggal_mengikuti_zona_sekolah(client, guru, clock):
    """23.30 UTC tanggal 10 = 06.30 WIB tanggal 11."""
    clock.now = datetime(2026, 12, 10, 23, 30, tzinfo=UTC)
    assert client.get(TODAY, headers=guru[2]).json()["date"] == "2026-12-11"


# --- API-29 berhasil ---------------------------------------------------------------------------


def test_api29_absen_berhasil_hadir(client, session, guru):
    _, teacher_id, headers = guru
    nonce = nonce_for(client, headers)
    body = payload(nonce)
    response = client.post(CHECK_IN, headers=headers, json=body)
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["status"] == "hadir"
    assert data["date"] == "2026-12-11"
    assert data["check_in_at"] == "2026-12-10T23:45:00Z"
    assert data["distance_m"] == pytest.approx(30.0, abs=1)
    assert data["message"] == "Berhasil: Absen masuk tercatat pukul 06.45 WIB (Hadir)"
    [row] = attendances(session, teacher_id)
    assert row.status == "hadir"
    assert row.method == "face" and row.source == "online"
    assert row.client_event_id == body["client_event_id"]
    assert row.accuracy_m == 15.0
    assert row.liveness_score >= 0.5
    assert row.latitude == pytest.approx(NEAR[0])
    assert row.captured_at == datetime(2026, 12, 10, 23, 44, 58)
    used = session.scalar(select(TeacherNonce.used_at).where(TeacherNonce.nonce == nonce))
    assert used is not None
    [log] = audits(session, "teacher_checkin")
    assert log["attendance_id"] == row.id
    assert log["similarity"] >= 0.6
    assert log["distance_m"] == pytest.approx(30.0, abs=1)
    assert "photo" not in log and "ip" in log


@pytest.mark.parametrize(
    ("hour", "minute", "second", "status", "label"),
    [
        (6, 0, 0, "hadir", "Hadir"),
        (7, 0, 59, "hadir", "Hadir"),  # masih pukul 07.00
        (7, 1, 0, "terlambat", "Terlambat"),
        (8, 59, 0, "terlambat", "Terlambat"),
    ],
)
def test_api29_status_hadir_atau_terlambat(
    client, guru, clock, hour, minute, second, status, label
):
    clock.now = wib(hour, minute, second=second)
    response = check_in(client, guru[2])
    assert response.status_code == 201, response.text
    assert response.json()["status"] == status
    assert response.json()["message"].endswith(f"({label})")


def test_api29_maksimal_3_detik(client, guru):
    """SB9-NF-02 / BUILD_PLAN F-10: total ≤ 3 detik (cek lokasi + wajah + simpan)."""
    sb9_ml.warm_up()
    body = payload(nonce_for(client, guru[2]))
    start = time.perf_counter()
    response = client.post(CHECK_IN, headers=guru[2], json=body)
    assert response.status_code == 201
    assert time.perf_counter() - start <= 3.0


def test_api29_kirim_ulang_id_sama_tidak_membuat_data_ganda(client, session, guru):
    body = payload(nonce_for(client, guru[2]))
    first = client.post(CHECK_IN, headers=guru[2], json=body)
    again = client.post(CHECK_IN, headers=guru[2], json=body)
    assert first.status_code == 201
    assert again.status_code == 200
    assert again.json()["id"] == first.json()["id"]
    assert len(attendances(session, guru[1])) == 1


# --- API-29 ditolak ----------------------------------------------------------------------------


def test_api29_satu_absen_per_hari(client, session, guru, clock):
    assert check_in(client, guru[2]).status_code == 201
    clock.now = wib(7, 30)
    response = check_in(client, guru[2])
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "already_checked_in",
        "message": "Gagal: Anda sudah absen masuk hari ini pukul 06.45 WIB",
    }
    assert len(attendances(session, guru[1])) == 1
    # Hari berikutnya boleh lagi.
    clock.now = wib(6, 50, day=12)
    assert check_in(client, guru[2]).status_code == 201


def test_api29_luar_radius_ditolak_dan_tercatat(client, session, guru):
    response = check_in(client, guru[2], point=FAR)
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "outside_radius"
    assert detail["message"] == (
        "Gagal: Anda berada di luar area SD Bahari Muhammadiyah 9 (Radius > 100m). "
        "Jarak Anda 250 m."
    )
    assert attendances(session, guru[1]) == []
    [log] = audits(session, "teacher_checkin_failed")
    assert log["reason"] == "outside_radius"
    assert log["distance_m"] == pytest.approx(250, abs=1)


def test_api29_akurasi_gps_buruk_ditolak(client, session, guru):
    response = check_in(client, guru[2], accuracy=150)
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "gps_inaccurate",
        "message": "Gagal: Sinyal GPS kurang akurat (±150 m, batas ±100 m). "
        "Coba lagi di tempat terbuka.",
    }
    assert audits(session, "teacher_checkin_failed")[0]["reason"] == "gps_inaccurate"


def test_api29_radius_dan_akurasi_dari_pengaturan(client, conn, guru):
    conn.exec_driver_sql(
        "UPDATE school_settings SET radius_m = 20, max_accuracy_m = 10 WHERE id = 1"
    )
    assert check_in(client, guru[2], accuracy=12).json()["detail"]["code"] == "gps_inaccurate"
    response = check_in(client, guru[2], accuracy=8)
    assert response.json()["detail"]["code"] == "outside_radius"
    assert "(Radius > 20m)" in response.json()["detail"]["message"]


def test_api29_wajah_tidak_cocok(client, session, guru):
    response = check_in(client, guru[2], image="biden_2021.jpg")
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "face_mismatch",
        "message": "Gagal: Wajah tidak cocok dengan data induk terdaftar",
    }
    [log] = audits(session, "teacher_checkin_failed")
    assert log["reason"] == "face_mismatch"
    assert log["similarity"] < 0.6


def test_api29_foto_cetak_ditolak_liveness(client, session, guru):
    response = check_in(client, guru[2], image="spoof_F1.jpg")
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "liveness_failed",
        "message": "Gagal: Terindikasi penggunaan media fisik/digital (Anti-spoofing Triggered)",
    }
    assert audits(session, "teacher_checkin_failed")[0]["liveness"] < 0.5


def test_api29_tanpa_wajah_di_foto(client, guru):
    import io

    from PIL import Image

    buffer = io.BytesIO()
    Image.new("RGB", (640, 480), (80, 80, 80)).save(buffer, format="JPEG")
    body = payload(nonce_for(client, guru[2]))
    body["photo"] = base64.b64encode(buffer.getvalue()).decode()
    response = client.post(CHECK_IN, headers=guru[2], json=body)
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "no_face"


def test_api29_nonce_bekas_ditolak(client, session, guru):
    """Permintaan yang sama dikirim ulang (replay) dengan nonce yang sudah dipakai."""
    body = payload(nonce_for(client, guru[2]), image="biden_2021.jpg")
    assert client.post(CHECK_IN, headers=guru[2], json=body).status_code == 422
    body["client_event_id"] = str(uuid.uuid4())
    body["photo"] = photo("obama_2012.jpg")
    response = client.post(CHECK_IN, headers=guru[2], json=body)
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "nonce_used",
        "message": "Gagal: Kode sesi absen sudah dipakai. Muat ulang halaman lalu coba lagi",
    }
    assert attendances(session, guru[1]) == []


def test_api29_nonce_tidak_dikenal_atau_milik_guru_lain(client, conn, guru, obama_embedding):
    _, _, other = make_guru(conn, obama_embedding, name="Guru Lain")
    other_nonce = nonce_for(client, other)
    for nonce in ("palsu-" + "x" * 40, other_nonce):
        response = client.post(CHECK_IN, headers=guru[2], json=payload(nonce))
        assert response.status_code == 409
        assert response.json()["detail"]["code"] == "invalid_nonce"


def test_api29_nonce_kedaluwarsa(client, guru, clock):
    nonce = nonce_for(client, guru[2])
    clock.now = clock.now + timedelta(minutes=16)
    response = client.post(CHECK_IN, headers=guru[2], json=payload(nonce))
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "nonce_expired"


def test_api29_nonce_kemarin_tidak_berlaku(client, guru, clock):
    clock.now = wib(8, 55, day=10)
    nonce = nonce_for(client, guru[2])
    clock.now = wib(6, 5, day=11)
    response = client.post(CHECK_IN, headers=guru[2], json=payload(nonce))
    assert response.json()["detail"]["code"] in {"nonce_expired", "invalid_nonce"}


@pytest.mark.parametrize(("hour", "minute"), [(5, 59), (9, 1)])
def test_api29_di_luar_jam_absen(client, guru, clock, hour, minute):
    clock.now = wib(hour, minute)
    response = client.post(CHECK_IN, headers=guru[2], json=payload("apa-saja-" + "x" * 30))
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "outside_checkin_hours",
        "message": "Gagal: Absen masuk hanya pukul 06.00–09.00 WIB",
    }


def test_api29_wajah_belum_direkam(client, conn):
    _, _, headers = make_guru(conn)
    response = client.post(CHECK_IN, headers=headers, json=payload("x" * 40))
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "face_not_enrolled"


@pytest.mark.parametrize(
    ("override", "field"),
    [
        ({"latitude": 95}, "latitude"),
        ({"longitude": 181}, "longitude"),
        ({"accuracy_m": 0}, "accuracy_m"),
        ({"photo": "bukan base64!!"}, "photo"),
    ],
)
def test_api29_isian_tidak_valid(client, guru, override, field):
    body = {**payload(nonce_for(client, guru[2])), **override}
    response = client.post(CHECK_IN, headers=guru[2], json=body)
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == field


def test_api29_semua_percobaan_tercatat(client, session, guru):
    """SB9-NF-07 / BUILD_PLAN F-10: catat semua percobaan (gagal maupun berhasil)."""
    check_in(client, guru[2], point=FAR)
    check_in(client, guru[2], image="biden_2021.jpg")
    check_in(client, guru[2])
    reasons = [log["reason"] for log in audits(session, "teacher_checkin_failed")]
    assert reasons == ["outside_radius", "face_mismatch"]
    assert len(audits(session, "teacher_checkin")) == 1


def test_api29_foto_tidak_disimpan(client, session, guru):
    check_in(client, guru[2])
    for log in session.scalars(select(AuditLog.detail)):
        assert photo("obama_2012.jpg")[:40] not in (log or "")
    total = session.scalar(select(func.count()).select_from(TeacherAttendance))
    assert total == 1


# --- API-28 riwayat ----------------------------------------------------------------------------


def test_api28_riwayat_30_hari_terbaru_dulu(client, conn, guru, clock):
    _, teacher_id, headers = guru
    _, other_id, _ = make_guru(conn, name="Guru Lain")
    for day, status in ((1, "hadir"), (5, "terlambat"), (10, "hadir")):
        insert(
            conn,
            "teacher_attendances",
            teacher_id=teacher_id,
            date=date(2026, 12, day),
            check_in_at=datetime(2026, 12, day) - timedelta(minutes=30),
            status=status,
            method="face",
            source="online",
            client_event_id=f"e-{day}",
            distance_m=12.5,
        )
    insert(
        conn,
        "teacher_attendances",
        teacher_id=teacher_id,
        date=date(2026, 10, 1),
        check_in_at=datetime(2026, 9, 30, 23, 30),
        status="hadir",
        method="face",
        source="online",
        client_event_id="e-lama",
    )
    insert(
        conn,
        "teacher_attendances",
        teacher_id=other_id,
        date=date(2026, 12, 5),
        check_in_at=datetime(2026, 12, 4, 23, 30),
        status="hadir",
        method="face",
        source="online",
        client_event_id="e-lain",
    )
    body = client.get(HISTORY, headers=headers).json()
    assert body["date_from"] == "2026-11-12"
    assert body["date_to"] == "2026-12-11"
    assert [i["date"] for i in body["items"]] == ["2026-12-10", "2026-12-05", "2026-12-01"]
    assert body["items"][0] == {
        "date": "2026-12-10",
        "check_in_at": "2026-12-09T23:30:00Z",
        "status": "hadir",
        "distance_m": 12.5,
        "source": "online",
    }
    ranged = client.get(HISTORY, headers=headers, params={"date_from": "2026-12-04"}).json()
    assert [i["date"] for i in ranged["items"]] == ["2026-12-10", "2026-12-05"]


def test_api28_rentang_tidak_valid(client, guru):
    params = {"date_from": "2026-12-10", "date_to": "2026-12-01"}
    response = client.get(HISTORY, headers=guru[2], params=params)
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_date_range"
    long = client.get(
        HISTORY, headers=guru[2], params={"date_from": "2025-01-01", "date_to": "2026-12-01"}
    )
    assert long.status_code == 422
    assert long.json()["detail"]["code"] == "invalid_date_range"


# --- API-23 profil guru (S02) ------------------------------------------------------------------


def test_api23_profil_kelas_wali_status_dan_pengaturan(client, conn, guru):
    user_id, teacher_id, headers = guru
    insert(conn, "classrooms", name="4A", grade="4", homeroom_teacher_id=teacher_id)
    check_in(client, headers)
    body = client.get(ME, headers=headers).json()
    assert body["teacher"]["id"] == teacher_id
    assert body["teacher"]["full_name"] == "Budi Santoso"
    assert body["teacher"]["face_enrolled"] is True
    assert body["homeroom_classes"] == [{"id": body["homeroom_classes"][0]["id"], "name": "4A"}]
    assert body["today"]["checked_in"] is True
    assert body["today"]["attendance"]["status"] == "hadir"
    assert "nonce" not in body["today"]
    assert body["today"]["school"]["radius_m"] == 100


def test_api23_akun_guru_tanpa_profil(client, conn):
    user_id = make_user(conn, role="guru")
    headers = {"Authorization": f"Bearer {create_access_token(user_id=user_id, role='guru')}"}
    assert client.get(ME, headers=headers).status_code == 404


# --- cabang jarang (cakupan) -------------------------------------------------------------------


def test_get_now_utc():
    from app.core.clock import get_now as real_now

    assert real_now().utcoffset() == timedelta(0)


@pytest.mark.parametrize(
    ("override", "field", "message"),
    [
        ({"nonce": ""}, "nonce", "Gagal: Kolom ini wajib diisi"),
        ({"client_event_id": "x"}, "client_event_id", "Gagal: ID kejadian tidak valid"),
        (
            {"photo": base64.b64encode(b"\xff" * (1024 * 1024 + 1)).decode()},
            "photo",
            "Gagal: Foto terlalu besar (maks. 1 MB)",
        ),
    ],
)
def test_api29_isian_lain(client, guru, override, field, message):
    body = {**payload(nonce_for(client, guru[2])), **override}
    response = client.post(CHECK_IN, headers=guru[2], json=body)
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": message,
        "field": field,
    }


def test_api29_pengaturan_sekolah_belum_ada(session, conn, obama_embedding, clock):
    _, _, headers = make_guru(conn, obama_embedding)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_settings] = lambda: Settings(face_embedding_key=KEY)
    app.dependency_overrides[get_now] = clock
    response = TestClient(app).post(CHECK_IN, headers=headers, json=payload("x" * 40))
    assert response.status_code == 503


def test_api29_kunci_belum_diatur(client, guru):
    client.app.dependency_overrides[get_settings] = lambda: Settings(face_embedding_key=None)
    response = check_in(client, guru[2])
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "face_service_unavailable"


def test_api29_sampel_rusak_dianggap_belum_direkam(client, conn, guru):
    conn.exec_driver_sql(
        f"UPDATE teacher_face_samples SET embedding = 'v1:rusak' WHERE teacher_id = {guru[1]}"
    )
    response = check_in(client, guru[2])
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "face_not_enrolled"


def test_api29_model_hilang_503(client, guru, monkeypatch):
    from sb9_ml.assets import ModelFileError

    def missing(*_args, **_kwargs):
        raise ModelFileError("model tidak ditemukan")

    monkeypatch.setattr(sb9_ml, "verify", missing)
    response = check_in(client, guru[2])
    assert response.status_code == 503


def test_api29_dua_permintaan_bersamaan_satu_tersimpan(client, session, guru, monkeypatch):
    """Permintaan kedua lolos cek "sudah absen" lalu ditolak UNIQUE (teacher_id, date)."""
    from app.services import attendance

    assert check_in(client, guru[2]).status_code == 201
    nonce = nonce_for_forced(client, session, guru)
    monkeypatch.setattr(attendance, "today_attendance", lambda *_args: None)
    response = client.post(CHECK_IN, headers=guru[2], json=payload(nonce))
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "already_checked_in"
    assert len(attendances(session, guru[1])) == 1


def nonce_for_forced(client, session, guru) -> str:
    """Nonce baru walau sudah absen (meniru permintaan yang dibuka sebelum absen pertama)."""
    from app.services.attendance import issue_nonce

    return issue_nonce(session, guru[1], date(2026, 12, 11), wib(6, 46)).nonce
