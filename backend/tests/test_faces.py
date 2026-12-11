"""F-09: pendaftaran wajah guru — API-25/26 (guru sendiri), API-08/09 (Admin TU).

SB9-F-09 (rekam ≤ 3 detik), SB9-F-02, SB9-NF-05 (embedding terenkripsi AES-256, foto tidak
disimpan). Memakai paket ML asli dan foto uji publik (python -m sb9_ml.download --test-data).
"""

from __future__ import annotations

import base64
import builtins
import json
import os
import tempfile
import time
from pathlib import Path

import pytest
import sb9_ml
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import Settings, get_settings
from app.core.jwt import create_access_token
from app.db.models import AuditLog, TeacherFaceSample, TeacherProfile
from app.main import create_app
from tests.factories import insert, make_user

PHOTOS = Path(__file__).resolve().parents[2] / "ml" / "tests" / "data"
KEY = base64.b64encode(bytes(range(32))).decode()
SETTINGS_ROW = {
    "id": 1,
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.218542,
    "longitude": 112.783415,
    "teacher_checkin_start": "06:00",
    "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00",
    "student_late_after": "07:00",
}
ENROLL = "/api/teacher/face/enroll"
OWN_FACE = "/api/teacher/face"


def photo(name: str) -> str:
    path = PHOTOS / name
    if not path.exists():
        pytest.fail(f"{path} belum ada. Jalankan di ml/: python -m sb9_ml.download --test-data")
    return base64.b64encode(path.read_bytes()).decode()


OBAMA = ["obama_2005.jpg", "obama_2012.jpg", "obama_2012.jpg"]
BIDEN = ["biden_2013.jpg", "biden_2021.jpg", "biden_2021.jpg"]


def body(names: list[str]) -> dict:
    return {"photos": [photo(n) for n in names]}


def make_client(session: Session, key: str | None = KEY) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_settings] = lambda: Settings(face_embedding_key=key)
    return TestClient(app)


@pytest.fixture
def client(session: Session, conn) -> TestClient:
    insert(conn, "school_settings", **SETTINGS_ROW)
    return make_client(session)


def make_guru(conn, name: str = "Budi Santoso") -> tuple[int, dict[str, str]]:
    user_id = make_user(conn, role="guru", full_name=name)
    teacher_id = insert(conn, "teacher_profiles", user_id=user_id, nip=f"NIP-{user_id}")
    token = create_access_token(user_id=user_id, role="guru")
    return teacher_id, {"Authorization": f"Bearer {token}"}


def headers(conn, role: str) -> dict[str, str]:
    user_id = make_user(conn, role=role)
    return {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}


def samples(session: Session, teacher_id: int) -> list[TeacherFaceSample]:
    stmt = select(TeacherFaceSample).where(TeacherFaceSample.teacher_id == teacher_id)
    return list(session.scalars(stmt.order_by(TeacherFaceSample.id)))


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id))
    return [{"actor": r.actor_user_id, **json.loads(r.detail)} for r in rows]


def profile(session: Session, teacher_id: int) -> TeacherProfile:
    row = session.get(TeacherProfile, teacher_id)
    session.refresh(row)
    return row


# --- hak akses ---------------------------------------------------------------------------------


@pytest.mark.parametrize("role", ["admin"])  # Kepala Sekolah boleh (punya profil NIP)
def test_api25_26_hanya_guru(client, conn, role):
    assert client.post(ENROLL, headers=headers(conn, role), json={"photos": []}).status_code == 403
    assert client.delete(OWN_FACE, headers=headers(conn, role)).status_code == 403


@pytest.mark.parametrize("role", ["kepsek", "guru"])
def test_api08_09_hanya_admin(client, conn, role):
    teacher_id, _ = make_guru(conn)
    url = f"/api/admin/teachers/{teacher_id}/face"
    assert client.post(url, headers=headers(conn, role), json={"photos": []}).status_code == 403
    assert client.delete(url, headers=headers(conn, role)).status_code == 403


def test_akun_guru_tanpa_profil_ditolak(client, conn):
    response = client.post(ENROLL, headers=headers(conn, "guru"), json=body(OBAMA))
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "teacher_profile_not_found"


# --- API-25 rekam wajah sendiri ----------------------------------------------------------------


def test_api25_rekam_wajah_mengubah_face_enrolled(client, conn, session):
    teacher_id, guru = make_guru(conn)
    response = client.post(ENROLL, headers=guru, json=body(OBAMA))
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["face_enrolled"] is True
    assert data["samples"] == 3
    assert data["face_enrolled_at"].endswith("Z")
    assert data["message"] == "Berhasil: Data wajah tersimpan"
    row = profile(session, teacher_id)
    assert row.face_enrolled is True
    assert row.face_enrolled_at is not None


