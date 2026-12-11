"""SESI ABSENSI SISWA (/api/student-sessions) — API-32..38 (F-12).

SB9-F-03 (pindai kartu QR siswa oleh guru), SB9-F-05 (tutup sesi → status bawaan),
SB9-NF-03 (≤ 1 detik per kartu), SB9-NF-07 (pemindai, perangkat, dan perubahan tercatat),
SB9-C-02 (siswa tidak punya akun; kehadiran hanya lewat pemindaian guru).
Hak akses: Guru membuka, memindai, menutup; Admin TU melihat, mengoreksi status, menutup (D-46).
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.common import MSG_REQUIRED, invalid
from app.api.deps import get_db, require_api
from app.api.schemas import Text, Token, UtcDateTime
from app.core.clock import get_now
from app.db.models import StudentSession, User
from app.services import sessions as svc

router = APIRouter(prefix="/student-sessions", tags=["sesi absensi siswa"])

MAX_NOTE = 255


class ClassroomRef(BaseModel):
    id: int
    name: str
    grade: str


class Counts(BaseModel):
    hadir: int
    terlambat: int
    sakit: int
    izin: int
    alpa: int
    belum: int
    total: int


class SessionOut(BaseModel):
    id: int
    date: date
    status: str
    classroom: ClassroomRef
    opened_by: str
    opened_at: UtcDateTime
    closed_at: UtcDateTime | None
    counts: Counts


class SessionList(BaseModel):
    date: date
    items: list[SessionOut]


class RosterItem(BaseModel):
    student_id: int
    nis: str
    full_name: str
    status: str | None
    method: str | None
    scanned_at: UtcDateTime | None
    scanned_by: str | None
    note: str | None


class SessionDetail(SessionOut):
    timezone: str
    student_late_after: str
    students: list[RosterItem]


class ClosedOut(SessionOut):
    auto_marked: int


class OpenBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classroom_id: int | None = None


class BundleStudent(BaseModel):
    student_id: int
    nis: str
    full_name: str
    token_hash: str
    status: str | None


class BundleOut(BaseModel):
    session: SessionOut
    timezone: str
    student_late_after: str
    generated_at: UtcDateTime
    hash: str
    students: list[BundleStudent]


class ScanEvent(BaseModel):
    """Satu pindaian dari HP (online atau antrean offline). Dicek per kejadian, bukan 422."""

    client_event_id: Token | None = None
    qr_token: Token | None = None
    scanned_at: datetime | None = None
    device_info: Text | None = None


class SyncBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    events: list[ScanEvent] = Field(min_length=1, max_length=100)


class StudentRef(BaseModel):
    id: int
    nis: str
    full_name: str


class ScanAttendance(BaseModel):
    status: str
    method: str
    scanned_at: UtcDateTime | None


class ScanResult(BaseModel):
    client_event_id: str
    result: str
    code: str
    message: str
    student: StudentRef | None
    attendance: ScanAttendance | None


class SyncOut(BaseModel):
    results: list[ScanResult]
    counts: Counts


class StatusBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Text | None = None
    note: Text | None = None


def _session_out(db: Session, session: StudentSession, **extra: Any) -> dict[str, Any]:
    return {**svc.summary(db, session), **extra}


@router.get("", response_model=SessionList, openapi_extra={"x-api-id": "API-32"})
def list_sessions(
    user: User = Depends(require_api("API-32")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    date_: date | None = Query(None, alias="date"),
    classroom_id: int | None = Query(None),
) -> SessionList:
    """API-32 (SB9-F-03): sesi pada satu tanggal (bawaan hari ini), bisa disaring per kelas."""
    day = date_ or svc.school_date(svc.settings_row(db), now)
    query = select(StudentSession).where(StudentSession.date == day)
    if classroom_id is not None:
        query = query.where(StudentSession.classroom_id == classroom_id)
    items = [svc.summary(db, s) for s in db.scalars(query)]
    items.sort(key=lambda item: (item["classroom"]["name"], item["id"]))
    return SessionList(date=day, items=[SessionOut(**i) for i in items])


@router.post(
    "/open", response_model=SessionOut, status_code=201, openapi_extra={"x-api-id": "API-33"}
)
def open_session(
    body: OpenBody,
    request: Request,
    response: Response,
    user: User = Depends(require_api("API-33")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> SessionOut:
    """API-33 (SB9-F-03): buka sesi hari ini untuk kelas mana pun (wali atau guru pengganti).
    Bila kelas itu sudah punya sesi terbuka hari ini, sesi yang sama dipakai (200)."""
    if body.classroom_id is None:
        raise invalid("classroom_id", MSG_REQUIRED)
    profile = svc.require_teacher(db, user)
    session, created = svc.open_session(
        db,
        request,
        classroom_id=body.classroom_id,
        profile=profile,
        actor_user_id=user.id,
        now=now,
    )
    if not created:
        response.status_code = 200
    return SessionOut(**_session_out(db, session))


@router.get("/{session_id}", response_model=SessionDetail, openapi_extra={"x-api-id": "API-34"})
def session_detail(
    session_id: int,
    user: User = Depends(require_api("API-34")),
    db: Session = Depends(get_db),
) -> SessionDetail:
    """API-34 (SB9-F-03, SB9-F-05): detail sesi + daftar siswa dan statusnya."""
    session = svc.get_session(db, session_id)
    row = svc.settings_row(db)
    students = svc.roster(db, session)
    rows = svc.attendance_rows(db, session)
    return SessionDetail(
        **svc.summary(db, session, students, rows),
        timezone=row.timezone,
        student_late_after=row.student_late_after,
        students=[RosterItem(**i) for i in svc.roster_items(db, students, rows)],
    )


@router.get(
    "/{session_id}/offline-bundle", response_model=BundleOut, openapi_extra={"x-api-id": "API-35"}
)
def offline_bundle(
    session_id: int,
    user: User = Depends(require_api("API-35")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> BundleOut:
    """API-35 (SB9-F-03, SB9-NF-03): daftar siswa + hash kode kartu agar HP bisa mencocokkan
    kartu tanpa internet. Kode kartu asli tidak dikirim (D-46)."""
    svc.require_teacher(db, user)
    session = svc.get_session(db, session_id)
    row = svc.settings_row(db)
    students = svc.roster(db, session)
    rows = svc.attendance_rows(db, session)
    return BundleOut(
        session=SessionOut(**svc.summary(db, session, students, rows)),
        timezone=row.timezone,
        student_late_after=row.student_late_after,
        generated_at=now,
        hash=svc.HASH_RULE,
        students=[
            BundleStudent(
                student_id=s.id,
                nis=s.nis,
                full_name=s.full_name,
                token_hash=svc.token_hash(session.id, s.qr_token),
                status=rows[s.id].status if s.id in rows else None,
            )
            for s in students
            if s.is_active and s.classroom_id == session.classroom_id
        ],
    )


@router.post("/{session_id}/sync", response_model=SyncOut, openapi_extra={"x-api-id": "API-36"})
def sync_scans(
    session_id: int,
    body: SyncBody,
    request: Request,
    user: User = Depends(require_api("API-36")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> SyncOut:
    """API-36 (SB9-F-03, SB9-NF-03, SB9-NF-07): kirim hasil pindai (online 1 kartu, offline
    sampai 100). Kiriman ulang `client_event_id` yang sama tidak membuat data ganda."""
    profile = svc.require_teacher(db, user)
    session = svc.get_session(db, session_id)
    flow = svc.ScanSync(db, request, session, profile=profile, actor_user_id=user.id, now=now)
    results = []
    for event in body.events:
        outcome = flow.process(event.model_dump())
        student, row = outcome.student, outcome.attendance
        results.append(
            ScanResult(
                client_event_id=outcome.client_event_id,
                result=outcome.result,
                code=outcome.code,
                message=outcome.message,
                student=StudentRef(id=student.id, nis=student.nis, full_name=student.full_name)
                if student
                else None,
                attendance=ScanAttendance(
                    status=row.status, method=row.method, scanned_at=row.scanned_at
                )
                if row
                else None,
            )
        )
    flow.finish()
    return SyncOut(results=results, counts=Counts(**svc.summary(db, session)["counts"]))


@router.patch(
    "/{session_id}/attendance/{student_id}",
    response_model=RosterItem,
    openapi_extra={"x-api-id": "API-37"},
)
def update_status(
    session_id: int,
    student_id: int,
    body: StatusBody,
    request: Request,
    user: User = Depends(require_api("API-37")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> RosterItem:
    """API-37 (SB9-F-03, SB9-F-06): ubah status siswa manual (hadir/terlambat/sakit/izin/alpa);
    status lama dan baru tercatat di log audit."""
    if not body.status:
        raise invalid("status", MSG_REQUIRED)
    if body.status not in svc.STATUSES:
        raise invalid("status", "Gagal: Status harus hadir, terlambat, sakit, izin, atau alpa")
    note = (body.note or "").strip() or None
    if note and len(note) > MAX_NOTE:
        raise invalid("note", "Gagal: Keterangan maksimal 255 karakter")
    session = svc.get_session(db, session_id)
    profile = svc.teacher_for(db, user)
    student, row = svc.set_status(
        db,
        request,
        session,
        student_id=student_id,
        status=body.status,
        note=note,
        actor_user_id=user.id,
        teacher_id=profile.id if profile else None,
        now=now,
    )
    names = svc.teacher_names(db, {row.scanned_by_teacher_id} - {None})
    return RosterItem(**svc.roster_item(student, row, names))


@router.post("/{session_id}/close", response_model=ClosedOut, openapi_extra={"x-api-id": "API-38"})
def close_session(
    session_id: int,
    request: Request,
    user: User = Depends(require_api("API-38")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> ClosedOut:
    """API-38 (SB9-F-03, SB9-F-05): tutup sesi; siswa yang belum dipindai diberi status bawaan
    dari Pengaturan (`alpa`), metode `auto`."""
    session = svc.get_session(db, session_id)
    marked = svc.close_session(db, request, session, actor_user_id=user.id, now=now)
    return ClosedOut(**_session_out(db, session), auto_marked=marked)
