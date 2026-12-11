"""Absen masuk guru online (F-10; SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SB9-NF-02, SB9-NF-07).

Urutan pemeriksaan API-29 (C200 UC-02):
1. kiriman ulang dengan `client_event_id` yang sama → kembalikan data yang sudah ada (tanpa ganda);
2. wajah sudah direkam; 3. jam absen (`teacher_checkin_start`–`end`); 4. belum absen hari ini;
5. nonce sekali pakai milik guru ini, hari ini, belum kedaluwarsa (langsung ditandai terpakai);
6. akurasi GPS ≤ `max_accuracy_m`; 7. jarak haversine ≤ `radius_m`;
8. liveness ≥ ambang lalu cosine ≥ ambang (`sb9_ml.verify`); 9. status hadir/terlambat.
Setiap percobaan dicatat di log audit (berhasil `teacher_checkin`, gagal `teacher_checkin_failed`).
Hanya absen masuk; tidak ada absen pulang (AGENTS.md 6.8).
"""

from __future__ import annotations

import logging
import secrets
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import sb9_ml
from fastapi import HTTPException, Request
from sb9_ml.assets import ModelFileError
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import api_error
from app.core.settings_limits import TIMEZONES
from app.db.models import (
    SchoolSetting,
    TeacherAttendance,
    TeacherFaceSample,
    TeacherNonce,
    TeacherProfile,
)
from app.services.audit import record_audit, request_info
from app.services.faces import MSG_UNAVAILABLE, owner_tag
from app.services.geo import distance_m

logger = logging.getLogger(__name__)

NONCE_TTL = timedelta(minutes=15)  # waktu dari membuka layar absen sampai foto dikirim
STATUS_LABELS = {"hadir": "Hadir", "terlambat": "Terlambat"}
# Pesan C200 Fitur 2 dan Fitur 7 (tanpa titik di akhir, sesuai C200).
MSG_MISMATCH = "Gagal: Wajah tidak cocok dengan data induk terdaftar"
MSG_SPOOF = "Gagal: Terindikasi penggunaan media fisik/digital (Anti-spoofing Triggered)"


@dataclass(frozen=True)
class CheckInInput:
    nonce: str
    latitude: float
    longitude: float
    accuracy_m: float
    photo: bytes
    client_event_id: str
    captured_at: datetime | None


def naive_utc(value: datetime) -> datetime:
    """Datetime (aware atau naif = UTC) → naif UTC untuk kolom DATETIME (D-20)."""
    return value.astimezone(UTC).replace(tzinfo=None) if value.tzinfo else value


def school_settings(db: Session) -> SchoolSetting:
    row = db.get(SchoolSetting, 1)
    if row is None:
        raise api_error(503, "face_service_unavailable", MSG_UNAVAILABLE)
    return row


def local_now(row: SchoolSetting, now: datetime) -> datetime:
    return now.astimezone(ZoneInfo(row.timezone))


def zone_label(row: SchoolSetting) -> str:
    return TIMEZONES.get(row.timezone, row.timezone)


def clock_text(value: datetime, row: SchoolSetting) -> str:
    """UTC naif/aware → "06.45 WIB" (format jam Indonesia)."""
    aware = value.replace(tzinfo=UTC) if value.tzinfo is None else value
    return f"{local_now(row, aware):%H.%M} {zone_label(row)}"


def _minutes(hhmm: str) -> int:
    hours, minutes = hhmm.split(":")
    return int(hours) * 60 + int(minutes)


def today_attendance(db: Session, teacher_id: int, day: date) -> TeacherAttendance | None:
    return db.scalar(
        select(TeacherAttendance).where(
            TeacherAttendance.teacher_id == teacher_id, TeacherAttendance.date == day
        )
    )


def issue_nonce(db: Session, teacher_id: int, day: date, now: datetime) -> TeacherNonce:
    """SB9-F-07: kode sesi sekali pakai untuk satu percobaan absen (berlaku 15 menit)."""
    # F-18 (SB9-NF-04, D-52): nonce hari lalu dicari dengan baca biasa (tanpa kunci), lalu dihapus
    # per id. DELETE langsung dengan `teacher_id = ? AND date < ?` memasang gap lock walau tidak
    # ada barisnya, sehingga guru-guru yang meminta nonce bersamaan saling deadlock (MariaDB 1213).
    old = db.scalars(
        select(TeacherNonce.id).where(
            TeacherNonce.teacher_id == teacher_id, TeacherNonce.date < day
        )
    ).all()
    if old:
        db.execute(delete(TeacherNonce).where(TeacherNonce.id.in_(old)))
    nonce = TeacherNonce(
        teacher_id=teacher_id,
        date=day,
        nonce=secrets.token_urlsafe(32),
        created_at=naive_utc(now),
    )
    db.add(nonce)
    db.commit()
    return nonce


