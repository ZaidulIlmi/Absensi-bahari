"""Endpoint kesehatan server."""

from fastapi import APIRouter
from pydantic import BaseModel

from app import __version__

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


@router.get("/health", response_model=HealthResponse, openapi_extra={"x-api-id": "API-00"})
def health() -> HealthResponse:
    """SB9-NF-09, SB9-NF-16: cek server hidup (monitor uptime, cek setelah pindah server).

    Tanpa login dan tanpa menyentuh database agar tetap cepat.
    """
    return HealthResponse(status="ok", service="sb9-backend", version=__version__)