def test_api25_embedding_terenkripsi_dan_terikat_ke_guru(client, conn, session):
    """SB9-NF-05: hanya embedding AES-256-GCM; tidak bisa dibaca dengan data terkait guru lain."""
    teacher_id, guru = make_guru(conn)
    client.post(ENROLL, headers=guru, json=body(OBAMA))
    rows = samples(session, teacher_id)
    assert len(rows) == 3
    key = base64.b64decode(KEY)
    for row in rows:
        assert row.embedding.startswith("v1:")
        assert len(row.embedding) == 3 + 720  # base64(12 + 512 + 16 byte), bukan foto
        vector = sb9_ml.decrypt_embedding(
            row.embedding, key, associated_data=f"teacher:{teacher_id}".encode()
        )
        assert vector.shape == (128,)
        with pytest.raises(sb9_ml.DecryptionError):
            sb9_ml.decrypt_embedding(row.embedding, key, associated_data=b"teacher:999999")


def test_api25_foto_tidak_tersimpan_di_disk_maupun_database(client, conn, session, monkeypatch):
    """BUILD_PLAN F-09: foto hanya di memori selama diproses."""
    teacher_id, guru = make_guru(conn)
    sb9_ml.warm_up()  # model dibaca sebelum penjaga dipasang
    payload = body(OBAMA)
    written: list[str] = []
    real_open, real_os_open = builtins.open, os.open

    def guarded_open(file, mode="r", *args, **kwargs):
        if any(flag in mode for flag in "wax+"):
            written.append(str(file))
        return real_open(file, mode, *args, **kwargs)

    def guarded_os_open(path, flags, *args, **kwargs):
        if flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT):
            written.append(str(path))
        return real_os_open(path, flags, *args, **kwargs)

    def no_temp(*args, **kwargs):
        written.append("tempfile")
        raise AssertionError("tidak boleh membuat file sementara")

    monkeypatch.setattr(builtins, "open", guarded_open)
    monkeypatch.setattr(os, "open", guarded_os_open)
    for name in ("mkstemp", "NamedTemporaryFile", "TemporaryFile", "SpooledTemporaryFile"):
        monkeypatch.setattr(tempfile, name, no_temp)
    response = client.post(ENROLL, headers=guru, json=payload)
    monkeypatch.undo()
    assert response.status_code == 200, response.text
    assert written == []
    # Di database hanya teks terenkripsi; tidak ada byte JPEG (FFD8FF) atau base64 foto.
    for row in samples(session, teacher_id):
        raw = base64.b64decode(row.embedding[3:])
        assert b"\xff\xd8\xff" not in raw
        assert payload["photos"][0][:40] not in row.embedding


def test_api25_rekam_maksimal_3_detik(client, conn):
    """SB9-F-09: simpan vektor biometrik terenkripsi ≤ 3 detik."""
    sb9_ml.warm_up()
    _, guru = make_guru(conn)
    payload = body(OBAMA)
    start = time.perf_counter()
    response = client.post(ENROLL, headers=guru, json=payload)
    assert response.status_code == 200
    assert time.perf_counter() - start <= 3.0


def test_api25_rekam_ulang_mengganti_sampel_lama(client, conn, session):
    teacher_id, guru = make_guru(conn)
    client.post(ENROLL, headers=guru, json=body(OBAMA))
    first = [r.id for r in samples(session, teacher_id)]
    client.post(
        ENROLL, headers=guru, json=body(["obama_2012.jpg", "obama_2005.jpg", "obama_2005.jpg"])
    )
    second = [r.id for r in samples(session, teacher_id)]
    assert len(second) == 3
    assert not set(first) & set(second)


def test_api25_tercatat_tanpa_embedding(client, conn, session):
    teacher_id, guru = make_guru(conn)
    client.post(ENROLL, headers=guru, json=body(OBAMA))
    [log] = audits(session, "face_enrolled")
    assert log["teacher_id"] == teacher_id
    assert log["by"] == "guru"
    assert log["samples"] == 3
    assert all(0.5 <= value <= 1 for value in log["liveness"])
    assert "embedding" not in json.dumps(log)
    assert "ip" in log and "user_agent" in log


@pytest.mark.parametrize(
    ("names", "code", "message"),
    [
        (
            ["real_T1.jpg", "spoof_F1.jpg", "real_T1.jpg"],
            "liveness_failed",
            "Gagal: Foto 2: Wajah terindikasi foto atau layar. "
            "Gunakan wajah asli langsung di depan kamera.",
        ),
        (
            ["biden_2021.jpg", "biden_2013.jpg", "harris_2021.jpg"],
            "faces_inconsistent",
            "Gagal: Foto-foto yang diambil bukan orang yang sama. Ulangi rekam wajah.",
        ),
    ],
)
def test_api25_wajah_tidak_valid_ditolak(client, conn, session, names, code, message):
    teacher_id, guru = make_guru(conn)
    response = client.post(ENROLL, headers=guru, json=body(names))
    assert response.status_code == 422
    assert response.json()["detail"] == {"code": code, "message": message, "field": "photos"}
    assert samples(session, teacher_id) == []
    assert profile(session, teacher_id).face_enrolled is False
    [log] = audits(session, "face_enroll_failed")
    assert log["reason"] == code


