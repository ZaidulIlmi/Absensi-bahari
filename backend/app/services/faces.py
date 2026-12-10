"""Pendaftaran dan penghapusan wajah guru (F-09; SB9-F-09, SB9-F-02, SB9-NF-05).

Memakai paket ML hanya lewat antarmuka docs/ml/interface.md. Foto hanya ada di memori selama
permintaan; yang disimpan hanya embedding terenkripsi AES-256-GCM yang diikat ke guru
(`associated_data = b"teacher:<id>"`).
"""

from __future__ import annotations

import base64
import binascii
import logging
from datetime import UTC, datetime

import sb9_ml
from fastapi import HTTPException, Request
from sb9_ml.assets import ModelFileError
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.common import saving
from app.core.config import Settings
from app.core.errors import api_error
from app.db.models import SchoolSetting, TeacherFaceSample, TeacherProfile
from app.services.audit import record_audit, request_info

logger = logging.getLogger(__name__)

MAX_PHOTO_BYTES = 1024 * 1024  # foto kamera 640×480 JPEG ±50–150 KB
MSG_PHOTO_COUNT = (
    f"Gagal: Kirim {sb9_ml.MIN_ENROLL_PHOTOS} sampai {sb9_ml.MAX_ENROLL_PHOTOS} foto wajah"
)
MSG_UNAVAILABLE = "Gagal: Layanan wajah belum siap. Hubungi Admin TU."
MSG_ELSEWHERE = "Gagal: Wajah ini sudah terdaftar untuk guru lain. Hubungi Admin TU."
MSG_NOT_ENROLLED = "Gagal: Data wajah belum direkam"


def owner_tag(teacher_id: int) -> bytes:
    """Data terkait AES-GCM: embedding hanya bisa dibuka untuk guru pemiliknya."""
    return f"teacher:{teacher_id}".encode()


def _photo_error(code: str, message: str) -> HTTPException:
    return api_error(422, code, message, field="photos")


def decode_photos(photos: list[str]) -> list[bytes]:
    """Base64 (boleh berawalan data URL) → byte foto; jumlah dan ukuran diperiksa."""
    if not sb9_ml.MIN_ENROLL_PHOTOS <= len(photos) <= sb9_ml.MAX_ENROLL_PHOTOS:
        raise _photo_error("invalid_field", MSG_PHOTO_COUNT)
    result = []
    for number, text in enumerate(photos, start=1):
        if text.startswith("data:"):
            text = text.partition(",")[2]
        try:
            data = base64.b64decode(text, validate=True)
        except (binascii.Error, ValueError):
            data = b""
        if not data:
            invalid = sb9_ml.InvalidImageError()
            raise _photo_error(invalid.code, f"Gagal: Foto {number}: {invalid.message}")
        if len(data) > MAX_PHOTO_BYTES:
            raise _photo_error("invalid_field", f"Gagal: Foto {number} terlalu besar (maks. 1 MB)")
        result.append(data)
    return result


def _key(settings: Settings) -> bytes:
    key = settings.face_key_bytes
    if key is None:
        raise api_error(503, "face_service_unavailable", MSG_UNAVAILABLE)
    return key


def _thresholds(db: Session) -> tuple[float, float]:
    row = db.get(SchoolSetting, 1)
    if row is None:
        raise api_error(503, "face_service_unavailable", MSG_UNAVAILABLE)
    return row.liveness_threshold, row.face_threshold


def _registered_elsewhere(
    db: Session, teacher_id: int, embeddings: list, key: bytes, threshold: float
) -> int | None:
    """Guru lain yang sampel wajahnya mirip (≥ ambang) dengan foto baru, atau None."""
    rows = db.execute(
        select(TeacherFaceSample.teacher_id, TeacherFaceSample.embedding).where(
            TeacherFaceSample.teacher_id != teacher_id
        )
    ).all()
    for other_id, token in rows:
        try:
            stored = sb9_ml.decrypt_embedding(token, key, associated_data=owner_tag(other_id))
        except sb9_ml.DecryptionError:
            # Sampel rusak/kunci lama: jangan halangi pendaftaran, tetapi catat untuk pengelola.
            logger.warning("Sampel wajah guru %s tidak bisa dibuka", other_id)
            continue
        if sb9_ml.best_similarity(stored, embeddings) >= threshold:
            return int(other_id)
    return None


def enroll(
    db: Session,
    settings: Settings,
    request: Request,
    *,
    profile: TeacherProfile,
    photos: list[str],
    actor_user_id: int,
    by: str,
) -> int:
    """SB9-F-09: periksa foto, tolak wajah milik guru lain, simpan embedding terenkripsi.

    Mengembalikan jumlah sampel. Sampel lama diganti (rekam ulang).
    """
    key = _key(settings)
    data = decode_photos(photos)
    liveness_threshold, face_threshold = _thresholds(db)
    base = {"teacher_id": profile.id, "by": by, **request_info(request)}

    def failed(reason: str, **extra) -> None:
        with saving(db):
            record_audit(
                db,
                "face_enroll_failed",
                actor_user_id=actor_user_id,
                detail={**base, "reason": reason, **extra},
            )

    try:
        results = sb9_ml.enroll_samples(
            data, liveness_threshold=liveness_threshold, face_threshold=face_threshold
        )
    except ModelFileError as error:
        logger.error("Model wajah tidak siap: %s", error)
        raise api_error(503, "face_service_unavailable", MSG_UNAVAILABLE) from error
    except sb9_ml.FaceError as error:
        failed(error.code, photo=error.photo)
        prefix = f"Foto {error.photo}: " if error.photo else ""
        raise _photo_error(error.code, f"Gagal: {prefix}{error.message}") from error

    embeddings = [r.embedding for r in results]
    matched = _registered_elsewhere(db, profile.id, embeddings, key, face_threshold)
    if matched is not None:
        failed("face_registered_elsewhere", matched_teacher_id=matched)
        raise api_error(409, "face_registered_elsewhere", MSG_ELSEWHERE)

    with saving(db):
        db.execute(delete(TeacherFaceSample).where(TeacherFaceSample.teacher_id == profile.id))
        db.add_all(
            TeacherFaceSample(
                teacher_id=profile.id,
                embedding=sb9_ml.encrypt_embedding(
                    vector, key, associated_data=owner_tag(profile.id)
                ),
            )
            for vector in embeddings
        )
        profile.face_enrolled = True
        profile.face_enrolled_at = datetime.now(UTC).replace(tzinfo=None)
        record_audit(
            db,
            "face_enrolled",
            actor_user_id=actor_user_id,
            detail={
                **base,
                "samples": len(embeddings),
                "liveness": [round(r.liveness, 4) for r in results],
            },
        )
    db.refresh(profile)
    return len(embeddings)


def remove(
    db: Session, request: Request, *, profile: TeacherProfile, actor_user_id: int, by: str
) -> None:
    """SB9-NF-05: hapus semua sampel wajah guru; guru wajib rekam ulang sebelum absen."""
    count = db.scalar(
        select(func.count())
        .select_from(TeacherFaceSample)
        .where(TeacherFaceSample.teacher_id == profile.id)
    )
    if not count and not profile.face_enrolled:
        raise api_error(404, "face_not_enrolled", MSG_NOT_ENROLLED)
    with saving(db):
        db.execute(delete(TeacherFaceSample).where(TeacherFaceSample.teacher_id == profile.id))
        profile.face_enrolled = False
        profile.face_enrolled_at = None
        record_audit(
            db,
            "face_deleted",
            actor_user_id=actor_user_id,
            detail={"teacher_id": profile.id, "by": by, "samples": count, **request_info(request)},
        )
