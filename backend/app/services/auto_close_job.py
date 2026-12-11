"""Penjadwal penutupan otomatis sesi absensi siswa (berjalan di proses uvicorn, 1 worker).

Setiap `AUTO_CLOSE_INTERVAL_SECONDS` detik memanggil `auto_close_due_sessions`. Jam tutup dan
aktif/mati diatur Admin TU di menu Pengaturan; penjadwal ini hanya memeriksa secara berkala.
Gagal sesaat (mis. database belum siap) hanya dicatat di log, lalu dicoba lagi di putaran berikut.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.services.sessions import auto_close_due_sessions

logger = logging.getLogger(__name__)


def run_once(session_factory: Callable[[], Session], now: datetime | None = None) -> int:
    """Satu putaran: tutup sesi yang sudah lewat jam tutup. Mengembalikan jumlah sesi ditutup."""
    db = session_factory()
    try:
        closed = auto_close_due_sessions(db, now or datetime.now(UTC))
        if closed:
            logger.info("Penutupan otomatis: %s sesi absensi siswa ditutup", closed)
        return closed
    except Exception:  # noqa: BLE001 - penjadwal tidak boleh mati karena satu putaran gagal
        db.rollback()
        logger.exception("Penutupan otomatis sesi gagal; dicoba lagi di putaran berikut")
        return 0
    finally:
        db.close()


async def run_forever(session_factory: Callable[[], Session], interval_seconds: int) -> None:
    while True:
        await asyncio.sleep(interval_seconds)
        await asyncio.to_thread(run_once, session_factory)
