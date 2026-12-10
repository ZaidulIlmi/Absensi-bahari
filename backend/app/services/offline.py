"""Absen guru tanpa internet (F-11; SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-05, SB9-NF-06, SB9-NF-07).

Paket offline (API-31): embedding guru dienkripsi ulang dengan kunci paket acak (AES-256-GCM,
data terkait `teacher:<id>`), 7 nonce sekali pakai berawalan "off-" (satu per tanggal sekolah),
pengaturan absen, dan daftar model (nama, SHA-256). HP mencocokkan wajah dengan model ONNX
yang sama.

Sinkronisasi (API-30): setiap kejadian dicek ulang penuh di server (D-45):
id ganda → "duplicate"; wajah terekam; `captured_at` tidak di masa depan dan ≤ `max_sync_age_hours`;
jam absen dan status dari `captured_at`; belum absen hari itu; nonce offline tanggal itu, belum
dipakai; akurasi GPS; jarak haversine; liveness ≥ ambang; kemiripan embedding ≥ ambang (dan tidak
sama persis dengan sampel terdaftar). Setiap kejadian dicatat di log audit.
"""

from __future__ import annotations

import base64
import logging
import math
import os
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

import sb9_ml
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import Request
from sb9_ml.assets import MODELS
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import (
    SchoolSetting,
    TeacherAttendance,
    TeacherFaceSample,
    TeacherNonce,
    TeacherProfile,
)
from app.services.attendance import (
    MSG_MISMATCH,
    MSG_SPOOF,
    STATUS_LABELS,
    _minutes,
    clock_text,
    local_now,
    naive_utc,
    zone_label,
)
from app.services.audit import record_audit, request_info
from app.services.faces import owner_tag
from app.services.geo import distance_m

logger = logging.getLogger(__name__)

PACK_DAYS = 7
PACK_TTL = timedelta(days=PACK_DAYS)
OFFLINE_PREFIX = "off-"
FUTURE_SKEW = timedelta(minutes=5)  # beda jam HP dan server yang masih diterima
# Tangkapan kamera baru hampir tidak mungkin semirip ini dengan sampel rekam wajah; nilai setinggi
# ini berarti embedding disalin dari paket offline, bukan dari kamera.
REPLAY_SIMILARITY = 0.995
EVENT_ID = re.compile(r"[A-Za-z0-9._:-]{8,80}")
EMBED_DIM = 128


# --- paket offline (API-31) ----------------------------------------------------------------------


def _offline_nonces(db: Session, teacher_id: int, today: date, now: datetime) -> list[TeacherNonce]:
    """Satu nonce offline per tanggal sekolah (hari ini + 6 hari); yang belum dipakai diulang."""
    db.execute(
        delete(TeacherNonce).where(
            TeacherNonce.teacher_id == teacher_id,
            TeacherNonce.date < today - timedelta(days=2),
            TeacherNonce.used_at.is_(None),
        )
    )
    existing = {
        n.date: n
        for n in db.scalars(
            select(TeacherNonce).where(
                TeacherNonce.teacher_id == teacher_id,
                TeacherNonce.date >= today,
                TeacherNonce.used_at.is_(None),
                TeacherNonce.nonce.like(f"{OFFLINE_PREFIX}%"),
            )
        )
    }
    result = []
    for offset in range(PACK_DAYS):
        day = today + timedelta(days=offset)
        nonce = existing.get(day)
        if nonce is None:
            nonce = TeacherNonce(
                teacher_id=teacher_id,
                date=day,
                nonce=OFFLINE_PREFIX + secrets.token_urlsafe(32),
                created_at=naive_utc(now),
            )
            db.add(nonce)
        result.append(nonce)
    return result


