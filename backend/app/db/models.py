"""Model 11 tabel C300 3.2. Nama tabel dan kolom sama persis dengan C300 (AGENTS.md 6.1).

Aturan umum (lihat docs/backend/database.md dan docs/decisions.md D-16..D-20):
- Semua DATETIME disimpan dalam UTC (koneksi memakai time_zone '+00:00'); kolom DATE dan jam
  "HH:MM" memakai waktu sekolah (school_settings.timezone, bawaan Asia/Jakarta).
- FLOAT ditulis FLOAT(53) = presisi ganda, supaya koordinat GPS tidak kehilangan ketelitian.
- Hapus data induk ditolak (RESTRICT) kecuali data turunan murni: sampel wajah dan nonce (CASCADE).
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
    text,
)
from sqlalchemy.dialects import mysql
from sqlalchemy.orm import Mapped, ORMExecuteState, Session, mapped_column

from app.db.base import Base

TABLE_ARGS = {
    "mysql_engine": "InnoDB",
    "mysql_charset": "utf8mb4",
    "mysql_collate": "utf8mb4_unicode_ci",
}


def Double() -> Float:  # noqa: N802  (dipakai seperti tipe)
    """FLOAT presisi ganda (D-19). C300 menulis FLOAT; di MySQL/MariaDB disimpan sebagai DOUBLE."""
    return Float(precision=53).with_variant(mysql.DOUBLE(asdecimal=False), "mysql", "mariadb")


def Code(length: int) -> String:  # noqa: N802
    """Kode/token peka huruf (collation biner, D-22): 'Hadir' != 'hadir', 'AbC' != 'abc'."""
    return String(length, collation="utf8mb4_bin")


def created_at_column() -> Mapped[datetime]:
    return mapped_column(DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP"))


def fk(target: str, *, ondelete: str = "RESTRICT") -> ForeignKey:
    return ForeignKey(target, ondelete=ondelete, onupdate="RESTRICT")


class User(Base):
    """SB9-D-01, SB9-F-09: akun login semua peran (siswa tidak punya akun, SB9-C-02)."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('admin', 'guru', 'kepsek', 'karyawan')", name="role"),
        TABLE_ARGS,
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(Code(20), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("1"))
    created_at: Mapped[datetime] = created_at_column()


class TeacherProfile(Base):
    """SB9-F-09: profil guru (NIP, status rekam wajah). NIP unik sesuai C200 (D-18)."""

    __tablename__ = "teacher_profiles"
    __table_args__ = (TABLE_ARGS,)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, fk("users.id"), nullable=False, unique=True)
    nip: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    face_enrolled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("0"))
    face_enrolled_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = created_at_column()


class TeacherFaceSample(Base):
    """SB9-NF-05, SB9-D-07: embedding wajah terenkripsi AES-256; foto mentah tidak disimpan."""

    __tablename__ = "teacher_face_samples"
    __table_args__ = (TABLE_ARGS,)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    teacher_id: Mapped[int] = mapped_column(
        Integer, fk("teacher_profiles.id", ondelete="CASCADE"), nullable=False
    )
    embedding: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = created_at_column()


class Classroom(Base):
    """SB9-D-04: rombongan belajar; wajib punya wali kelas."""

    __tablename__ = "classrooms"
    __table_args__ = (TABLE_ARGS,)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    grade: Mapped[str] = mapped_column(String(20), nullable=False)
    homeroom_teacher_id: Mapped[int] = mapped_column(
        Integer, fk("teacher_profiles.id"), nullable=False
    )
    created_at: Mapped[datetime] = created_at_column()


class Student(Base):
    """SB9-D-01, SB9-F-03/04: data siswa dan token kartu QR."""

    __tablename__ = "students"
    __table_args__ = (TABLE_ARGS,)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nis: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    classroom_id: Mapped[int | None] = mapped_column(Integer, fk("classrooms.id"), nullable=True)
    qr_token: Mapped[str] = mapped_column(Code(80), nullable=False, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("1"))
    created_at: Mapped[datetime] = created_at_column()


