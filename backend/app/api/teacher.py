"""GURU: profil dan absen masuk (/api/teacher) — API-23, API-27..29 (F-10), API-30, API-31 (F-11),
API-24 kelas untuk pindai kartu siswa (F-12).

SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SB9-NF-02, SB9-NF-05, SB9-F-05 (riwayat).
Hanya absen masuk.
"""

from __future__ import annotations

import base64
import binascii
import re
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.common import MSG_REQUIRED, invalid
from app.api.deps import get_db, require_api
from app.api.schemas import EMBEDDING_MAX, Photo, Text, Token, UtcDateTime
from app.core.clock import get_now
from app.core.config import Settings, get_settings
from app.core.errors import api_error
from app.db.models import (
    Classroom,
    Student,
    StudentSession,
    TeacherAttendance,
    TeacherProfile,
    User,
)
from app.services import attendance as svc
from app.services import offline
from app.services.faces import MAX_PHOTO_BYTES

router = APIRouter(prefix="/teacher", tags=["guru"])

HISTORY_DAYS = 30  # C300 API-28: bawaan 30 hari
MAX_HISTORY_DAYS = 366
EVENT_ID = re.compile(r"[A-Za-z0-9._:-]{8,80}")


class CheckInBody(BaseModel):
    """API-29. Kolom boleh kosong di sini agar pesan per kolom berbahasa Indonesia."""

    model_config = ConfigDict(extra="forbid")

    nonce: Token | None = None
    latitude: float | None = None
    longitude: float | None = None
    accuracy_m: float | None = None
    photo: Photo | None = None
    client_event_id: Token | None = None
    captured_at: datetime | None = None


class SchoolOut(BaseModel):
    name: str
    latitude: float
    longitude: float
    radius_m: int
    max_accuracy_m: int


class AttendanceOut(BaseModel):
    id: int
    date: date
    check_in_at: UtcDateTime
    status: str
    distance_m: float | None
    source: str


class TodayOut(BaseModel):
    date: date
    timezone: str
    checkin_start: str
    checkin_end: str
    late_after: str
    face_enrolled: bool
    checked_in: bool
    attendance: AttendanceOut | None
    school: SchoolOut


class TodayWithNonce(TodayOut):
    nonce: str | None
    nonce_expires_at: UtcDateTime | None


class CheckInOut(BaseModel):
    id: int
    date: date
    check_in_at: UtcDateTime
    status: str
    distance_m: float | None
    message: str


class HistoryItem(BaseModel):
    date: date
    check_in_at: UtcDateTime
    status: str
    distance_m: float | None
    source: str


class HistoryOut(BaseModel):
    date_from: date
    date_to: date
    items: list[HistoryItem]


class TeacherInfo(BaseModel):
    id: int
    full_name: str
    nip: str
    face_enrolled: bool
    face_enrolled_at: UtcDateTime | None


class ClassRef(BaseModel):
    id: int
    name: str


class MeOut(BaseModel):
    teacher: TeacherInfo
    homeroom_classes: list[ClassRef]
    today: TodayOut


def _profile(db: Session, user: User) -> TeacherProfile:
    profile = db.scalar(select(TeacherProfile).where(TeacherProfile.user_id == user.id))
    if profile is None:
        raise api_error(404, "teacher_profile_not_found", "Gagal: Profil guru tidak ditemukan")
    return profile


def _attendance_out(row: TeacherAttendance | None) -> AttendanceOut | None:
    if row is None:
        return None
    return AttendanceOut(
        id=row.id,
        date=row.date,
        check_in_at=row.check_in_at,
        status=row.status,
        distance_m=row.distance_m,
        source=row.source,
    )


