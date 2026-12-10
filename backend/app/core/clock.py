"""Jam server (F-10). Dipakai sebagai dependency agar tes bisa menetapkan waktu ("sekarang").

Selalu UTC dengan zona (aware); tanggal/jam sekolah dihitung dengan `school_settings.timezone`.
"""

from __future__ import annotations

from datetime import UTC, datetime


def get_now() -> datetime:
    """Waktu sekarang (UTC)."""
    return datetime.now(UTC)
