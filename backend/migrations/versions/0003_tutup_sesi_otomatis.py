"""Penutupan otomatis sesi absensi siswa yang lupa ditutup guru.

- school_settings.session_auto_close_enabled (bawaan aktif)
- school_settings.session_auto_close_time (bawaan 17:00 waktu sekolah)

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-11

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: Union[str, Sequence[str], None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "school_settings",
        sa.Column(
            "session_auto_close_enabled", sa.Boolean(), nullable=False, server_default=sa.text("1")
        ),
    )
    op.add_column(
        "school_settings",
        sa.Column(
            "session_auto_close_time",
            sa.String(5),
            nullable=False,
            server_default=sa.text("'17:00'"),
        ),
    )


def downgrade() -> None:
    op.drop_column("school_settings", "session_auto_close_time")
    op.drop_column("school_settings", "session_auto_close_enabled")
