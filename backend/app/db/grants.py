"""Hak database per tabel untuk user aplikasi (F-20; SB9-NF-07, AGENTS.md 6.4).

User aplikasi (`DATABASE_URL`) hanya boleh SELECT/INSERT/UPDATE/DELETE pada tabelnya, dan pada
`audit_logs` hanya SELECT/INSERT. Jadi log audit tidak bisa diubah atau dihapus lewat aplikasi,
bahkan bila ada celah di kode. Hak tingkat database (`sb9.*`) tidak dipakai karena tidak bisa
dikecualikan per tabel. Migrasi (`alembic upgrade head`) memakai user terpisah berhak penuh.

    python -m app.db.grants --user sb9_app --host localhost --database sb9 | mysql
"""

from __future__ import annotations

import argparse
import re
import sys

from app.db import models  # noqa: F401  (mendaftarkan semua tabel ke Base.metadata)
from app.db.base import Base

APP_PRIVILEGES = ("SELECT", "INSERT", "UPDATE", "DELETE")
AUDIT_PRIVILEGES = ("SELECT", "INSERT")
AUDIT_TABLE = "audit_logs"

_NAME = re.compile(r"^[A-Za-z0-9_]{1,64}$")
_HOST = re.compile(r"^[A-Za-z0-9_.%:-]{1,255}$")


def grant_statements(user: str, host: str, database: str) -> list[str]:
    """SB9-NF-07: satu GRANT per tabel di Base.metadata (urut nama tabel)."""
    if not _NAME.fullmatch(user) or not _NAME.fullmatch(database) or not _HOST.fullmatch(host):
        raise ValueError("nama user/host/database hanya boleh huruf, angka, _ (host: juga . % : -)")
    statements = []
    for table in sorted(Base.metadata.tables):
        privileges = AUDIT_PRIVILEGES if table == AUDIT_TABLE else APP_PRIVILEGES
        statements.append(
            f"GRANT {', '.join(privileges)} ON `{database}`.`{table}` TO '{user}'@'{host}';"
        )
    return statements


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Cetak GRANT per tabel untuk user aplikasi SB9")
    parser.add_argument("--user", default="sb9_app")
    parser.add_argument("--host", default="localhost")
    parser.add_argument("--database", default="sb9")
    args = parser.parse_args(argv)
    print("\n".join(grant_statements(args.user, args.host, args.database)))
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
