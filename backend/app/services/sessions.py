"""Sesi absensi siswa dan pindai kartu — SB9-F-03, SB9-NF-03, SB9-NF-07, SB9-C-02 (F-12).

- Sesi: satu per kelas per tanggal sekolah (UNIQUE `classroom_id` + `date`). Dibuka guru mana pun
  (wali kelas atau guru pengganti, C200 UC-03 "lintas kelas"), ditutup guru atau Admin TU.
- Pindai (API-36) dipakai untuk online dan offline: HP mengirim `client_event_id`, kode kartu,
  dan waktu pindai. Setiap kejadian dicek ulang di server; kiriman ulang tidak membuat data ganda.
- Tutup sesi (API-38): siswa aktif yang belum punya catatan diberi
  `school_settings.unscanned_default_status` (bawaan `alpa`), metode `auto`.
- Bundel offline (API-35) berisi hash kode kartu per sesi, bukan kode asli (D-46).
"""

from __future__ import annotations

import hashlib
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from fastapi import Request
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import api_error
from app.db.models import (
    Classroom,
    SchoolSetting,
    Student,
    StudentAttendance,
    StudentSession,
    TeacherProfile,
    User,
)
from app.services.attendance import clock_text, local_now, naive_utc
from app.services.audit import record_audit, request_info

STATUSES = ("hadir", "terlambat", "sakit", "izin", "alpa")
EVENT_ID = re.compile(r"[A-Za-z0-9._:-]{8,80}")
FUTURE_TOLERANCE = timedelta(minutes=5)  # selisih jam HP dan server
MAX_TOKEN_LENGTH = 80
MAX_DEVICE_INFO = 255
HASH_RULE = "sha256(sb9-session:<session_id>:<qr_token>)"

MSG_INVALID_CODE = "Gagal: Kode barcode tidak valid atau tidak terdaftar"  # C200 Fitur 3
MSG_SESSION_NOT_FOUND = "Gagal: Sesi absensi tidak ditemukan"
MSG_SETTINGS_MISSING = "Gagal: Pengaturan sekolah belum ada. Hubungi Admin TU."
STATUS_LABELS = {
    "hadir": "hadir",
    "terlambat": "terlambat",
    "sakit": "sakit",
    "izin": "izin",
    "alpa": "alpa",
}


def settings_row(db: Session) -> SchoolSetting:
    row = db.get(SchoolSetting, 1)
    if row is None:
        raise api_error(503, "settings_missing", MSG_SETTINGS_MISSING)
    return row


def school_date(row: SchoolSetting, now: datetime) -> date:
    return local_now(row, now).date()


def teacher_for(db: Session, user: User) -> TeacherProfile | None:
    return db.scalar(select(TeacherProfile).where(TeacherProfile.user_id == user.id))


def require_teacher(db: Session, user: User) -> TeacherProfile:
    profile = teacher_for(db, user)
    if profile is None:
        raise api_error(404, "teacher_profile_not_found", "Gagal: Profil guru tidak ditemukan")
    return profile


def get_session(db: Session, session_id: int) -> StudentSession:
    found = db.get(StudentSession, session_id)
    if found is None:
        raise api_error(404, "session_not_found", MSG_SESSION_NOT_FOUND)
    return found


def token_hash(session_id: int, token: str) -> str:
    """D-46: hash kode kartu per sesi untuk bundel offline (kode asli tidak keluar dari server)."""
    return hashlib.sha256(f"sb9-session:{session_id}:{token}".encode()).hexdigest()


def as_aware(value: datetime) -> datetime:
    """DATETIME naif (UTC, D-20) → aware UTC sebelum diubah ke zona sekolah."""
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def scan_status(row: SchoolSetting, scanned_at: datetime) -> str:
    """Terlambat bila jam:menit sekolah lebih dari `student_late_after` (sama dengan guru, D-44)."""
    local = local_now(row, as_aware(scanned_at))
    hours, minutes = row.student_late_after.split(":")
    late_after = int(hours) * 60 + int(minutes)
    return "terlambat" if local.hour * 60 + local.minute > late_after else "hadir"


# --- roster dan ringkasan ----------------------------------------------------------------------