def _today(db: Session, profile: TeacherProfile, now: datetime) -> dict:
    row = svc.school_settings(db)
    day = svc.local_now(row, now).date()
    done = svc.today_attendance(db, profile.id, day)
    return {
        "date": day,
        "timezone": row.timezone,
        "checkin_start": row.teacher_checkin_start,
        "checkin_end": row.teacher_checkin_end,
        "late_after": row.teacher_late_after,
        "face_enrolled": profile.face_enrolled,
        "checked_in": done is not None,
        "attendance": _attendance_out(done),
        "school": SchoolOut(
            name=row.school_name,
            latitude=row.latitude,
            longitude=row.longitude,
            radius_m=row.radius_m,
            max_accuracy_m=row.max_accuracy_m,
        ),
    }


@router.get("/me", response_model=MeOut, openapi_extra={"x-api-id": "API-23"})
def teacher_me(
    user: User = Depends(require_api("API-23")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> MeOut:
    """API-23 (SB9-F-08, SB9-F-01): profil, kelas wali, status hari ini, pengaturan absen (S02)."""
    profile = _profile(db, user)
    classes = db.execute(
        select(Classroom.id, Classroom.name)
        .where(Classroom.homeroom_teacher_id == profile.id)
        .order_by(Classroom.name)
    ).all()
    return MeOut(
        teacher=TeacherInfo(
            id=profile.id,
            full_name=user.full_name,
            nip=profile.nip,
            face_enrolled=profile.face_enrolled,
            face_enrolled_at=profile.face_enrolled_at,
        ),
        homeroom_classes=[ClassRef(id=c.id, name=c.name) for c in classes],
        today=TodayOut(**_today(db, profile, now)),
    )


class SessionRef(BaseModel):
    id: int
    status: str


class TeacherClass(BaseModel):
    id: int
    name: str
    grade: str
    is_homeroom: bool
    homeroom_teacher_name: str
    student_count: int
    session: SessionRef | None


class TeacherClasses(BaseModel):
    date: date
    items: list[TeacherClass]


@router.get("/classes", response_model=TeacherClasses, openapi_extra={"x-api-id": "API-24"})
def teacher_classes(
    user: User = Depends(require_api("API-24")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> TeacherClasses:
    """API-24 (SB9-F-03): kelas untuk S04. Kelas wali di atas; kelas lain ikut tampil agar guru
    pengganti bisa memindai saat wali kelas berhalangan (C200 SB9-F-03, UC-03; D-46)."""
    profile = _profile(db, user)
    day = svc.local_now(svc.school_settings(db), now).date()
    active = (
        select(Student.classroom_id, func.count().label("n"))
        .where(Student.is_active.is_(True))
        .group_by(Student.classroom_id)
        .subquery()
    )
    rows = db.execute(
        select(Classroom, User.full_name, func.coalesce(active.c.n, 0), StudentSession)
        .join(TeacherProfile, TeacherProfile.id == Classroom.homeroom_teacher_id)
        .join(User, User.id == TeacherProfile.user_id)
        .outerjoin(active, active.c.classroom_id == Classroom.id)
        .outerjoin(
            StudentSession,
            (StudentSession.classroom_id == Classroom.id) & (StudentSession.date == day),
        )
    ).all()
    items = [
        TeacherClass(
            id=c.id,
            name=c.name,
            grade=c.grade,
            is_homeroom=c.homeroom_teacher_id == profile.id,
            homeroom_teacher_name=homeroom,
            student_count=count,
            session=SessionRef(id=s.id, status=s.status) if s else None,
        )
        for c, homeroom, count, s in rows
    ]
    items.sort(key=lambda i: (not i.is_homeroom, i.name))
    return TeacherClasses(date=day, items=items)


@router.get(
    "/attendance/today", response_model=TodayWithNonce, openapi_extra={"x-api-id": "API-27"}
)
def attendance_today(
    user: User = Depends(require_api("API-27")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> TodayWithNonce:
    """API-27 (SB9-F-01, SB9-F-02): status hari ini + nonce sekali pakai untuk API-29 (S03)."""
    profile = _profile(db, user)
    today = _today(db, profile, now)
    nonce = None
    if profile.face_enrolled and not today["checked_in"]:
        nonce = svc.issue_nonce(db, profile.id, today["date"], now)
    return TodayWithNonce(
        **today,
        nonce=nonce.nonce if nonce else None,
        nonce_expires_at=(nonce.created_at + svc.NONCE_TTL) if nonce else None,
    )


def _check_input(body: CheckInBody) -> svc.CheckInInput:
    """Isian API-29 diperiksa per kolom (pesan Indonesia, field) sebelum nonce dipakai."""
    for field in ("nonce", "latitude", "longitude", "accuracy_m", "photo", "client_event_id"):
        if getattr(body, field) in (None, ""):
            raise invalid(field, MSG_REQUIRED)
    if not -90 <= body.latitude <= 90:
        raise invalid("latitude", "Gagal: Lintang tidak valid")
    if not -180 <= body.longitude <= 180:
        raise invalid("longitude", "Gagal: Bujur tidak valid")
    if not 0 < body.accuracy_m <= 100_000:
        raise invalid("accuracy_m", "Gagal: Akurasi GPS tidak valid")
    if not EVENT_ID.fullmatch(body.client_event_id):
        raise invalid("client_event_id", "Gagal: ID kejadian tidak valid")
    text = body.photo.partition(",")[2] if body.photo.startswith("data:") else body.photo
    try:
        photo = base64.b64decode(text, validate=True)
    except (binascii.Error, ValueError):
        photo = b""
    if not photo:
        raise invalid("photo", "Gagal: Foto tidak bisa dibaca. Ambil ulang foto wajah.")
    if len(photo) > MAX_PHOTO_BYTES:
        raise invalid("photo", "Gagal: Foto terlalu besar (maks. 1 MB)")
    return svc.CheckInInput(
        nonce=body.nonce,
        latitude=body.latitude,
        longitude=body.longitude,
        accuracy_m=body.accuracy_m,
        photo=photo,
        client_event_id=body.client_event_id,
        captured_at=body.captured_at,
    )


@router.post(
    "/attendance/check-in",
    response_model=CheckInOut,
    status_code=201,
    openapi_extra={"x-api-id": "API-29"},
)
def check_in(
    body: CheckInBody,
    request: Request,
    response: Response,
    user: User = Depends(require_api("API-29")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    now: datetime = Depends(get_now),
) -> CheckInOut:
    """API-29 (SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-01, SB9-NF-02): absen masuk GPS + wajah."""
    profile = _profile(db, user)
    flow = svc.CheckIn(db, settings, request, profile=profile, actor_user_id=user.id, now=now)
    if body.client_event_id and (done := flow.existing(body.client_event_id)) is not None:
        response.status_code = 200  # kiriman ulang: data yang sama, tanpa absen ganda
        attendance = done
    else:
        flow.precheck()
        attendance = flow.run(_check_input(body))
    return CheckInOut(
        id=attendance.id,
        date=attendance.date,
        check_in_at=attendance.check_in_at,
        status=attendance.status,
        distance_m=attendance.distance_m,
        message=svc.success_message(attendance, flow.row),
    )


@router.get("/attendance/history", response_model=HistoryOut, openapi_extra={"x-api-id": "API-28"})
def attendance_history(
    user: User = Depends(require_api("API-28")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
) -> HistoryOut:
    """API-28 (SB9-F-05): riwayat absen guru sendiri, bawaan 30 hari terakhir, terbaru dulu."""
    profile = _profile(db, user)
    today = svc.local_now(svc.school_settings(db), now).date()
    end = date_to or today
    start = date_from or (end - timedelta(days=HISTORY_DAYS - 1))
    if start > end:
        raise api_error(
            422,
            "invalid_date_range",
            "Gagal: Tanggal awal harus sebelum atau sama dengan tanggal akhir",
        )
    if (end - start).days + 1 > MAX_HISTORY_DAYS:
        raise api_error(422, "invalid_date_range", "Gagal: Rentang tanggal maksimal 366 hari")
    rows = db.scalars(
        select(TeacherAttendance)
        .where(
            TeacherAttendance.teacher_id == profile.id,
            TeacherAttendance.date >= start,
            TeacherAttendance.date <= end,
        )
        .order_by(TeacherAttendance.date.desc())
    )
    return HistoryOut(
        date_from=start,
        date_to=end,
        items=[
            HistoryItem(
                date=r.date,
                check_in_at=r.check_in_at,
                status=r.status,
                distance_m=r.distance_m,
                source=r.source,
            )
            for r in rows
        ],
    )


# --- F-11: absen tanpa internet ------------------------------------------------------------------


class PackNonce(BaseModel):
    date: date
    nonce: str


class PackSettings(BaseModel):
    school_name: str
    latitude: float
    longitude: float
    radius_m: int
    max_accuracy_m: int
    checkin_start: str
    checkin_end: str
    late_after: str
    timezone: str
    face_threshold: float
    liveness_threshold: float
    max_sync_age_hours: int


class PackModel(BaseModel):
    key: str
    filename: str
    sha256: str
    url: str


class OfflinePackOut(BaseModel):
    teacher_id: int
    generated_at: UtcDateTime
    expires_at: UtcDateTime
    pack_key: str
    samples: list[str]
    nonces: list[PackNonce]
    settings: PackSettings
    models: list[PackModel]


class OfflineEvent(BaseModel):
    """Satu absen yang direkam HP tanpa internet. Diperiksa per kejadian (bukan 422 seluruhnya)."""

    client_event_id: Token | None = None
    nonce: Token | None = None
    captured_at: datetime | None = None
    latitude: float | None = None
    longitude: float | None = None
    accuracy_m: float | None = None
    embedding: list[float] | None = Field(None, max_length=EMBEDDING_MAX)
    liveness: float | None = None
    device_info: Text | None = None


class SyncBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    events: list[OfflineEvent] = Field(min_length=1, max_length=20)


class SyncResult(BaseModel):
    client_event_id: str
    result: str
    code: str
    message: str
    attendance: AttendanceOut | None


class SyncOut(BaseModel):
    results: list[SyncResult]


@router.get("/offline-pack", response_model=OfflinePackOut, openapi_extra={"x-api-id": "API-31"})
def offline_pack(
    request: Request,
    user: User = Depends(require_api("API-31")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    now: datetime = Depends(get_now),
) -> OfflinePackOut:
    """API-31 (SB9-F-01, SB9-F-02, SB9-NF-05): paket absen tanpa internet (embedding terenkripsi,
    nonce 7 hari, pengaturan, daftar model)."""
    profile = _profile(db, user)
    row = svc.school_settings(db)
    if settings.face_key_bytes is None:
        raise api_error(
            503, "face_service_unavailable", "Gagal: Layanan wajah belum siap. Hubungi Admin TU."
        )
    if not profile.face_enrolled:
        raise api_error(
            409,
            "face_not_enrolled",
            "Gagal: Wajah belum direkam. Rekam wajah dulu di menu Rekam Wajah",
        )
    pack = offline.build_pack(
        db, settings, request, profile=profile, actor_user_id=user.id, row=row, now=now
    )
    return OfflinePackOut(**pack)


@router.post("/attendance/sync", response_model=SyncOut, openapi_extra={"x-api-id": "API-30"})
def sync_offline(
    body: SyncBody,
    request: Request,
    user: User = Depends(require_api("API-30")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    now: datetime = Depends(get_now),
) -> SyncOut:
    """API-30 (SB9-F-01, SB9-F-02, SB9-NF-07): kirim absen offline; tiap kejadian dicek ulang."""
    profile = _profile(db, user)
    flow = offline.OfflineSync(
        db,
        settings,
        request,
        profile=profile,
        actor_user_id=user.id,
        row=svc.school_settings(db),
        now=now,
    )
    results = []
    for event in body.events:
        outcome = flow.process(event.model_dump())
        results.append(
            SyncResult(
                client_event_id=outcome.client_event_id,
                result=outcome.result,
                code=outcome.code,
                message=outcome.message,
                attendance=_attendance_out(outcome.attendance),
            )
        )
    return SyncOut(results=results)
