"""F-07: pengaturan sekolah — API-20/21 (SB9-F-01, SB9-F-02, SB9-F-07; C300 3.2 school_settings).

Batas nilai dari C200: radius ≤ 100 m, kemiripan wajah ≥ 0,60, liveness ≥ 0,50 (AGENTS.md 6.2).
"""

from __future__ import annotations

import json
import time

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import AuditLog, SchoolSetting
from tests.factories import auth_headers, insert

URL = "/api/admin/settings"

SEEDED = {
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.218542,
    "longitude": 112.783415,
    "teacher_checkin_start": "06:00",
    "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00",
    "student_late_after": "07:00",
}

VALID = {
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.2405,
    "longitude": 112.7372,
    "radius_m": 80,
    "max_accuracy_m": 50,
    "teacher_checkin_start": "05:30",
    "teacher_checkin_end": "08:30",
    "teacher_late_after": "06:45",
    "student_late_after": "07:00",
    "face_threshold": 0.65,
    "liveness_threshold": 0.55,
    "max_sync_age_hours": 12,
    "timezone": "Asia/Jakarta",
}


@pytest.fixture
def settings_row(conn) -> None:
    insert(conn, "school_settings", id=1, **SEEDED)


@pytest.fixture
def admin(conn) -> dict[str, str]:
    return auth_headers(conn, "admin")


def put(client, headers, **overrides):
    return client.put(URL, headers=headers, json={**VALID, **overrides})


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id))
    return [{"actor": r.actor_user_id, **json.loads(r.detail)} for r in rows]


# --- hak akses ---------------------------------------------------------------------------------


@pytest.mark.parametrize(("role", "status"), [("admin", 200), ("kepsek", 200), ("guru", 403)])
def test_api20_admin_dan_kepsek_boleh_membaca(api_client, conn, settings_row, role, status):
    assert api_client.get(URL, headers=auth_headers(conn, role)).status_code == status


@pytest.mark.parametrize("role", ["kepsek", "guru"])
def test_api21_hanya_admin_yang_mengubah(api_client, conn, settings_row, role):
    assert put(api_client, auth_headers(conn, role)).status_code == 403


# --- API-20 ------------------------------------------------------------------------------------


def test_api20_isi_pengaturan_bawaan_c200_dan_batas(api_client, settings_row, admin):
    body = api_client.get(URL, headers=admin).json()
    assert body["school_name"] == "SD Bahari Muhammadiyah 9"
    assert body["latitude"] == pytest.approx(-7.218542)
    assert body["longitude"] == pytest.approx(112.783415)
    # Bawaan kolom = C200 (D-16): radius 100 m, wajah 0,60, liveness 0,50.
    assert body["radius_m"] == 100
    assert body["face_threshold"] == pytest.approx(0.60)
    assert body["liveness_threshold"] == pytest.approx(0.50)
    assert body["max_accuracy_m"] == 100
    assert body["max_sync_age_hours"] == 24
    assert body["unscanned_default_status"] == "alpa"
    assert body["timezone"] == "Asia/Jakarta"
    assert body["teacher_checkin_start"] == "06:00"
    assert body["updated_at"].endswith("Z")
    # Batas dikirim server agar frontend tidak menulis angka C200 sendiri.
    assert body["limits"]["radius_m"] == {"min": 10, "max": 100}
    assert body["limits"]["face_threshold"] == {"min": 0.6, "max": 0.99}
    assert body["limits"]["liveness_threshold"] == {"min": 0.5, "max": 0.99}
    assert body["limits"]["max_accuracy_m"] == {"min": 5, "max": 100}
    assert body["limits"]["max_sync_age_hours"] == {"min": 1, "max": 72}
    zones = [z["value"] for z in body["timezones"]]
    assert zones == ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]
    assert body["timezones"][0]["label"] == "WIB (Asia/Jakarta)"


def test_api20_belum_disiapkan_404(api_client, admin):
    response = api_client.get(URL, headers=admin)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "settings_not_found"


# --- API-21 berhasil ---------------------------------------------------------------------------