def attendance_rows(db: Session, session: StudentSession) -> dict[int, StudentAttendance]:
    rows = db.scalars(select(StudentAttendance).where(StudentAttendance.session_id == session.id))
    return {r.student_id: r for r in rows}


def roster(db: Session, session: StudentSession) -> list[Student]:
    """Siswa aktif di kelas itu, ditambah siswa yang sudah punya catatan di sesi ini."""
    recorded = select(StudentAttendance.student_id).where(
        StudentAttendance.session_id == session.id
    )
    return list(
        db.scalars(
            select(Student)
            .where(
                or_(
                    (Student.classroom_id == session.classroom_id) & Student.is_active.is_(True),
                    Student.id.in_(recorded),
                )
            )
            .order_by(Student.full_name, Student.id)
        )
    )


def counts(students: list[Student], rows: dict[int, StudentAttendance]) -> dict[str, int]:
    result = {status: 0 for status in STATUSES}
    for student in students:
        row = rows.get(student.id)
        if row is not None:
            result[row.status] += 1
    result["belum"] = sum(1 for s in students if s.id not in rows)
    result["total"] = len(students)
    return result


def summary(
    db: Session,
    session: StudentSession,
    students: list[Student] | None = None,
    rows: dict[int, StudentAttendance] | None = None,
) -> dict[str, Any]:
    """Ringkasan sesi untuk API-32..38: kelas, pembuka, waktu, jumlah per status."""
    classroom = db.get(Classroom, session.classroom_id)
    opener = db.execute(
        select(User.full_name)
        .join(TeacherProfile, TeacherProfile.user_id == User.id)
        .where(TeacherProfile.id == session.opened_by_teacher_id)
    ).scalar_one()
    students = roster(db, session) if students is None else students
    rows = attendance_rows(db, session) if rows is None else rows
    return {
        "id": session.id,
        "date": session.date,
        "status": session.status,
        "classroom": {"id": classroom.id, "name": classroom.name, "grade": classroom.grade},
        "opened_by": opener,
        "opened_at": session.opened_at,
        "closed_at": session.closed_at,
        "counts": counts(students, rows),
    }


def teacher_names(db: Session, teacher_ids: set[int]) -> dict[int, str]:
    if not teacher_ids:
        return {}
    pairs = db.execute(
        select(TeacherProfile.id, User.full_name)
        .join(User, User.id == TeacherProfile.user_id)
        .where(TeacherProfile.id.in_(teacher_ids))
    )
    return dict(pairs.tuples().all())


def roster_items(
    db: Session, students: list[Student], rows: dict[int, StudentAttendance]
) -> list[dict[str, Any]]:
    names = teacher_names(
        db, {r.scanned_by_teacher_id for r in rows.values() if r.scanned_by_teacher_id}
    )
    return [roster_item(s, rows.get(s.id), names) for s in students]


def roster_item(
    student: Student, row: StudentAttendance | None, names: dict[int, str]
) -> dict[str, Any]:
    return {
        "student_id": student.id,
        "nis": student.nis,
        "full_name": student.full_name,
        "status": row.status if row else None,
        "method": row.method if row else None,
        "scanned_at": row.scanned_at if row else None,
        "scanned_by": names.get(row.scanned_by_teacher_id)
        if row and row.scanned_by_teacher_id
        else None,
        "note": row.note if row else None,
    }


# --- buka dan tutup ---------------------------------------------------------------------------


