"""F-03: token JWT (SB9-F-08 sesi login, SB9-C-01 peran di dalam token)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import jwt as pyjwt
import pytest

from app.core.config import Settings
from app.core.jwt import TokenError, create_access_token, decode_access_token

SECRET = "rahasia-uji-yang-cukup-panjang-untuk-hs256-0123456789"


def settings(**overrides) -> Settings:
    values = {"jwt_secret": SECRET, "jwt_expire_minutes": 480}
    values.update(overrides)
    return Settings(_env_file=None, **values)


def test_token_berisi_id_peran_dan_kedaluwarsa():
    s = settings()
    now = datetime(2026, 12, 9, 1, 0, tzinfo=UTC)
    token = create_access_token(user_id=7, role="guru", settings=s, now=now)
    claims = pyjwt.decode(token, SECRET, algorithms=["HS256"], options={"verify_exp": False})
    assert claims["sub"] == "7"
    assert claims["role"] == "guru"
    assert claims["iat"] == int(now.timestamp())
    assert claims["exp"] == int((now + timedelta(minutes=480)).timestamp())


def test_decode_mengembalikan_id_pengguna():
    s = settings()
    payload = decode_access_token(create_access_token(user_id=42, role="admin", settings=s), s)
    assert payload.user_id == 42
    assert payload.role == "admin"


def test_token_kedaluwarsa_ditolak():
    s = settings(jwt_expire_minutes=5)
    past = datetime.now(UTC) - timedelta(minutes=10)
    token = create_access_token(user_id=1, role="admin", settings=s, now=past)
    with pytest.raises(TokenError) as info:
        decode_access_token(token, s)
    assert info.value.code == "token_expired"


@pytest.mark.parametrize(
    "token",
    [
        "bukan-token",
        pyjwt.encode({"sub": "1", "role": "admin", "exp": 4102444800}, "rahasia-lain-" * 4),
        # alg "none" tidak boleh diterima
        pyjwt.encode({"sub": "1", "role": "admin", "exp": 4102444800}, None, algorithm="none"),
        # tanpa sub
        pyjwt.encode({"role": "admin", "exp": 4102444800, "iat": 0}, SECRET),
        # sub bukan angka
        pyjwt.encode({"sub": "abc", "role": "admin", "exp": 4102444800, "iat": 0}, SECRET),
        # tanpa exp
        pyjwt.encode({"sub": "1", "role": "admin", "iat": 0}, SECRET),
    ],
)
def test_token_rusak_atau_palsu_ditolak(token):
    with pytest.raises(TokenError) as info:
        decode_access_token(token, settings())
    assert info.value.code == "invalid_token"


def test_produksi_menolak_rahasia_jwt_lemah():
    with pytest.raises(ValueError, match="JWT_SECRET"):
        Settings(_env_file=None, app_env="production", jwt_secret="ganti-di-env")
    with pytest.raises(ValueError, match="JWT_SECRET"):
        Settings(_env_file=None, app_env="production", jwt_secret="pendek")
    face_key = "A" * 43 + "="  # base64 dari 32 byte (wajib di produksi sejak F-09)
    ok = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret=SECRET,
        face_embedding_key=face_key,
        # F-17: produksi juga wajib domain sekolah dan CORS https.
        allowed_hosts=["kehadiran.sdbahari9.sch.id"],
        cors_origins=["https://kehadiran.sdbahari9.sch.id"],
    )
    assert ok.jwt_secret == SECRET


def test_pengaturan_bawaan_login():
    s = Settings(_env_file=None)
    assert s.jwt_expire_minutes == 480
    assert s.login_max_attempts == 5
    assert s.login_lockout_minutes == 15
