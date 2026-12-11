"""Tipe bersama untuk skema respons API."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import PlainSerializer, StringConstraints

from app.services.school_time import as_utc

# F-17 (D-51): batas keras isian dari klien. Pemeriksaan rinci (pesan per kolom, batas kolom
# database) tetap di endpoint; batas ini menolak isian raksasa sebelum diproses. Nilainya sengaja
# jauh di atas batas kolom agar pesan per kolom dari endpoint tetap yang tampil.
TEXT_CAP = 1000  # nama, kode, kata sandi, catatan, info perangkat
TOKEN_CAP = 200  # nonce, client_event_id, kode kartu
PHOTO_CAP = 8 * 1024 * 1024  # foto base64 (sama dengan MAX_REQUEST_BYTES)
QUERY_CAP = 40  # isian query pendek: format, bulan, tanggal, jenis
PHOTOS_MAX = 10
EMBEDDING_MAX = 2048

Text = Annotated[str, StringConstraints(max_length=TEXT_CAP)]
Token = Annotated[str, StringConstraints(max_length=TOKEN_CAP)]
Photo = Annotated[str, StringConstraints(max_length=PHOTO_CAP)]

# Waktu di database disimpan UTC; API mengirim ISO 8601 berakhiran "Z" (D-33).
UtcDateTime = Annotated[
    datetime,
    PlainSerializer(lambda v: as_utc(v).isoformat().replace("+00:00", "Z"), return_type=str),
]
