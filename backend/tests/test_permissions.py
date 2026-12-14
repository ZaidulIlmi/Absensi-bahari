"""F-03: hak akses per peran (SB9-C-01 RBAC, Tabel 3.5 + 3.7 C300).

Setiap peran hanya bisa membuka endpoint yang diizinkan. Endpoint F-04..F-16 belum ada, jadi
matriks diuji pada rute tiruan yang memakai `require_api` yang sama dengan rute asli; tes
`test_semua_rute_asli_dilindungi` memastikan setiap rute baru nanti juga memakainya.
"""

from __future__ import annotations

import pytest
from fastapi import Depends, FastAPI
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api import API_ROUTERS
from app.api.deps import get_db, require_api
from app.core.jwt import create_access_token
from app.core.permissions import API_ROLES, PUBLIC_APIS, ROLES
from app.main import create_app
from tests.c300_spec import C300_API_ROLES, C300_PUBLIC_APIS
from tests.factories import make_user


def test_peta_hak_akses_sama_dengan_c300():
    assert dict(API_ROLES) == C300_API_ROLES
    assert set(PUBLIC_APIS) == C300_PUBLIC_APIS
    assert set(ROLES) == {"admin", "kepsek", "guru", "karyawan"}


def test_api_id_tak_dikenal_ditolak_saat_rute_dibuat():
    with pytest.raises(KeyError):
        require_api("API-99")


@pytest.fixture
def matrix_app(session: Session) -> FastAPI:
    """Satu rute tiruan per ID API, masing-masing dijaga `require_api(ID)`."""
    app = create_app()
    for api_id in API_ROLES:

        def handler(api_id: str = api_id) -> dict[str, str]:
            return {"api": api_id}

        app.add_api_route(
            f"/tiruan/{api_id}",
            handler,
            methods=["GET"],
            dependencies=[Depends(require_api(api_id))],
        )
    app.dependency_overrides[get_db] = lambda: session
    return app


@pytest.fixture
def tokens(session: Session) -> dict[str, str]:
    conn = session.connection()
    return {
        role: create_access_token(user_id=make_user(conn, role=role), role=role) for role in ROLES
    }


@pytest.mark.parametrize("role", ["admin", "kepsek", "guru", "karyawan"])
def test_setiap_peran_hanya_membuka_endpoint_yang_diizinkan(matrix_app, tokens, role):
    client = TestClient(matrix_app)
    headers = {"Authorization": f"Bearer {tokens[role]}"}
    salah = []
    for api_id, allowed in C300_API_ROLES.items():
        response = client.get(f"/tiruan/{api_id}", headers=headers)
        expected = 200 if role in allowed else 403
        if response.status_code != expected:
            salah.append((api_id, response.status_code, expected))
    assert salah == []


def test_403_berisi_pesan_bahasa_indonesia(matrix_app, tokens):
    client = TestClient(matrix_app)
    response = client.get("/tiruan/API-05", headers={"Authorization": f"Bearer {tokens['guru']}"})
    assert response.status_code == 403
    assert response.json()["detail"] == {
        "code": "forbidden",
        "message": "Gagal: Anda tidak memiliki akses ke fitur ini",
    }


def test_tanpa_token_semua_endpoint_tiruan_401(matrix_app):
    client = TestClient(matrix_app)
    for api_id in API_ROLES:
        assert client.get(f"/tiruan/{api_id}").status_code == 401


def _api_ids_of(route: APIRoute) -> list[str]:
    found: list[str] = []
    stack = [route.dependant]
    while stack:
        dependant = stack.pop()
        api_id = getattr(dependant.call, "api_id", None)
        if api_id:
            found.append(api_id)
        stack.extend(dependant.dependencies)
    return found


def test_semua_rute_asli_dilindungi():
    """Setiap rute /api (kecuali API-00/API-01) wajib memakai tepat satu require_api(...)."""
    routes = [r for router in API_ROUTERS for r in router.routes if isinstance(r, APIRoute)]
    assert routes, "tidak ada rute"
    seen: dict[str, str] = {}
    for route in routes:
        api_id = (route.openapi_extra or {}).get("x-api-id")
        assert api_id, f"{route.path} belum diberi x-api-id"
        if api_id in PUBLIC_APIS:
            assert _api_ids_of(route) == [], f"{route.path} publik tapi dijaga"
        else:
            message = f"{route.path} tidak dijaga require_api('{api_id}')"
            assert _api_ids_of(route) == [api_id], message
        for method in route.methods:
            key = f"{method} {route.path}"
            assert key not in seen, f"rute ganda {key}"
            seen[key] = api_id


def test_semua_rute_di_openapi_berasal_dari_api_routers():
    """Rute yang didaftarkan di luar API_ROUTERS tidak akan terperiksa, jadi dilarang."""
    paths = create_app().openapi()["paths"]
    assert paths
    for path, operations in paths.items():
        assert path.startswith("/api/"), path
        for method, operation in operations.items():
            assert operation.get("x-api-id"), f"{method.upper()} {path} tanpa x-api-id"
