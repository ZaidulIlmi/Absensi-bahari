"""Wajah guru — API-25/26 (guru sendiri, /api/teacher/face) dan API-08/09 (Admin TU).

SB9-F-09, SB9-F-02, SB9-NF-05. Foto dikirim sebagai base64 di JSON (bukan multipart) agar tetap di
memori dan tidak ditulis ke file sementara oleh parser unggahan (D-43).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_api
from app.api.schemas import PHOTOS_MAX, Photo, UtcDateTime
from app.core.config import Settings, get_settings
from app.core.errors import api_error
from app.db.models import TeacherProfile, User
from app.services import faces

teacher_router = APIRouter(prefix="/teacher/face", tags=["guru"])
admin_router = APIRouter(prefix="/admin/teachers", tags=["admin"])


class EnrollBody(BaseModel):
    """3–5 foto wajah (JPEG/PNG base64, boleh data URL) dari kamera browser."""

    model_config = ConfigDict(extra="forbid")

    photos: list[Photo] = Field(max_length=PHOTOS_MAX)


class EnrollOut(BaseModel):
    face_enrolled: bool
    face_enrolled_at: UtcDateTime | None
    samples: int
    message: str


class MessageOut(BaseModel):
    message: str


def _own_profile(db: Session, user: User) -> TeacherProfile:
    profile = db.scalar(select(TeacherProfile).where(TeacherProfile.user_id == user.id))
    if profile is None:
        raise api_error(404, "teacher_profile_not_found", "Gagal: Profil guru tidak ditemukan")
    return profile


def _teacher(db: Session, teacher_id: int) -> TeacherProfile:
    profile = db.get(TeacherProfile, teacher_id)
    if profile is None:
        raise api_error(404, "teacher_not_found", "Gagal: Data guru tidak ditemukan")
    return profile


def _enrolled(profile: TeacherProfile, samples: int) -> EnrollOut:
    return EnrollOut(
        face_enrolled=profile.face_enrolled,
        face_enrolled_at=profile.face_enrolled_at,
        samples=samples,
        message="Berhasil: Data wajah tersimpan",
    )


@teacher_router.post("/enroll", response_model=EnrollOut, openapi_extra={"x-api-id": "API-25"})
def enroll_own_face(
    body: EnrollBody,
    request: Request,
    user: User = Depends(require_api("API-25")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> EnrollOut:
    """API-25 (SB9-F-09, SB9-F-02, SB9-NF-05): guru merekam wajahnya sendiri."""
    profile = _own_profile(db, user)
    samples = faces.enroll(
        db, settings, request, profile=profile, photos=body.photos, actor_user_id=user.id, by="guru"
    )
    return _enrolled(profile, samples)


@teacher_router.delete("", response_model=MessageOut, openapi_extra={"x-api-id": "API-26"})
def delete_own_face(
    request: Request,
    user: User = Depends(require_api("API-26")),
    db: Session = Depends(get_db),
) -> MessageOut:
    """API-26 (SB9-F-02, SB9-NF-05): guru menghapus data wajahnya sendiri."""
    faces.remove(db, request, profile=_own_profile(db, user), actor_user_id=user.id, by="guru")
    return MessageOut(message="Berhasil: Data wajah dihapus")


@admin_router.post(
    "/{teacher_id}/face", response_model=EnrollOut, openapi_extra={"x-api-id": "API-08"}
)
def enroll_teacher_face(
    teacher_id: int,
    body: EnrollBody,
    request: Request,
    admin: User = Depends(require_api("API-08")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> EnrollOut:
    """API-08 (SB9-F-09, SB9-NF-05): Admin TU merekam (ulang) wajah guru."""
    profile = _teacher(db, teacher_id)
    samples = faces.enroll(
        db,
        settings,
        request,
        profile=profile,
        photos=body.photos,
        actor_user_id=admin.id,
        by="admin",
    )
    return _enrolled(profile, samples)


@admin_router.delete(
    "/{teacher_id}/face", response_model=MessageOut, openapi_extra={"x-api-id": "API-09"}
)
def delete_teacher_face(
    teacher_id: int,
    request: Request,
    admin: User = Depends(require_api("API-09")),
    db: Session = Depends(get_db),
) -> MessageOut:
    """API-09 (SB9-F-02, SB9-NF-05): Admin TU mereset data wajah guru."""
    faces.remove(db, request, profile=_teacher(db, teacher_id), actor_user_id=admin.id, by="admin")
    return MessageOut(message="Berhasil: Data wajah guru direset")
