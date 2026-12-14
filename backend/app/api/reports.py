"""LAPORAN (/api/reports) — API-39..43, SB9-F-05, SB9-D-08 (F-14, C300 Tabel 3.5, D-48).

- API-39 daftar kelas untuk filter; API-40/41 rekap guru (JSON / unduh); API-42/43 rekap siswa
  per bulan per kelas (JSON / unduh). Unduhan xlsx atau pdf ≤ 4 detik (C200 Fitur 5).
- Hak akses (D-27): Admin TU dan Kepala Sekolah semua laporan; Guru hanya rekap siswa kelas walinya
  (Tabel 3.7 "rekap kelas wali"), laporan guru tidak.
- Setiap unduhan tercatat di log audit `report_downloaded` (C300 3.6, SB9-NF-07).
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.api.common import MSG_REQUIRED, invalid, saving
from app.api.deps import get_db, require_api
from app.api.schemas import QUERY_CAP
from app.core.clock import get_now
from app.core.errors import api_error
from app.core.permissions import OWN_DATA_ROLES
from app.db.models import Classroom, Student, TeacherProfile, User
from app.services import report_files as files
from app.services import reports as svc
from app.services.attendance import local_now, zone_label
from app.services.audit import record_audit, request_info
from app.services.sessions import settings_row, teacher_for

router = APIRouter(prefix="/reports", tags=["laporan"])

MAX_DAYS = 366
MSG_RANGE = "Gagal: Rentang tanggal awal tidak boleh melebihi tanggal akhir"  # C200 Fitur 5
MSG_MAX_RANGE = f"Gagal: Rentang tanggal maksimal {MAX_DAYS} hari"
MSG_MONTH = "Gagal: Bulan harus berformat YYYY-MM, mis. 2026-12"
MSG_FORMAT = "Gagal: Format unduhan harus xlsx atau pdf"
MSG_GROUP = "Gagal: Jenis rekap harus guru atau karyawan"  # D-59
MSG_NOT_HOMEROOM = "Gagal: Anda hanya bisa melihat rekap kelas wali Anda"
MONTH_RE = re.compile(r"^(\d{4})-(\d{2})$")
Status = Literal["hadir", "terlambat", "sakit", "izin", "alpa", "belum"]


# --- skema --------------------------------------------------------------------------------------


class ReportClass(BaseModel):
    id: int
    name: str
    grade: str
    homeroom_teacher_name: str
    active_student_count: int


class ReportClassList(BaseModel):
    items: list[ReportClass]


class TeacherTotals(BaseModel):
    days: int
    hadir: int
    terlambat: int
    alpa: int
    percent: float | None


class TeacherRowOut(BaseModel):
    teacher_id: int
    nip: str
    full_name: str
    is_active: bool
    days: int
    hadir: int
    terlambat: int
    alpa: int
    percent: float | None
    average_check_in: str | None


class TeacherDayOut(BaseModel):
    date: date
    status: str
    check_in: str | None
    source: str | None


class TeacherReportOut(BaseModel):
    date_from: date
    date_to: date
    timezone: str
    school_days: list[date]
    has_data: bool
    message: str | None
    items: list[TeacherRowOut]
    totals: TeacherTotals
    days: list[TeacherDayOut] | None = None


class StatusCounts(BaseModel):
    hadir: int
    terlambat: int
    sakit: int
    izin: int
    alpa: int
    belum: int


class StudentTotals(StatusCounts):
    days: int
    percent: float | None


class SessionDayOut(BaseModel):
    date: date
    session_id: int
    status: str
    counts: StatusCounts


class StudentRowOut(BaseModel):
    student_id: int
    nis: str
    full_name: str
    is_active: bool
    statuses: list[Status | None]
    counts: StatusCounts
    days: int
    percent: float | None


class ReportClassroom(BaseModel):
    id: int
    name: str
    grade: str
    homeroom_teacher_name: str


class StudentReportOut(BaseModel):
    month: str
    timezone: str
    classroom: ReportClassroom
    days: list[SessionDayOut]
    has_data: bool
    message: str | None
    items: list[StudentRowOut]
    totals: StudentTotals


# --- pemeriksaan isian --------------------------------------------------------------------------


def _range(db: Session, now: datetime, date_from: date | None, date_to: date | None):
    today = local_now(settings_row(db), now).date()
    end = date_to or today
    start = date_from or end.replace(day=1)
    if start > end:
        raise api_error(422, "invalid_date_range", MSG_RANGE, field="date_from")
    if (end - start).days + 1 > MAX_DAYS:
        raise api_error(422, "invalid_date_range", MSG_MAX_RANGE, field="date_from")
    return start, end


def _month(db: Session, now: datetime, value: str | None) -> date:
    if not value:
        return local_now(settings_row(db), now).date().replace(day=1)
    match = MONTH_RE.match(value.strip())
    if not match or not 1 <= int(match.group(2)) <= 12:
        raise invalid("month", MSG_MONTH)
    return date(int(match.group(1)), int(match.group(2)), 1)


def _format(value: str | None) -> str:
    fmt = (value or "").strip().lower()
    if fmt not in ("xlsx", "pdf"):
        raise invalid("format", MSG_FORMAT)
    return fmt


def _group(value: str | None) -> str:
    """D-59: `group` API-40/41 — `guru` (bawaan; guru + Kepala Sekolah) atau `karyawan`."""
    group = (value or "guru").strip()
    if group not in svc.REPORT_GROUPS:
        raise invalid("group", MSG_GROUP)
    return group


def _teacher(db: Session, teacher_id: int | None, group: str) -> int | None:
    """Profil yang diminta harus ada dan termasuk jenis rekap itu; selain itu 404."""
    if teacher_id is None:
        return None
    role = db.scalar(
        select(User.role)
        .join(TeacherProfile, TeacherProfile.user_id == User.id)
        .where(TeacherProfile.id == teacher_id)
    )
    if role not in svc.REPORT_GROUPS[group]:
        noun = svc.GROUP_LABELS[group].lower()
        raise api_error(404, "teacher_not_found", f"Gagal: Data {noun} tidak ditemukan")
    return teacher_id


def _classroom(db: Session, user: User, classroom_id: int | None) -> Classroom:
    """Kelas laporan siswa; Guru hanya kelas walinya (D-27, Tabel 3.7)."""
    if classroom_id is None:
        raise invalid("classroom_id", MSG_REQUIRED)
    classroom = db.get(Classroom, classroom_id)
    if classroom is None:
        raise api_error(404, "classroom_not_found", "Gagal: Data kelas tidak ditemukan")
    if user.role in OWN_DATA_ROLES:
        profile = teacher_for(db, user)
        if profile is None or classroom.homeroom_teacher_id != profile.id:
            raise api_error(403, "not_homeroom", MSG_NOT_HOMEROOM)
    return classroom


# --- bentuk respons -----------------------------------------------------------------------------


def _teacher_out(report: svc.TeacherReport, teacher_id: int | None) -> TeacherReportOut:
    items = [
        TeacherRowOut(
            teacher_id=r.teacher_id,
            nip=r.nip,
            full_name=r.full_name,
            is_active=r.is_active,
            days=r.days,
            hadir=r.counts["hadir"],
            terlambat=r.counts["terlambat"],
            alpa=r.counts["alpa"],
            percent=r.percent,
            average_check_in=r.average_check_in,
        )
        for r in report.rows
    ]
    days = None
    if teacher_id is not None and report.rows:
        row = report.rows[0]
        days = [
            TeacherDayOut(date=d, status=status, check_in=check_in, source=source)
            for d, status, check_in, source in zip(
                report.school_days, row.statuses, row.check_ins, row.sources, strict=True
            )
            if status is not None
        ]
    return TeacherReportOut(
        date_from=report.date_from,
        date_to=report.date_to,
        timezone=report.timezone,
        school_days=report.school_days,
        has_data=report.has_data,
        message=None if report.has_data else svc.NO_DATA,
        items=items,
        totals=TeacherTotals(**report.totals),
        days=days,
    )


def _student_out(report: svc.StudentReport) -> StudentReportOut:
    classroom = report.classroom
    return StudentReportOut(
        month=f"{report.month:%Y-%m}",
        timezone=report.timezone,
        classroom=ReportClassroom(
            id=classroom.id,
            name=classroom.name,
            grade=classroom.grade,
            homeroom_teacher_name=report.homeroom_teacher_name,
        ),
        days=[
            SessionDayOut(
                date=s.date, session_id=s.id, status=s.status, counts=report.day_counts(index)
            )
            for index, s in enumerate(report.sessions)
        ],
        has_data=report.has_data,
        message=None if report.has_data else svc.NO_DATA,
        items=[
            StudentRowOut(
                student_id=r.student_id,
                nis=r.nis,
                full_name=r.full_name,
                is_active=r.is_active,
                statuses=r.statuses,
                counts=StatusCounts(**r.counts),
                days=r.days,
                percent=r.percent,
            )
            for r in report.rows
        ],
        totals=StudentTotals(**report.totals),
    )


def _file(content: bytes, fmt: str, name: str) -> Response:
    media = files.XLSX_TYPE if fmt == "xlsx" else files.PDF_TYPE
    return Response(
        content,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="{name}.{fmt}"',
            "Cache-Control": "no-store",
        },
    )


def _safe(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]+", "-", value).strip("-") or "kelas"


# --- endpoint -----------------------------------------------------------------------------------


@router.get("/classes", response_model=ReportClassList, openapi_extra={"x-api-id": "API-39"})
def report_classes(
    user: User = Depends(require_api("API-39")),
    db: Session = Depends(get_db),
) -> ReportClassList:
    """API-39 (SB9-F-05): kelas untuk filter laporan; Guru hanya kelas walinya."""
    active = (
        select(
            Student.classroom_id.label("cid"),
            func.sum(case((Student.is_active.is_(True), 1), else_=0)).label("n"),
        )
        .group_by(Student.classroom_id)
        .subquery()
    )
    query = (
        select(Classroom, User.full_name, active.c.n)
        .join(TeacherProfile, TeacherProfile.id == Classroom.homeroom_teacher_id)
        .join(User, User.id == TeacherProfile.user_id)
        .outerjoin(active, active.c.cid == Classroom.id)
        .order_by(Classroom.grade, Classroom.name)
    )
    if user.role in OWN_DATA_ROLES:
        profile = teacher_for(db, user)
        if profile is None:
            return ReportClassList(items=[])
        query = query.where(Classroom.homeroom_teacher_id == profile.id)
    return ReportClassList(
        items=[
            ReportClass(
                id=c.id,
                name=c.name,
                grade=c.grade,
                homeroom_teacher_name=name,
                active_student_count=int(n or 0),
            )
            for c, name, n in db.execute(query)
        ]
    )


@router.get("/teachers", response_model=TeacherReportOut, openapi_extra={"x-api-id": "API-40"})
def teacher_report(
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
    teacher_id: int | None = Query(None),
    group: str | None = Query(None, max_length=QUERY_CAP),
    _user: User = Depends(require_api("API-40")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> TeacherReportOut:
    """API-40 (SB9-F-05, SB9-D-08): rekap guru atau karyawan (`group`, D-59) per rentang tanggal;
    bawaan awal bulan–hari ini."""
    start, end = _range(db, now, date_from, date_to)
    kind = _group(group)
    teacher_id = _teacher(db, teacher_id, kind)
    report = svc.teacher_report(db, settings_row(db), start, end, teacher_id, kind)
    return _teacher_out(report, teacher_id)


@router.get("/teachers/export", openapi_extra={"x-api-id": "API-41"})
def teacher_export(
    request: Request,
    format: str | None = Query(None, max_length=QUERY_CAP),  # noqa: A002 - nama parameter mengikuti C300
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
    teacher_id: int | None = Query(None),
    group: str | None = Query(None, max_length=QUERY_CAP),
    user: User = Depends(require_api("API-41")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> Response:
    """API-41 (SB9-F-05): unduh rekap guru/karyawan xlsx/pdf ≤ 4 detik; tanpa data → 404."""
    fmt = _format(format)
    kind = _group(group)
    start, end = _range(db, now, date_from, date_to)
    teacher_id = _teacher(db, teacher_id, kind)
    settings = settings_row(db)
    report = svc.teacher_report(db, settings, start, end, teacher_id, kind)
    if not report.has_data:
        raise api_error(404, "no_data", svc.NO_DATA)
    generated = files.generated_text(local_now(settings, now), zone_label(settings))
    build = files.teacher_xlsx if fmt == "xlsx" else files.teacher_pdf
    content = build(report, generated)
    with saving(db):
        record_audit(
            db,
            "report_downloaded",
            actor_user_id=user.id,
            detail={
                "report": "teachers",
                "group": kind,
                "format": fmt,
                "date_from": start.isoformat(),
                "date_to": end.isoformat(),
                **({"teacher_id": teacher_id} if teacher_id is not None else {}),
                "rows": len(report.rows),
                **request_info(request),
            },
        )
    return _file(content, fmt, f"rekap-{kind}-{start.isoformat()}_{end.isoformat()}")


@router.get("/students", response_model=StudentReportOut, openapi_extra={"x-api-id": "API-42"})
def student_report(
    month: str | None = Query(None, max_length=QUERY_CAP),
    classroom_id: int | None = Query(None),
    user: User = Depends(require_api("API-42")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> StudentReportOut:
    """API-42 (SB9-F-05, SB9-D-08): rekap siswa satu kelas per bulan + status per tanggal sesi."""
    classroom = _classroom(db, user, classroom_id)
    first = _month(db, now, month)
    return _student_out(svc.student_report(db, settings_row(db), classroom, first))


@router.get("/students/export", openapi_extra={"x-api-id": "API-43"})
def student_export(
    request: Request,
    format: str | None = Query(None, max_length=QUERY_CAP),  # noqa: A002 - nama parameter mengikuti C300
    month: str | None = Query(None, max_length=QUERY_CAP),
    classroom_id: int | None = Query(None),
    user: User = Depends(require_api("API-43")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> Response:
    """API-43 (SB9-F-05): unduh rekap siswa xlsx/pdf ≤ 4 detik; tanpa sesi → 404, tanpa berkas."""
    fmt = _format(format)
    classroom = _classroom(db, user, classroom_id)
    first = _month(db, now, month)
    settings = settings_row(db)
    report = svc.student_report(db, settings, classroom, first)
    if not report.has_data:
        raise api_error(404, "no_data", svc.NO_DATA)
    generated = files.generated_text(local_now(settings, now), zone_label(settings))
    build = files.student_xlsx if fmt == "xlsx" else files.student_pdf
    content = build(report, generated)
    with saving(db):
        record_audit(
            db,
            "report_downloaded",
            actor_user_id=user.id,
            detail={
                "report": "students",
                "format": fmt,
                "month": f"{first:%Y-%m}",
                "classroom_id": classroom.id,
                "classroom_name": classroom.name,
                "rows": len(report.rows),
                **request_info(request),
            },
        )
    return _file(content, fmt, f"rekap-siswa-{_safe(classroom.name)}-{first:%Y-%m}")
