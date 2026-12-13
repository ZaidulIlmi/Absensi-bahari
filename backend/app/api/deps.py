"""Dependency FastAPI bersama: sesi database, pengguna yang login, dan penjaga peran (F-03)."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from functools import lru_cache

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.errors import api_error
from app.core.jwt import TokenError, decode_access_token
from app.core.permissions import roles_for
from app.core.rate_limit import LoginAttemptLimiter
from app.db.models import User
from app.db.session import make_engine, make_session_factory

TOKEN_MESSAGES = {
    "not_authenticated": "Gagal: Silakan masuk terlebih dahulu",
    "token_expired": "Gagal: Sesi berakhir, silakan masuk lagi",
    "invalid_token": "Gagal: Sesi tidak sah, silakan masuk lagi",
    "account_inactive": "Gagal: Akun Anda tidak aktif, silakan hubungi Admin Tata Usaha",
}
FORBIDDEN_MESSAGE = "Gagal: Anda tidak memiliki akses ke fitur ini"

_bearer = HTTPBearer(auto_error=False)


@lru_cache
def _session_factory() -> sessionmaker[Session]:
    return make_session_factory(make_engine(get_settings().database_url))


def session_factory() -> sessionmaker[Session]:
    """Pembuat sesi database bersama (dipakai penjadwal penutupan otomatis)."""
    return _session_factory()


def get_db() -> Iterator[Session]:  # pragma: no cover - diganti sesi uji di tes
    """Satu sesi database per permintaan."""
    session = _session_factory()()
    try:
        yield session
    finally:
        session.close()


def get_login_limiter(request: Request) -> LoginAttemptLimiter:
    return request.app.state.login_limiter


def get_login_ip_limiter(request: Request) -> LoginAttemptLimiter:
    """D-57: pembatas login per alamat IP saja, tanpa peduli username."""
    return request.app.state.login_ip_limiter


def _unauthorized(code: str):
    return api_error(401, code, TOKEN_MESSAGES[code], headers={"WWW-Authenticate": "Bearer"})


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    """SB9-F-08: pengguna dari token Bearer. Status aktif dan peran dibaca ulang dari database."""
    if credentials is None:
        raise _unauthorized("not_authenticated")
    try:
        payload = decode_access_token(credentials.credentials)
    except TokenError as exc:
        raise _unauthorized(exc.code) from exc
    user = db.get(User, payload.user_id)
    if user is None:
        raise _unauthorized("invalid_token")
    if not user.is_active:
        raise _unauthorized("account_inactive")
    return user


def require_api(api_id: str) -> Callable[..., User]:
    """SB9-C-01: penjaga peran untuk satu endpoint C300 (peta di app/core/permissions.py).

    Pakai: `user: User = Depends(require_api("API-04"))`. ID yang tidak dikenal langsung
    KeyError saat aplikasi dibuat, bukan saat dipanggil.
    """
    allowed = roles_for(api_id)

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise api_error(403, "forbidden", FORBIDDEN_MESSAGE)
        return user

    dependency.api_id = api_id  # type: ignore[attr-defined]  # dibaca tes cakupan rute
    dependency.__name__ = f"require_{api_id.replace('-', '_').lower()}"
    return dependency
