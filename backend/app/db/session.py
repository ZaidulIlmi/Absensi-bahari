"""Koneksi database. Semua DATETIME disimpan dalam UTC (D-20)."""

from __future__ import annotations

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker


def make_engine(url: str) -> Engine:
    """Engine MySQL/MariaDB: utf8mb4, cek koneksi sebelum dipakai, zona waktu sesi UTC."""
    engine = create_engine(url, pool_pre_ping=True, pool_recycle=3600)

    @event.listens_for(engine, "connect")
    def _set_session(dbapi_connection, _record):  # pragma: no cover - dijalankan driver
        with dbapi_connection.cursor() as cursor:
            cursor.execute("SET time_zone = '+00:00'")

    return engine


def make_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, expire_on_commit=False)