def build_pack(
    db: Session,
    settings: Settings,
    request: Request,
    *,
    profile: TeacherProfile,
    actor_user_id: int,
    row: SchoolSetting,
    now: datetime,
) -> dict:
    """SB9-F-01/F-02/NF-05: isi paket offline untuk satu guru."""
    key = settings.face_key_bytes
    tokens = list(
        db.scalars(
            select(TeacherFaceSample.embedding).where(TeacherFaceSample.teacher_id == profile.id)
        )
    )
    vectors = []
    for token in tokens:
        try:
            vectors.append(
                sb9_ml.decrypt_embedding(token, key, associated_data=owner_tag(profile.id))
            )
        except sb9_ml.DecryptionError:
            logger.warning("Sampel wajah guru %s tidak bisa dibuka", profile.id)
    pack_key = os.urandom(32)
    cipher = AESGCM(pack_key)
    samples = []
    for vector in vectors:
        iv = os.urandom(12)
        sealed = cipher.encrypt(iv, vector.astype("<f4").tobytes(), owner_tag(profile.id))
        samples.append(base64.b64encode(iv + sealed).decode("ascii"))
    today = local_now(row, now).date()
    nonces = _offline_nonces(db, profile.id, today, now)
    expires_at = now + PACK_TTL
    record_audit(
        db,
        "offline_pack_issued",
        actor_user_id=actor_user_id,
        detail={
            "teacher_id": profile.id,
            "samples": len(samples),
            "nonces": len(nonces),
            "expires_at": expires_at.isoformat(),
            **request_info(request),
        },
    )
    db.commit()
    return {
        "teacher_id": profile.id,
        "generated_at": now,
        "expires_at": expires_at,
        "pack_key": base64.b64encode(pack_key).decode("ascii"),
        "samples": samples,
        "nonces": [{"date": n.date, "nonce": n.nonce} for n in nonces],
        "settings": {
            "school_name": row.school_name,
            "latitude": row.latitude,
            "longitude": row.longitude,
            "radius_m": row.radius_m,
            "max_accuracy_m": row.max_accuracy_m,
            "checkin_start": row.teacher_checkin_start,
            "checkin_end": row.teacher_checkin_end,
            "late_after": row.teacher_late_after,
            "timezone": row.timezone,
            "face_threshold": row.face_threshold,
            "liveness_threshold": row.liveness_threshold,
            "max_sync_age_hours": row.max_sync_age_hours,
        },
        "models": [
            {"key": key, "filename": a.filename, "sha256": a.sha256, "url": f"/models/{a.filename}"}
            for key, a in MODELS.items()
        ],
    }


# --- sinkronisasi (API-30) -----------------------------------------------------------------------


@dataclass
class EventResult:
    client_event_id: str
    result: str  # accepted | duplicate | rejected
    code: str
    message: str
    attendance: TeacherAttendance | None = None


class RejectedError(Exception):
    """Kejadian offline ditolak dengan kode dan pesan (dicatat lalu dikembalikan)."""

    def __init__(self, code: str, message: str, **extra) -> None:
        super().__init__(message)
        self.code, self.message, self.extra = code, message, extra


def _valid_event(event: dict) -> bool:
    try:
        embedding = event["embedding"]
        values = [float(v) for v in embedding]
        return (
            isinstance(event.get("client_event_id"), str)
            and EVENT_ID.fullmatch(event["client_event_id"]) is not None
            and isinstance(event.get("nonce"), str)
            and isinstance(event.get("captured_at"), datetime)
            and -90 <= float(event["latitude"]) <= 90
            and -180 <= float(event["longitude"]) <= 180
            and 0 < float(event["accuracy_m"]) <= 100_000
            and 0 <= float(event["liveness"]) <= 1
            and len(values) == EMBED_DIM
            and all(math.isfinite(v) for v in values)
            and any(v != 0 for v in values)
        )
    except (KeyError, TypeError, ValueError):
        return False


