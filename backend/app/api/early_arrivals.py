"""PERINGKAT DATANG PALING AWAL (/api/reports/early-arrivals) — API-45/46, SB9-F-10 (D-03),
SB9-F-05, SB9-NF-11 (F-16, D-50).

- API-45 peringkat guru, karyawan (D-60), atau siswa per minggu/bulan/semester; API-46 unduh
  xlsx/pdf (semua yang diperingkat) dan tercatat di log audit `report_downloaded`.
- Hak akses (Tabel 3.7, D-50): Admin TU dan Kepala Sekolah melihat semua. Guru: peringkat siswa
  hanya kelas walinya; peringkat guru hanya posisinya sendiri (`me`, daftar nama kosong) dan tidak
  boleh mengunduh peringkat guru. Karyawan sama untuk peringkat karyawan (D-58, D-60); guru tidak
  bisa membuka peringkat karyawan dan sebaliknya.
"""

from __future__ import annotations

from datetime import date, datetime

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.common import MSG_REQUIRED, invalid, saving
from app.api.deps import get_db, require_api
from app.api.reports import MONTH_RE, MSG_MONTH, _file, _format, _safe
from app.api.schemas import QUERY_CAP
from app.core.clock import get_now
from app.core.errors import api_error
from app.core.permissions import KARYAWAN, OWN_DATA_ROLES
from app.db.models import Classroom, User
from app.services import early_arrivals as svc
from app.services import report_files as files
from app.services.attendance import local_now, zone_label
from app.services.audit import record_audit, request_info
from app.services.reports import NO_DATA
from app.services.sessions import settings_row, teacher_for

router = APIRouter(prefix="/reports", tags=["laporan"])

DEFAULT_LIMIT, MAX_LIMIT = 10, 100
MSG_TYPE = "Gagal: Jenis peringkat harus teacher (guru), employee (karyawan), atau student (siswa)"
MSG_PERIOD = "Gagal: Periode harus week, month, atau semester"
MSG_FUTURE_MONTH = "Gagal: Bulan tidak boleh melewati bulan berjalan"
MSG_LIMIT = f"Gagal: Jumlah baris harus angka 1–{MAX_LIMIT}"
MSG_NO_HOMEROOM = "Gagal: Anda belum menjadi wali kelas"
MSG_OTHER_CLASS = "Gagal: Anda hanya bisa melihat peringkat siswa kelas wali Anda"
MSG_TEACHER_EXPORT = "Gagal: Guru dan karyawan tidak dapat mengunduh peringkat guru atau karyawan"
MSG_OTHER_GROUP = "Gagal: Anda hanya bisa melihat posisi Anda di peringkat {group}"


# --- skema --------------------------------------------------------------------------------------


class EarlyClassroom(BaseModel):
    id: int
    name: str


class EarlyItem(BaseModel):
    rank: int | None
    id: int
    full_name: str
    code: str  # NBM guru/karyawan (kolom nip) / NIS siswa
    classroom_name: str | None
    early_days: int
    present_days: int
    early_percent: float | None
    average_arrival: str | None


class EarlyReportOut(BaseModel):
    type: str
    period: str
    date_from: date
    date_to: date
    timezone: str
    late_after: str
    classroom: EarlyClassroom | None
    has_data: bool
    message: str | None
    total_ranked: int
    items: list[EarlyItem]
    me: EarlyItem | None


# --- pemeriksaan isian --------------------------------------------------------------------------


def _choice(field: str, value: str | None, allowed: tuple[str, ...], message: str) -> str:
    text = (value or "").strip().lower()
    if text not in allowed:
        raise invalid(field, message)
    return text


def _range(db: Session, now: datetime, period: str, month: str | None) -> tuple[date, date]:
    today = local_now(settings_row(db), now).date()
    chosen = None
    if month:
        match = MONTH_RE.match(month.strip())
        if not match or not 1 <= int(match.group(2)) <= 12:
            raise invalid("month", MSG_MONTH)
        chosen = date(int(match.group(1)), int(match.group(2)), 1)
        if chosen > today.replace(day=1):
            raise invalid("month", MSG_FUTURE_MONTH)
    return svc.period_range(period, chosen, today)


def _limit(value: str | None) -> int:
    if value is None or not value.strip():
        return DEFAULT_LIMIT
    try:
        limit = int(value)
    except ValueError:
        raise invalid("limit", MSG_LIMIT) from None
    if not 1 <= limit <= MAX_LIMIT:
        raise invalid("limit", MSG_LIMIT)
    return limit


def _classroom(db: Session, user: User, classroom_id: int | None) -> Classroom | None:
    """Kelas untuk peringkat siswa. Admin/Kepsek: kosong = seluruh sekolah. Guru: kelas walinya
    (dipilih otomatis bila hanya satu), kelas lain ditolak (Tabel 3.7). Karyawan tidak punya kelas
    wali, jadi selalu ditolak (D-58)."""
    if user.role not in OWN_DATA_ROLES:
        if classroom_id is None:
            return None
        classroom = db.get(Classroom, classroom_id)
        if classroom is None:
            raise api_error(404, "classroom_not_found", "Gagal: Data kelas tidak ditemukan")
        return classroom
    profile = teacher_for(db, user)
    homerooms = (
        list(db.scalars(select(Classroom).where(Classroom.homeroom_teacher_id == profile.id)))
        if profile is not None
        else []
    )
    if not homerooms:
        raise api_error(403, "not_homeroom", MSG_NO_HOMEROOM)
    if classroom_id is None:
        if len(homerooms) > 1:
            raise invalid("classroom_id", MSG_REQUIRED)
        return homerooms[0]
    for classroom in homerooms:
        if classroom.id == classroom_id:
            return classroom
    if db.get(Classroom, classroom_id) is None:
        raise api_error(404, "classroom_not_found", "Gagal: Data kelas tidak ditemukan")
    raise api_error(403, "not_homeroom", MSG_OTHER_CLASS)


