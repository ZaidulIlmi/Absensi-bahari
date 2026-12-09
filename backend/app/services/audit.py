"""Penulisan log audit (SB9-NF-07). Hanya menambah baris; tidak ada fungsi ubah/hapus.

F-03 memakainya untuk login dan ganti kata sandi; F-04 menambah endpoint baca (API-22).
"""

from __future__ import annotations

import json
from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session

from app.db.models import AuditLog

MAX_USER_AGENT = 255


def request_info(request: Request) -> dict[str, str]:
    """SB9-NF-07: alamat IP dan info perangkat (user agent) pelaku."""
    return {
        "ip": request.client.host if request.client else "unknown",
        "user_agent": request.headers.get("user-agent", "")[:MAX_USER_AGENT],
    }


def record_audit(
    db: Session, action: str, *, actor_user_id: int | None, detail: dict[str, Any]
) -> AuditLog:
    """Tambahkan satu baris audit ke sesi (di-commit oleh pemanggil bersama perubahannya)."""
    row = AuditLog(
        actor_user_id=actor_user_id,
        action=action,
        detail=json.dumps(detail, ensure_ascii=False, sort_keys=True),
    )
    db.add(row)
    return row
