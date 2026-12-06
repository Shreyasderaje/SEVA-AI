"""Health check tests."""

from fastapi.testclient import TestClient

from app.core.database import get_db
from app.main import app


def test_health_ok(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["app"] == "SEVA-AI"
    assert body["database"] == "ok"


def test_health_db_failure_returns_503():
    class _BrokenSession:
        def execute(self, *_args, **_kwargs):
            raise RuntimeError("secret-db-password@db.internal:5432 connection failed")

    def _broken_db():
        yield _BrokenSession()

    app.dependency_overrides[get_db] = _broken_db
    try:
        with TestClient(app) as client:
            response = client.get("/api/health")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["app"] == "SEVA-AI"
    assert body["database"] == "error"
    assert "secret-db-password" not in response.text
    assert "5432" not in response.text