def _samples(db: Session, settings: Settings, teacher_id: int) -> list:
    key = settings.face_key_bytes
    if key is None:
        raise api_error(503, "face_service_unavailable", MSG_UNAVAILABLE)
    vectors = []
    for token in db.scalars(
        select(TeacherFaceSample.embedding).where(TeacherFaceSample.teacher_id == teacher_id)
    ):
        try:
            vectors.append(
                sb9_ml.decrypt_embedding(token, key, associated_data=owner_tag(teacher_id))
            )
        except sb9_ml.DecryptionError:
            logger.warning("Sampel wajah guru %s tidak bisa dibuka", teacher_id)
    return vectors


class CheckIn:
    """Satu permintaan API-29. Error dilempar sebagai HTTPException setelah dicatat di log."""

    def __init__(
        self,
        db: Session,
        settings: Settings,
        request: Request,
        *,
        profile: TeacherProfile,
        actor_user_id: int,
        now: datetime,
    ) -> None:
        self.db, self.settings, self.request = db, settings, request
        self.profile, self.actor = profile, actor_user_id
        self.now = now
        self.row = school_settings(db)
        self.local = local_now(self.row, now)
        self.day = self.local.date()

    def _fail(self, status: int, code: str, message: str, **extra) -> HTTPException:
        """SB9-NF-07: catat percobaan gagal (dengan skor/jarak yang sudah dihitung) lalu tolak."""
        detail = {
            "teacher_id": self.profile.id,
            "reason": code,
            **extra,
            **request_info(self.request),
        }
        record_audit(self.db, "teacher_checkin_failed", actor_user_id=self.actor, detail=detail)
        self.db.commit()
        return api_error(status, code, message)

    def existing(self, client_event_id: str) -> TeacherAttendance | None:
        """Kiriman ulang dengan id kejadian yang sama (mis. koneksi putus setelah tersimpan)."""
        return self.db.scalar(
            select(TeacherAttendance).where(
                TeacherAttendance.client_event_id == client_event_id,
                TeacherAttendance.teacher_id == self.profile.id,
            )
        )

    def precheck(self) -> None:
        """Langkah 2–4 (tanpa isian): wajah sudah direkam, jam absen, belum absen hari ini."""
        row = self.row
        if not self.profile.face_enrolled:
            raise api_error(
                409,
                "face_not_enrolled",
                "Gagal: Wajah belum direkam. Rekam wajah dulu di menu Rekam Wajah",
            )
        now_minutes = self.local.hour * 60 + self.local.minute
        start, end = row.teacher_checkin_start, row.teacher_checkin_end
        if not _minutes(start) <= now_minutes <= _minutes(end):
            window = f"{start.replace(':', '.')}–{end.replace(':', '.')} {zone_label(row)}"
            raise self._fail(
                409, "outside_checkin_hours", f"Gagal: Absen masuk hanya pukul {window}"
            )
        done = today_attendance(self.db, self.profile.id, self.day)
        if done is not None:
            raise self._fail(
                409,
                "already_checked_in",
                f"Gagal: Anda sudah absen masuk hari ini pukul {clock_text(done.check_in_at, row)}",
            )

    def run(self, data: CheckInInput) -> TeacherAttendance:
        """Langkah 5–9 setelah `precheck`: nonce, GPS, jarak, wajah, simpan."""
        row = self.row
        now_minutes = self.local.hour * 60 + self.local.minute
        self._use_nonce(data.nonce)

        if data.accuracy_m > row.max_accuracy_m:
            raise self._fail(
                422,
                "gps_inaccurate",
                f"Gagal: Sinyal GPS kurang akurat (±{data.accuracy_m:.0f} m, batas "
                f"±{row.max_accuracy_m} m). Coba lagi di tempat terbuka.",
                accuracy_m=data.accuracy_m,
            )
        distance = distance_m(data.latitude, data.longitude, row.latitude, row.longitude)
        if distance > row.radius_m:
            raise self._fail(
                422,
                "outside_radius",
                f"Gagal: Anda berada di luar area {row.school_name} (Radius > {row.radius_m}m). "
                f"Jarak Anda {distance:.0f} m.",
                distance_m=round(distance, 1),
                accuracy_m=data.accuracy_m,
            )

        result = self._verify(data.photo, distance)
        late = now_minutes > _minutes(row.teacher_late_after)
        attendance = TeacherAttendance(
            teacher_id=self.profile.id,
            date=self.day,
            check_in_at=naive_utc(self.now),
            captured_at=naive_utc(data.captured_at) if data.captured_at else None,
            latitude=data.latitude,
            longitude=data.longitude,
            accuracy_m=data.accuracy_m,
            distance_m=round(distance, 1),
            status="terlambat" if late else "hadir",
            liveness_score=round(result.liveness, 4),
            method="face",
            source="online",
            client_event_id=data.client_event_id,
            device_info=self.request.headers.get("user-agent", "")[:255] or None,
        )
        self.db.add(attendance)
        try:
            self.db.flush()
        except IntegrityError:
            # Dua permintaan bersamaan untuk hari yang sama (UNIQUE teacher_id + date).
            self.db.rollback()
            raise api_error(
                409, "already_checked_in", "Gagal: Anda sudah absen masuk hari ini"
            ) from None
        record_audit(
            self.db,
            "teacher_checkin",
            actor_user_id=self.actor,
            detail={
                "teacher_id": self.profile.id,
                "attendance_id": attendance.id,
                "status": attendance.status,
                "distance_m": attendance.distance_m,
                "accuracy_m": data.accuracy_m,
                "liveness": round(result.liveness, 4),
                "similarity": round(result.similarity, 4),
                **request_info(self.request),
            },
        )
        self.db.commit()
        self.db.refresh(attendance)
        return attendance

    def _use_nonce(self, value: str) -> None:
        """SB9-F-07: nonce hanya sah untuk guru ini, hari ini, sekali, dalam 15 menit."""
        nonce = self.db.scalar(select(TeacherNonce).where(TeacherNonce.nonce == value))
        if nonce is None or nonce.teacher_id != self.profile.id:
            raise self._fail(
                409,
                "invalid_nonce",
                "Gagal: Kode sesi absen tidak berlaku. Muat ulang halaman lalu coba lagi",
            )
        if nonce.used_at is not None:
            raise self._fail(
                409,
                "nonce_used",
                "Gagal: Kode sesi absen sudah dipakai. Muat ulang halaman lalu coba lagi",
            )
        issued = nonce.created_at.replace(tzinfo=UTC)
        if nonce.date != self.day or self.now - issued > NONCE_TTL:
            raise self._fail(
                409,
                "nonce_expired",
                "Gagal: Kode sesi absen kedaluwarsa. Muat ulang halaman lalu coba lagi",
            )
        nonce.used_at = naive_utc(self.now)
        self.db.commit()

    def _verify(self, photo: bytes, distance: float):
        samples = _samples(self.db, self.settings, self.profile.id)
        if not samples:
            raise api_error(
                409,
                "face_not_enrolled",
                "Gagal: Wajah belum direkam. Rekam wajah dulu di menu Rekam Wajah",
            )
        try:
            return sb9_ml.verify(
                photo,
                samples,
                liveness_threshold=self.row.liveness_threshold,
                face_threshold=self.row.face_threshold,
            )
        except ModelFileError as error:
            logger.error("Model wajah tidak siap: %s", error)
            raise api_error(503, "face_service_unavailable", MSG_UNAVAILABLE) from error
        except sb9_ml.FaceError as error:
            message = {"face_mismatch": MSG_MISMATCH, "liveness_failed": MSG_SPOOF}.get(
                error.code, f"Gagal: {error.message}"
            )
            scores = {
                key: round(value, 4)
                for key, value in (("liveness", error.liveness), ("similarity", error.similarity))
                if value is not None
            }
            raise self._fail(
                422, error.code, message, distance_m=round(distance, 1), **scores
            ) from error


def success_message(attendance: TeacherAttendance, row: SchoolSetting) -> str:
    label = STATUS_LABELS[attendance.status]
    return (
        f"Berhasil: Absen masuk tercatat pukul {clock_text(attendance.check_in_at, row)} ({label})"
    )
