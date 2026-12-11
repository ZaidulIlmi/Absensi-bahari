"""F-16: indeks untuk peringkat datang paling awal (API-45, SB9-F-10 sementara, SB9-NF-11).

- teacher_attendances(date, check_in_at): rentang tanggal + jam datang guru.
- student_attendances(session_id, scanned_at): jam pindai per sesi.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-11

"""

from typing import Sequence, Union

from alembic import op

revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(
        "ix_teacher_attendances_date_check_in_at",
        "teacher_attendances",
        ["date", "check_in_at"],
        unique=False,
    )
    op.create_index(
        "ix_student_attendances_session_scanned_at",
        "student_attendances",
        ["session_id", "scanned_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_student_attendances_session_scanned_at", table_name="student_attendances")
    op.drop_index("ix_teacher_attendances_date_check_in_at", table_name="teacher_attendances")
