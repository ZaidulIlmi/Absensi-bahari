"""ADMIN: Audit (/api/admin/audit-logs) — API-22, SB9-NF-07.

Hanya GET: log audit tidak bisa diubah atau dihapus lewat aplikasi (AGENTS.md 6.4).
Admin TU dan Kepala Sekolah boleh membaca (Tabel 3.7 C300, D-27).
"""

from __future__ import annotations

import json
from datetime import date, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, PlainSerializer
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_api
from app.core.config import Settings, get_settings
from app.core.errors import api_error
from app.db.models import AuditLog, User
from app.services.audit import ACTION_LABELS, action_label
from app.services.school_time import as_utc, school_timezone, utc_bounds

router = APIRouter(prefix="/admin/audit-logs", tags=["admin"])

DEFAULT_LIMIT = 50  # C300 API-22: ?limit=50
MAX_LIMIT = 200  # C300 API-22: maks. 200 baris
MAX_QUERY = 80

UtcDateTime = Annotated[
    datetime,
    PlainSerializer(lambda v: as_utc(v).isoformat().replace("+00:00", "Z"), return_type=str),
]


class ActorOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: str


class AuditLogOut(BaseModel):
    id: int
    created_at: UtcDateTime
    action: str
    action_label: str
    actor: ActorOut | None
    detail: dict[str, Any] | None


class ActionOption(BaseModel):
    action: str
    label: str


class AuditLogPage(BaseModel):
    items: list[AuditLogOut]
    total: int
    limit: int
    offset: int
    timezone: str
    actions: list[ActionOption]


def _parse_detail(raw: str | None) -> dict[str, Any] | None:
    if raw is None:
        return None
    try:
        value = json.loads(raw)
    except ValueError:
        return {"teks": raw}
    return value if isinstance(value, dict) else {"teks": raw}


def _like(term: str) -> str:
    escaped = term.replace("!", "!!").replace("%", "!%").replace("_", "!_")
    return f"%{escaped}%"


@router.get("", response_model=AuditLogPage, openapi_extra={"x-api-id": "API-22"})
def list_audit_logs(
    _user: User = Depends(require_api("API-22")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    limit: int = Query(DEFAULT_LIMIT, ge=1, le=MAX_LIMIT, description="Baris per halaman"),
    offset: int = Query(0, ge=0),
    action: str | None = Query(None, max_length=80, description="Jenis aktivitas"),
    actor_user_id: int | None = Query(None, ge=1),
    q: str | None = Query(None, max_length=MAX_QUERY, description="Cari nama, username, detail"),
    date_from: date | None = Query(None, description="Tanggal awal (zona waktu sekolah)"),
    date_to: date | None = Query(None, description="Tanggal akhir, inklusif"),
) -> AuditLogPage:
    """API-22 (SB9-NF-07): baca log aktivitas, terbaru dulu, dengan filter."""
    if date_from and date_to and date_from > date_to:
        raise api_error(
            422,
            "invalid_date_range",
            "Gagal: Tanggal awal harus sebelum atau sama dengan tanggal akhir",
        )
    timezone = school_timezone(db, settings)

    conditions = []
    if action:
        conditions.append(AuditLog.action == action)
    if actor_user_id:
        conditions.append(AuditLog.actor_user_id == actor_user_id)
    start, end = utc_bounds(date_from, date_to, timezone)
    if start:
        conditions.append(AuditLog.created_at >= start)
    if end:
        conditions.append(AuditLog.created_at < end)
    if q and q.strip():
        pattern = _like(q.strip())
        conditions.append(
            or_(
                User.username.like(pattern, escape="!"),
                User.full_name.like(pattern, escape="!"),
                AuditLog.detail.like(pattern, escape="!"),
            )
        )

    base = (
        select(AuditLog, User).outerjoin(User, User.id == AuditLog.actor_user_id).where(*conditions)
    )
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.execute(
        base.order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit).offset(offset)
    ).all()

    items = [
        AuditLogOut(
            id=log.id,
            created_at=log.created_at,
            action=log.action,
            action_label=action_label(log.action),
            actor=ActorOut(id=u.id, username=u.username, full_name=u.full_name, role=u.role)
            if u
            else None,
            detail=_parse_detail(log.detail),
        )
        for log, u in rows
    ]
    return AuditLogPage(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        timezone=timezone,
        actions=[ActionOption(action=k, label=v) for k, v in ACTION_LABELS.items()],
    )
