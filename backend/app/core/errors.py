"""Bentuk error API yang seragam: {"detail": {"code": "...", "message": "Gagal: ..."}}.

`message` berbahasa Indonesia dan siap ditampilkan apa adanya oleh frontend (SDBM-UI-03).
"""

from __future__ import annotations

from fastapi import HTTPException


def api_error(
    status_code: int, code: str, message: str, headers: dict[str, str] | None = None
) -> HTTPException:
    return HTTPException(
        status_code=status_code, detail={"code": code, "message": message}, headers=headers
    )
