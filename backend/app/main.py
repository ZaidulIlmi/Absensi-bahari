"""Titik masuk FastAPI. Jalankan: uvicorn app.main:app --reload"""

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from app import __version__
from app.api import API_ROUTERS
from app.core.config import Settings, get_settings
from app.core.http_security import HttpsOnly, SecurityHeaders, install_error_handlers
from app.core.rate_limit import LoginAttemptLimiter

logger = logging.getLogger(__name__)


class BodySizeLimit:
    """Tolak permintaan dengan Content-Length di atas batas sebelum badannya dibaca (413)."""

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            for name, value in scope["headers"]:
                if name == b"content-length" and value.isdigit() and int(value) > self.max_bytes:
                    response = JSONResponse(
                        {
                            "detail": {
                                "code": "request_too_large",
                                "message": "Gagal: Ukuran data terlalu besar",
                            }
                        },
                        status_code=413,
                    )
                    await response(scope, receive, send)
                    return
        await self.app(scope, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """F-09 (SB9-NF-02): muat model wajah sekali saat mulai; bila gagal, fitur lain tetap jalan.

    Juga menjalankan penjadwal penutupan otomatis sesi absensi siswa (bila AUTO_CLOSE_JOB aktif).
    """
    try:
        import sb9_ml

        sb9_ml.warm_up()
    except Exception as error:  # noqa: BLE001 - model hilang tidak boleh mematikan aplikasi
        logger.warning("Model wajah belum dimuat: %s", error)
    task = None
    settings: Settings = app.state.settings
    if settings.auto_close_job:
        from app.api.deps import session_factory
        from app.services.auto_close_job import run_forever

        task = asyncio.create_task(
            run_forever(session_factory(), settings.auto_close_interval_seconds)
        )
    yield
    if task is not None:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


def create_app(settings: Settings | None = None) -> FastAPI:
    """Bangun aplikasi; semua router ada di bawah prefix /api (C300 3.1).

    F-17 (D-51): dokumentasi API hanya di pengembangan; urutan lapisan dari luar: header keamanan
    → host tepercaya → HTTPS wajib → batas ukuran → CORS → API.
    """
    settings = settings or get_settings()
    docs = not settings.is_production
    app = FastAPI(
        title="SI Kehadiran SD Bahari Muhammadiyah 9",
        version=__version__,
        docs_url="/api/docs" if docs else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if docs else None,
        lifespan=lifespan,
    )
    install_error_handlers(app)
    app.add_middleware(BodySizeLimit, max_bytes=settings.max_request_bytes)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        # F-13 (API-14): nama berkas PDF dan jumlah kartu dibaca S07.
        expose_headers=["Content-Disposition", "X-Card-Count"],
    )
    # Ditambahkan terakhir = paling luar, sehingga jawabannya juga diberi header keamanan.
    if settings.https_required:
        app.add_middleware(HttpsOnly)
    if "*" not in settings.allowed_hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)
    app.add_middleware(SecurityHeaders, hsts_max_age=settings.hsts_max_age)
    app.state.settings = settings
    # F-03: pembatas percobaan login, satu per aplikasi (memori proses, D-29).
    app.state.login_limiter = LoginAttemptLimiter(
        settings.login_max_attempts, settings.login_lockout_minutes * 60
    )
    # D-57: pembatas kedua per alamat IP saja (semua username), menahan banjir percobaan gagal.
    app.state.login_ip_limiter = LoginAttemptLimiter(
        settings.login_ip_max_attempts, settings.login_ip_lockout_minutes * 60
    )
    for router in API_ROUTERS:
        app.include_router(router, prefix="/api")
    return app


app = create_app()
