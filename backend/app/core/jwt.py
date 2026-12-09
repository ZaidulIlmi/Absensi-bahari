"""Token sesi JWT (F-03). SB9-F-08: sesi login dibatasi waktu; SB9-C-01: peran ikut di token.

Peran di dalam token hanya informasi untuk frontend. Server selalu membaca peran dan status
aktif dari database pada setiap permintaan (lihat app/api/deps.py), jadi akun yang dinonaktifkan
atau diganti perannya langsung berlaku tanpa menunggu token habis.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import Settings, get_settings

ALGORITHM = "HS256"


class TokenError(Exception):
    """Token tidak bisa dipakai. `code`: token_expired | invalid_token."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class TokenPayload:
    user_id: int
    role: str


def create_access_token(
    *, user_id: int, role: str, settings: Settings | None = None, now: datetime | None = None
) -> str:
    """SB9-F-08: buat token Bearer berlaku `jwt_expire_minutes` menit."""
    settings = settings or get_settings()
    issued = now or datetime.now(UTC)
    claims = {
        "sub": str(user_id),
        "role": role,
        "iat": int(issued.timestamp()),
        "exp": int((issued + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(claims, settings.jwt_secret, algorithm=ALGORITHM)


def decode_access_token(token: str, settings: Settings | None = None) -> TokenPayload:
    """Periksa tanda tangan dan masa berlaku. Hanya HS256 yang diterima (bukan 'none')."""
    settings = settings or get_settings()
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[ALGORITHM],
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenError("token_expired") from exc
    except jwt.PyJWTError as exc:
        raise TokenError("invalid_token") from exc
    sub = claims["sub"]
    if not isinstance(sub, str) or not sub.isdigit():
        raise TokenError("invalid_token")
    return TokenPayload(user_id=int(sub), role=str(claims.get("role", "")))
