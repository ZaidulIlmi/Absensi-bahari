"""Hash password argon2id (BUILD_PLAN: login & keamanan). Dipakai seed (F-02) dan login (F-03)."""

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

# Parameter bawaan argon2-cffi (RFC 9106, profil memori rendah) cukup untuk server 1–2 GB RAM.
_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    """SB9-F-06 / SB9-NF-06: simpan hanya hash argon2id, tidak pernah password asli."""
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Cocokkan password dengan hash; hash rusak dianggap tidak cocok (tidak melempar error)."""
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False
