"""Peran Karyawan (D-58): users.role boleh 'karyawan'.

Karyawan (tenaga kependidikan) absen masuk dan rekam wajah seperti guru, tetapi tidak memindai
kartu siswa. Hanya batasan CHECK ck_users_role yang berubah; tidak ada kolom baru.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-14

"""

from typing import Sequence, Union

from alembic import op

revision: str = "0004"
down_revision: Union[str, Sequence[str], None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint(op.f("ck_users_role"), "users", type_="check")
    op.create_check_constraint(
        op.f("ck_users_role"), "users", "role IN ('admin', 'guru', 'kepsek', 'karyawan')"
    )


def downgrade() -> None:
    # Gagal bila masih ada akun karyawan: ubah perannya dulu lewat menu Data Master.
    op.drop_constraint(op.f("ck_users_role"), "users", type_="check")
    op.create_check_constraint(
        op.f("ck_users_role"), "users", "role IN ('admin', 'guru', 'kepsek')"
    )
