"""F-00: tes kesehatan server dan konfigurasi dasar.

SB9-NF-16: server harus bisa dicek hidup/mati dengan cepat saat pindah server.
SB9-NF-17: kerangka tes otomatis + coverage.
"""

from fastapi.testclient import TestClient

from app.main import create_app


def test_health_returns_200_and_status_ok():
    client = TestClient(create_app())
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "sb9-backend"
    assert "version" in body


def test_health_needs_no_login():
    # Endpoint kesehatan dipakai Nginx/monitor, jadi tidak boleh meminta token.
    client = TestClient(create_app())
    response = client.get("/api/health", headers={})
    assert response.status_code == 200


def test_unknown_path_under_api_returns_404():
    client = TestClient(create_app())
    assert client.get("/api/tidak-ada").status_code == 404
