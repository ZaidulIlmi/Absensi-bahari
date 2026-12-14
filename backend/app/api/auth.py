"""AUTH (/api/auth): API-01 login, API-02 profil, API-03 ganti kata sandi.

SB9-F-08: login dengan username atau NBM (kolom nip, D-58), sesi ke beranda sesuai peran ≤ 2 detik.
SB9-C-01: peran dari database. C200 UC-01: percobaan gagal dicatat di log audit.
"""

from __future__ import annotations

import math
import secrets
from functools import lru_cache
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_login_ip_limiter, get_login_limiter, require_api
from app.api.schemas import UtcDateTime
from app.core.config import Settings, get_settings
from app.core.errors import api_error
from app.core.jwt import create_access_token
from app.core.rate_limit import LoginAttemptLimiter
from app.core.security import (
    MAX_PASSWORD_LENGTH,
    MIN_PASSWORD_LENGTH,
    hash_password,
    needs_rehash,
    verify_password,
)
from app.db.models import TeacherProfile, User
from app.services.audit import record_audit, request_info

router = APIRouter(prefix="/auth", tags=["auth"])

MSG_WRONG_CREDENTIALS = "Gagal: Username/NBM atau kata sandi salah"
MSG_INACTIVE = "Gagal: Akun Anda tidak aktif, silakan hubungi Admin Tata Usaha"
MAX_LOGGED_USERNAME = 80


class LoginRequest(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    nip: str | None
    # F-09: status rekam wajah pemilik profil guru (guru dan Kepala Sekolah; null untuk Admin TU).
    face_enrolled: bool | None = None
    face_enrolled_at: UtcDateTime | None = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="Masa berlaku token dalam detik")
    user: UserOut


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)
    # Panjang dicek di handler agar pesan errornya berbahasa Indonesia.
    new_password: str = Field(max_length=1024)


class MessageOut(BaseModel):
    message: str


@lru_cache
def _dummy_hash() -> str:
    # Dipakai saat username tidak ada, agar waktu respons sama dengan sandi salah.
    return hash_password(secrets.token_urlsafe(16))


def _profile_of(db: Session, user: User) -> TeacherProfile | None:
    """Profil guru pemilik akun; Kepala Sekolah dan Karyawan punya profil NBM dan bisa absen.

    Admin TU tidak punya profil, jadi NBM dan status wajahnya null. Karyawan punya profil (D-58).
    """
    return db.scalar(select(TeacherProfile).where(TeacherProfile.user_id == user.id))


def _find_user(db: Session, username: str) -> User | None:
    """Cari berdasarkan username, lalu NIP guru (SB9-F-08: 'username atau NIP')."""
    user = db.scalar(select(User).where(User.username == username))
    if user is None:
        user = db.scalar(
            select(User)
            .join(TeacherProfile, TeacherProfile.user_id == User.id)
            .where(TeacherProfile.nip == username)
        )
    return user


def _user_out(db: Session, user: User) -> UserOut:
    profile = _profile_of(db, user)
    return UserOut(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        role=user.role,
        nip=profile.nip if profile else None,
        face_enrolled=profile.face_enrolled if profile else None,
        face_enrolled_at=profile.face_enrolled_at if profile else None,
    )


def _too_many(retry_after: int):
    minutes = math.ceil(retry_after / 60)
    return api_error(
        429,
        "too_many_attempts",
        f"Gagal: Terlalu banyak percobaan. Coba lagi dalam {minutes} menit",
        headers={"Retry-After": str(retry_after)},
    )


# D-57: `login_blocked` tidak ditulis untuk setiap permintaan yang ditolak (bisa jutaan baris
# audit). Ditulis pada penolakan pertama, lalu pada penolakan ke-10, 100, 1.000, ... sehingga
# besarnya banjir tetap terlihat di log audit tanpa membuat tabelnya membengkak.
_BLOCK_LOG_STEPS = (1, 10, 100, 1_000, 10_000, 100_000, 1_000_000)


def _log_block_once(limiter: LoginAttemptLimiter, key: str) -> int:
    """Catat penolakan; kembalikan urutannya bila baris audit perlu ditulis, 0 bila tidak."""
    count = limiter.register_block(key)
    if count in _BLOCK_LOG_STEPS:
        return count
    return 0


