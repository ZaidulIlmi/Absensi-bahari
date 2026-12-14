"""Peringkat datang paling awal guru dan siswa — SB9-F-10 (sementara), SB9-F-05 (F-16, D-50).

- **Datang awal** = jam:menit datang tidak melewati batas terlambat (`teacher_late_after` /
  `student_late_after`), aturan yang sama dengan status hadir/terlambat (D-44): tepat di batas
  masih dihitung awal.
- **Jam datang guru** = `captured_at` (absen tanpa internet: jam di HP) bila ada, selain itu
  `check_in_at`. **Jam datang siswa** = `scanned_at` dengan `method = qr` (jam guru memindai kartu
  di kelas; status manual/otomatis tidak punya jam datang).
- **Peringkat**: hari datang awal terbanyak; seri → rata-rata jam datang paling pagi; masih sama →
  peringkat sama (1, 2, 2, 4), urut nama. Hanya yang minimal sekali datang awal. Orang nonaktif
  tidak diperingkat.
- **Guru dan karyawan diperingkat terpisah** (D-60): `teacher` = Guru dan Kepala Sekolah,
  `employee` = Karyawan, kelompok yang sama dengan rekap (D-59).
- Dihitung di database (GROUP BY) agar tetap ≤ 2 detik pada 100.000 data (SB9-NF-11). Jam lokal =
  UTC + selisih zona sekolah; zona Indonesia (WIB/WITA/WIT) tanpa musim panas.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import case, func, literal_column, select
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
from app.services.reports import REPORT_GROUPS, hhmm, next_month, percent

TYPES = ("teacher", "employee", "student")
# SB9-F-10 (D-60): jenis peringkat staf → kelompok peran di REPORT_GROUPS.
STAFF_GROUPS = {"teacher": "guru", "employee": "karyawan"}
PERIODS = ("week", "month", "semester")
PERIOD_LABELS = {"week": "Mingguan", "month": "Bulanan", "semester": "Semester"}


def period_range(period: str, month: date | None, today: date) -> tuple[date, date]:
    """Rentang periode. Tanggal acuan = hari ini (bulan kosong/bulan berjalan) atau tanggal
    terakhir bulan yang dipilih. Minggu = Senin–Minggu; semester ganjil Juli–Desember, genap
    Januari–Juni. Akhir rentang tidak melewati hari ini."""
    if month is None or (month.year, month.month) == (today.year, today.month):
        ref = today
    else:
        ref = next_month(month) - timedelta(days=1)
    if period == "week":
        start = ref - timedelta(days=ref.weekday())
        end = start + timedelta(days=6)
    elif period == "month":
        start = ref.replace(day=1)
        end = next_month(start) - timedelta(days=1)
    else:
        first = 7 if ref.month >= 7 else 1
        start = date(ref.year, first, 1)
        end = date(ref.year, first + 5, 1).replace(day=30 if first == 1 else 31)
    return start, min(end, today)


@dataclass
class EarlyRow:
    person_id: int
    full_name: str
    code: str  # NBM guru/karyawan (kolom nip) / NIS siswa
    classroom_name: str | None
    early_days: int
    present_days: int
    average_seconds: float | None
    rank: int | None = None

    @property
    def early_percent(self) -> float | None:
        return percent(self.early_days, self.present_days)

    @property
    def average_arrival(self) -> str | None:
        return None if self.average_seconds is None else hhmm(self.average_seconds / 60)


@dataclass
class EarlyReport:
    type: str
    period: str
    start: date
    end: date
    timezone: str
    late_after: str
    classroom: Classroom | None
    ranked: list[EarlyRow]
    everyone: dict[int, EarlyRow] = field(default_factory=dict)

    @property
    def has_data(self) -> bool:
        return bool(self.ranked)

    def row_for(self, person_id: int, full_name: str, code: str) -> EarlyRow:
        """Baris satu orang (posisi guru sendiri); belum pernah hadir → semua nol."""
        return self.everyone.get(person_id) or EarlyRow(
            person_id, full_name, code, None, 0, 0, None
        )


def _local(column, zone: ZoneInfo, start: date):
    offset = int(zone.utcoffset(datetime.combine(start, time(12))).total_seconds())
    return func.date_add(column, literal_column(f"INTERVAL {offset} SECOND"))


def _minutes(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def _rank(rows: list[EarlyRow]) -> list[EarlyRow]:
    ranked = sorted(
        (r for r in rows if r.early_days > 0),
        key=lambda r: (-r.early_days, r.average_seconds or 0, r.full_name, r.person_id),
    )
    previous = None
    for index, row in enumerate(ranked, start=1):
        key = (row.early_days, row.average_seconds)
        row.rank = (
            previous.rank
            if previous and key == (previous.early_days, previous.average_seconds)
            else index
        )
        previous = row
    return ranked


def report(
    db: Session,
    settings: SchoolSetting,
    kind: str,
    period: str,
    start: date,
    end: date,
    classroom: Classroom | None = None,
) -> EarlyReport:
    """SB9-F-10: peringkat satu jenis (guru/karyawan/siswa) pada rentang tanggal (API-45/46)."""
    zone = ZoneInfo(settings.timezone)
    if kind in STAFF_GROUPS:
        late_after = settings.teacher_late_after
        local = _local(
            func.coalesce(TeacherAttendance.captured_at, TeacherAttendance.check_in_at), zone, start
        )
        minute_of_day = func.hour(local) * 60 + func.minute(local)
        query = (
            select(
                TeacherAttendance.teacher_id,
                User.full_name,
                TeacherProfile.nip,
                literal_column("NULL"),
                func.count(),
                func.sum(case((minute_of_day <= _minutes(late_after), 1), else_=0)),
                func.avg(func.time_to_sec(func.time(local))),
            )
            .join(TeacherProfile, TeacherProfile.id == TeacherAttendance.teacher_id)
            .join(User, User.id == TeacherProfile.user_id)
            .where(
                TeacherAttendance.date >= start,
                TeacherAttendance.date <= end,
                User.is_active.is_(True),
                User.role.in_(REPORT_GROUPS[STAFF_GROUPS[kind]]),
            )
            .group_by(TeacherAttendance.teacher_id, User.full_name, TeacherProfile.nip)
        )
    else:
        late_after = settings.student_late_after
        local = _local(StudentAttendance.scanned_at, zone, start)
        minute_of_day = func.hour(local) * 60 + func.minute(local)
        query = (
            select(
                StudentAttendance.student_id,
                Student.full_name,
                Student.nis,
                Classroom.name,
                func.count(),
                func.sum(case((minute_of_day <= _minutes(late_after), 1), else_=0)),
                func.avg(func.time_to_sec(func.time(local))),
            )
            .join(StudentSession, StudentSession.id == StudentAttendance.session_id)
            .join(Student, Student.id == StudentAttendance.student_id)
            .outerjoin(Classroom, Classroom.id == Student.classroom_id)
            .where(
                StudentSession.date >= start,
                StudentSession.date <= end,
                StudentAttendance.method == "qr",
                StudentAttendance.scanned_at.is_not(None),
                Student.is_active.is_(True),
            )
            .group_by(StudentAttendance.student_id, Student.full_name, Student.nis, Classroom.name)
        )
        if classroom is not None:
            query = query.where(Student.classroom_id == classroom.id)

    everyone = {
        pid: EarlyRow(
            pid,
            name,
            code,
            room if kind == "student" else None,
            int(early or 0),
            int(present),
            float(avg) if avg is not None else None,
        )
        for pid, name, code, room, present, early, avg in db.execute(query)
    }
    ranked = _rank(list(everyone.values()))
    return EarlyReport(
        kind, period, start, end, settings.timezone, late_after, classroom, ranked, everyone
    )