def test_api21_simpan_dan_tercatat(api_client, session, settings_row, admin):
    response = put(api_client, admin)
    assert response.status_code == 200, response.text
    body = response.json()
    for key, value in VALID.items():
        assert body[key] == (pytest.approx(value) if isinstance(value, float) else value), key

    row = session.get(SchoolSetting, 1)
    session.refresh(row)
    assert row.radius_m == 80
    assert row.face_threshold == pytest.approx(0.65)

    [log] = audits(session, "settings_updated")
    assert log["changes"]["radius_m"] == [100, 80]
    assert log["changes"]["face_threshold"] == [0.6, 0.65]
    assert log["changes"]["teacher_checkin_start"] == ["06:00", "05:30"]
    assert log["changes"]["latitude"] == [-7.218542, -7.2405]
    assert "school_name" not in log["changes"]  # tidak berubah
    assert "ip" in log and "user_agent" in log


def test_api21_tanpa_perubahan_tidak_dicatat(api_client, session, settings_row, admin):
    put(api_client, admin)
    put(api_client, admin)
    assert len(audits(session, "settings_updated")) == 1


@pytest.mark.parametrize(
    "overrides",
    [
        {"radius_m": 100, "face_threshold": 0.6, "liveness_threshold": 0.5},  # tepat di batas C200
        {"radius_m": 10, "face_threshold": 0.99, "liveness_threshold": 0.99},
        {"max_accuracy_m": 5, "max_sync_age_hours": 72},
        {"teacher_late_after": "05:30"},  # boleh sama dengan jam buka
        {"teacher_late_after": "08:30"},  # boleh sama dengan jam tutup
        {"timezone": "Asia/Makassar"},
        {"latitude": -90, "longitude": 180},
    ],
)
def test_api21_nilai_batas_diterima(api_client, settings_row, admin, overrides):
    assert put(api_client, admin, **overrides).status_code == 200


def test_api21_nama_dan_jam_dirapikan(api_client, settings_row, admin):
    body = put(api_client, admin, school_name="  SD Bahari  ", student_late_after="7:05").json()
    assert body["school_name"] == "SD Bahari"
    assert body["student_late_after"] == "07:05"


def test_api21_simpan_maksimal_1_detik(api_client, settings_row, admin):
    """SB9-F-06: simpan pengaturan ≤ 1 detik."""
    durations = []
    for radius in range(50, 60):
        start = time.perf_counter()
        assert put(api_client, admin, radius_m=radius).status_code == 200
        durations.append(time.perf_counter() - start)
    assert max(durations) <= 1.0


# --- API-21 ditolak ----------------------------------------------------------------------------


MSG_RADIUS = "Gagal: Radius harus antara 10 dan 100 meter"
MSG_FACE = "Gagal: Ambang kemiripan wajah harus antara 0,60 dan 0,99"
MSG_LIVENESS = "Gagal: Ambang liveness harus antara 0,50 dan 0,99"
MSG_ACCURACY = "Gagal: Batas akurasi GPS harus antara 5 dan 100 meter"
MSG_SYNC = "Gagal: Batas umur absen offline harus antara 1 dan 72 jam"
MSG_ZERO = "Gagal: Koordinat 0, 0 bukan lokasi sekolah. Isi titik sekolah yang benar"
MSG_TIME = "Gagal: Format jam harus JJ:MM, mis. 07:00"
MSG_END = "Gagal: Jam tutup absen guru harus setelah jam buka"
MSG_LATE = "Gagal: Batas terlambat guru harus di antara jam buka dan jam tutup absen"


