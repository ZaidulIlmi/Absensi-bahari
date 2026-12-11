"""F-02 + F-17: pengamanan — SB9-NF-05..08, Tabel 3.7 C300 (D-51).

- F-02 (SB9-NF-06): hash password argon2id untuk akun (dipakai juga di F-03).

- Header keamanan di setiap jawaban API (nosniff, tanpa frame, CSP API, no-store bawaan, HSTS saat
  HTTPS).
- HTTPS wajib di produksi (permintaan HTTP biasa ditolak, kecuali cek kesehatan), host tepercaya,
  dokumentasi API dimatikan, CORS hanya https.
- Bentuk error seragam berbahasa Indonesia untuk isian salah (422), alamat tidak ada (404),
  metode salah (405), dan galat server (500, tanpa jejak program).
- Cek ulang hak akses pada **semua rute asli** (bukan rute tiruan): tanpa token / token palsu → 401,
  peran yang tidak diizinkan → 403.
- Validasi isian: setiap teks dari klien punya batas panjang dan setiap daftar punya batas jumlah;
  isian acak (terlalu panjang, karakter berbahaya, tipe salah, JSON rusak, angka di luar batas)
  di semua endpoint tidak pernah membuat server galat (500).
"""

from __future__ import annotations

import base64
import re
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api import API_ROUTERS
from app.api.deps import get_db
from app.core.config import Settings
from app.core.jwt import create_access_token
from app.core.permissions import PUBLIC_APIS
from app.core.security import hash_password, verify_password
from app.main import create_app
from tests.c300_spec import C300_API_ROLES
from tests.factories import (
    insert,
    make_classroom,
    make_session,
    make_student,
    make_teacher,
    make_user,
)
from tests.test_reports import SETTINGS_ROW

# --- F-02: hash password argon2id (SB9-NF-06) ----------------------------------------------------


def test_hash_is_argon2id_and_not_plain():
    hashed = hash_password("kata-sandi-rahasia")
    assert hashed.startswith("$argon2id$")
    assert "kata-sandi-rahasia" not in hashed


def test_verify_correct_password():
    assert verify_password("kata-sandi-rahasia", hash_password("kata-sandi-rahasia"))


def test_verify_wrong_password():
    assert not verify_password("salah", hash_password("kata-sandi-rahasia"))


def test_verify_rejects_garbage_hash():
    assert not verify_password("apa saja", "bukan-hash")


def test_same_password_gets_different_hash():
    assert hash_password("sama") != hash_password("sama")


# --- F-17 ---------------------------------------------------------------------------------------

HOST = "kehadiran.sdbahari9.sch.id"


def production_settings(**overrides) -> Settings:
    values: dict[str, Any] = {
        "app_env": "production",
        "jwt_secret": "r" * 48,
        "face_embedding_key": base64.b64encode(b"k" * 32).decode(),
        "allowed_hosts": [HOST],
        "cors_origins": [f"https://{HOST}"],
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.fixture
def client(session: Session) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db] = lambda: session
    return TestClient(app)


# --- header keamanan ----------------------------------------------------------------------------

API_HEADERS = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "cross-origin-resource-policy": "same-site",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; "
    "form-action 'none'",
}


@pytest.mark.parametrize("path", ["/api/health", "/api/auth/me", "/api/tidak-ada"])
def test_header_keamanan_di_jawaban_berhasil_maupun_gagal(client, path):
    response = client.get(path)
    for name, value in API_HEADERS.items():
        assert response.headers.get(name) == value, (path, name)
    assert "camera=()" in response.headers["permissions-policy"]
    assert response.headers["cache-control"] == "no-store"  # data pribadi tidak disimpan di cache
    assert "strict-transport-security" not in response.headers  # HTTP biasa (pengembangan)


def test_hsts_saat_https(client):
    response = TestClient(client.app, base_url="https://testserver").get("/api/health")
    assert response.headers["strict-transport-security"] == "max-age=31536000; includeSubDomains"


# --- produksi: HTTPS wajib, host tepercaya, tanpa dokumentasi -----------------------------------