def open_session(
    db: Session,
    request: Request,
    *,
    classroom_id: int,
    profile: TeacherProfile,
    actor_user_id: int,
    now: datetime,
) -> tuple[StudentSession, bool]:
    """API-33 (SB9-F-03): buka sesi hari ini; sesi yang sudah terbuka dipakai bersama."""
    classroom = db.get(Classroom, classroom_id)
    if classroom is None:
        raise api_error(404, "classroom_not_found", "Gagal: Kelas tidak ditemukan")
    row = settings_row(db)
    day = school_date(row, now)

    def existing() -> StudentSession | None:
        return db.scalar(
            select(StudentSession).where(
                StudentSession.classroom_id == classroom_id, StudentSession.date == day
            )
        )

    def reuse(found: StudentSession) -> tuple[StudentSession, bool]:
        if found.status == "closed":
            raise api_error(
                409,
                "session_closed",
                f"Gagal: Sesi kelas {classroom.name} hari ini sudah ditutup. "
                "Ubah status siswa lewat daftar sesi.",
            )
        return found, False

    if (found := existing()) is not None:
        return reuse(found)
    session = StudentSession(
        classroom_id=classroom_id,
        date=day,
        status="open",
        opened_by_teacher_id=profile.id,
        opened_at=naive_utc(now),
    )
    try:
        with db.begin_nested():
            db.add(session)
            db.flush()
    except IntegrityError:  # guru lain membuka kelas yang sama pada saat bersamaan
        found = existing()
        if found is None:  # pragma: no cover - tabrakan tanpa baris pemenang
            raise
        return reuse(found)
    record_audit(
        db,
        "student_session_opened",
        actor_user_id=actor_user_id,
        detail={
            "session_id": session.id,
            "classroom_id": classroom_id,
            "date": day.isoformat(),
            **request_info(request),
        },
    )
    db.commit()
    return session, True


def close_session(
    db: Session, request: Request, session: StudentSession, *, actor_user_id: int, now: datetime
) -> int:
    """API-38 (SB9-F-03, SB9-F-05): tutup sesi; siswa yang belum dipindai diberi status bawaan
    `school_settings.unscanned_default_status` (C200/AGENTS.md 6.2: bukan angka di kode)."""
    if session.status == "closed":
        raise api_error(409, "session_closed", "Gagal: Sesi ini sudah ditutup")
    return _close(
        db,
        settings_row(db),
        session,
        actor_user_id=actor_user_id,
        now=now,
        extra=request_info(request),
    )


def auto_close_due_sessions(db: Session, now: datetime) -> int:
    """Tutup otomatis sesi yang lupa ditutup guru (Pengaturan: aktif + jam, waktu sekolah).

    Sesi hari ini ditutup setelah jam itu lewat; sesi hari sebelumnya yang masih terbuka langsung
    ditutup (mis. server mati pada jam tutup). Hasil sama dengan API-38, pelaku log = sistem.
    """
    row = db.get(SchoolSetting, 1)
    if row is None or not row.session_auto_close_enabled:
        return 0
    local = local_now(row, now)
    today = local.date()
    due_today = f"{local:%H:%M}" >= row.session_auto_close_time
    condition = StudentSession.date < today
    if due_today:
        condition = StudentSession.date <= today
    sessions = db.scalars(
        select(StudentSession)
        .where(StudentSession.status == "open", condition)
        .order_by(StudentSession.date, StudentSession.id)
    ).all()
    for session in sessions:
        _close(
            db,
            row,
            session,
            actor_user_id=None,
            now=now,
            extra={
                "auto_closed": True,
                "reason": f"Ditutup otomatis oleh sistem (jam {row.session_auto_close_time})",
            },
        )
    return len(sessions)


def _close(
    db: Session,
    row: SchoolSetting,
    session: StudentSession,
    *,
    actor_user_id: int | None,
    now: datetime,
    extra: dict[str, Any],
) -> int:
    default_status = row.unscanned_default_status
    rows = attendance_rows(db, session)
    stamp = naive_utc(now)
    missing = [s for s in roster(db, session) if s.id not in rows]
    for student in missing:
        db.add(
            StudentAttendance(
                session_id=session.id,
                student_id=student.id,
                status=default_status,
                method="auto",
                client_event_id=f"auto-{session.id}-{student.id}",
                synced_at=stamp,
            )
        )
    session.status = "closed"
    session.closed_at = stamp
    record_audit(
        db,
        "student_session_closed",
        actor_user_id=actor_user_id,
        detail={
            "session_id": session.id,
            "classroom_id": session.classroom_id,
            "auto_marked": len(missing),
            "auto_status": default_status,
            **extra,
        },
    )
    db.commit()
    return len(missing)


# --- ubah status manual -----------------------------------------------------------------------


