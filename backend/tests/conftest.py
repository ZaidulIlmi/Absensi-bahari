"""Fixture bersama. Tes database memakai TEST_DATABASE_URL (MySQL 8 / MariaDB 10.6+).

Nama database uji WAJIB berakhiran `_test`, karena tes menghapus semua tabel di dalamnya.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Connection, Engine, make_url
from sqlalchemy.orm import Session

from app.core.config import Settings

# Penjadwal penutupan otomatis tidak dijalankan di tes (tidak boleh menyentuh database lain).
os.environ.setdefault("AUTO_CLOSE_JOB", "false")

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _test_database_url() -> str | None:
    return os.environ.get("TEST_DATABASE_URL") or Settings().test_database_url


def alembic_config(url: str) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    return cfg


def drop_all_tables(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 0"))
        for name in inspect(conn).get_table_names():
            conn.execute(text(f"DROP TABLE `{name}`"))
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 1"))


@pytest.fixture(scope="session")
def test_db_url() -> str:
    url = _test_database_url()
    if not url:
        pytest.skip("TEST_DATABASE_URL belum diisi (lihat backend/README.md)")
    database = make_url(url).database or ""
    if not database.endswith("_test"):
        pytest.fail(f"Database uji harus berakhiran _test, bukan '{database}' (data bisa terhapus)")
    return url


@pytest.fixture(scope="session")
def engine(test_db_url: str):
    eng = create_engine(test_db_url, pool_pre_ping=True)
    drop_all_tables(eng)
    yield eng
    eng.dispose()


@pytest.fixture(scope="session")
def migrated_engine(engine: Engine, test_db_url: str) -> Engine:
    command.upgrade(alembic_config(test_db_url), "head")
    return engine


@pytest.fixture
def conn(migrated_engine: Engine):
    """Koneksi dalam transaksi yang dibatalkan setelah tes (data uji tidak tertinggal)."""
    with migrated_engine.connect() as connection:
        trans = connection.begin()
        yield connection
        trans.rollback()


@pytest.fixture
def session(conn: Connection):
    """Session ORM di atas `conn`; commit di dalam kode menjadi savepoint."""
    with Session(bind=conn, join_transaction_mode="create_savepoint") as s:
        yield s


@pytest.fixture
def api_client(session: Session):
    """Klien HTTP ke aplikasi dengan sesi database uji (F-06; tes lama punya fixture sendiri)."""
    from fastapi.testclient import TestClient

    from app.api.deps import get_db
    from app.main import create_app

    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    return TestClient(app)
