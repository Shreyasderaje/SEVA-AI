"""Application settings loaded from environment variables (`.env` supported).

Secrets never live in code; `JWT_SECRET` is validated at startup (see
`jwt_secret_effective`). Relative paths (`STORAGE_DIR`, `CLASSIFIER_WEIGHTS_PATH`)
are resolved against the backend directory — never against the current working
directory of the terminal (addendum correction #10).
"""

import tempfile
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]

# Development-only fallback so the app runs from a fresh clone without `.env`.
# Production (`SEVA_ENV != development`) refuses to start without a real secret.
_DEV_JWT_FALLBACK = "dev-only-insecure-secret-do-not-use-outside-development"
_PLACEHOLDER = "replace-me"
MIN_PRODUCTION_JWT_SECRET_LENGTH = 32
_WEAK_SSLMODES = frozenset({"disable", "allow", "prefer"})
SUPPORTED_STORAGE_BACKENDS = frozenset({"local", "supabase"})
SUPPORTED_CLASSIFIER_RUNTIMES = frozenset({"auto", "onnx", "torch", "disabled"})


def normalize_supabase_url(raw_url: str, *, require_https: bool = False) -> str:
    """Normalize a Supabase project URL, rejecting invalid schemes or credentials."""
    trimmed = raw_url.strip().rstrip("/")
    if not trimmed:
        return ""
    parsed = urlsplit(trimmed)
    scheme = parsed.scheme.lower()
    allowed_schemes = ("https",) if require_https else ("https", "http")
    if scheme not in allowed_schemes or not parsed.netloc:
        raise RuntimeError(
            "SUPABASE_URL must be a valid URL"
            + (" using https://" if require_https else ".")
        )
    if parsed.username or parsed.password:
        raise RuntimeError("SUPABASE_URL must not contain embedded credentials.")
    base_path = parsed.path.rstrip("/")
    return f"{scheme}://{parsed.netloc}{base_path}"


