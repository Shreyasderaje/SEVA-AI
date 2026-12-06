"""CORS configuration and preflight tests for direct Vercel -> Render communication."""

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app


def test_cors_origin_list_normalizes_slashes_and_blocks_wildcard_in_production():
    dev = Settings(seva_env="development", cors_origins="http://localhost:5173/, *")
    assert dev.cors_origin_list == ["http://localhost:5173", "*"]

    prod_ok = Settings(
        seva_env="production",
        cors_origins="https://seva-ai-demo.vercel.app/ , https://admin.seva.example/",
    )
    assert prod_ok.cors_origin_list == [
        "https://seva-ai-demo.vercel.app",
        "https://admin.seva.example",
    ]

    for bad_cors in ("*", "https://*.vercel.app"):
        prod_bad = Settings(seva_env="production", cors_origins=bad_cors)
        with pytest.raises(RuntimeError):
            _ = prod_bad.cors_origin_list


def test_cors_preflight_allows_configured_origin_and_blocks_unknown(monkeypatch):
    allowed_origin = "https://seva-frontend.vercel.app"
    monkeypatch.setenv("SEVA_ENV", "production")
    monkeypatch.setenv("JWT_SECRET", "s" * 40)
    monkeypatch.setenv("CORS_ORIGINS", f"{allowed_origin}/")
    get_settings.cache_clear()

    try:
        app = create_app()
        with TestClient(app) as client:
            for endpoint, req_method in (
                ("/api/auth/login", "POST"),
                ("/api/donations", "POST"),
                ("/api/organizations/apply", "POST"),
                ("/api/images/img-1", "GET"),
            ):
                preflight = client.options(
                    endpoint,
                    headers={
                        "Origin": allowed_origin,
                        "Access-Control-Request-Method": req_method,
                        "Access-Control-Request-Headers": "Authorization, Content-Type",
                    },
                )
                assert preflight.status_code == 200
                assert preflight.headers.get("access-control-allow-origin") == allowed_origin
                assert preflight.headers.get("access-control-allow-credentials") == "true"
                allow_headers = preflight.headers.get("access-control-allow-headers", "").lower()
                assert "authorization" in allow_headers
                assert "content-type" in allow_headers
                allow_methods = preflight.headers.get("access-control-allow-methods", "")
                assert req_method in allow_methods

            denied = client.options(
                "/api/auth/login",
                headers={
                    "Origin": "https://evil.example.com",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "Authorization, Content-Type",
                },
            )
            assert denied.headers.get("access-control-allow-origin") is None
    finally:
        get_settings.cache_clear()