def set_status(
    db: Session,
    request: Request,
    session: StudentSession,
    *,
    student_id: int,
    status: str,
    note: str | None,
    actor_user_id: int,
    teacher_id: int | None,
    now: datetime,
) -> tuple[Student, StudentAttendance]:
    """API-37 (SB9-F-03, SB9-F-06): ubah status manual; nilai lama dan baru tercatat di audit."""
    students = {s.id: s for s in roster(db, session)}
    student = students.get(student_id)
    if student is None:
        raise api_error(
            404, "student_not_in_session", "Gagal: Siswa tidak terdaftar di sesi kelas ini"
        )
    row = db.scalar(
        select(StudentAttendance).where(
            StudentAttendance.session_id == session.id,
            StudentAttendance.student_id == student_id,
        )
    )
    old_status = row.status if row else None
    if row is None:
        row = StudentAttendance(
            session_id=session.id,
            student_id=student_id,
            client_event_id=f"manual-{uuid.uuid4().hex}",
            synced_at=naive_utc(now),
        )
        db.add(row)
    row.status = status
    row.method = "manual"
    row.note = note
    if teacher_id is not None:
        row.scanned_by_teacher_id = teacher_id
    record_audit(
        db,
        "student_attendance_updated",
        actor_user_id=actor_user_id,
        detail={
            "session_id": session.id,
            "student_id": student_id,
            "old_status": old_status,
            "new_status": status,
            "note": note,
            **request_info(request),
        },
    )
    db.commit()
    return student, row


# --- pindai (online dan offline) --------------------------------------------------------------


@dataclass
class ScanOutcome:
    client_event_id: str
    result: str  # recorded | duplicate | rejected
    code: str
    message: str
    student: Student | None = None
    attendance: StudentAttendance | None = None


