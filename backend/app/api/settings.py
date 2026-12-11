"""ADMIN: Pengaturan sekolah (/api/admin/settings) — API-20/21, SB9-F-01, SB9-F-02, SB9-F-07.

- Satu baris `school_settings` (id = 1) dibuat oleh seed; API ini hanya membaca dan mengubahnya.
- Batas C200 (radius ≤ 100 m, kemiripan wajah ≥ 0,60, liveness ≥ 0,50) ada di
  `app/core/settings_limits.py` dan ikut dikirim di API-20 agar frontend memakai angka yang sama.
- Setiap perubahan dicatat di log audit sebagai `{kolom: [lama, baru]}` (SB9-NF-07).
"""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.api.common import MSG_REQUIRED, clean_text, invalid, saving
from app.api.deps import get_db, require_api
from app.api.schemas import Text, UtcDateTime
from app.core.errors import api_error
from app.core.settings_limits import LIMITS, TIMEZONES, Range
from app.db.models import SchoolSetting, User
from app.services.audit import record_audit, request_info

router = APIRouter(prefix="/admin/settings", tags=["admin"])

MAX_SCHOOL_NAME = 160  # school_settings.school_name VARCHAR(160)
TIME_PATTERN = re.compile(r"([01]?\d|2[0-3]):([0-5]\d)")
MSG_TIME = "Gagal: Format jam harus JJ:MM, mis. 07:00"

# Nama kolom angka → (nama di pesan, satuan, bilangan bulat?).
NUMBER_FIELDS: dict[str, tuple[str, str, bool]] = {
    "radius_m": ("Radius", " meter", True),
    "max_accuracy_m": ("Batas akurasi GPS", " meter", True),
    "face_threshold": ("Ambang kemiripan wajah", "", False),
    "liveness_threshold": ("Ambang liveness", "", False),
    "max_sync_age_hours": ("Batas umur absen offline", " jam", True),
}
TIME_FIELDS = (
    "teacher_checkin_start",
    "teacher_checkin_end",
    "teacher_late_after",
    "student_late_after",
)


class SettingsUpdate(BaseModel):
    """API-21: semua kolom yang bisa diubah wajib dikirim (PUT). Kolom kosong → pesan per kolom."""

    model_config = ConfigDict(extra="forbid")

    school_name: Text | None = None
    latitude: float | None = None
    longitude: float | None = None
    radius_m: float | None = None
    max_accuracy_m: float | None = None
    teacher_checkin_start: Text | None = None
    teacher_checkin_end: Text | None = None
    teacher_late_after: Text | None = None
    student_late_after: Text | None = None
    face_threshold: float | None = None
    liveness_threshold: float | None = None
    max_sync_age_hours: float | None = None
    timezone: Text | None = None
    # Penutupan otomatis sesi absensi siswa. Tidak dikirim = tidak diubah.
    session_auto_close_enabled: bool | None = None
    session_auto_close_time: Text | None = None


class LimitOut(BaseModel):
    min: float
    max: float


class TimezoneOut(BaseModel):
    value: str
    label: str


class SettingsOut(BaseModel):
    school_name: str
    latitude: float
    longitude: float
    radius_m: int
    max_accuracy_m: int
    teacher_checkin_start: str
    teacher_checkin_end: str
    teacher_late_after: str
    student_late_after: str
    face_threshold: float
    liveness_threshold: float
    unscanned_default_status: str
    max_sync_age_hours: int
    timezone: str
    session_auto_close_enabled: bool
    session_auto_close_time: str
    updated_at: UtcDateTime
    limits: dict[str, LimitOut]
    timezones: list[TimezoneOut]


# --- validasi ----------------------------------------------------------------------------------


def _format(value: float, decimals: bool) -> str:
    return f"{value:.2f}".replace(".", ",") if decimals else f"{value:g}"


def _range_message(field: str) -> str:
    label, unit, whole = NUMBER_FIELDS[field]
    limit: Range = LIMITS[field]
    low, high = _format(limit.min, not whole), _format(limit.max, not whole)
    return f"Gagal: {label} harus antara {low} dan {high}{unit}"


def _number(field: str, value: float | None) -> float:
    """SB9-F-01/02/07: angka wajib, dalam batas C200 (`settings_limits`)."""
    if value is None:
        raise invalid(field, MSG_REQUIRED)
    label, _unit, whole = NUMBER_FIELDS[field]
    if whole and not float(value).is_integer():
        raise invalid(field, f"Gagal: {label} harus bilangan bulat")
    limit = LIMITS[field]
    if not limit.min <= value <= limit.max:
        raise invalid(field, _range_message(field))
    return int(value) if whole else float(value)


def _coordinates(latitude: float | None, longitude: float | None) -> tuple[float, float]:
    """SB9-F-01, SB9-C-03: titik pusat sekolah untuk radius absen."""
    if latitude is None:
        raise invalid("latitude", MSG_REQUIRED)
    if longitude is None:
        raise invalid("longitude", MSG_REQUIRED)
    if not -90 <= latitude <= 90:
        raise invalid("latitude", "Gagal: Lintang harus antara -90 dan 90")
    if not -180 <= longitude <= 180:
        raise invalid("longitude", "Gagal: Bujur harus antara -180 dan 180")
    if latitude == 0 and longitude == 0:
        raise invalid(
            "latitude", "Gagal: Koordinat 0, 0 bukan lokasi sekolah. Isi titik sekolah yang benar"
        )
    return float(latitude), float(longitude)


