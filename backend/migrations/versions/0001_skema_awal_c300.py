"""F-02: skema awal 11 tabel C300 3.2 (SB9-D-01..08, SB9-NF-11).

Dibuat otomatis dari app/db/models.py lalu ditinjau. Penyimpangan dari C300: docs/decisions.md D-16..D-22.

Revision ID: 0001
Revises:
Create Date: 2026-12-09 21:48:53.792173

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

# C300 FLOAT disimpan presisi ganda (D-19).
DOUBLE = mysql.DOUBLE(asdecimal=False)

# revision identifiers, used by Alembic.
revision: str = "0001"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Buat 11 tabel C300 beserta constraint dan indeks."""
    op.create_table(
        "school_settings",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("school_name", sa.String(length=160), nullable=False),
        sa.Column("latitude", DOUBLE, nullable=False),
        sa.Column("longitude", DOUBLE, nullable=False),
        sa.Column("radius_m", sa.Integer(), server_default=sa.text("100"), nullable=False),
        sa.Column("max_accuracy_m", sa.Integer(), server_default=sa.text("100"), nullable=False),
        sa.Column("teacher_checkin_start", sa.String(length=5), nullable=False),
        sa.Column("teacher_checkin_end", sa.String(length=5), nullable=False),
        sa.Column("teacher_late_after", sa.String(length=5), nullable=False),
        sa.Column("student_late_after", sa.String(length=5), nullable=False),
        sa.Column("face_threshold", DOUBLE, server_default=sa.text("0.6"), nullable=False),
        sa.Column("liveness_threshold", DOUBLE, server_default=sa.text("0.5"), nullable=False),
        sa.Column(
            "unscanned_default_status",
            sa.String(length=20, collation="utf8mb4_bin"),
            server_default=sa.text("'alpa'"),
            nullable=False,
        ),
        sa.Column("max_sync_age_hours", sa.Integer(), server_default=sa.text("24"), nullable=False),
        sa.Column(
            "timezone",
            sa.String(length=60),
            server_default=sa.text("'Asia/Jakarta'"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(),
            server_default=sa.text("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.CheckConstraint("id = 1", name=op.f("ck_school_settings_single_row")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_school_settings")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("username", sa.String(length=80), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=20, collation="utf8mb4_bin"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.CheckConstraint("role IN ('admin', 'guru', 'kepsek')", name=op.f("ck_users_role")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("username", name=op.f("uq_users_username")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name=op.f("fk_audit_logs_actor_user_id_users"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_logs")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"], unique=False)
    op.create_table(
        "teacher_profiles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("nip", sa.String(length=40), nullable=False),
        sa.Column("face_enrolled", sa.Boolean(), server_default=sa.text("0"), nullable=False),
        sa.Column("face_enrolled_at", sa.DateTime(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_teacher_profiles_user_id_users"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_teacher_profiles")),
        sa.UniqueConstraint("nip", name=op.f("uq_teacher_profiles_nip")),
        sa.UniqueConstraint("user_id", name=op.f("uq_teacher_profiles_user_id")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_table(
        "classrooms",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("grade", sa.String(length=20), nullable=False),
        sa.Column("homeroom_teacher_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["homeroom_teacher_id"],
            ["teacher_profiles.id"],
            name=op.f("fk_classrooms_homeroom_teacher_id_teacher_profiles"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_classrooms")),
        sa.UniqueConstraint("name", name=op.f("uq_classrooms_name")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_table(
        "teacher_attendances",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("teacher_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("check_in_at", sa.DateTime(), nullable=False),
        sa.Column("captured_at", sa.DateTime(), nullable=True),
        sa.Column("latitude", DOUBLE, nullable=True),
        sa.Column("longitude", DOUBLE, nullable=True),
        sa.Column("accuracy_m", DOUBLE, nullable=True),
        sa.Column("distance_m", DOUBLE, nullable=True),
        sa.Column("status", sa.String(length=20, collation="utf8mb4_bin"), nullable=False),
        sa.Column("liveness_score", DOUBLE, nullable=True),
        sa.Column("method", sa.String(length=20, collation="utf8mb4_bin"), nullable=False),
        sa.Column("source", sa.String(length=20, collation="utf8mb4_bin"), nullable=False),
        sa.Column("client_event_id", sa.String(length=80, collation="utf8mb4_bin"), nullable=False),
        sa.Column("device_info", sa.String(length=255), nullable=True),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column("synced_at", sa.DateTime(), nullable=True),
        sa.Column("synced_late", sa.Boolean(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.CheckConstraint("method IN ('face')", name=op.f("ck_teacher_attendances_method")),
        sa.CheckConstraint(
            "source IN ('online', 'offline')", name=op.f("ck_teacher_attendances_source")
        ),
        sa.CheckConstraint(
            "status IN ('hadir', 'terlambat')", name=op.f("ck_teacher_attendances_status")
        ),
        sa.ForeignKeyConstraint(
            ["teacher_id"],
            ["teacher_profiles.id"],
            name=op.f("fk_teacher_attendances_teacher_id_teacher_profiles"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_teacher_attendances")),
        sa.UniqueConstraint("client_event_id", name=op.f("uq_teacher_attendances_client_event_id")),
        sa.UniqueConstraint(
            "teacher_id", "date", name=op.f("uq_teacher_attendances_teacher_id_date")
        ),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_index("ix_teacher_attendances_date", "teacher_attendances", ["date"], unique=False)
    op.create_table(
        "teacher_face_samples",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("teacher_id", sa.Integer(), nullable=False),
        sa.Column("embedding", sa.Text(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["teacher_id"],
            ["teacher_profiles.id"],
            name=op.f("fk_teacher_face_samples_teacher_id_teacher_profiles"),
            onupdate="RESTRICT",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_teacher_face_samples")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_table(
        "teacher_nonces",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("teacher_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("nonce", sa.String(length=120, collation="utf8mb4_bin"), nullable=False),
        sa.Column("used_at", sa.DateTime(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["teacher_id"],
            ["teacher_profiles.id"],
            name=op.f("fk_teacher_nonces_teacher_id_teacher_profiles"),
            onupdate="RESTRICT",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_teacher_nonces")),
        sa.UniqueConstraint("nonce", name=op.f("uq_teacher_nonces_nonce")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_table(
        "student_sessions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("classroom_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=20, collation="utf8mb4_bin"), nullable=False),
        sa.Column("opened_by_teacher_id", sa.Integer(), nullable=False),
        sa.Column("opened_at", sa.DateTime(), nullable=False),
        sa.Column("closed_at", sa.DateTime(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.CheckConstraint("status IN ('open', 'closed')", name=op.f("ck_student_sessions_status")),
        sa.ForeignKeyConstraint(
            ["classroom_id"],
            ["classrooms.id"],
            name=op.f("fk_student_sessions_classroom_id_classrooms"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["opened_by_teacher_id"],
            ["teacher_profiles.id"],
            name=op.f("fk_student_sessions_opened_by_teacher_id_teacher_profiles"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_student_sessions")),
        sa.UniqueConstraint(
            "classroom_id", "date", name=op.f("uq_student_sessions_classroom_id_date")
        ),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_index("ix_student_sessions_date", "student_sessions", ["date"], unique=False)
    op.create_table(
        "students",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("nis", sa.String(length=40), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("classroom_id", sa.Integer(), nullable=True),
        sa.Column("qr_token", sa.String(length=80, collation="utf8mb4_bin"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["classroom_id"],
            ["classrooms.id"],
            name=op.f("fk_students_classroom_id_classrooms"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_students")),
        sa.UniqueConstraint("nis", name=op.f("uq_students_nis")),
        sa.UniqueConstraint("qr_token", name=op.f("uq_students_qr_token")),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )
    op.create_table(
        "student_attendances",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20, collation="utf8mb4_bin"), nullable=False),
        sa.Column("method", sa.String(length=20, collation="utf8mb4_bin"), nullable=False),
        sa.Column("scanned_at", sa.DateTime(), nullable=True),
        sa.Column("scanned_by_teacher_id", sa.Integer(), nullable=True),
        sa.Column("client_event_id", sa.String(length=80, collation="utf8mb4_bin"), nullable=False),
        sa.Column("device_info", sa.String(length=255), nullable=True),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column("synced_at", sa.DateTime(), nullable=True),
        sa.Column("synced_late", sa.Boolean(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.CheckConstraint(
            "method IN ('qr', 'manual', 'auto')", name=op.f("ck_student_attendances_method")
        ),
        sa.CheckConstraint(
            "status IN ('hadir', 'terlambat', 'sakit', 'izin', 'alpa')",
            name=op.f("ck_student_attendances_status"),
        ),
        sa.ForeignKeyConstraint(
            ["scanned_by_teacher_id"],
            ["teacher_profiles.id"],
            name=op.f("fk_student_attendances_scanned_by_teacher_id_teacher_profiles"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["student_sessions.id"],
            name=op.f("fk_student_attendances_session_id_student_sessions"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["student_id"],
            ["students.id"],
            name=op.f("fk_student_attendances_student_id_students"),
            onupdate="RESTRICT",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_student_attendances")),
        sa.UniqueConstraint("client_event_id", name=op.f("uq_student_attendances_client_event_id")),
        sa.UniqueConstraint(
            "session_id", "student_id", name=op.f("uq_student_attendances_session_id_student_id")
        ),
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_unicode_ci",
        mysql_engine="InnoDB",
    )


def downgrade() -> None:
    """Hapus semua tabel (urutan terbalik dari ketergantungan FK)."""
    op.drop_table("student_attendances")
    op.drop_table("students")
    op.drop_index("ix_student_sessions_date", table_name="student_sessions")
    op.drop_table("student_sessions")
    op.drop_table("teacher_nonces")
    op.drop_table("teacher_face_samples")
    op.drop_index("ix_teacher_attendances_date", table_name="teacher_attendances")
    op.drop_table("teacher_attendances")
    op.drop_table("classrooms")
    op.drop_table("teacher_profiles")
    op.drop_index("ix_audit_logs_created_at", table_name="audit_logs")
    op.drop_table("audit_logs")
    op.drop_table("users")
    op.drop_table("school_settings")