def normalize_database_url(raw_url: str) -> str:
    """Normalize PostgreSQL URLs to use psycopg v3 and enforce SSL for Supabase.

    SQLite URLs are returned unchanged; credentials, hosts, ports, paths, and
    existing query parameters are preserved.
    """
    url = raw_url.strip()
    if url.startswith("sqlite"):
        return url

    parsed = urlsplit(url)
    scheme = parsed.scheme
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+psycopg"

    if not scheme.startswith("postgresql"):
        return urlunsplit((scheme, parsed.netloc, parsed.path, parsed.query, parsed.fragment))

    hostname = (parsed.hostname or "").lower()
    is_supabase = hostname.endswith(".supabase.co") or hostname.endswith(".supabase.com")
    is_local = hostname in ("", "localhost", "127.0.0.1", "::1")

    query_pairs = parse_qsl(parsed.query, keep_blank_values=True)
    sslmode_index = next(
        (idx for idx, (key, _) in enumerate(query_pairs) if key.lower() == "sslmode"),
        None,
    )

    if is_supabase:
        if sslmode_index is None:
            query_pairs.append(("sslmode", "require"))
        elif query_pairs[sslmode_index][1].strip().lower() in _WEAK_SSLMODES | {""}:
            query_pairs[sslmode_index] = ("sslmode", "require")
    elif not is_local and sslmode_index is None:
        query_pairs.append(("sslmode", "require"))

    return urlunsplit(
        (scheme, parsed.netloc, parsed.path, urlencode(query_pairs), parsed.fragment)
    )


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    seva_env: str = "development"
    database_url: str = "sqlite:///./seva.db"
    jwt_secret: str = ""
    jwt_expire_minutes: int = 60
    cors_origins: str = "http://localhost:5173"
    storage_dir: str = "./storage"
    storage_backend: str = "local"
    supabase_url: str = ""
    supabase_secret_key: str = ""
    supabase_storage_bucket: str = "seva-private"
    classifier_weights_path: str = "../ml/models/image_classifier_v1.pt"
    classifier_runtime: str = "auto"
    classifier_model_object_key: str = ""
    classifier_model_path: str = ""
    classifier_model_sha256: str = ""
    service_radius_km: float = 50.0
    rate_limit_login: str = "5/minute"

    @property
    def is_development(self) -> bool:
        return self.seva_env.strip().lower() == "development"

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [
            o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()
        ]
        if not self.is_development and any("*" in origin for origin in origins):
            raise RuntimeError(
                "Wildcard CORS_ORIGINS values are not permitted outside development."
            )
        return origins

    @staticmethod
    def _resolve(value: str) -> Path:
        path = Path(value)
        return path if path.is_absolute() else (BACKEND_DIR / path).resolve()

    @property
    def storage_path(self) -> Path:
        """Absolute path of the upload storage directory (outside the web root)."""
        return self._resolve(self.storage_dir)

    @property
    def classifier_weights_file(self) -> Path:
        """Absolute resolved path of the classifier weights file."""
        return self._resolve(self.classifier_weights_path)

    @property
    def classifier_runtime_effective(self) -> str:
        runtime = self.classifier_runtime.strip().lower()
        if runtime not in SUPPORTED_CLASSIFIER_RUNTIMES:
            raise RuntimeError(
                f"Unsupported CLASSIFIER_RUNTIME '{self.classifier_runtime}'. "
                "Use 'auto', 'onnx', 'torch', or 'disabled'."
            )
        if runtime == "auto":
            if (
                self.classifier_model_object_key.strip()
                or self.classifier_model_path.strip()
                or self.classifier_weights_path.strip().lower().endswith(".onnx")
            ):
                return "onnx"
            return "torch"
        return runtime

    @property
    def classifier_model_file(self) -> Path:
        """Resolved local filesystem path for the ONNX classifier artifact."""
        if self.classifier_model_path.strip():
            return self._resolve(self.classifier_model_path.strip())
        if self.classifier_weights_path.strip().lower().endswith(".onnx"):
            return self._resolve(self.classifier_weights_path.strip())
        if self.classifier_model_object_key.strip():
            safe_name = (
                Path(self.classifier_model_object_key.strip().replace("\\", "/")).name
                or "image_classifier_v1.onnx"
            )
            return (Path(tempfile.gettempdir()) / "seva-ai" / safe_name).resolve()
        return self._resolve("../ml/models/image_classifier_v1.onnx")

    @property
    def classifier_model_sha256_effective(self) -> str:
        digest = self.classifier_model_sha256.strip().lower()
        if not digest:
            return ""
        if len(digest) != 64 or any(ch not in "0123456789abcdef" for ch in digest):
            raise RuntimeError(
                "CLASSIFIER_MODEL_SHA256 must be a valid 64-character hexadecimal SHA-256 digest."
            )
        return digest

    @property
    def storage_backend_effective(self) -> str:
        backend = self.storage_backend.strip().lower()
        if backend not in SUPPORTED_STORAGE_BACKENDS:
            raise RuntimeError(
                f"Unsupported STORAGE_BACKEND '{self.storage_backend}'. "
                "Use 'local' or 'supabase'."
            )
        return backend

    @property
    def supabase_url_effective(self) -> str:
        return normalize_supabase_url(
            self.supabase_url, require_https=not self.is_development
        )

    @property
    def supabase_storage_bucket_effective(self) -> str:
        bucket = self.supabase_storage_bucket.strip()
        if not bucket or "/" in bucket or "\\" in bucket or ".." in bucket or any(c.isspace() for c in bucket):
            raise RuntimeError("SUPABASE_STORAGE_BUCKET must be a valid single bucket name.")
        return bucket

    def validate_storage_settings(self) -> None:
        backend = self.storage_backend_effective
        if backend == "local":
            return
        _ = self.supabase_storage_bucket_effective
        url = self.supabase_url_effective
        secret = self.supabase_secret_key.strip()
        if not self.is_development and (not url or not secret or secret == _PLACEHOLDER):
            raise RuntimeError(
                "SUPABASE_URL and SUPABASE_SECRET_KEY must be set when "
                "STORAGE_BACKEND=supabase outside development."
            )

    @property
    def database_url_effective(self) -> str:
        """Database URL normalized for SQLAlchemy/Alembic (psycopg v3 + SSL)."""
        return normalize_database_url(self.database_url)

    @property
    def jwt_secret_effective(self) -> str:
        secret = self.jwt_secret.strip()
        if self.is_development:
            if secret and secret != _PLACEHOLDER:
                return self.jwt_secret
            return _DEV_JWT_FALLBACK
        if not secret or secret == _PLACEHOLDER:
            raise RuntimeError(
                "JWT_SECRET is not set to a real value; refusing to start outside "
                "development without a configured secret (see .env.example)."
            )
        if len(secret) < MIN_PRODUCTION_JWT_SECRET_LENGTH:
            raise RuntimeError(
                f"JWT_SECRET must be at least {MIN_PRODUCTION_JWT_SECRET_LENGTH} characters "
                "outside development."
            )
        return self.jwt_secret


@lru_cache
def get_settings() -> Settings:
    return Settings()
