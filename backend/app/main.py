"""Titik masuk FastAPI. Jalankan: uvicorn app.main:app --reload"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app import __version__
from app.api import API_ROUTERS
from app.core.config import get_settings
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
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """F-09 (SB9-NF-02): muat model wajah sekali saat mulai; bila gagal, fitur lain tetap jalan."""
    try:
        import sb9_ml

        sb9_ml.warm_up()
    except Exception as error:  # noqa: BLE001 - model hilang tidak boleh mematikan aplikasi
        logger.warning("Model wajah belum dimuat: %s", error)
    yield


def create_app() -> FastAPI:
    """Bangun aplikasi; semua router ada di bawah prefix /api (C300 3.1)."""
    settings = get_settings()
    app = FastAPI(
        title="SI Kehadiran SD Bahari Muhammadiyah 9",
        version=__version__,
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )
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
    # F-03: pembatas percobaan login, satu per aplikasi (memori proses, D-29).
    app.state.login_limiter = LoginAttemptLimiter(
        settings.login_max_attempts, settings.login_lockout_minutes * 60
    )
    for router in API_ROUTERS:
        app.include_router(router, prefix="/api")
    return app


app = create_app()
