"""F-02: model SQLAlchemy sama persis dengan C300 3.2 (AGENTS.md 6.1). Tidak butuh database."""

import pytest
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    Integer,
    String,
    Text,
    UniqueConstraint,
)

import app.db.models  # noqa: F401  (mendaftarkan semua model)
from app.db.base import Base
from tests.c300_spec import (
    C300_CHECKS,
    C300_FOREIGN_KEYS,
    C300_TABLES,
    C300_UNIQUE_COLUMNS,
    C300_UNIQUE_TOGETHER,
)

TABLES = Base.metadata.tables


def type_name(column) -> str:
    t = column.type
    if isinstance(t, Boolean):
        return "BOOLEAN"
    if isinstance(t, Text):
        return "TEXT"
    if isinstance(t, String):
        return f"VARCHAR({t.length})"
    if isinstance(t, Integer):
        return "INT"
    if isinstance(t, DateTime):
        return "DATETIME"
    if isinstance(t, Date):
        return "DATE"
    if isinstance(t, Float):
        return "FLOAT"
    return repr(t)


def unique_sets(table) -> set[tuple[str, ...]]:
    sets = {(c.name,) for c in table.columns if c.unique}
    sets |= {
        tuple(c.name for c in con.columns)
        for con in table.constraints
        if isinstance(con, UniqueConstraint)
    }
    sets |= {tuple(c.name for c in ix.columns) for ix in table.indexes if ix.unique}
    return sets


def test_exactly_the_c300_tables():
    assert set(TABLES) == set(C300_TABLES)
    assert len(TABLES) == 11


@pytest.mark.parametrize("table_name", sorted(C300_TABLES))
def test_columns_names_types_and_nullability_match_c300(table_name):
    table = TABLES[table_name]
    expected = C300_TABLES[table_name]
    assert [c.name for c in table.columns] == list(expected)
    for column in table.columns:
        exp_type, exp_nullable = expected[column.name]
        assert type_name(column) == exp_type, f"{table_name}.{column.name}"
        assert column.nullable == exp_nullable, f"{table_name}.{column.name} nullable"


@pytest.mark.parametrize("table_name", sorted(C300_TABLES))
def test_primary_key_is_id(table_name):
    assert [c.name for c in TABLES[table_name].primary_key.columns] == ["id"]


@pytest.mark.parametrize(("table_name", "column"), sorted(C300_UNIQUE_COLUMNS))
def test_unique_columns(table_name, column):
    assert (column,) in unique_sets(TABLES[table_name])


@pytest.mark.parametrize(("table_name", "columns"), sorted(C300_UNIQUE_TOGETHER))
def test_unique_together(table_name, columns):
    assert columns in unique_sets(TABLES[table_name])


@pytest.mark.parametrize(("key", "target"), sorted(C300_FOREIGN_KEYS.items()))
def test_foreign_keys(key, target):
    table_name, column = key
    fks = {fk.target_fullname for fk in TABLES[table_name].c[column].foreign_keys}
    assert fks == {target}


def test_no_unexpected_foreign_keys():
    actual = {(t.name, fk.parent.name) for t in TABLES.values() for fk in t.foreign_keys}
    assert actual == set(C300_FOREIGN_KEYS)


@pytest.mark.parametrize(("table_name", "names"), sorted(C300_CHECKS.items()))
def test_check_constraints(table_name, names):
    actual = {
        con.name for con in TABLES[table_name].constraints if isinstance(con, CheckConstraint)
    }
    assert names <= actual


def test_float_columns_use_double_precision():
    # FLOAT(53) = presisi ganda: koordinat GPS tetap akurat sampai ±1 cm (D-19).
    for table in TABLES.values():
        for column in table.columns:
            if isinstance(column.type, Float):
                assert column.type.precision == 53, f"{table.name}.{column.name}"


def test_no_absen_pulang_column():
    # AGENTS.md 6.8: absen guru hanya absen masuk.
    columns = {c.name for c in TABLES["teacher_attendances"].columns}
    assert not any("out" in c or "pulang" in c for c in columns)
