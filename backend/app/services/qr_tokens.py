"""Kode kartu barcode/QR siswa (`students.qr_token`) — SB9-F-04, SB9-F-03, C300 3.6.

Kode dibuat acak (192 bit dari `secrets`, 32 karakter URL-safe), tidak diturunkan dari NIS atau
nama, sehingga kartu tidak bisa ditebak atau dipalsukan dari data siswa. Kolom `qr_token` UNIQUE
dengan kolasi biner (D-22); tabrakan praktis mustahil, tetapi tetap dicek dan dibuat ulang.
"""

from __future__ import annotations

import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Student

TOKEN_BYTES = 24  # 24 byte → 32 karakter base64url, muat di VARCHAR(80)
MAX_ATTEMPTS = 5


def _candidate() -> str:
    return secrets.token_urlsafe(TOKEN_BYTES)


def new_qr_tokens(db: Session, count: int) -> list[str]:
    """SB9-F-04: `count` kode kartu acak yang belum dipakai siswa mana pun."""
    tokens: list[str] = []
    for _ in range(MAX_ATTEMPTS):
        needed = count - len(tokens)
        if needed <= 0:
            break
        batch = {_candidate() for _ in range(needed)} - set(tokens)
        taken = set(db.scalars(select(Student.qr_token).where(Student.qr_token.in_(batch))))
        tokens.extend(sorted(batch - taken))
    if len(tokens) < count:  # pragma: no cover - butuh tabrakan acak berulang
        raise RuntimeError("Gagal membuat kode kartu unik")
    return tokens[:count]


def new_qr_token(db: Session) -> str:
    """SB9-F-04: satu kode kartu acak untuk siswa baru atau kartu pengganti."""
    return new_qr_tokens(db, 1)[0]