def test_produksi_menolak_http_biasa_kecuali_cek_kesehatan():
    app = create_app(production_settings())
    http = TestClient(app, base_url=f"http://{HOST}")
    blocked = http.get("/api/auth/me")
    assert blocked.status_code == 403
    assert blocked.json()["detail"] == {
        "code": "https_required",
        "message": "Gagal: Sambungan harus memakai HTTPS",
    }
    assert blocked.headers["x-content-type-options"] == "nosniff"
    assert http.get("/api/health").status_code == 200  # dipakai pemantau di server sendiri
    https = TestClient(app, base_url=f"https://{HOST}")
    response = https.get("/api/auth/me")
    assert response.status_code == 401  # sampai ke API (belum masuk)
    assert response.headers["strict-transport-security"].startswith("max-age=31536000")


def test_produksi_dibalik_nginx_memakai_x_forwarded_proto():
    """uvicorn --proxy-headers mengubah scheme dari X-Forwarded-Proto; tanpa itu dianggap HTTP."""
    app = create_app(production_settings())
    http = TestClient(app, base_url=f"http://{HOST}")
    assert http.get("/api/auth/me", headers={"X-Forwarded-Proto": "https"}).status_code == 403


def test_produksi_host_tidak_dikenal_ditolak():
    app = create_app(production_settings())
    response = TestClient(app, base_url="https://penyerang.example").get("/api/health")
    assert response.status_code == 400


def test_produksi_dokumentasi_api_dimatikan():
    https = TestClient(create_app(production_settings()), base_url=f"https://{HOST}")
    assert https.get("/api/docs").status_code == 404
    assert https.get("/api/openapi.json").status_code == 404


def test_pengembangan_dokumentasi_api_tetap_ada(client):
    assert client.get("/api/openapi.json").status_code == 200
    # Halaman Swagger memuat skrip dari CDN, jadi CSP API ketat tidak dipasang di sana.
    assert "content-security-policy" not in client.get("/api/docs").headers


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"allowed_hosts": ["*"]}, "ALLOWED_HOSTS"),
        ({"cors_origins": [f"http://{HOST}"]}, "CORS_ORIGINS"),
        ({"require_https": False}, "REQUIRE_HTTPS"),
    ],
)
def test_produksi_menolak_konfigurasi_tidak_aman(overrides, message):
    with pytest.raises(ValueError, match=message):
        production_settings(**overrides)


# --- bentuk error seragam -----------------------------------------------------------------------


def test_isian_wajib_kosong_422_seragam(client):
    response = client.post("/api/auth/login", json={"password": "x"})
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": "Gagal: Kolom ini wajib diisi",
        "field": "username",
    }


def test_json_rusak_422_seragam(client):
    response = client.post(
        "/api/auth/login", content=b"{bukan json", headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_json",
        "message": "Gagal: Format data tidak valid",
    }


def test_angka_salah_di_alamat_dan_query_422_seragam(client, session):
    headers = auth(session, "admin")
    path = client.delete("/api/admin/teachers/abc", headers=headers)
    assert path.status_code == 422
    assert path.json()["detail"] == {
        "code": "invalid_field",
        "message": "Gagal: Isian harus berupa angka",
        "field": "teacher_id",
    }
    query = client.get("/api/admin/audit-logs?offset=x", headers=headers)
    assert query.json()["detail"]["field"] == "offset"


def test_teks_terlalu_panjang_422_menyebut_batas(client):
    response = client.post("/api/auth/login", json={"username": "a" * 5000, "password": "x"})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["field"] == "username"
    assert re.fullmatch(r"Gagal: Isian terlalu panjang \(maks\. \d+ karakter\)", detail["message"])


def test_alamat_tidak_ada_dan_metode_salah_seragam(client):
    missing = client.get("/api/tidak-ada")
    assert missing.status_code == 404
    assert missing.json()["detail"] == {
        "code": "not_found",
        "message": "Gagal: Alamat tidak ditemukan",
    }
    wrong = client.delete("/api/health")
    assert wrong.status_code == 405
    assert wrong.json()["detail"] == {
        "code": "method_not_allowed",
        "message": "Gagal: Metode permintaan tidak diizinkan",
    }


