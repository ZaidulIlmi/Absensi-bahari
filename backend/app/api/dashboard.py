"""DASHBOARD (/api/dashboard) — API-44, SB9-F-05, SB9-NF-04 (F-15, C300 Tabel 3.5, layar S05).

Ringkasan kehadiran satu tanggal untuk Admin TU dan Kepala Sekolah (Tabel 3.7): guru hadir/
terlambat/alpa/belum absen, karyawan terpisah dengan aturan yang sama (D-60), siswa per kelas,
sesi kelas, dan tren % kehadiran harian (D-49).
Hanya baca; tidak dicatat di log audit (bukan perubahan data atau unduhan).
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.common import invalid
from app.api.deps import get_db, require_api
from app.api.schemas import QUERY_CAP
from app.core.clock import get_now
from app.db.models import User
from app.services import dashboard as svc
from app.services.attendance import local_now
from app.services.reports import NO_DATA
from app.services.sessions import settings_row

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

MSG_DATE = "Gagal: Tanggal harus berformat YYYY-MM-DD, mis. 2026-12-04"
MSG_FUTURE = "Gagal: Tanggal tidak boleh melewati hari ini"


class MissingTeacher(BaseModel):
    teacher_id: int
    full_name: str
    status: Literal["alpa", "belum_absen"]


class TeacherSummary(BaseModel):
    total: int
    hadir: int
    terlambat: int
    alpa: int
    belum_absen: int
    percent: float | None
    missing: list[MissingTeacher]


class StatusCounts(BaseModel):
    hadir: int
    terlambat: int
    sakit: int
    izin: int
    alpa: int
    belum: int


class StudentSummary(StatusCounts):
    total: int
    percent: float | None


class SessionSummary(BaseModel):
    classes: int
    open: int
    closed: int
    not_opened: int


class ClassSummary(BaseModel):
    id: int
    name: str
    grade: str
    homeroom_teacher_name: str
    active_students: int
    session_id: int | None
    session_status: Literal["open", "closed"] | None
    counts: StatusCounts
    total: int
    percent: float | None


class TrendDay(BaseModel):
    date: date
    teachers_percent: float | None
    employees_percent: float | None  # D-60
    students_percent: float | None


class Trend(BaseModel):
    month: str
    days: list[TrendDay]


class DashboardSummary(BaseModel):
    date: date
    timezone: str
    is_today: bool
    checkin_open: bool
    checkin_end: str
    school_day: bool
    has_data: bool
    message: str | None
    teachers: TeacherSummary
    employees: TeacherSummary  # D-60: karyawan, bentuk sama dengan guru
    students: StudentSummary
    sessions: SessionSummary
    classes: list[ClassSummary]
    trend: Trend


def _staff(day: svc.TeacherDay) -> TeacherSummary:
    return TeacherSummary(
        total=day.total,
        hadir=day.hadir,
        terlambat=day.terlambat,
        alpa=day.alpa,
        belum_absen=day.belum_absen,
        percent=day.percent,
        missing=[MissingTeacher(**m) for m in day.missing],
    )


def _day(value: str | None, today: date) -> date:
    if not value:
        return today
    try:
        day = date.fromisoformat(value.strip())
    except ValueError:
        raise invalid("date", MSG_DATE) from None
    if len(value.strip()) != 10:
        raise invalid("date", MSG_DATE)
    if day > today:
        raise invalid("date", MSG_FUTURE)
    return day


@router.get("/summary", response_model=DashboardSummary, openapi_extra={"x-api-id": "API-44"})
def dashboard_summary(
    response: Response,
    date: str | None = Query(None, max_length=QUERY_CAP),
    user: User = Depends(require_api("API-44")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> DashboardSummary:
    """API-44 (SB9-F-05, SB9-NF-04): ringkasan kehadiran harian `?date=` (bawaan hari ini) + tren
    harian bulan itu. Admin TU dan Kepala Sekolah."""
    row = settings_row(db)
    day = _day(date, local_now(row, now).date())
    result = svc.summary(db, row, day, now)
    response.headers["Cache-Control"] = "no-store"
    return DashboardSummary(
        date=result.day,
        timezone=result.timezone,
        is_today=result.is_today,
        checkin_open=result.checkin_open,
        checkin_end=result.checkin_end,
        school_day=result.school_day,
        has_data=result.has_data,
        message=None if result.has_data else NO_DATA,
        teachers=_staff(result.teachers),
        employees=_staff(result.employees),
        students=StudentSummary(**result.students),
        sessions=SessionSummary(**result.sessions),
        classes=[
            ClassSummary(
                id=c.classroom.id,
                name=c.classroom.name,
                grade=c.classroom.grade,
                homeroom_teacher_name=c.homeroom_teacher_name,
                active_students=c.active_students,
                session_id=c.session.id if c.session else None,
                session_status=c.session.status if c.session else None,
                counts=StatusCounts(**c.counts),
                total=c.total,
                percent=c.percent,
            )
            for c in result.classes
        ],
        trend=Trend(
            month=f"{result.day:%Y-%m}",
            days=[
                TrendDay(
                    date=p.day,
                    teachers_percent=p.teachers,
                    employees_percent=p.employees,
                    students_percent=p.students,
                )
                for p in result.trend
            ],
        ),
    )
