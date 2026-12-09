"""Titik masuk FastAPI. Jalankan: uvicorn app.main:app --reload"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.api import API_ROUTERS
from app.core.config import get_settings
from app.core.rate_limit import LoginAttemptLimiter


def create_app() -> FastAPI:
    """Bangun aplikasi; semua router ada di bawah prefix /api (C300 3.1)."""
    settings = get_settings()
    app = FastAPI(
        title="SI Kehadiran SD Bahari Muhammadiyah 9",
        version=__version__,
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    # F-03: pembatas percobaan login, satu per aplikasi (memori proses, D-29).
    app.state.login_limiter = LoginAttemptLimiter(
        settings.login_max_attempts, settings.login_lockout_minutes * 60
    )
    for router in API_ROUTERS:
        app.include_router(router, prefix="/api")
    return app


app = create_app()