class StudentSession(Base):
    """SB9-F-03: sesi absen kelas, satu per kelas per hari."""

    __tablename__ = "student_sessions"
    __table_args__ = (
        UniqueConstraint("classroom_id", "date"),
        CheckConstraint("status IN ('open', 'closed')", name="status"),
        Index("ix_student_sessions_date", "date"),
        TABLE_ARGS,
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    classroom_id: Mapped[int] = mapped_column(Integer, fk("classrooms.id"), nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(Code(20), nullable=False)
    opened_by_teacher_id: Mapped[int] = mapped_column(
        Integer, fk("teacher_profiles.id"), nullable=False
    )
    opened_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = created_at_column()


class StudentAttendance(Base):
    """SB9-F-03, SB9-D-08, SB9-NF-11: kehadiran siswa per sesi; client_event_id cegah data ganda."""

    __tablename__ = "student_attendances"
    __table_args__ = (
        UniqueConstraint("session_id", "student_id"),
        CheckConstraint("status IN ('hadir', 'terlambat', 'sakit', 'izin', 'alpa')", name="status"),
        CheckConstraint("method IN ('qr', 'manual', 'auto')", name="method"),
        # F-16 (API-45): jam pindai per sesi untuk peringkat datang paling awal siswa.
        Index("ix_student_attendances_session_scanned_at", "session_id", "scanned_at"),
        TABLE_ARGS,
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[int] = mapped_column(Integer, fk("student_sessions.id"), nullable=False)
    student_id: Mapped[int] = mapped_column(Integer, fk("students.id"), nullable=False)
    status: Mapped[str] = mapped_column(Code(20), nullable=False)
    method: Mapped[str] = mapped_column(Code(20), nullable=False)
    scanned_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    scanned_by_teacher_id: Mapped[int | None] = mapped_column(
        Integer, fk("teacher_profiles.id"), nullable=True
    )
    client_event_id: Mapped[str] = mapped_column(Code(80), nullable=False, unique=True)
    device_info: Mapped[str | None] = mapped_column(String(255), nullable=True)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    synced_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    synced_late: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = created_at_column()


class TeacherAttendance(Base):
    """SB9-F-01/02/07, SB9-D-08: absen masuk guru (hanya masuk, AGENTS.md 6.8), satu per hari."""

    __tablename__ = "teacher_attendances"
    __table_args__ = (
        UniqueConstraint("teacher_id", "date"),
        CheckConstraint("status IN ('hadir', 'terlambat')", name="status"),
        CheckConstraint("method IN ('face')", name="method"),
        CheckConstraint("source IN ('online', 'offline')", name="source"),
        Index("ix_teacher_attendances_date", "date"),
        # F-16 (API-45): peringkat datang paling awal per rentang tanggal.
        Index("ix_teacher_attendances_date_check_in_at", "date", "check_in_at"),
        TABLE_ARGS,
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    teacher_id: Mapped[int] = mapped_column(Integer, fk("teacher_profiles.id"), nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    check_in_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    captured_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    latitude: Mapped[float | None] = mapped_column(Double(), nullable=True)
    longitude: Mapped[float | None] = mapped_column(Double(), nullable=True)
    accuracy_m: Mapped[float | None] = mapped_column(Double(), nullable=True)
    distance_m: Mapped[float | None] = mapped_column(Double(), nullable=True)
    status: Mapped[str] = mapped_column(Code(20), nullable=False)
    liveness_score: Mapped[float | None] = mapped_column(Double(), nullable=True)
    method: Mapped[str] = mapped_column(Code(20), nullable=False)
    source: Mapped[str] = mapped_column(Code(20), nullable=False)
    client_event_id: Mapped[str] = mapped_column(Code(80), nullable=False, unique=True)
    device_info: Mapped[str | None] = mapped_column(String(255), nullable=True)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    synced_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    synced_late: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = created_at_column()


class TeacherNonce(Base):
    """SB9-F-07: nonce sekali pakai untuk absen wajah (mencegah kiriman ulang)."""

    __tablename__ = "teacher_nonces"
    __table_args__ = (TABLE_ARGS,)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    teacher_id: Mapped[int] = mapped_column(
        Integer, fk("teacher_profiles.id", ondelete="CASCADE"), nullable=False
    )
    date: Mapped[date] = mapped_column(Date, nullable=False)
    nonce: Mapped[str] = mapped_column(Code(120), nullable=False, unique=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = created_at_column()


class AuditLog(Base):
    """SB9-NF-07: riwayat aktivitas; tidak bisa dihapus/diubah lewat aplikasi (F-04)."""

    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_logs_created_at", "created_at"), TABLE_ARGS)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    actor_user_id: Mapped[int | None] = mapped_column(Integer, fk("users.id"), nullable=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = created_at_column()


class AuditLogImmutableError(RuntimeError):
    """SB9-NF-07: log audit tidak bisa diubah/dihapus lewat aplikasi (AGENTS.md 6.4)."""


_IMMUTABLE_MESSAGE = "Log audit tidak boleh diubah atau dihapus (SB9-NF-07)"


@event.listens_for(AuditLog, "before_update")
def _audit_log_no_update(_mapper, _connection, _target) -> None:
    raise AuditLogImmutableError(_IMMUTABLE_MESSAGE)


@event.listens_for(AuditLog, "before_delete")
def _audit_log_no_delete(_mapper, _connection, _target) -> None:
    raise AuditLogImmutableError(_IMMUTABLE_MESSAGE)


@event.listens_for(Session, "do_orm_execute")
def _audit_log_no_bulk_change(state: ORMExecuteState) -> None:
    # update(AuditLog)/delete(AuditLog) massal tidak melewati event mapper di atas.
    if (state.is_update or state.is_delete) and any(
        mapper.class_ is AuditLog for mapper in state.all_mappers
    ):
        raise AuditLogImmutableError(_IMMUTABLE_MESSAGE)


class SchoolSetting(Base):
    """SB9-F-01/02/07, SB9-D-08: pengaturan sekolah, satu baris (id = 1).

    Nilai bawaan mengikuti C200 (radius 100 m, wajah 0,60, liveness 0,50), bukan C300 (D-16).
    """

    __tablename__ = "school_settings"
    __table_args__ = (CheckConstraint("id = 1", name="single_row"), TABLE_ARGS)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    school_name: Mapped[str] = mapped_column(String(160), nullable=False)
    latitude: Mapped[float] = mapped_column(Double(), nullable=False)
    longitude: Mapped[float] = mapped_column(Double(), nullable=False)
    radius_m: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("100"))
    max_accuracy_m: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("100"))
    teacher_checkin_start: Mapped[str] = mapped_column(String(5), nullable=False)
    teacher_checkin_end: Mapped[str] = mapped_column(String(5), nullable=False)
    teacher_late_after: Mapped[str] = mapped_column(String(5), nullable=False)
    student_late_after: Mapped[str] = mapped_column(String(5), nullable=False)
    face_threshold: Mapped[float] = mapped_column(
        Double(), nullable=False, server_default=text("0.6")
    )
    liveness_threshold: Mapped[float] = mapped_column(
        Double(), nullable=False, server_default=text("0.5")
    )
    unscanned_default_status: Mapped[str] = mapped_column(
        Code(20), nullable=False, server_default=text("'alpa'")
    )
    max_sync_age_hours: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("24")
    )
    timezone: Mapped[str] = mapped_column(
        String(60), nullable=False, server_default=text("'Asia/Jakarta'")
    )
    # Sesi absensi siswa yang lupa ditutup guru ditutup sistem pada jam ini (waktu sekolah).
    session_auto_close_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("1")
    )
    session_auto_close_time: Mapped[str] = mapped_column(
        String(5), nullable=False, server_default=text("'17:00'")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        server_default=text("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"),
    )