def test_api25_tanpa_wajah_ditolak(client, conn):
    import io

    from PIL import Image

    buffer = io.BytesIO()
    Image.new("RGB", (640, 480), (90, 90, 90)).save(buffer, format="JPEG")
    blank = base64.b64encode(buffer.getvalue()).decode()
    _, guru = make_guru(conn)
    response = client.post(ENROLL, headers=guru, json={"photos": [blank, blank, blank]})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "no_face"
    assert detail["message"].startswith("Gagal: Foto 1: Wajah tidak terdeteksi")


@pytest.mark.parametrize(
    ("photos", "message"),
    [
        ([], "Gagal: Kirim 3 sampai 5 foto wajah"),
        (["a", "b"], "Gagal: Kirim 3 sampai 5 foto wajah"),
        (["a"] * 6, "Gagal: Kirim 3 sampai 5 foto wajah"),
        (
            ["bukan base64!!", "x", "y"],
            "Gagal: Foto 1: Gambar tidak bisa dibaca. Ambil ulang foto wajah.",
        ),
    ],
)
def test_api25_isian_foto_tidak_valid(client, conn, photos, message):
    _, guru = make_guru(conn)
    response = client.post(ENROLL, headers=guru, json={"photos": photos})
    assert response.status_code == 422
    assert response.json()["detail"]["message"] == message
    assert response.json()["detail"]["field"] == "photos"


def test_api25_menerima_data_url(client, conn):
    _, guru = make_guru(conn)
    photos = [f"data:image/jpeg;base64,{photo(n)}" for n in OBAMA]
    assert client.post(ENROLL, headers=guru, json={"photos": photos}).status_code == 200


def test_api25_foto_terlalu_besar(client, conn):
    _, guru = make_guru(conn)
    big = base64.b64encode(b"\xff" * (1024 * 1024 + 1)).decode()
    response = client.post(ENROLL, headers=guru, json={"photos": [photo(OBAMA[0]), big, big]})
    assert response.status_code == 422
    assert response.json()["detail"]["message"] == "Gagal: Foto 2 terlalu besar (maks. 1 MB)"


def test_permintaan_terlalu_besar_ditolak_413(client, conn):
    _, guru = make_guru(conn)
    response = client.post(
        ENROLL,
        headers={**guru, "Content-Type": "application/json"},
        content=b" " * (9 * 1024 * 1024),
    )
    assert response.status_code == 413
    assert response.json()["detail"]["code"] == "request_too_large"


def test_api25_wajah_sudah_terdaftar_untuk_guru_lain(client, conn, session):
    """Satu orang tidak boleh memakai wajahnya untuk dua akun guru (mencegah absen titip)."""
    first_id, first = make_guru(conn, "Guru Pertama")
    second_id, second = make_guru(conn, "Guru Kedua")
    assert client.post(ENROLL, headers=first, json=body(OBAMA)).status_code == 200
    response = client.post(ENROLL, headers=second, json=body(OBAMA))
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "face_registered_elsewhere",
        "message": "Gagal: Wajah ini sudah terdaftar untuk guru lain. Hubungi Admin TU.",
    }
    assert samples(session, second_id) == []
    [log] = audits(session, "face_enroll_failed")
    assert log["reason"] == "face_registered_elsewhere"
    assert log["matched_teacher_id"] == first_id
    # Orang lain (Biden) tetap bisa mendaftar.
    assert client.post(ENROLL, headers=second, json=body(BIDEN)).status_code == 200


def test_api25_sampel_rusak_guru_lain_tidak_menghalangi(client, conn, session):
    other_id, _ = make_guru(conn, "Guru Lama")
    insert(conn, "teacher_face_samples", teacher_id=other_id, embedding="v1:rusak")
    _, guru = make_guru(conn)
    assert client.post(ENROLL, headers=guru, json=body(OBAMA)).status_code == 200


def test_api25_kunci_belum_diatur_503(session, conn):
    insert(conn, "school_settings", **SETTINGS_ROW)
    _, guru = make_guru(conn)
    response = make_client(session, key=None).post(ENROLL, headers=guru, json=body(OBAMA))
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "face_service_unavailable"