def _check_own_group(user: User, kind: str) -> None:
    """D-60: guru hanya membuka peringkat guru, karyawan hanya peringkat karyawan."""
    if kind not in svc.STAFF_GROUPS or user.role not in OWN_DATA_ROLES:
        return
    own = "employee" if user.role == KARYAWAN else "teacher"
    if kind != own:
        group = svc.STAFF_GROUPS[own]
        raise api_error(403, "other_group", MSG_OTHER_GROUP.format(group=group))


def _build(
    db: Session,
    user: User,
    now: datetime,
    kind: str | None,
    period: str | None,
    month: str | None,
    classroom_id: int | None,
) -> svc.EarlyReport:
    kind = _choice("type", kind, svc.TYPES, MSG_TYPE)
    _check_own_group(user, kind)
    period = _choice("period", period or "month", svc.PERIODS, MSG_PERIOD)
    start, end = _range(db, now, period, month)
    classroom = _classroom(db, user, classroom_id) if kind == "student" else None
    return svc.report(db, settings_row(db), kind, period, start, end, classroom)


# --- bentuk respons -----------------------------------------------------------------------------


def _item(row: svc.EarlyRow) -> EarlyItem:
    return EarlyItem(
        rank=row.rank,
        id=row.person_id,
        full_name=row.full_name,
        code=row.code,
        classroom_name=row.classroom_name,
        early_days=row.early_days,
        present_days=row.present_days,
        early_percent=row.early_percent,
        average_arrival=row.average_arrival,
    )


def _out(db: Session, user: User, report: svc.EarlyReport, limit: int) -> EarlyReportOut:
    items = [_item(r) for r in report.ranked[:limit]]
    me = None
    if report.type in svc.STAFF_GROUPS and user.role in OWN_DATA_ROLES:
        items = []  # Guru dan karyawan hanya melihat posisinya sendiri (D-50, D-58)
        profile = teacher_for(db, user)
        if profile is not None:
            me = _item(report.row_for(profile.id, user.full_name, profile.nip))
    classroom = report.classroom
    return EarlyReportOut(
        type=report.type,
        period=report.period,
        date_from=report.start,
        date_to=report.end,
        timezone=report.timezone,
        late_after=report.late_after,
        classroom=EarlyClassroom(id=classroom.id, name=classroom.name) if classroom else None,
        has_data=report.has_data,
        message=None if report.has_data else NO_DATA,
        total_ranked=len(report.ranked),
        items=items,
        me=me,
    )


# --- endpoint -----------------------------------------------------------------------------------


@router.get("/early-arrivals", response_model=EarlyReportOut, openapi_extra={"x-api-id": "API-45"})
def early_arrivals(
    type: str | None = Query(None, max_length=QUERY_CAP),  # noqa: A002 - nama parameter mengikuti BUILD_PLAN F-16
    period: str | None = Query(None, max_length=QUERY_CAP),
    month: str | None = Query(None, max_length=QUERY_CAP),
    classroom_id: int | None = Query(None),
    limit: str | None = Query(None, max_length=QUERY_CAP),
    user: User = Depends(require_api("API-45")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> EarlyReportOut:
    """API-45 (SB9-F-10 sementara, SB9-NF-11): peringkat datang paling awal ≤ 2 detik."""
    size = _limit(limit)
    report = _build(db, user, now, type, period, month, classroom_id)
    return _out(db, user, report, size)


@router.get("/early-arrivals/export", openapi_extra={"x-api-id": "API-46"})
def early_arrivals_export(
    request: Request,
    type: str | None = Query(None, max_length=QUERY_CAP),  # noqa: A002 - nama parameter mengikuti BUILD_PLAN F-16
    format: str | None = Query(None, max_length=QUERY_CAP),  # noqa: A002 - nama parameter mengikuti C300
    period: str | None = Query(None, max_length=QUERY_CAP),
    month: str | None = Query(None, max_length=QUERY_CAP),
    classroom_id: int | None = Query(None),
    user: User = Depends(require_api("API-46")),
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> Response:
    """API-46 (SB9-F-10 sementara, SB9-F-05): unduh peringkat xlsx/pdf; tanpa data → 404."""
    fmt = _format(format)
    kind = _choice("type", type, svc.TYPES, MSG_TYPE)
    if kind in svc.STAFF_GROUPS and user.role in OWN_DATA_ROLES:
        raise api_error(403, "forbidden", MSG_TEACHER_EXPORT)
    report = _build(db, user, now, kind, period, month, classroom_id)
    if not report.has_data:
        raise api_error(404, "no_data", NO_DATA)
    settings = settings_row(db)
    zone = zone_label(settings)
    generated = files.generated_text(local_now(settings, now), zone)
    build = files.early_xlsx if fmt == "xlsx" else files.early_pdf
    content = build(report, zone, generated)
    classroom = report.classroom
    with saving(db):
        record_audit(
            db,
            "report_downloaded",
            actor_user_id=user.id,
            detail={
                "report": "early_arrivals",
                "type": kind,
                "format": fmt,
                "period": report.period,
                "date_from": report.start.isoformat(),
                "date_to": report.end.isoformat(),
                "classroom_id": classroom.id if classroom else None,
                "rows": len(report.ranked),
                **request_info(request),
            },
        )
    label = svc.STAFF_GROUPS.get(kind, "siswa")
    room = f"-{_safe(classroom.name)}" if classroom else ""
    span = f"{report.start.isoformat()}_{report.end.isoformat()}"
    return _file(content, fmt, f"paling-awal-{label}{room}-{span}")
