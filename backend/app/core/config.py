"""Konfigurasi aplikasi dari environment / file .env (AGENTS.md 6.6: rahasia di .env).

Angka batas C200 (radius, ambang wajah, liveness) TIDAK ada di sini: disimpan di
tabel `school_settings` (F-02, F-07).
"""

from __future__ import annotations

import base64
import binascii
from functools import lru_cache
from typing import Annotated

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

DEFAULT_JWT_SECRET = "ganti-di-env"
MIN_JWT_SECRET_LENGTH = 32


class Settings(BaseSettings):
    """Pengaturan server. SB9-NF-16: semua nilai per-server ada di .env agar mudah pindah."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    app_timezone: str = "Asia/Jakarta"
    database_url: str = "mysql+pymysql://sb9:sb9@localhost:3306/sb9"
    jwt_secret: str = DEFAULT_JWT_SECRET
    # F-03 (SB9-F-08): sesi login. 480 menit = satu hari sekolah; setelahnya wajib masuk lagi.
    jwt_expire_minutes: int = Field(default=480, ge=5, le=7 * 24 * 60)
    # F-03: pembatasan tebak kata sandi per (alamat IP, username).
    login_max_attempts: int = Field(default=5, ge=1, le=100)
    login_lockout_minutes: int = Field(default=15, ge=1, le=24 * 60)
    # D-57: batas kedua per alamat IP saja, tanpa peduli username, agar percobaan gagal tidak bisa
    # menulis log audit tanpa batas dengan mengganti-ganti username. Sengaja jauh lebih longgar
    # daripada batas per akun, karena satu sekolah memakai satu IP publik yang sama.
    login_ip_max_attempts: int = Field(default=100, ge=1, le=1000)
    login_ip_lockout_minutes: int = Field(default=5, ge=1, le=24 * 60)

    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    # F-17 (SB9-NF-08, D-51): nama domain yang dilayani (header Host). "*" hanya untuk
    # pengembangan; produksi wajib diisi, mis. ALLOWED_HOSTS=kehadiran.sdbahari9.sch.id
    allowed_hosts: Annotated[list[str], NoDecode] = ["*"]
    # HTTPS wajib: kosong = otomatis aktif di produksi. Permintaan HTTP biasa ditolak 403, kecuali
    # /api/health. Di belakang Nginx scheme dibaca dari X-Forwarded-Proto (uvicorn --proxy-headers).
    require_https: bool | None = None
    hsts_max_age: int = Field(default=31_536_000, ge=0)  # 1 tahun

    # F-02: database khusus tes (nama wajib berakhiran _test, isinya dihapus saat tes).
    test_database_url: str | None = None

    # F-09 (SB9-NF-05): kunci AES-256 embedding wajah, base64 dari 32 byte acak. Tanpa kunci,
    # fitur wajah menjawab 503. Buat: python -c "import sb9_ml,base64;print(base64.b64encode(
    # sb9_ml.generate_key()).decode())". Kunci hilang = semua guru wajib rekam wajah ulang.
    face_embedding_key: str | None = None
    # Batas ukuran badan permintaan (foto wajah base64, CSV). Lebih besar → 413.
    max_request_bytes: int = Field(default=8 * 1024 * 1024, ge=1024 * 1024)

    # Penutupan otomatis sesi absensi siswa: penjadwal di proses API memeriksa tiap N detik.
    # Jam tutup dan aktif/mati diatur di menu Pengaturan. false = penjadwal tidak dijalankan.
    auto_close_job: bool = True
    auto_close_interval_seconds: int = Field(default=60, ge=10, le=3600)

    # F-13 (SB9-F-04): berkas logo sekolah (PNG/JPG) untuk kartu QR. Kosong → lingkaran "SD BM9".
    school_logo_path: str | None = None

    # F-02: akun Admin TU pertama yang dibuat `python -m app.db.seed`.
    seed_admin_username: str = "admin"
    seed_admin_full_name: str = "Admin TU"
    seed_admin_password: str | None = None

    @field_validator("cors_origins", "allowed_hosts", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        # Di .env ditulis dipisah koma: CORS_ORIGINS=http://a,https://b
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("face_embedding_key", mode="after")
    @classmethod
    def _check_face_key(cls, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        try:
            raw = base64.b64decode(value, validate=True)
        except (binascii.Error, ValueError):
            raw = b""
        if len(raw) != 32:
            raise ValueError("FACE_EMBEDDING_KEY harus base64 dari 32 byte acak")
        return value

    @property
    def https_required(self) -> bool:
        """F-17 (SB9-NF-08): tolak HTTP biasa. Bawaan: aktif hanya di produksi."""
        return self.is_production if self.require_https is None else self.require_https

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def face_key_bytes(self) -> bytes | None:
        """Kunci AES-256 embedding wajah (SB9-NF-05), atau None bila belum diatur."""
        return base64.b64decode(self.face_embedding_key) if self.face_embedding_key else None

    @model_validator(mode="after")
    def _strong_secret_in_production(self) -> Settings:
        # SB9-F-08 / SB9-NF-08: rahasia JWT lemah = token bisa dipalsukan.
        if self.app_env == "production" and (
            self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < MIN_JWT_SECRET_LENGTH
        ):
            raise ValueError(
                f"JWT_SECRET wajib diisi acak minimal {MIN_JWT_SECRET_LENGTH} karakter di produksi"
            )
        # F-09 (SB9-NF-05): produksi wajib punya kunci embedding wajah.
        if self.app_env == "production" and not self.face_embedding_key:
            raise ValueError("FACE_EMBEDDING_KEY wajib diisi di produksi")
        # F-17 (SB9-NF-08, D-51): produksi hanya lewat HTTPS dan domain sekolah sendiri.
        if self.is_production:
            if self.require_https is False:
                raise ValueError("REQUIRE_HTTPS tidak boleh dimatikan di produksi")
            if not self.allowed_hosts or "*" in self.allowed_hosts:
                raise ValueError("ALLOWED_HOSTS wajib diisi nama domain sekolah di produksi")
            if any(not origin.startswith("https://") for origin in self.cors_origins):
                raise ValueError("CORS_ORIGINS di produksi wajib memakai https://")
        return self


@lru_cache
def get_settings() -> Settings:
    """Dipakai sebagai dependency FastAPI; dibaca sekali saat aplikasi berjalan."""
    return Settings()
