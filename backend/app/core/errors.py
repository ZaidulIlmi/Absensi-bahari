"""Bentuk error API yang seragam: {"detail": {"code": "...", "message": "Gagal: ..."}}.

`message` berbahasa Indonesia dan siap ditampilkan apa adanya oleh frontend (SDBM-UI-03).
"""

from __future__ import annotations

from fastapi import HTTPException


def api_error(
    status_code: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
    *,
    field: str | None = None,
) -> HTTPException:
    """`field` (opsional) menyebut kolom formulir yang salah agar frontend bisa menandainya."""
    detail = {"code": code, "message": message}
    if field is not None:
        detail["field"] = field
    return HTTPException(status_code=status_code, detail=detail, headers=headers)