class OfflineSync:
    """Satu permintaan API-30 untuk satu guru; tiap kejadian diproses dan di-commit sendiri."""

    def __init__(
        self,
        db: Session,
        settings: Settings,
        request: Request,
        *,
        profile: TeacherProfile,
        actor_user_id: int,
        row: SchoolSetting,
        now: datetime,
    ) -> None:
        self.db, self.settings, self.request = db, settings, request
        self.profile, self.actor, self.row, self.now = profile, actor_user_id, row, now
        self._samples: list | None = None

    def samples(self) -> list:
        if self._samples is None:
            key = self.settings.face_key_bytes
            self._samples = []
            if key is not None:
                for token in self.db.scalars(
                    select(TeacherFaceSample.embedding).where(
                        TeacherFaceSample.teacher_id == self.profile.id
                    )
                ):
                    try:
                        self._samples.append(
                            sb9_ml.decrypt_embedding(
                                token, key, associated_data=owner_tag(self.profile.id)
                            )
                        )
                    except sb9_ml.DecryptionError:
                        logger.warning("Sampel wajah guru %s tidak bisa dibuka", self.profile.id)
        return self._samples

    def process(self, event: dict) -> EventResult:
        event_id = str(event.get("client_event_id") or "")
        if not _valid_event(event):
            return self._reject(
                event_id,
                RejectedError("invalid_event", "Gagal: Data absen tidak lengkap atau rusak"),
            )
        existing = self.db.scalar(
            select(TeacherAttendance).where(TeacherAttendance.client_event_id == event_id)
        )
        if existing is not None:
            if existing.teacher_id != self.profile.id:
                return self._reject(
                    event_id,
                    RejectedError("invalid_event", "Gagal: Data absen tidak lengkap atau rusak"),
                )
            return EventResult(
                event_id, "duplicate", "duplicate", "Sudah tersimpan sebelumnya", existing
            )
        try:
            attendance = self._check_and_save(event)
        except RejectedError as rejection:
            return self._reject(event_id, rejection)
        label = STATUS_LABELS[attendance.status]
        message = (
            f"Berhasil: Absen tanpa internet pukul {clock_text(attendance.check_in_at, self.row)} "
            f"tersimpan ({label})"
        )
        return EventResult(event_id, "accepted", "accepted", message, attendance)

    def _reject(self, event_id: str, rejection: RejectedError) -> EventResult:
        """SB9-NF-07: setiap kejadian offline yang ditolak tercatat beserta alasannya."""
        self.db.rollback()
        record_audit(
            self.db,
            "teacher_checkin_failed",
            actor_user_id=self.actor,
            detail={
                "teacher_id": self.profile.id,
                "source": "offline",
                "client_event_id": event_id[:80],
                "reason": rejection.code,
                **rejection.extra,
                **request_info(self.request),
            },
        )
        self.db.commit()
        return EventResult(event_id, "rejected", rejection.code, rejection.message)

    def _check_and_save(self, event: dict) -> TeacherAttendance:
        row = self.row
        if not self.profile.face_enrolled or not self.samples():
            raise RejectedError(
                "face_not_enrolled",
                "Gagal: Wajah belum direkam. Rekam wajah dulu di menu Rekam Wajah",
            )
        captured = event["captured_at"]
        captured = captured if captured.tzinfo else captured.replace(tzinfo=UTC)
        if captured - self.now > FUTURE_SKEW:
            raise RejectedError(
                "captured_in_future", "Gagal: Jam di perangkat tidak wajar (di masa depan)"
            )
        if self.now - captured > timedelta(hours=row.max_sync_age_hours):
            raise RejectedError(
                "too_old",
                f"Gagal: Absen tanpa internet lebih dari {row.max_sync_age_hours} jam "
                "baru terkirim, "
                "tidak bisa diterima",
            )
        local = local_now(row, captured)
        day, minutes = local.date(), local.hour * 60 + local.minute
        start, end = row.teacher_checkin_start, row.teacher_checkin_end
        if not _minutes(start) <= minutes <= _minutes(end):
            window = f"{start.replace(':', '.')}–{end.replace(':', '.')} {zone_label(row)}"
            raise RejectedError("outside_checkin_hours", f"Gagal: Absen masuk hanya pukul {window}")
        done = self.db.scalar(
            select(TeacherAttendance).where(
                TeacherAttendance.teacher_id == self.profile.id, TeacherAttendance.date == day
            )
        )
        if done is not None:
            raise RejectedError(
                "already_checked_in",
                "Gagal: Anda sudah absen masuk tanggal itu pukul "
                f"{clock_text(done.check_in_at, row)}",
            )
        self._use_nonce(event["nonce"], day)

        accuracy = float(event["accuracy_m"])
        if accuracy > row.max_accuracy_m:
            raise RejectedError(
                "gps_inaccurate",
                f"Gagal: Sinyal GPS kurang akurat (±{accuracy:.0f} m, "
                f"batas ±{row.max_accuracy_m} m).",
                accuracy_m=accuracy,
            )
        distance = distance_m(
            float(event["latitude"]), float(event["longitude"]), row.latitude, row.longitude
        )
        if distance > row.radius_m:
            raise RejectedError(
                "outside_radius",
                f"Gagal: Anda berada di luar area {row.school_name} (Radius > {row.radius_m}m). "
                f"Jarak Anda {distance:.0f} m.",
                distance_m=round(distance, 1),
            )
        liveness = float(event["liveness"])
        if liveness < row.liveness_threshold:
            raise RejectedError("liveness_failed", MSG_SPOOF, liveness=round(liveness, 4))
        similarity = sb9_ml.best_similarity([float(v) for v in event["embedding"]], self.samples())
        if similarity >= REPLAY_SIMILARITY:
            raise RejectedError(
                "embedding_replayed",
                "Gagal: Data wajah tidak wajar (sama persis dengan data terdaftar)",
                similarity=round(similarity, 4),
            )
        if similarity < row.face_threshold:
            raise RejectedError("face_mismatch", MSG_MISMATCH, similarity=round(similarity, 4))

        late = minutes > _minutes(row.teacher_late_after)
        now_local = local_now(row, self.now)
        synced_late = now_local.date() > day or (
            now_local.date() == day and now_local.hour * 60 + now_local.minute > _minutes(end)
        )
        device = str(event.get("device_info") or self.request.headers.get("user-agent", ""))[:255]
        attendance = TeacherAttendance(
            teacher_id=self.profile.id,
            date=day,
            check_in_at=naive_utc(captured),
            captured_at=naive_utc(captured),
            latitude=float(event["latitude"]),
            longitude=float(event["longitude"]),
            accuracy_m=accuracy,
            distance_m=round(distance, 1),
            status="terlambat" if late else "hadir",
            liveness_score=round(liveness, 4),
            method="face",
            source="offline",
            client_event_id=event["client_event_id"],
            device_info=device or None,
            synced_at=naive_utc(self.now),
            synced_late=synced_late,
        )
        self.db.add(attendance)
        try:
            self.db.flush()
        except IntegrityError:
            raise RejectedError(
                "already_checked_in", "Gagal: Anda sudah absen masuk tanggal itu"
            ) from None
        record_audit(
            self.db,
            "teacher_checkin",
            actor_user_id=self.actor,
            detail={
                "teacher_id": self.profile.id,
                "attendance_id": attendance.id,
                "source": "offline",
                "client_event_id": attendance.client_event_id,
                "status": attendance.status,
                "distance_m": attendance.distance_m,
                "accuracy_m": accuracy,
                "liveness": round(liveness, 4),
                "similarity": round(similarity, 4),
                "synced_late": synced_late,
                **request_info(self.request),
            },
        )
        self.db.commit()
        self.db.refresh(attendance)
        return attendance

    def _use_nonce(self, value: str, day: date) -> None:
        """SB9-F-07: nonce offline milik guru ini, untuk tanggal kejadian, belum dipakai."""
        nonce = self.db.scalar(select(TeacherNonce).where(TeacherNonce.nonce == value))
        if (
            nonce is None
            or nonce.teacher_id != self.profile.id
            or not nonce.nonce.startswith(OFFLINE_PREFIX)
            or nonce.date != day
        ):
            raise RejectedError("invalid_nonce", "Gagal: Kode sesi absen tidak berlaku")
        if nonce.used_at is not None:
            raise RejectedError("nonce_used", "Gagal: Kode sesi absen sudah dipakai")
        nonce.used_at = naive_utc(self.now)
        self.db.commit()