def _time(field: str, value: str | None) -> str:
    """Jam `HH:MM` waktu sekolah (SB9-D-08, D-20); "7:05" dirapikan menjadi "07:05"."""
    text = (value or "").strip()
    if not text:
        raise invalid(field, MSG_REQUIRED)
    match = TIME_PATTERN.fullmatch(text)
    if not match:
        raise invalid(field, MSG_TIME)
    return f"{int(match.group(1)):02d}:{match.group(2)}"


def _validated(body: SettingsUpdate) -> dict[str, object]:
    """Isian API-21 yang sudah diperiksa, urut seperti formulir; berhenti di kolom salah pertama."""
    values: dict[str, object] = {
        "school_name": clean_text(
            body.school_name,
            "school_name",
            max_length=MAX_SCHOOL_NAME,
            too_long=f"Gagal: Nama sekolah maksimal {MAX_SCHOOL_NAME} karakter",
        )
    }
    values["latitude"], values["longitude"] = _coordinates(body.latitude, body.longitude)
    values["radius_m"] = _number("radius_m", body.radius_m)
    values["max_accuracy_m"] = _number("max_accuracy_m", body.max_accuracy_m)
    for field in TIME_FIELDS:
        values[field] = _time(field, getattr(body, field))
    # Jam "HH:MM" dengan nol di depan bisa dibandingkan sebagai teks.
    start, end = values["teacher_checkin_start"], values["teacher_checkin_end"]
    if not start < end:  # type: ignore[operator]
        raise invalid("teacher_checkin_end", "Gagal: Jam tutup absen guru harus setelah jam buka")
    if not start <= values["teacher_late_after"] <= end:  # type: ignore[operator]
        raise invalid(
            "teacher_late_after",
            "Gagal: Batas terlambat guru harus di antara jam buka dan jam tutup absen",
        )
    values["face_threshold"] = _number("face_threshold", body.face_threshold)
    values["liveness_threshold"] = _number("liveness_threshold", body.liveness_threshold)
    values["max_sync_age_hours"] = _number("max_sync_age_hours", body.max_sync_age_hours)
    timezone = (body.timezone or "").strip()
    if not timezone:
        raise invalid("timezone", MSG_REQUIRED)
    if timezone not in TIMEZONES:
        raise invalid("timezone", "Gagal: Zona waktu harus WIB, WITA, atau WIT")
    values["timezone"] = timezone
    if body.session_auto_close_enabled is not None:
        values["session_auto_close_enabled"] = body.session_auto_close_enabled
    if body.session_auto_close_time is not None:
        values["session_auto_close_time"] = _time(
            "session_auto_close_time", body.session_auto_close_time
        )
    return values


# --- endpoint ----------------------------------------------------------------------------------


def _load(db: Session) -> SchoolSetting:
    row = db.get(SchoolSetting, 1)
    if row is None:
        raise api_error(
            404,
            "settings_not_found",
            "Gagal: Pengaturan sekolah belum disiapkan. Hubungi pengelola server",
        )
    return row


def _to_out(row: SchoolSetting) -> SettingsOut:
    return SettingsOut(
        school_name=row.school_name,
        latitude=row.latitude,
        longitude=row.longitude,
        radius_m=row.radius_m,
        max_accuracy_m=row.max_accuracy_m,
        teacher_checkin_start=row.teacher_checkin_start,
        teacher_checkin_end=row.teacher_checkin_end,
        teacher_late_after=row.teacher_late_after,
        student_late_after=row.student_late_after,
        face_threshold=row.face_threshold,
        liveness_threshold=row.liveness_threshold,
        unscanned_default_status=row.unscanned_default_status,
        max_sync_age_hours=row.max_sync_age_hours,
        timezone=row.timezone,
        session_auto_close_enabled=row.session_auto_close_enabled,
        session_auto_close_time=row.session_auto_close_time,
        updated_at=row.updated_at,
        limits={k: LimitOut(min=v.min, max=v.max) for k, v in LIMITS.items()},
        timezones=[TimezoneOut(value=k, label=f"{v} ({k})") for k, v in TIMEZONES.items()],
    )


@router.get("", response_model=SettingsOut, openapi_extra={"x-api-id": "API-20"})
def get_settings(
    _user: User = Depends(require_api("API-20")),
    db: Session = Depends(get_db),
) -> SettingsOut:
    """API-20 (SB9-F-01, SB9-F-02): pengaturan sekolah beserta batas isian."""
    return _to_out(_load(db))


@router.put("", response_model=SettingsOut, openapi_extra={"x-api-id": "API-21"})
def update_settings(
    body: SettingsUpdate,
    request: Request,
    admin: User = Depends(require_api("API-21")),
    db: Session = Depends(get_db),
) -> SettingsOut:
    """API-21 (SB9-F-01, SB9-F-02, SB9-F-07): ubah pengaturan; nilai di luar batas C200 ditolak."""
    row = _load(db)
    values = _validated(body)
    changes = {
        field: [getattr(row, field), value]
        for field, value in values.items()
        if getattr(row, field) != value
    }
    if changes:
        with saving(db):
            for field, (_old, new) in changes.items():
                setattr(row, field, new)
            record_audit(
                db,
                "settings_updated",
                actor_user_id=admin.id,
                detail={"changes": changes, **request_info(request)},
            )
        db.refresh(row)
    return _to_out(row)