def test_galat_server_500_tanpa_jejak_program(session):
    app = create_app()

    @app.get("/api/uji-galat")
    def broken() -> None:
        raise RuntimeError("rahasia-internal: koneksi db=sb9:password@host")

    response = TestClient(app, raise_server_exceptions=False).get("/api/uji-galat")
    assert response.status_code == 500
    assert response.json()["detail"] == {
        "code": "server_error",
        "message": "Gagal: Terjadi kesalahan di server. Coba lagi atau hubungi Admin TU",
    }
    assert "rahasia-internal" not in response.text
    assert response.headers["x-content-type-options"] == "nosniff"


# --- cek ulang hak akses di semua rute asli -----------------------------------------------------


def auth(session: Session, role: str, *, teacher: bool = False) -> dict[str, str]:
    conn = session.connection()
    if teacher:
        profile = make_teacher(conn)
        user_id = conn.exec_driver_sql(
            f"SELECT user_id FROM teacher_profiles WHERE id = {profile}"
        ).scalar_one()
    else:
        user_id = make_user(conn, role=role)
    return {"Authorization": f"Bearer {create_access_token(user_id=user_id, role=role)}"}


def real_routes() -> list[tuple[str, str, str]]:
    """(method, path, api_id) untuk setiap rute asli."""
    found = []
    for router in API_ROUTERS:
        for route in router.routes:
            if isinstance(route, APIRoute):
                api_id = route.openapi_extra["x-api-id"]
                for method in sorted(route.methods):
                    found.append((method, f"/api{route.path}", api_id))
    return found


MISSING_ID = 987654321  # id yang tidak ada: cek hak akses tidak boleh mengubah data uji


def filled(path: str, ids: dict[str, int] | None = None) -> str:
    return re.sub(r"\{(\w+)\}", lambda m: str((ids or {}).get(m.group(1), MISSING_ID)), path)


def test_tanpa_token_dan_token_palsu_ditolak_di_semua_rute_asli(client, session):
    user_id = make_user(session.connection(), role="admin")
    now = datetime.now(UTC)
    forged = jwt.encode(
        {
            "sub": str(user_id),
            "role": "admin",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(hours=1)).timestamp()),
        },
        "bukan-rahasia-server-" * 3,
        algorithm="HS256",
    )
    expired = create_access_token(user_id=user_id, role="admin", now=now - timedelta(days=2))
    salah = []
    for method, path, api_id in real_routes():
        if api_id in PUBLIC_APIS:
            continue
        for label, headers in (
            ("tanpa token", {}),
            ("token palsu", {"Authorization": f"Bearer {forged}"}),
            ("token kedaluwarsa", {"Authorization": f"Bearer {expired}"}),
        ):
            response = client.request(method, filled(path), headers=headers)
            if response.status_code != 401:
                salah.append((label, method, path, response.status_code))
    assert salah == []


def test_peran_yang_tidak_diizinkan_403_di_semua_rute_asli(client, session):
    """Matriks Tabel 3.5 + 3.7 (tests/c300_spec.py) diuji ulang pada rute sungguhan."""
    tokens = {
        "admin": auth(session, "admin"),
        "kepsek": auth(session, "kepsek"),
        "guru": auth(session, "guru", teacher=True),
    }
    salah = []
    for method, path, api_id in real_routes():
        if api_id in PUBLIC_APIS:
            continue
        for role, headers in tokens.items():
            response = client.request(method, filled(path), headers=headers)
            forbidden = (
                response.status_code == 403 and response.json()["detail"]["code"] == "forbidden"
            )
            if forbidden == (role in C300_API_ROLES[api_id]):
                salah.append((role, method, path, response.status_code))
    assert salah == []


# --- validasi isian -----------------------------------------------------------------------------


def _schemas() -> tuple[dict, dict]:
    spec = create_app().openapi()
    return spec["paths"], spec["components"]["schemas"]


