"""Waktu sekolah (D-20): database menyimpan UTC, tanggal dan jam dibaca di zona waktu sekolah."""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import SchoolSetting


def school_timezone(db: Session, settings: Settings) -> str:
    """Zona waktu dari `school_settings.timezone`; bila belum ada/tidak sah, `APP_TIMEZONE`."""
    name = db.scalar(select(SchoolSetting.timezone).where(SchoolSetting.id == 1))
    for candidate in (name, settings.app_timezone):
        if candidate:
            try:
                ZoneInfo(candidate)
                return candidate
            except (ZoneInfoNotFoundError, ValueError):
                continue
    return "Asia/Jakarta"


def utc_bounds(
    date_from: date | None, date_to: date | None, timezone: str
) -> tuple[datetime | None, datetime | None]:
    """Tanggal lokal (inklusif) → batas UTC naif [awal, akhir) untuk kolom DATETIME."""
    zone = ZoneInfo(timezone)

    def to_utc(day: date) -> datetime:
        local = datetime.combine(day, time.min, tzinfo=zone)
        return local.astimezone(UTC).replace(tzinfo=None)

    start = to_utc(date_from) if date_from else None
    end = to_utc(date_to + timedelta(days=1)) if date_to else None
    return start, end


def as_utc(value: datetime) -> datetime:
    """DATETIME dari database (naif, UTC) → aware UTC, agar JSON berakhiran 'Z'."""
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
