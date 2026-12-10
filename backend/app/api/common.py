"""Pembantu bersama endpoint data master (F-05 guru, F-06 kelas dan siswa).

- Error per kolom: `invalid(field, msg)` → 422 `invalid_field`; `duplicate(field, msg)` → 409.
- `saving(db)`: tulis lalu commit; tabrakan UNIQUE dari permintaan bersamaan dijawab 409.
- `like_pattern(term)`: pola LIKE aman (`%`/`_` dari pengguna dianggap huruf biasa, escape "!").
- `clean_text(...)`: kolom teks wajib, spasi di tepi dibuang, batas panjang (C200 UC-06).
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import api_error

MSG_REQUIRED = "Gagal: Kolom ini wajib diisi"  # C200 UC-06 langkah 6c–6d
MSG_DUPLICATE_RACE = "Gagal: Data sudah digunakan atau format data tidak valid"
LIKE_ESCAPE = "!"

# Kode identitas (NIP, NIS): huruf, angka, titik, tanda minus; tanpa spasi (D-35, D-36).
CODE_PATTERN = re.compile(r"[A-Za-z0-9.-]{1,40}")


def invalid(field: str, message: str) -> HTTPException:
    return api_error(422, "invalid_field", message, field=field)


def duplicate(field: str, message: str) -> HTTPException:
    return api_error(409, "duplicate", message, field=field)


def clean_text(value: str | None, field: str, *, max_length: int, too_long: str) -> str:
    """Kolom teks wajib: buang spasi di tepi, tolak kosong dan terlalu panjang."""
    text = (value or "").strip()
    if not text:
        raise invalid(field, MSG_REQUIRED)
    if len(text) > max_length:
        raise invalid(field, too_long)
    return text


def clean_code(value: str | None, field: str, *, format_message: str) -> str:
    """Kode identitas wajib (NIP/NIS) sesuai `CODE_PATTERN`."""
    code = (value or "").strip()
    if not code:
        raise invalid(field, MSG_REQUIRED)
    if not CODE_PATTERN.fullmatch(code):
        raise invalid(field, format_message)
    return code


def like_pattern(term: str) -> str:
    escaped = term.replace("!", "!!").replace("%", "!%").replace("_", "!_")
    return f"%{escaped}%"


@contextmanager
def saving(db: Session, race_message: str = MSG_DUPLICATE_RACE) -> Iterator[None]:
    """Tulis lalu commit; tabrakan unik dari permintaan bersamaan dijawab 409, bukan 500."""
    try:
        yield
        db.commit()
    except IntegrityError:
        db.rollback()
        raise api_error(409, "duplicate", race_message) from None
