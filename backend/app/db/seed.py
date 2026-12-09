"""Isi awal database: satu baris school_settings dan satu akun Admin TU.

Jalankan setelah migrasi:  python -m app.db.seed
Aman dijalankan berulang (idempoten): data yang sudah ada tidak ditimpa.
"""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_password
from app.db.models import AuditLog, SchoolSetting, User
from app.db.session import make_engine, make_session_factory

MIN_ADMIN_PASSWORD_LENGTH = 12

# Nilai awal SEMENTARA (docs/decisions.md D-21): koordinat contoh dari kamus data C200 dan jam
# masuk berdasarkan "KBM dimulai 07.00 WIB". Wajib diganti lewat halaman Pengaturan (F-07).
# Radius, ambang wajah, dan liveness sengaja tidak ditulis di sini: memakai nilai bawaan kolom
# school_settings yang mengikuti C200 (100 m, 0,60, 0,50).
INITIAL_SETTINGS = {
    "school_name": "SD Bahari Muhammadiyah 9",
    "latitude": -7.218542,
    "longitude": 112.783415,
    "teacher_checkin_start": "06:00",
    "teacher_checkin_end": "09:00",
    "teacher_late_after": "07:00",
    "student_late_after": "07:00",
}


class SeedError(ValueError):
    """Isian seed tidak sah (mis. password admin terlalu pendek)."""


@dataclass(frozen=True)
class SeedResult:
    settings_created: bool
    admin_created: bool


def seed_database(
    session: Session, *, admin_username: str, admin_password: str | None, admin_full_name: str
) -> SeedResult:
    """SB9-F-06, SB9-NF-16: buat pengaturan sekolah (id = 1) dan akun admin bila belum ada."""
    admin_exists = (
        session.scalar(select(User.id).where(User.username == admin_username)) is not None
    )
    if not admin_exists and len(admin_password or "") < MIN_ADMIN_PASSWORD_LENGTH:
        raise SeedError(
            f"Password admin minimal {MIN_ADMIN_PASSWORD_LENGTH} karakter (SEED_ADMIN_PASSWORD)."
        )

    settings_created = session.get(SchoolSetting, 1) is None
    if settings_created:
        session.add(SchoolSetting(id=1, **INITIAL_SETTINGS))
        session.add(
            AuditLog(
                actor_user_id=None,
                action="seed_settings_created",
                detail=json.dumps({"sementara": True, **INITIAL_SETTINGS}, ensure_ascii=False),
            )
        )

    if not admin_exists:
        admin = User(
            username=admin_username,
            password_hash=hash_password(admin_password or ""),
            full_name=admin_full_name,
            role="admin",
        )
        session.add(admin)
        session.flush()
        session.add(
            AuditLog(
                actor_user_id=admin.id,
                action="seed_admin_created",
                detail=json.dumps({"username": admin_username}),
            )
        )

    session.commit()
    return SeedResult(settings_created=settings_created, admin_created=not admin_exists)


def main(argv: list[str] | None = None) -> int:
    """Perintah `python -m app.db.seed`; membaca DATABASE_URL dan SEED_ADMIN_* dari .env."""
    settings = Settings()
    if not settings.seed_admin_password:
        print("SEED_ADMIN_PASSWORD belum diisi di backend/.env", file=sys.stderr)
        return 1

    engine = make_engine(settings.database_url)
    try:
        with make_session_factory(engine)() as session:
            result = seed_database(
                session,
                admin_username=settings.seed_admin_username,
                admin_password=settings.seed_admin_password,
                admin_full_name=settings.seed_admin_full_name,
            )
    except SeedError as error:
        print(str(error), file=sys.stderr)
        return 1
    finally:
        engine.dispose()

    print(
        "Pengaturan sekolah: "
        + (
            "dibuat (nilai SEMENTARA, ganti di Pengaturan)"
            if result.settings_created
            else "sudah ada"
        )
    )
    print(
        f"Akun admin '{settings.seed_admin_username}': "
        + ("dibuat" if result.admin_created else "sudah ada")
    )
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main(sys.argv[1:]))