def _unbounded(schema: dict, components: dict, where: str, out: list[str], seen: set) -> None:
    if "$ref" in schema:
        name = schema["$ref"].rsplit("/", 1)[-1]
        if name not in seen:
            seen.add(name)
            _unbounded(components[name], components, where, out, seen)
        return
    for key in ("anyOf", "oneOf", "allOf"):
        for part in schema.get(key, []):
            _unbounded(part, components, where, out, seen)
    kind = schema.get("type")
    if kind == "object":
        for prop, sub in schema.get("properties", {}).items():
            _unbounded(sub, components, f"{where}.{prop}", out, seen)
    elif kind == "array":
        if "maxItems" not in schema:
            out.append(f"{where} (daftar tanpa maxItems)")
        _unbounded(schema.get("items", {}), components, f"{where}[]", out, seen)
    elif kind == "string":
        bounded = any(k in schema for k in ("maxLength", "enum", "const"))
        if not bounded and schema.get("format") not in ("date", "date-time", "binary"):
            out.append(f"{where} (teks tanpa maxLength)")


def test_setiap_isian_teks_dan_daftar_dari_klien_punya_batas():
    """Batas keras di skema: isian raksasa ditolak sebelum diproses (pemeriksaan rinci tetap di
    endpoint dengan pesan per kolom)."""
    paths, components = _schemas()
    out: list[str] = []
    for path, operations in paths.items():
        for method, op in operations.items():
            where = f"{method.upper()} {path}"
            for content in op.get("requestBody", {}).get("content", {}).values():
                _unbounded(content["schema"], components, f"{where} body", out, set())
            for param in op.get("parameters", []):
                _unbounded(param["schema"], components, f"{where} {param['name']}", out, set())
    assert out == []


NASTY = "'\"<script>alert(1)</script>\x00; DROP TABLE users; -- ✓ ğ 𝔘"


def _sample(schema: dict, components: dict, text: str | None, depth: int = 0) -> Any:
    """Contoh isian dari skema OpenAPI. `text=None` → teks sepanjang batasnya (maxLength)."""
    if "$ref" in schema:
        return _sample(components[schema["$ref"].rsplit("/", 1)[-1]], components, text, depth)
    for key in ("anyOf", "oneOf"):
        if key in schema:
            options = [s for s in schema[key] if s.get("type") != "null"]
            return _sample(options[0], components, text, depth) if options else None
    if "enum" in schema:
        return schema["enum"][0]
    kind = schema.get("type")
    if kind == "object":
        if depth > 4:
            return {}
        props = schema.get("properties", {})
        return {k: _sample(v, components, text, depth + 1) for k, v in props.items()}
    if kind == "array":
        return [_sample(schema.get("items", {}), components, text, depth + 1)]
    if kind == "string":
        if schema.get("format") == "date":
            return "2026-12-04"
        if schema.get("format") == "date-time":
            return "2026-12-04T00:00:00Z"
        return "A" * schema.get("maxLength", 5000) if text is None else text
    if kind == "integer":
        return schema.get("maximum", schema.get("minimum", 1))
    if kind == "number":
        return schema.get("maximum", schema.get("minimum", 1.5))
    if kind == "boolean":
        return True
    return None


@pytest.fixture
def fuzz_data(session: Session) -> dict:
    conn = session.connection()
    insert(conn, "school_settings", **SETTINGS_ROW)
    teacher = make_teacher(conn)
    classroom = make_classroom(conn, homeroom_teacher_id=teacher)
    student = make_student(conn, classroom_id=classroom)
    sess = make_session(conn, classroom_id=classroom, opened_by_teacher_id=teacher)
    guru_user = conn.exec_driver_sql(
        f"SELECT user_id FROM teacher_profiles WHERE id = {teacher}"
    ).scalar_one()
    return {
        "ids": {
            "teacher_id": teacher,
            "classroom_id": classroom,
            "student_id": student,
            "session_id": sess,
        },
        "tokens": {
            "admin": auth(session, "admin"),
            "kepsek": auth(session, "kepsek"),
            "guru": {
                "Authorization": f"Bearer {create_access_token(user_id=guru_user, role='guru')}"
            },
        },
    }


