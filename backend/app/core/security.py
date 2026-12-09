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


# F-03 (SB9-F-08): syarat kata sandi baru saat ganti kata sandi (API-03).
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128


def needs_rehash(password_hash: str) -> bool:
    """True bila hash dibuat dengan parameter lama; diperbarui otomatis saat login berhasil."""
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return True
