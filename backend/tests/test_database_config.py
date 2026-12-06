"""Stage 1 database, URL normalization, JWT validation, and Alembic migration tests."""

from urllib.parse import parse_qs, urlsplit

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

from app.core import database as db_module
from app.core.config import BACKEND_DIR, Settings, get_settings, normalize_database_url


def test_sqlite_urls_remain_unchanged():
    for raw in ("sqlite:///./seva.db", "sqlite:////tmp/test_seva.db", "  sqlite:///./dev.db  "):
        assert normalize_database_url(raw) == raw.strip()
        settings = Settings(database_url=raw)
        assert settings.database_url_effective == raw.strip()


@pytest.mark.parametrize(
    "raw",
    [
        "postgres://postgres.proj:secret%40123@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
        "postgresql://postgres.proj:secret%40123@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
        "postgresql+psycopg://postgres.proj:secret%40123@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
    ],
)
def test_postgres_url_normalization_preserves_parts_and_enforces_supabase_ssl(raw):
    normalized = normalize_database_url(raw)
    parsed = urlsplit(normalized)
    assert parsed.scheme == "postgresql+psycopg"
    assert parsed.username == "postgres.proj"
    assert parsed.password == "secret%40123"
    assert parsed.hostname == "aws-0-ap-south-1.pooler.supabase.com"
    assert parsed.port == 5432
    assert parsed.path == "/postgres"
    qs = parse_qs(parsed.query)
    assert qs["sslmode"] == ["require"]


def test_existing_query_parameters_are_preserved_and_weak_supabase_ssl_upgraded():
    raw = (
        "postgres://user:pass@db.example.supabase.co:5432/postgres"
        "?connect_timeout=10&sslmode=disable&application_name=seva"
    )
    normalized = normalize_database_url(raw)
    parsed = urlsplit(normalized)
    assert parsed.scheme == "postgresql+psycopg"
    qs = parse_qs(parsed.query)
    assert qs["connect_timeout"] == ["10"]
    assert qs["application_name"] == ["seva"]
    assert qs["sslmode"] == ["require"]


def test_strict_supabase_sslmode_is_preserved():
    raw = "postgresql://user:pass@db.example.supabase.co:5432/postgres?sslmode=verify-full"
    normalized = normalize_database_url(raw)
    qs = parse_qs(urlsplit(normalized).query)
    assert qs["sslmode"] == ["verify-full"]


def test_sqlite_engine_remains_functional(tmp_path):
    db_file = tmp_path / "engine_check.db"
    url = f"sqlite:///{db_file.as_posix()}"
    kwargs = db_module.engine_kwargs_for_url(url)
    assert kwargs == {"connect_args": {"check_same_thread": False}}

    engine = db_module._build_engine(url)
    try:
        with engine.connect() as conn:
            assert conn.execute(text("SELECT 1")).scalar() == 1
    finally:
        engine.dispose()


def test_postgresql_engine_configuration_excludes_sqlite_args(monkeypatch):
    pg_url = "postgresql://user:pass@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
    captured: dict = {}

    def _fake_create_engine(url: str, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return "fake-engine"

    monkeypatch.setattr(db_module, "create_engine", _fake_create_engine)
    result = db_module._build_engine(pg_url)

    assert result == "fake-engine"
    assert captured["url"].startswith("postgresql+psycopg://")
    assert "sslmode=require" in captured["url"]
    assert "connect_args" not in captured["kwargs"]
    assert captured["kwargs"]["pool_pre_ping"] is True
    assert captured["kwargs"]["pool_recycle"] == 300
    assert captured["kwargs"]["pool_size"] == 5
    assert captured["kwargs"]["max_overflow"] == 5


def test_jwt_secret_validation_dev_and_production():
    dev_empty = Settings(seva_env="development", jwt_secret="")
    assert dev_empty.jwt_secret_effective

    dev_short = Settings(seva_env="development", jwt_secret="short-dev-key")
    assert dev_short.jwt_secret_effective == "short-dev-key"

    for bad_secret in ("", "replace-me", "   ", "too-short-for-production-31char"):
        prod_bad = Settings(seva_env="production", jwt_secret=bad_secret)
        with pytest.raises(RuntimeError):
            _ = prod_bad.jwt_secret_effective

    valid_secret = "a" * 32
    prod_ok = Settings(seva_env="production", jwt_secret=valid_secret)
    assert prod_ok.jwt_secret_effective == valid_secret


def test_alembic_upgrade_fresh_sqlite_db(tmp_path, monkeypatch):
    fresh_db = tmp_path / "fresh_alembic.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{fresh_db.as_posix()}")
    get_settings.cache_clear()

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    try:
        command.upgrade(cfg, "head")
    finally:
        get_settings.cache_clear()

    engine = db_module._build_engine(f"sqlite:///{fresh_db.as_posix()}")
    try:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        assert "users" in tables
        assert "organization_documents" in tables
        assert "donation_status_history" in tables
        assert "notifications" in tables

        hist_cols = {c["name"] for c in inspector.get_columns("donation_status_history")}
        notif_cols = {c["name"] for c in inspector.get_columns("notifications")}
        assert "seq" in hist_cols
        assert "seq" in notif_cols

        with engine.connect() as conn:
            rev = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
            assert rev == "b7e2a94c6f10"
    finally:
        engine.dispose()


def test_alembic_postgresql_offline_sql_uses_pg_compatible_constructs(monkeypatch, capsys):
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgres://u:p%40ss@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
    )
    get_settings.cache_clear()

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    try:
        command.upgrade(cfg, "head", sql=True)
    finally:
        get_settings.cache_clear()

    rendered = capsys.readouterr().out
    assert "CREATE TABLE organization_documents" in rendered
    assert "DEFAULT CURRENT_TIMESTAMP NOT NULL" in rendered
    assert "DEFAULT 'CURRENT_TIMESTAMP'" not in rendered
    assert "rowid" not in rendered.lower()
    assert "ROW_NUMBER() OVER" in rendered