def _problems(response) -> str | None:
    """Galat 5xx (kecuali 503 yang disengaja) atau bentuk error yang tidak seragam."""
    if response.status_code >= 500 and response.status_code != 503:
        return f"{response.status_code}: {response.text[:200]}"
    if response.status_code >= 400:
        try:
            detail = response.json()["detail"]
        except (ValueError, KeyError, TypeError):
            return f"{response.status_code} bukan JSON error: {response.text[:200]}"
        if not isinstance(detail, dict) or not str(detail.get("message", "")).startswith("Gagal"):
            return f"{response.status_code} detail tidak seragam: {str(detail)[:200]}"
    return None


def test_isian_acak_di_semua_endpoint_tidak_membuat_server_galat(client, fuzz_data):
    """Untuk setiap rute (dengan peran yang diizinkan): isian contoh, teks sepanjang batas,
    karakter berbahaya, tipe salah, JSON rusak, dan angka alamat di luar batas."""
    paths, components = _schemas()
    salah = []
    for path, operations in paths.items():
        for method, op in operations.items():
            api_id = op["x-api-id"]
            roles = sorted(C300_API_ROLES.get(api_id, {"admin"}))
            role = "admin" if "admin" in roles else roles[0]
            headers = fuzz_data["tokens"][role] if api_id not in PUBLIC_APIS else {}
            url = filled(path, fuzz_data["ids"])
            content = op.get("requestBody", {}).get("content", {})
            params = op.get("parameters", [])
            query_params = [p for p in params if p["in"] == "query"]
            variants: list[dict] = []
            for text in ("Uji", None, NASTY):
                query = {p["name"]: _sample(p["schema"], components, text) for p in query_params}
                variant: dict[str, Any] = {"params": query}
                if "application/json" in content:
                    variant["json"] = _sample(
                        content["application/json"]["schema"], components, text
                    )
                if "multipart/form-data" in content:
                    variant["files"] = {
                        "file": ("isi.csv", (text or "A" * 5000).encode(), "text/csv")
                    }
                variants.append(variant)
            if "application/json" in content:
                variants += [
                    {"json": []},
                    {"json": "teks"},
                    {"content": b"\xff\xfe{rusak", "headers": {"Content-Type": "application/json"}},
                ]
            for variant in variants:
                extra = variant.pop("headers", {})
                response = client.request(method, url, headers={**headers, **extra}, **variant)
                problem = _problems(response)
                if problem:
                    salah.append((method.upper(), path, problem))
            if "{" in path:
                for bad in ("99999999999999999999", "-1", "0", "abc", "%00"):
                    bad_url = re.sub(r"\{\w+\}", bad, path)
                    problem = _problems(client.request(method, bad_url, headers=headers))
                    if problem:
                        salah.append((method.upper(), bad_url, problem))
    for item in salah:  # tampil dengan -s agar mudah ditelusuri
        print(item)
    assert salah == []


def test_permintaan_terlalu_besar_413_seragam(client):
    response = client.post(
        "/api/auth/login",
        content=b"{}",
        headers={"Content-Type": "application/json", "Content-Length": str(9 * 1024 * 1024)},
    )
    assert response.status_code == 413
    assert response.json()["detail"]["code"] == "request_too_large"
    assert response.headers["x-content-type-options"] == "nosniff"


def test_contoh_nginx_wajib_https_tls13_dan_header():
    """SB9-NF-08: konfigurasi contoh Nginx di repo (deploy/nginx/sb9.conf.example)."""
    from pathlib import Path

    conf = (Path(__file__).parents[1] / "deploy" / "nginx" / "sb9.conf.example").read_text(
        encoding="utf-8"
    )
    assert re.search(r"listen 80;[\s\S]*return 301 https://\$host\$request_uri;", conf)
    assert re.search(r"ssl_protocols\s+TLSv1\.3;", conf)
    assert "Strict-Transport-Security" in conf
    assert "Content-Security-Policy" in conf
    assert "X-Forwarded-Proto $scheme" in conf
    assert "client_max_body_size 8m;" in conf