def test_api25_ambang_dari_pengaturan_sekolah(client, conn, session):
    """Ambang liveness dinaikkan Admin TU (F-07) → wajah dengan skor ±0,90 ditolak."""
    conn.exec_driver_sql("UPDATE school_settings SET liveness_threshold = 0.95 WHERE id = 1")
    _, guru = make_guru(conn)
    response = client.post(ENROLL, headers=guru, json=body(["obama_2005.jpg"] * 3))
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "liveness_failed"


# --- API-26 hapus wajah sendiri ----------------------------------------------------------------


def test_api26_hapus_wajah_sendiri(client, conn, session):
    teacher_id, guru = make_guru(conn)
    client.post(ENROLL, headers=guru, json=body(OBAMA))
    response = client.delete(OWN_FACE, headers=guru)
    assert response.status_code == 200
    assert response.json() == {"message": "Berhasil: Data wajah dihapus"}
    assert samples(session, teacher_id) == []
    row = profile(session, teacher_id)
    assert row.face_enrolled is False and row.face_enrolled_at is None
    [log] = audits(session, "face_deleted")
    assert log["teacher_id"] == teacher_id and log["by"] == "guru" and log["samples"] == 3


def test_api26_belum_ada_wajah_404(client, conn):
    _, guru = make_guru(conn)
    response = client.delete(OWN_FACE, headers=guru)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "face_not_enrolled"


# --- API-08 / API-09 oleh Admin TU -------------------------------------------------------------


def test_api08_admin_merekam_wajah_guru(client, conn, session):
    teacher_id, _ = make_guru(conn)
    admin = headers(conn, "admin")
    response = client.post(
        f"/api/admin/teachers/{teacher_id}/face", headers=admin, json=body(OBAMA)
    )
    assert response.status_code == 200, response.text
    assert profile(session, teacher_id).face_enrolled is True
    [log] = audits(session, "face_enrolled")
    assert log["by"] == "admin" and log["teacher_id"] == teacher_id
    # Daftar guru (API-04) ikut menampilkan status wajah.
    listed = client.get("/api/admin/teachers", headers=admin).json()["items"]
    assert next(t for t in listed if t["id"] == teacher_id)["face_enrolled"] is True


def test_api09_admin_mereset_wajah_guru(client, conn, session):
    teacher_id, guru = make_guru(conn)
    client.post(ENROLL, headers=guru, json=body(OBAMA))
    admin = headers(conn, "admin")
    response = client.delete(f"/api/admin/teachers/{teacher_id}/face", headers=admin)
    assert response.status_code == 200
    assert samples(session, teacher_id) == []
    assert profile(session, teacher_id).face_enrolled is False
    [log] = audits(session, "face_deleted")
    assert log["by"] == "admin"
    again = client.delete(f"/api/admin/teachers/{teacher_id}/face", headers=admin)
    assert again.status_code == 404


@pytest.mark.parametrize("method", ["post", "delete"])
def test_api08_09_guru_tidak_ada_404(client, conn, method):
    admin = headers(conn, "admin")
    kwargs = {"json": body(OBAMA)} if method == "post" else {}
    response = getattr(client, method)("/api/admin/teachers/999999/face", headers=admin, **kwargs)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "teacher_not_found"


# --- layanan wajah tidak siap ------------------------------------------------------------------


def test_api25_pengaturan_sekolah_belum_ada_503(session, conn):
    _, guru = make_guru(conn)
    response = make_client(session).post(ENROLL, headers=guru, json=body(OBAMA))
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "face_service_unavailable"


def test_api25_model_hilang_503(client, conn, monkeypatch):
    from sb9_ml.assets import ModelFileError

    def missing(*_args, **_kwargs):
        raise ModelFileError("face_detection_yunet_2023mar.onnx tidak ditemukan")

    monkeypatch.setattr(sb9_ml, "enroll_samples", missing)
    _, guru = make_guru(conn)
    response = client.post(ENROLL, headers=guru, json=body(OBAMA))
    assert response.status_code == 503
    assert (
        response.json()["detail"]["message"] == "Gagal: Layanan wajah belum siap. Hubungi Admin TU."
    )


def test_model_dimuat_saat_aplikasi_mulai(monkeypatch):
    calls = []
    monkeypatch.setattr(sb9_ml, "warm_up", lambda: calls.append("muat"))
    with TestClient(create_app()) as started:
        assert started.get("/api/health").status_code == 200
    assert calls == ["muat"]


def test_aplikasi_tetap_jalan_bila_model_gagal_dimuat(monkeypatch, caplog):
    def broken():
        raise RuntimeError("model hilang")

    monkeypatch.setattr(sb9_ml, "warm_up", broken)
    with TestClient(create_app()) as started:
        assert started.get("/api/health").status_code == 200
    assert "Model wajah belum dimuat" in caplog.text
