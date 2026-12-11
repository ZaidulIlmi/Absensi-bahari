"""F-02: migrasi Alembic naik/turun, dan hasilnya sama dengan model (SB9-NF-11, AGENTS.md 6.1)."""

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text

import app.db.models  # noqa: F401
from app.db.base import Base
from tests.c300_spec import C300_TABLES
from tests.conftest import alembic_config

# Tes ini sengaja menurunkan lalu menaikkan lagi; di akhir setiap tes skema kembali ke head.


def table_names(engine) -> set[str]:
    return set(inspect(engine).get_table_names())


def test_upgrade_head_creates_all_c300_tables(migrated_engine):
    assert table_names(migrated_engine) == set(C300_TABLES) | {"alembic_version"}


def test_downgrade_base_removes_all_tables_then_upgrade_again(migrated_engine, test_db_url):
    cfg = alembic_config(test_db_url)
    command.downgrade(cfg, "base")
    assert table_names(migrated_engine) <= {"alembic_version"}
    command.upgrade(cfg, "head")
    assert table_names(migrated_engine) == set(C300_TABLES) | {"alembic_version"}


def test_migrated_database_matches_models(migrated_engine):
    with migrated_engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        diff = compare_metadata(context, Base.metadata)
    assert diff == []


def test_all_tables_innodb_utf8mb4(migrated_engine):
    # InnoDB wajib agar FOREIGN KEY ditegakkan; utf8mb4 agar nama berhuruf apa pun aman.
    with migrated_engine.connect() as connection:
        rows = connection.execute(
            text(
                "SELECT TABLE_NAME, ENGINE, TABLE_COLLATION FROM information_schema.TABLES "
                "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'alembic_version'"
            )
        ).all()
    assert len(rows) == len(C300_TABLES)
    for name, engine_name, collation in rows:
        assert engine_name == "InnoDB", name
        assert collation.startswith("utf8mb4"), name


def test_indexes_for_daily_queries(migrated_engine):
    # SB9-NF-11: ≥ 100.000 presensi/tahun. Rekap harian dan log audit difilter per tanggal.
    inspector = inspect(migrated_engine)

    def index_names(table: str) -> set[str]:
        return {ix["name"] for ix in inspector.get_indexes(table)}

    assert "ix_teacher_attendances_date" in index_names("teacher_attendances")
    assert "ix_student_sessions_date" in index_names("student_sessions")
    assert "ix_audit_logs_created_at" in index_names("audit_logs")
    # F-16: peringkat datang paling awal (API-45) per rentang tanggal / sesi.
    assert "ix_teacher_attendances_date_check_in_at" in index_names("teacher_attendances")
    assert "ix_student_attendances_session_scanned_at" in index_names("student_attendances")
