"""Konfigurasi aplikasi dari environment / file .env (AGENTS.md 6.6: rahasia di .env).

Angka batas C200 (radius, ambang wajah, liveness) TIDAK ada di sini: disimpan di
tabel `school_settings` (F-02, F-07).
"""

from __future__ import annotations

from functools import lru_cache
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Pengaturan server. SB9-NF-16: semua nilai per-server ada di .env agar mudah pindah."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    app_timezone: str = "Asia/Jakarta"
    database_url: str = "mysql+pymysql://sb9:sb9@localhost:3306/sb9"
    jwt_secret: str = "ganti-di-env"
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    # F-02: database khusus tes (nama wajib berakhiran _test, isinya dihapus saat tes).
    test_database_url: str | None = None

    # F-02: akun Admin TU pertama yang dibuat `python -m app.db.seed`.
    seed_admin_username: str = "admin"
    seed_admin_full_name: str = "Admin TU"
    seed_admin_password: str | None = None

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        # Di .env ditulis dipisah koma: CORS_ORIGINS=http://a,https://b
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    """Dipakai sebagai dependency FastAPI; dibaca sekali saat aplikasi berjalan."""
    return Settings()
