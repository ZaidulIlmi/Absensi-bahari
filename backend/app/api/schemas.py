"""Tipe bersama untuk skema respons API."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import PlainSerializer

from app.services.school_time import as_utc

# Waktu di database disimpan UTC; API mengirim ISO 8601 berakhiran "Z" (D-33).
UtcDateTime = Annotated[
    datetime,
    PlainSerializer(lambda v: as_utc(v).isoformat().replace("+00:00", "Z"), return_type=str),
]
