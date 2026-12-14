"""Perhitungan laporan rekap kehadiran — SB9-F-05, SB9-D-08 (F-14, C300 API-40/42, D-48).

Guru (rentang tanggal):
- **Hari efektif** = tanggal di rentang itu yang punya minimal satu absen guru atau satu sesi kelas.
  Sekolah belum punya kalender libur; hari tanpa aktivitas sama sekali dianggap bukan hari sekolah.
- Per guru dihitung mulai tanggal akunnya dibuat. Hari efektif tanpa absen = **alpa** (guru hanya
  absen masuk dan tidak punya data izin/sakit, SB9-D-08 untuk guru = Hadir/Terlambat/Alpa).
- Guru nonaktif tetap tampil bila punya absen di rentang itu.

Siswa (per bulan, per kelas):
- Kolom hari = tanggal sesi kelas itu di bulan itu.
- Status per hari = catatan `student_attendances`. Sesi yang masih **terbuka** dan siswa aktif kelas
  itu belum punya catatan = **belum**. Sesi tertutup tanpa catatan = siswa belum terdaftar di kelas
  itu (pindahan/baru) → kosong, tidak dihitung.
- % kehadiran = (hadir + terlambat) / hari yang dihitung × 100, satu desimal.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select, union
from sqlalchemy.orm import Session

from app.core.permissions import GURU, KARYAWAN, KEPSEK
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

STUDENT_STATUSES = ("hadir", "terlambat", "sakit", "izin", "alpa", "belum")
TEACHER_STATUSES = ("hadir", "terlambat", "alpa")
CODES = {"hadir": "H", "terlambat": "T", "sakit": "S", "izin": "I", "alpa": "A", "belum": "-"}
LABELS = {
    "hadir": "Hadir",
    "terlambat": "Terlambat",
    "sakit": "Sakit",
    "izin": "Izin",
    "alpa": "Alpa",
    "belum": "Belum",
}
MONTHS = (
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
)
NO_DATA = "Data presensi tidak ditemukan"  # C200 UC-05 4b


def percent(present: int, days: int) -> float | None:
    return round(present / days * 100, 1) if days else None


def local(value: datetime, zone: ZoneInfo) -> datetime:
    aware = value.replace(tzinfo=UTC) if value.tzinfo is None else value
    return aware.astimezone(zone)


def hhmm(minutes: float) -> str:
    total = round(minutes)
    return f"{total // 60:02d}.{total % 60:02d}"


def month_label(first: date) -> str:
    return f"{MONTHS[first.month - 1]} {first.year}"


# --- guru ---------------------------------------------------------------------------------------


@dataclass
class TeacherRow:
    teacher_id: int
    nip: str
    full_name: str
    is_active: bool
    statuses: list[str | None]
    check_ins: list[str | None]
    sources: list[str | None]
    average_check_in: str | None
    counts: dict[str, int] = field(default_factory=dict)

    @property
    def days(self) -> int:
        return sum(1 for s in self.statuses if s is not None)

    @property
    def percent(self) -> float | None:
        return percent(self.counts["hadir"] + self.counts["terlambat"], self.days)


# D-59: rekap guru (guru + Kepala Sekolah) dan rekap karyawan dipisah.
# Kunci = nilai `group` di API-40/41.
REPORT_GROUPS: dict[str, tuple[str, ...]] = {
    "guru": (GURU, KEPSEK),
    "karyawan": (KARYAWAN,),
}
GROUP_LABELS = {"guru": "Guru", "karyawan": "Karyawan"}


@dataclass
class TeacherReport:
    date_from: date
    date_to: date
    timezone: str
    school_days: list[date]
    rows: list[TeacherRow]
    group: str = "guru"

    @property
    def label(self) -> str:
        """ "Guru" atau "Karyawan" untuk judul berkas unduhan."""
        return GROUP_LABELS[self.group]

    @property
    def has_data(self) -> bool:
        return bool(self.school_days)

    @property
    def totals(self) -> dict:
        counts = {s: sum(r.counts[s] for r in self.rows) for s in TEACHER_STATUSES}
        days = sum(r.days for r in self.rows)
        return {
            "days": days,
            **counts,
            "percent": percent(counts["hadir"] + counts["terlambat"], days),
        }


def school_days(db: Session, start: date, end: date) -> list[date]:
    """Hari efektif: tanggal yang punya absen guru atau sesi kelas (D-48)."""
    dates = union(
        select(TeacherAttendance.date).where(
            TeacherAttendance.date >= start, TeacherAttendance.date <= end
        ),
        select(StudentSession.date).where(StudentSession.date >= start, StudentSession.date <= end),
    ).subquery()
    return sorted(db.scalars(select(dates.c.date)))


def teacher_report(
    db: Session,
    settings: SchoolSetting,
    start: date,
    end: date,
    teacher_id: int | None = None,
    group: str = "guru",
) -> TeacherReport:
    """SB9-F-05: rekap guru atau karyawan (D-59) per rentang tanggal (API-40/41)."""
    zone = ZoneInfo(settings.timezone)
    days = school_days(db, start, end)
    query = select(TeacherAttendance).where(
        TeacherAttendance.date >= start, TeacherAttendance.date <= end
    )
    if teacher_id is not None:
        query = query.where(TeacherAttendance.teacher_id == teacher_id)
    records: dict[int, dict[date, TeacherAttendance]] = defaultdict(dict)
    for record in db.scalars(query):
        records[record.teacher_id][record.date] = record

    people = (
        select(TeacherProfile, User)
        .join(User, User.id == TeacherProfile.user_id)
        .where(User.role.in_(REPORT_GROUPS[group]))
    )
    if teacher_id is not None:
        people = people.where(TeacherProfile.id == teacher_id)
    else:
        people = people.where(
            User.is_active.is_(True) | TeacherProfile.id.in_(list(records) or [0])
        )

    rows = []
    for profile, user in db.execute(people.order_by(User.full_name, TeacherProfile.id)):
        joined = local(user.created_at, zone).date()
        mine = records.get(profile.id, {})
        statuses: list[str | None] = []
        check_ins: list[str | None] = []
        sources: list[str | None] = []
        minutes: list[int] = []
        for day in days:
            record = mine.get(day)
            if record is not None:
                at = local(record.check_in_at, zone)
                minutes.append(at.hour * 60 + at.minute)
                statuses.append(record.status)
                check_ins.append(f"{at:%H.%M}")
                sources.append(record.source)
            else:
                statuses.append("alpa" if day >= joined else None)
                check_ins.append(None)
                sources.append(None)
        counts = {s: statuses.count(s) for s in TEACHER_STATUSES}
        rows.append(
            TeacherRow(
                teacher_id=profile.id,
                nip=profile.nip,
                full_name=user.full_name,
                is_active=user.is_active,
                statuses=statuses,
                check_ins=check_ins,
                sources=sources,
                average_check_in=hhmm(sum(minutes) / len(minutes)) if minutes else None,
                counts=counts,
            )
        )
    return TeacherReport(start, end, settings.timezone, days, rows, group)


# --- siswa --------------------------------------------------------------------------------------


@dataclass
class StudentRow:
    student_id: int
    nis: str
    full_name: str
    is_active: bool
    statuses: list[str | None]

    @property
    def counts(self) -> dict[str, int]:
        return {s: self.statuses.count(s) for s in STUDENT_STATUSES}

    @property
    def days(self) -> int:
        return sum(1 for s in self.statuses if s is not None)

    @property
    def percent(self) -> float | None:
        counts = self.counts
        return percent(counts["hadir"] + counts["terlambat"], self.days)


@dataclass
class StudentReport:
    month: date
    timezone: str
    classroom: Classroom
    homeroom_teacher_name: str
    sessions: list[StudentSession]
    rows: list[StudentRow]

    @property
    def has_data(self) -> bool:
        return bool(self.sessions)

    def day_counts(self, index: int) -> dict[str, int]:
        statuses = [r.statuses[index] for r in self.rows]
        return {s: statuses.count(s) for s in STUDENT_STATUSES}

    @property
    def totals(self) -> dict:
        counts = {s: sum(r.counts[s] for r in self.rows) for s in STUDENT_STATUSES}
        days = sum(r.days for r in self.rows)
        return {
            **counts,
            "days": days,
            "percent": percent(counts["hadir"] + counts["terlambat"], days),
        }


def next_month(first: date) -> date:
    return (first.replace(day=28) + timedelta(days=4)).replace(day=1)


def student_report(
    db: Session, settings: SchoolSetting, classroom: Classroom, month: date
) -> StudentReport:
    """SB9-F-05: rekap siswa satu kelas satu bulan, matriks per tanggal sesi (API-42/43)."""
    sessions = list(
        db.scalars(
            select(StudentSession)
            .where(
                StudentSession.classroom_id == classroom.id,
                StudentSession.date >= month,
                StudentSession.date < next_month(month),
            )
            .order_by(StudentSession.date)
        )
    )
    records: dict[tuple[int, int], str] = {}
    if sessions:
        rows = db.execute(
            select(
                StudentAttendance.session_id,
                StudentAttendance.student_id,
                StudentAttendance.status,
            ).where(StudentAttendance.session_id.in_([s.id for s in sessions]))
        )
        records = {(sid, stid): status for sid, stid, status in rows}
    student_ids = {stid for _, stid in records}
    current = (Student.classroom_id == classroom.id) & Student.is_active.is_(True)
    students = db.scalars(
        select(Student)
        .where(current | Student.id.in_(list(student_ids) or [0]))
        .order_by(Student.full_name, Student.id)
    )
    rows_out = []
    for st in students:
        on_roster = st.is_active and st.classroom_id == classroom.id
        statuses: list[str | None] = []
        for s in sessions:
            status = records.get((s.id, st.id))
            if status is None and s.status == "open" and on_roster:
                status = "belum"
            statuses.append(status)
        rows_out.append(StudentRow(st.id, st.nis, st.full_name, st.is_active, statuses))
    homeroom = db.scalar(
        select(User.full_name)
        .join(TeacherProfile, TeacherProfile.user_id == User.id)
        .where(TeacherProfile.id == classroom.homeroom_teacher_id)
    )
    return StudentReport(month, settings.timezone, classroom, homeroom or "-", sessions, rows_out)
