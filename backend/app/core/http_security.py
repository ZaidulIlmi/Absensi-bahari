"""F-17: pengamanan lapisan HTTP — SB9-NF-07, SB9-NF-08, C300 3.6 (D-51).

- `SecurityHeaders`: header keamanan di **setiap** jawaban API (termasuk 401/403/404/413/422/500):
  tidak boleh ditebak jenisnya (nosniff), tidak boleh dibingkai halaman lain, CSP ketat (API hanya
  JSON/berkas, tidak pernah dijalankan sebagai halaman), tanpa Referer, izin kamera/lokasi dimatikan
  untuk jawaban API, `Cache-Control: no-store` bawaan (data pribadi), dan HSTS bila sambungan HTTPS.
  Galat tak terduga dijawab 500 seragam tanpa jejak program (rincian hanya di log server).
- `HttpsOnly`: di produksi permintaan HTTP biasa ditolak 403 (kecuali `/api/health` untuk pemantau
  di server sendiri). Di belakang Nginx scheme berasal dari `X-Forwarded-Proto` yang dibaca uvicorn
  `--proxy-headers` hanya dari proxy tepercaya (`--forwarded-allow-ips`).
- Penangan error: bentuk seragam `{"detail": {"code", "message", "field"?}}` berbahasa Indonesia
  untuk isian salah (422), alamat tidak ada (404), metode salah (405), dan galat lain.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("sb9.security")

API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
# Halaman dokumentasi Swagger (hanya pengembangan) memuat skrip dari CDN: tanpa CSP API.
DOCS_PATHS = ("/api/docs", "/api/docs/oauth2-redirect", "/api/redoc")
HEALTH_PATH = "/api/health"

MSG_HTTPS = "Gagal: Sambungan harus memakai HTTPS"
MSG_SERVER = "Gagal: Terjadi kesalahan di server. Coba lagi atau hubungi Admin TU"
MSG_INVALID = "Gagal: Isian tidak valid"
MSG_JSON = "Gagal: Format data tidak valid"
MSG_REQUIRED = "Gagal: Kolom ini wajib diisi"
MSG_NUMBER = "Gagal: Isian harus berupa angka"
MSG_NOT_FOUND = "Gagal: Alamat tidak ditemukan"
MSG_METHOD = "Gagal: Metode permintaan tidak diizinkan"
MSG_HTTP = "Gagal: Permintaan tidak dapat diproses"


def _error(status: int, code: str, message: str, **extra: Any) -> JSONResponse:
    return JSONResponse({"detail": {"code": code, "message": message, **extra}}, status_code=status)


class SecurityHeaders:
    """Pasang header keamanan pada jawaban; tangkap galat tak terduga menjadi 500 seragam."""

    def __init__(self, app: ASGIApp, *, hsts_max_age: int) -> None:
        self.app = app
        self.hsts = f"max-age={hsts_max_age}; includeSubDomains" if hsts_max_age else None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        docs = scope["path"] in DOCS_PATHS
        https = scope.get("scheme") == "https"
        started = False

        async def send_with_headers(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                headers = [(k.lower(), v) for k, v in message.get("headers", [])]
                names = {k for k, _ in headers}
                extra = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"cross-origin-resource-policy", b"same-site"),
                    (b"permissions-policy", PERMISSIONS_POLICY.encode()),
                ]
                if not docs:
                    extra.append((b"content-security-policy", API_CSP.encode()))
                if b"cache-control" not in names:
                    extra.append((b"cache-control", b"no-store"))
                if https and self.hsts:
                    extra.append((b"strict-transport-security", self.hsts.encode()))
                message["headers"] = headers + [(k, v) for k, v in extra if k not in names]
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        except Exception:
            logger.exception("Galat tak terduga pada %s %s", scope.get("method"), scope["path"])
            if not started:
                await _error(500, "server_error", MSG_SERVER)(scope, receive, send_with_headers)
            raise


class HttpsOnly:
    """SB9-NF-08: tolak HTTP biasa (produksi). Cek kesehatan tetap boleh dari server sendiri."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("scheme") != "https":
            if scope["path"] != HEALTH_PATH:
                await _error(403, "https_required", MSG_HTTPS)(scope, receive, send)
                return
        await self.app(scope, receive, send)


# --- penangan error seragam ---------------------------------------------------------------------

_NUMBER_TYPES = {"int_parsing", "int_type", "float_parsing", "float_type", "int_from_float"}
_LIMIT_TYPES = {"greater_than", "greater_than_equal", "less_than", "less_than_equal"}


def _message(error: dict[str, Any]) -> str:
    kind = error.get("type", "")
    ctx = error.get("ctx") or {}
    if kind == "missing":
        return MSG_REQUIRED
    if kind == "string_too_long":
        return f"Gagal: Isian terlalu panjang (maks. {ctx.get('max_length')} karakter)"
    if kind == "string_too_short":
        return f"Gagal: Isian terlalu pendek (min. {ctx.get('min_length')} karakter)"
    if kind == "too_long":
        return f"Gagal: Jumlah isian terlalu banyak (maks. {ctx.get('max_length')})"
    if kind in _NUMBER_TYPES:
        return MSG_NUMBER
    if kind in _LIMIT_TYPES:
        return "Gagal: Angka di luar batas yang diizinkan"
    if kind.startswith("bool"):
        return "Gagal: Isian harus ya atau tidak"
    if kind.startswith("date") or kind.startswith("datetime") or kind.startswith("time"):
        return "Gagal: Tanggal atau jam tidak valid"
    if kind in ("literal_error", "enum"):
        return "Gagal: Pilihan tidak dikenal"
    if kind == "extra_forbidden":
        return "Gagal: Kolom tidak dikenal"
    if kind in ("model_attributes_type", "dict_type", "model_type", "list_type"):
        return MSG_JSON
    return MSG_INVALID


def _field(loc: tuple | list) -> str | None:
    """("body", "events", 0, "nonce") → "events.0.nonce"; ("query", "page") → "page"."""
    parts = [str(p) for p in loc[1:]] if loc and loc[0] in ("body", "query", "path") else []
    return ".".join(parts) or None


async def validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    first = errors[0] if errors else {}
    if first.get("type") == "json_invalid":
        return _error(422, "invalid_json", MSG_JSON)
    field = _field(first.get("loc", ()))
    extra = {"field": field} if field else {}
    return _error(422, "invalid_field", _message(first), **extra)


async def http_error(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    if isinstance(exc.detail, dict):  # api_error(...) sudah berbentuk seragam
        response = JSONResponse({"detail": exc.detail}, status_code=exc.status_code)
    elif exc.status_code == 404:
        response = _error(404, "not_found", MSG_NOT_FOUND)
    elif exc.status_code == 405:
        response = _error(405, "method_not_allowed", MSG_METHOD)
    else:
        response = _error(exc.status_code, f"http_{exc.status_code}", MSG_HTTP)
    for name, value in (exc.headers or {}).items():
        response.headers[name] = value
    return response


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, validation_error)  # type: ignore[arg-type]
    app.add_exception_handler(StarletteHTTPException, http_error)  # type: ignore[arg-type]