class ScanRejectedError(Exception):
    def __init__(self, code: str, message: str, student: Student | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.message = message
        self.student = student


class ScanSync:
    """API-36 (SB9-F-03, SB9-NF-03, SB9-NF-07): proses kejadian pindai satu per satu.

    Urutan: isian → kiriman ulang (`client_event_id`) → waktu pindai → kode kartu → kelas →
    sesi tertutup → sudah tercatat → simpan. Setiap kejadian disimpan dalam savepoint sendiri,
    sehingga satu kejadian gagal tidak membatalkan yang lain.
    """

    def __init__(
        self,
        db: Session,
        request: Request,
        session: StudentSession,
        *,
        profile: TeacherProfile,
        actor_user_id: int,
        now: datetime,
    ) -> None:
        self.db = db
        self.request = request
        self.session = session
        self.profile = profile
        self.actor_user_id = actor_user_id
        self.now = naive_utc(now)
        self.row = settings_row(db)
        self.classroom = db.get(Classroom, session.classroom_id)
        self.user_agent = request_info(request)["user_agent"]
        self.late_sync = school_date(self.row, now) > session.date
        self.outcomes: list[ScanOutcome] = []

    def process(self, event: dict[str, Any]) -> ScanOutcome:
        event_id = event.get("client_event_id")
        event_id = event_id if isinstance(event_id, str) else ""
        try:
            outcome = self._process(event_id, event)
        except ScanRejectedError as error:
            outcome = ScanOutcome(event_id, "rejected", error.code, error.message, error.student)
        self.outcomes.append(outcome)
        return outcome

    def _process(self, event_id: str, event: dict[str, Any]) -> ScanOutcome:
        token = event.get("qr_token")
        scanned_at = event.get("scanned_at")
        if (
            not EVENT_ID.fullmatch(event_id)
            or not isinstance(token, str)
            or not token
            or len(token) > MAX_TOKEN_LENGTH
            or not isinstance(scanned_at, datetime)
        ):
            raise ScanRejectedError(
                "invalid_event", "Gagal: Data pindaian tidak lengkap atau rusak"
            )
        done = self.db.scalar(
            select(StudentAttendance).where(StudentAttendance.client_event_id == event_id)
        )
        if done is not None:
            student = self.db.get(Student, done.student_id)
            return ScanOutcome(
                event_id, "duplicate", "duplicate", "Sudah tersinkron sebelumnya", student, done
            )
        at = naive_utc(scanned_at)
        if at > self.now + FUTURE_TOLERANCE:
            raise ScanRejectedError(
                "scanned_in_future", "Gagal: Waktu pindai di masa depan. Periksa jam di HP."
            )
        if school_date(self.row, as_aware(at)) != self.session.date:
            raise ScanRejectedError(
                "wrong_date", "Gagal: Waktu pindai tidak sesuai tanggal sesi ini"
            )
        student = self.db.scalar(select(Student).where(Student.qr_token == token))
        if student is None or not student.is_active or student.classroom_id is None:
            raise ScanRejectedError("invalid_code", MSG_INVALID_CODE)
        if student.classroom_id != self.session.classroom_id:
            other = self.db.get(Classroom, student.classroom_id)
            raise ScanRejectedError(
                "other_class",
                f"Gagal: {student.full_name} terdaftar di kelas {other.name}, "
                f"bukan kelas {self.classroom.name}",
                student,
            )
        closed = self.session.status == "closed"
        if closed and at > self.session.closed_at:
            raise ScanRejectedError(
                "session_closed",
                "Gagal: Sesi kelas ini sudah ditutup. Ubah status lewat daftar sesi.",
                student,
            )
        existing = self.db.scalar(
            select(StudentAttendance).where(
                StudentAttendance.session_id == self.session.id,
                StudentAttendance.student_id == student.id,
            )
        )
        if existing is not None and not (closed and existing.method == "auto"):
            return self._already(event_id, student, existing)
        return self._save(event_id, event, student, at, existing, late=closed or self.late_sync)

    def _already(self, event_id: str, student: Student, row: StudentAttendance) -> ScanOutcome:
        label = STATUS_LABELS.get(row.status, row.status)
        return ScanOutcome(
            event_id,
            "duplicate",
            "already_scanned",
            f"Peringatan: {student.full_name} sudah tercatat {label} hari ini",
            student,
            row,
        )

    def _save(
        self,
        event_id: str,
        event: dict[str, Any],
        student: Student,
        at: datetime,
        existing: StudentAttendance | None,
        *,
        late: bool,
    ) -> ScanOutcome:
        device = event.get("device_info")
        device = (device if isinstance(device, str) and device.strip() else self.user_agent) or None
        row = existing or StudentAttendance(session_id=self.session.id, student_id=student.id)
        row.status = scan_status(self.row, at)
        row.method = "qr"
        row.scanned_at = at
        row.scanned_by_teacher_id = self.profile.id
        row.client_event_id = event_id
        row.device_info = device[:MAX_DEVICE_INFO] if device else None
        row.synced_at = self.now
        row.synced_late = late
        try:
            with self.db.begin_nested():
                self.db.add(row)
                self.db.flush()
        except IntegrityError:  # HP lain memindai siswa yang sama pada saat bersamaan
            found = self.db.scalar(
                select(StudentAttendance).where(
                    StudentAttendance.session_id == self.session.id,
                    StudentAttendance.student_id == student.id,
                )
            )
            if found is None:  # pragma: no cover - tabrakan client_event_id dari sesi lain
                raise ScanRejectedError(
                    "invalid_event", "Gagal: ID kejadian sudah dipakai"
                ) from None
            return self._already(event_id, student, found)
        message = (
            f"Berhasil: {student.full_name} tercatat {row.status} pukul {clock_text(at, self.row)}"
        )
        return ScanOutcome(event_id, "recorded", "recorded", message, student, row)

    def finish(self) -> None:
        """SB9-NF-07: satu baris audit per kiriman (baris kehadiran menyimpan ID pemindai)."""
        rejected = [
            {"client_event_id": o.client_event_id, "code": o.code}
            for o in self.outcomes
            if o.result == "rejected"
        ]
        record_audit(
            self.db,
            "student_scan_synced",
            actor_user_id=self.actor_user_id,
            detail={
                "session_id": self.session.id,
                "classroom_id": self.session.classroom_id,
                "recorded": sum(1 for o in self.outcomes if o.result == "recorded"),
                "duplicate": sum(1 for o in self.outcomes if o.result == "duplicate"),
                "rejected": rejected,
                **request_info(self.request),
            },
        )
        self.db.commit()
