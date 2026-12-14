"""Ringkasan dashboard Admin TU / Kepala Sekolah — SB9-F-05, SB9-NF-04 (F-15, C300 API-44, D-49).

Satu aturan dipakai untuk kartu ringkasan tanggal yang dilihat dan untuk setiap titik tren harian,
sehingga titik tren tanggal itu selalu sama dengan kartunya. Aturan mengikuti D-48 (F-14):

Guru, untuk satu tanggal:
- Dihitung: guru aktif yang akunnya sudah dibuat pada tanggal itu, ditambah guru nonaktif yang
  punya absen pada tanggal itu.
- Status = catatan `teacher_attendances`. Tanpa catatan: **belum absen** bila tanggal itu hari ini
  dan jam absen (`teacher_checkin_end`) belum lewat; selain itu **alpa**, tetapi hanya pada hari
  sekolah (tanggal yang punya absen guru atau sesi kelas). Tanggal tanpa kegiatan tidak dihitung.

Karyawan dihitung dengan aturan yang sama tetapi terpisah dari guru (D-60): `teachers` = Guru dan
Kepala Sekolah, `employees` = Karyawan (kelompok `REPORT_GROUPS`, D-59).

Siswa, untuk satu tanggal dan satu kelas:
- Sesi tertutup: jumlah catatan per status.
- Sesi terbuka: catatan + siswa aktif kelas itu yang belum dipindai (**belum**).
- Belum ada sesi: hari ini (jam absen buka atau sudah ada kegiatan) → semua siswa aktif **belum**;
  tanggal lewat → kelas itu tidak dihitung.

% kehadiran = (hadir + terlambat) / jumlah yang dihitung × 100, satu desimal.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import (
    Classroom,
    SchoolSetting,
    Student,
    StudentAttendance,
    StudentSession,
    TeacherAttendance,
    TeacherProfile,
    User,
)
from app.services.reports import REPORT_GROUPS, STUDENT_STATUSES, local, percent, school_days


@dataclass
class TeacherDay:
    total: int = 0
    hadir: int = 0
    terlambat: int = 0
    alpa: int = 0
    belum_absen: int = 0
    missing: list[dict] = field(default_factory=list)
    counted: bool = True  # False = bukan hari sekolah: guru tercatat tanpa status, tanpa %

    @property
    def percent(self) -> float | None:
        return percent(self.hadir + self.terlambat, self.total) if self.counted else None


@dataclass
class ClassDay:
    classroom: Classroom
    homeroom_teacher_name: str
    active_students: int
    session: StudentSession | None
    counts: dict[str, int]

    @property
    def total(self) -> int:
        return sum(self.counts.values())

    @property
    def percent(self) -> float | None:
        return percent(self.counts["hadir"] + self.counts["terlambat"], self.total)


@dataclass
class TrendPoint:
    day: date
    teachers: float | None
    employees: float | None
    students: float | None


@dataclass
class Summary:
    day: date
    timezone: str
    is_today: bool
    checkin_open: bool
    checkin_end: str
    school_day: bool
    teachers: TeacherDay
    employees: TeacherDay  # D-60: karyawan terpisah dari guru
    classes: list[ClassDay]
    trend: list[TrendPoint]

    @property
    def has_data(self) -> bool:
        return self.school_day or self.checkin_open

    @property
    def students(self) -> dict:
        counts = {s: sum(c.counts[s] for c in self.classes) for s in STUDENT_STATUSES}
        total = sum(counts.values())
        return {
            **counts,
            "total": total,
            "percent": percent(counts["hadir"] + counts["terlambat"], total),
        }

    @property
    def sessions(self) -> dict:
        opened = [c.session for c in self.classes if c.session is not None]
        open_count = sum(1 for s in opened if s.status == "open")
        return {
            "classes": len(self.classes),
            "open": open_count,
            "closed": len(opened) - open_count,
            "not_opened": len(self.classes) - len(opened),
        }


def _zero() -> dict[str, int]:
    return dict.fromkeys(STUDENT_STATUSES, 0)


def summary(db: Session, settings: SchoolSetting, day: date, now: datetime) -> Summary:
    """SB9-F-05: ringkasan satu tanggal + tren harian bulan itu sampai tanggal tersebut (API-44)."""
    zone = ZoneInfo(settings.timezone)
    now_local = now.astimezone(zone)
    today = now_local.date()
    is_today = day == today
    checkin_open = is_today and f"{now_local:%H:%M}" < settings.teacher_checkin_end
    month_start = day.replace(day=1)
    days = school_days(db, month_start, day)
    is_school_day = day in days

    # Guru dan karyawan: semua akun sekali, absen sebulan sekali.
    people = list(
        db.execute(
            select(TeacherProfile.id, User.full_name, User.is_active, User.created_at, User.role)
            .join(User, User.id == TeacherProfile.user_id)
            .order_by(User.full_name, TeacherProfile.id)
        )
    )
    checked: dict[tuple[int, date], str] = {
        (tid, d): status
        for tid, d, status in db.execute(
            select(
                TeacherAttendance.teacher_id, TeacherAttendance.date, TeacherAttendance.status
            ).where(TeacherAttendance.date >= month_start, TeacherAttendance.date <= day)
        )
    }

    def teacher_day(d: date, counted: bool, pending: bool, group: str = "guru") -> TeacherDay:
        roles = REPORT_GROUPS[group]
        result = TeacherDay(counted=counted)
        for tid, name, active, created, role in people:
            if role not in roles:
                continue
            status = checked.get((tid, d))
            joined = local(created, zone).date() <= d
            if status is None and not (active and joined):
                continue
            result.total += 1
            if not counted:  # bukan hari sekolah: guru tercatat, tanpa status
                continue
            if status is None:
                status = "belum_absen" if pending else "alpa"
                result.missing.append({"teacher_id": tid, "full_name": name, "status": status})
            setattr(result, status, getattr(result, status) + 1)
        return result

    # Siswa: kelas, siswa aktif per kelas, sesi sebulan, jumlah status per sesi.
    classrooms = list(
        db.scalars(select(Classroom).order_by(Classroom.grade, Classroom.name, Classroom.id))
    )
    homerooms = dict(
        db.execute(
            select(TeacherProfile.id, User.full_name).join(User, User.id == TeacherProfile.user_id)
        ).all()
    )
    active_counts = dict(
        db.execute(
            select(Student.classroom_id, func.count())
            .where(Student.is_active.is_(True))
            .group_by(Student.classroom_id)
        ).all()
    )
    sessions = list(
        db.scalars(
            select(StudentSession).where(
                StudentSession.date >= month_start, StudentSession.date <= day
            )
        )
    )
    by_class_day = {(s.classroom_id, s.date): s for s in sessions}
    counts: dict[int, dict[str, int]] = defaultdict(_zero)
    scanned_active: dict[int, int] = defaultdict(int)
    if sessions:
        ids = [s.id for s in sessions]
        for sid, status, n in db.execute(
            select(StudentAttendance.session_id, StudentAttendance.status, func.count())
            .where(StudentAttendance.session_id.in_(ids))
            .group_by(StudentAttendance.session_id, StudentAttendance.status)
        ):
            counts[sid][status] = n
        open_ids = [s.id for s in sessions if s.status == "open"]
        if open_ids:
            scanned_active.update(
                db.execute(
                    select(StudentAttendance.session_id, func.count())
                    .join(Student, Student.id == StudentAttendance.student_id)
                    .join(StudentSession, StudentSession.id == StudentAttendance.session_id)
                    .where(
                        StudentAttendance.session_id.in_(open_ids),
                        Student.is_active.is_(True),
                        Student.classroom_id == StudentSession.classroom_id,
                    )
                    .group_by(StudentAttendance.session_id)
                ).all()
            )

    def class_days(d: date, pending: bool) -> list[ClassDay]:
        result = []
        for c in classrooms:
            active = active_counts.get(c.id, 0)
            session = by_class_day.get((c.id, d))
            row = _zero()
            if session is not None:
                row.update(counts.get(session.id, {}))
                if session.status == "open":
                    row["belum"] += active - scanned_active.get(session.id, 0)
            elif pending:
                row["belum"] = active
            name = homerooms.get(c.homeroom_teacher_id, "-")
            result.append(ClassDay(c, name, active, session, row))
        return result

    def pending_for(d: date, school: bool) -> bool:
        return d == today and (checkin_open or school)

    trend = []
    for d in days:
        pending = d == today and checkin_open
        classes_d = class_days(d, pending_for(d, True))
        present = sum(c.counts["hadir"] + c.counts["terlambat"] for c in classes_d)
        trend.append(
            TrendPoint(
                d,
                teacher_day(d, True, pending).percent,
                teacher_day(d, True, pending, "karyawan").percent,
                percent(present, sum(c.total for c in classes_d)),
            )
        )

    counted = is_school_day or checkin_open
    teachers = teacher_day(day, counted, checkin_open)
    return Summary(
        day=day,
        timezone=settings.timezone,
        is_today=is_today,
        checkin_open=checkin_open,
        checkin_end=settings.teacher_checkin_end,
        school_day=is_school_day,
        teachers=teachers,
        employees=teacher_day(day, counted, checkin_open, "karyawan"),
        classes=class_days(day, pending_for(day, is_school_day)),
        trend=trend,
    )