@pytest.mark.parametrize(
    ("overrides", "field", "message"),
    [
        # Batas C200 (BUILD_PLAN F-07: "radius > 100 m, ambang wajah < 0,60" ditolak).
        ({"radius_m": 101}, "radius_m", MSG_RADIUS),
        ({"radius_m": 9}, "radius_m", MSG_RADIUS),
        ({"radius_m": 50.5}, "radius_m", "Gagal: Radius harus bilangan bulat"),
        ({"face_threshold": 0.59}, "face_threshold", MSG_FACE),
        ({"face_threshold": 1}, "face_threshold", MSG_FACE),
        ({"liveness_threshold": 0.49}, "liveness_threshold", MSG_LIVENESS),
        ({"max_accuracy_m": 101}, "max_accuracy_m", MSG_ACCURACY),
        ({"max_accuracy_m": 4}, "max_accuracy_m", MSG_ACCURACY),
        ({"max_sync_age_hours": 0}, "max_sync_age_hours", MSG_SYNC),
        ({"max_sync_age_hours": 73}, "max_sync_age_hours", MSG_SYNC),
        # Koordinat.
        ({"latitude": 90.1}, "latitude", "Gagal: Lintang harus antara -90 dan 90"),
        ({"longitude": -180.5}, "longitude", "Gagal: Bujur harus antara -180 dan 180"),
        ({"latitude": 0, "longitude": 0}, "latitude", MSG_ZERO),
        # Jam.
        ({"teacher_checkin_start": "25:00"}, "teacher_checkin_start", MSG_TIME),
        ({"teacher_checkin_end": "8.30"}, "teacher_checkin_end", MSG_TIME),
        ({"student_late_after": "07:60"}, "student_late_after", MSG_TIME),
        ({"teacher_checkin_end": "05:30"}, "teacher_checkin_end", MSG_END),
        ({"teacher_late_after": "05:00"}, "teacher_late_after", MSG_LATE),
        ({"teacher_late_after": "09:00"}, "teacher_late_after", MSG_LATE),
        # Lain-lain.
        ({"school_name": " "}, "school_name", "Gagal: Kolom ini wajib diisi"),
        ({"school_name": "x" * 161}, "school_name", "Gagal: Nama sekolah maksimal 160 karakter"),
        ({"timezone": "Europe/London"}, "timezone", "Gagal: Zona waktu harus WIB, WITA, atau WIT"),
        ({"radius_m": None}, "radius_m", "Gagal: Kolom ini wajib diisi"),
        ({"latitude": None}, "latitude", "Gagal: Kolom ini wajib diisi"),
        ({"longitude": None}, "longitude", "Gagal: Kolom ini wajib diisi"),
        ({"teacher_checkin_start": ""}, "teacher_checkin_start", "Gagal: Kolom ini wajib diisi"),
        ({"timezone": ""}, "timezone", "Gagal: Kolom ini wajib diisi"),
        ({"face_threshold": None}, "face_threshold", "Gagal: Kolom ini wajib diisi"),
    ],
)
def test_api21_nilai_di_luar_batas_ditolak(
    api_client, session, settings_row, admin, overrides, field, message
):
    response = put(api_client, admin, **overrides)
    assert response.status_code == 422
    expected = {"code": "invalid_field", "message": message, "field": field}
    assert response.json()["detail"] == expected
    # Tidak ada yang tersimpan atau tercatat.
    row = session.get(SchoolSetting, 1)
    session.refresh(row)
    assert row.radius_m == 100
    assert audits(session, "settings_updated") == []


def test_api21_kolom_hilang_atau_asing_422(api_client, settings_row, admin):
    body = {k: v for k, v in VALID.items() if k != "radius_m"}
    response = api_client.put(URL, headers=admin, json=body)
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == "radius_m"
    # Status siswa yang tidak dipindai tidak diubah lewat API-21 (D-38).
    assert put(api_client, admin, unscanned_default_status="hadir").status_code == 422


def test_api21_bukan_angka_422(api_client, settings_row, admin):
    assert put(api_client, admin, radius_m="seratus").status_code == 422


def test_api21_belum_disiapkan_404(api_client, admin):
    response = put(api_client, admin)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "settings_not_found"


def test_api21_zona_waktu_baru_dipakai_log_audit(api_client, settings_row, admin):
    """Zona waktu pengaturan dipakai API-22 untuk menampilkan waktu (D-20)."""
    put(api_client, admin, timezone="Asia/Jayapura")
    body = api_client.get("/api/admin/audit-logs", headers=admin).json()
    assert body["timezone"] == "Asia/Jayapura"