@router.post(
    "/login",
    response_model=LoginResponse,
    openapi_extra={"x-api-id": "API-01"},
    responses={401: {}, 403: {}, 422: {}, 429: {}},
)
def login(
    body: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
    limiter: LoginAttemptLimiter = Depends(get_login_limiter),
    ip_limiter: LoginAttemptLimiter = Depends(get_login_ip_limiter),
    settings: Settings = Depends(get_settings),
) -> LoginResponse:
    """API-01 (SB9-F-08): login dengan username/NIP + kata sandi, terima JWT."""
    info = request_info(request)
    logged_name = body.username[:MAX_LOGGED_USERNAME]
    key = f"{info['ip']}|{body.username.casefold()}"
    ip_key = f"ip|{info['ip']}"

    # D-57: kunci per akun dan kunci per IP diperiksa lebih dulu, keduanya tanpa verifikasi sandi.
    for locked_limiter, locked_key, scope in (
        (limiter, key, "account"),
        (ip_limiter, ip_key, "ip"),
    ):
        retry_after = locked_limiter.retry_after(locked_key)
        if retry_after is None:
            continue
        blocked = _log_block_once(locked_limiter, locked_key)
        if blocked:
            record_audit(
                db,
                "login_blocked",
                actor_user_id=None,
                detail={"username": logged_name, "scope": scope, "attempts": blocked, **info},
            )
            db.commit()
        raise _too_many(retry_after)

    user = _find_user(db, body.username)
    if user is None or not verify_password(body.password, user.password_hash):
        if user is None:
            verify_password(body.password, _dummy_hash())
        limiter.register_failure(key)
        ip_limiter.register_failure(ip_key)
        record_audit(
            db,
            "login_failed",
            actor_user_id=user.id if user else None,
            detail={
                "username": logged_name,
                "reason": "unknown_user" if user is None else "wrong_password",
                **info,
            },
        )
        db.commit()
        raise api_error(401, "invalid_credentials", MSG_WRONG_CREDENTIALS)

    if not user.is_active:
        # Sandi benar tapi akun nonaktif: boleh diberi tahu (C200 UC-01 langkah 4c–4d).
        record_audit(
            db,
            "login_failed",
            actor_user_id=user.id,
            detail={"username": logged_name, "reason": "inactive", **info},
        )
        db.commit()
        raise api_error(403, "account_inactive", MSG_INACTIVE)

    limiter.reset(key)
    # D-57: login yang berhasil mengosongkan hitungan per IP juga, supaya guru yang salah sandi
    # beberapa kali tidak menahan seluruh sekolah (satu IP). Penyalahgunaan tetap butuh sandi benar.
    ip_limiter.reset(ip_key)
    if needs_rehash(user.password_hash):  # pragma: no cover - hanya saat parameter argon2 naik
        user.password_hash = hash_password(body.password)
    record_audit(db, "login_success", actor_user_id=user.id, detail=info)
    db.commit()
    return LoginResponse(
        access_token=create_access_token(user_id=user.id, role=user.role, settings=settings),
        expires_in=settings.jwt_expire_minutes * 60,
        user=_user_out(db, user),
    )


@router.get("/me", response_model=UserOut, openapi_extra={"x-api-id": "API-02"})
def me(user: User = Depends(require_api("API-02")), db: Session = Depends(get_db)) -> UserOut:
    """API-02 (SB9-F-08): profil pengguna yang sedang login."""
    return _user_out(db, user)


@router.post(
    "/change-password",
    response_model=MessageOut,
    openapi_extra={"x-api-id": "API-03"},
    responses={400: {}, 422: {}, 429: {}},
)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    user: User = Depends(require_api("API-03")),
    db: Session = Depends(get_db),
    limiter: LoginAttemptLimiter = Depends(get_login_limiter),
) -> MessageOut:
    """API-03 (SB9-F-08, SB9-NF-08): ganti kata sandi sendiri; sandi lama wajib benar."""
    info = request_info(request)
    key = f"change-password|{user.id}"
    retry_after = limiter.retry_after(key)
    if retry_after is not None:
        raise _too_many(retry_after)

    if not verify_password(body.current_password, user.password_hash):
        limiter.register_failure(key)
        record_audit(db, "password_change_failed", actor_user_id=user.id, detail=info)
        db.commit()
        raise api_error(400, "wrong_current_password", "Gagal: Kata sandi lama salah")

    new = body.new_password
    problem = None
    if len(new) < MIN_PASSWORD_LENGTH:
        problem = f"Gagal: Kata sandi baru minimal {MIN_PASSWORD_LENGTH} karakter"
    elif len(new) > MAX_PASSWORD_LENGTH:
        problem = f"Gagal: Kata sandi baru maksimal {MAX_PASSWORD_LENGTH} karakter"
    elif new == body.current_password:
        problem = "Gagal: Kata sandi baru harus berbeda dari kata sandi lama"
    if problem:
        raise api_error(422, "invalid_new_password", problem)

    limiter.reset(key)
    user.password_hash = hash_password(new)
    record_audit(db, "password_changed", actor_user_id=user.id, detail=info)
    db.commit()
    return MessageOut(message="Berhasil: Kata sandi sudah diganti")
