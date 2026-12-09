"""F-02: seed school_settings (satu baris, nilai C200) dan satu akun admin."""

import pytest
from sqlalchemy import create_engine, text

from app.core.security import verify_password
from app.db.seed import SeedError, main, seed_database

ADMIN = {
    "admin_username": "admin",
    "admin_password": "Rahasia-Uji-123",
    "admin_full_name": "Admin TU",
}


def count(conn, sql: str) -> int:
    return conn.execute(text(sql)).scalar_one()


@pytest.fixture
def empty(conn):
    conn.execute(text("DELETE FROM audit_logs"))
    conn.execute(text("DELETE FROM school_settings"))
    conn.execute(text("DELETE FROM users WHERE role = 'admin'"))
    return conn


def test_seed_creates_single_settings_row_with_c200_values(empty, session):
    seed_database(session, **ADMIN)
    rows = empty.execute(text("SELECT * FROM school_settings")).mappings().all()
    assert len(rows) == 1
    row = rows[0]
    assert row["id"] == 1
    assert row["radius_m"] == 100
    assert row["face_threshold"] == pytest.approx(0.60)
    assert row["liveness_threshold"] == pytest.approx(0.50)
    assert row["timezone"] == "Asia/Jakarta"
    assert row["school_name"] == "SD Bahari Muhammadiyah 9"


def test_seed_creates_admin_with_argon2_hash(empty, session):
    result = seed_database(session, **ADMIN)
    assert result.admin_created is True
    row = empty.execute(text("SELECT * FROM users WHERE username='admin'")).mappings().one()
    assert row["role"] == "admin"
    assert row["is_active"] == 1
    assert row["full_name"] == "Admin TU"
    assert row["password_hash"].startswith("$argon2id$")
    assert verify_password("Rahasia-Uji-123", row["password_hash"])


def test_seed_is_idempotent(empty, session):
    seed_database(session, **ADMIN)
    second = seed_database(session, **ADMIN)
    assert second.settings_created is False
    assert second.admin_created is False
    assert count(empty, "SELECT COUNT(*) FROM school_settings") == 1
    assert count(empty, "SELECT COUNT(*) FROM users WHERE role='admin'") == 1


def test_seed_does_not_overwrite_changed_settings(empty, session):
    seed_database(session, **ADMIN)
    empty.execute(text("UPDATE school_settings SET radius_m = 80 WHERE id = 1"))
    seed_database(session, **ADMIN)
    assert count(empty, "SELECT radius_m FROM school_settings WHERE id=1") == 80


def test_seed_does_not_reset_existing_admin_password(empty, session):
    seed_database(session, **ADMIN)
    seed_database(session, **{**ADMIN, "admin_password": "Kata-Sandi-Lain-456"})
    stored = empty.execute(
        text("SELECT password_hash FROM users WHERE username='admin'")
    ).scalar_one()
    assert verify_password("Rahasia-Uji-123", stored)


@pytest.mark.parametrize("password", ["", "pendek", "12345678901"])
def test_seed_rejects_weak_admin_password(empty, session, password):
    with pytest.raises(SeedError, match="minimal 12"):
        seed_database(session, **{**ADMIN, "admin_password": password})


def test_seed_records_audit_log(empty, session):
    seed_database(session, **ADMIN)
    actions = empty.execute(text("SELECT action FROM audit_logs")).scalars().all()
    assert "seed_admin_created" in actions


def test_main_reads_env_and_seeds(migrated_engine, test_db_url, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", test_db_url)
    monkeypatch.setenv("SEED_ADMIN_USERNAME", "admin_cli")
    monkeypatch.setenv("SEED_ADMIN_FULL_NAME", "Admin CLI")
    monkeypatch.setenv("SEED_ADMIN_PASSWORD", "Rahasia-CLI-12345")
    try:
        assert main([]) == 0
        with migrated_engine.connect() as c:
            assert (
                c.execute(text("SELECT role FROM users WHERE username='admin_cli'")).scalar_one()
                == "admin"
            )
    finally:
        cleanup = create_engine(test_db_url)
        with cleanup.begin() as c:
            uid = c.execute(text("SELECT id FROM users WHERE username='admin_cli'")).scalar()
            c.execute(
                text("DELETE FROM audit_logs WHERE actor_user_id=:u OR action LIKE 'seed_%'"),
                {"u": uid},
            )
            c.execute(text("DELETE FROM users WHERE username='admin_cli'"))
            c.execute(text("DELETE FROM school_settings"))
        cleanup.dispose()


def test_main_fails_without_admin_password(monkeypatch, test_db_url, capsys):
    monkeypatch.setenv("DATABASE_URL", test_db_url)
    monkeypatch.setenv("SEED_ADMIN_PASSWORD", "")
    assert main([]) == 1
    assert "SEED_ADMIN_PASSWORD" in capsys.readouterr().err
