"""F-00: konfigurasi dibaca dari environment / .env, bukan ditulis di kode."""

from app.core.config import Settings


def test_settings_read_from_environment(monkeypatch):
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("JWT_SECRET", "rahasia-uji")
    monkeypatch.setenv("DATABASE_URL", "mysql+pymysql://u:p@localhost:3306/sb9_test")
    settings = Settings(_env_file=None)
    assert settings.app_env == "test"
    assert settings.jwt_secret == "rahasia-uji"
    assert settings.database_url.endswith("/sb9_test")


def test_settings_default_timezone_is_jakarta(monkeypatch):
    monkeypatch.delenv("APP_TIMEZONE", raising=False)
    settings = Settings(_env_file=None)
    assert settings.app_timezone == "Asia/Jakarta"


def test_cors_origins_parsed_as_list(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173,https://absen.example.sch.id")
    settings = Settings(_env_file=None)
    assert settings.cors_origins == ["http://localhost:5173", "https://absen.example.sch.id"]


def test_test_database_and_seed_settings_optional(monkeypatch):
    # F-02: URL database uji dan akun admin awal dibaca dari .env, boleh kosong.
    for name in (
        "TEST_DATABASE_URL",
        "SEED_ADMIN_USERNAME",
        "SEED_ADMIN_PASSWORD",
        "SEED_ADMIN_FULL_NAME",
    ):
        monkeypatch.delenv(name, raising=False)
    settings = Settings(_env_file=None)
    assert settings.test_database_url is None
    assert settings.seed_admin_username == "admin"
    assert settings.seed_admin_full_name == "Admin TU"
    assert settings.seed_admin_password is None
