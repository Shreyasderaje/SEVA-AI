"""Proof that the frontend multipart fix is real, end to end.

This script replays the EXACT bytes the old frontend client sent (a JSON
stringified FormData, i.e. the literal string "{}" with Content-Type
application/json) against the real FastAPI app, and then replays what the
fixed client sends (a real multipart/form-data body). It asserts that:

  1. the old body is REJECTED with HTTP 422 by the backend, and
  2. the new body is ACCEPTED with HTTP 201 and stores one JPEG image.

Run:  python scripts/verify_multipart_fix.py  (from backend/)
"""

import io
import os
from pathlib import Path
import sys
import tempfile

from PIL import Image

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)


def jpeg_bytes() -> bytes:
    """Create a valid in-memory JPEG payload for multipart upload verification."""
    buffer = io.BytesIO()
    Image.new("RGB", (32, 32), color=(120, 160, 90)).save(buffer, "JPEG")
    return buffer.getvalue()


def _configure_isolated_env(tmp_path: Path) -> tuple[Path, Path]:
    """Point database and storage env vars inside a unique temporary directory."""
    db_path = tmp_path / "seva_verify.db"
    storage_dir = tmp_path / "storage"
    storage_dir.mkdir(parents=True, exist_ok=True)

    os.environ["SEVA_ENV"] = "development"
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    os.environ["JWT_SECRET"] = "verify-only-secret-not-for-production"
    os.environ["JWT_EXPIRE_MINUTES"] = "60"
    os.environ["CORS_ORIGINS"] = "http://localhost:5173"
    os.environ["RATE_LIMIT_LOGIN"] = "1000/minute"
    os.environ["STORAGE_DIR"] = str(storage_dir)
    return db_path, storage_dir


def _verify_new_response(body: dict, storage_dir: Path) -> list[str]:
    """Validate donation fields, image metadata, and isolated file storage."""
    failures: list[str] = []

    if body.get("title") != "Winter jackets":
        failures.append(f"Expected title 'Winter jackets', got {body.get('title')!r}")

    reference = body.get("reference")
    if not isinstance(reference, str) or not reference.strip():
        failures.append(f"Expected non-empty donation reference, got {reference!r}")

    images = body.get("images")
    if not isinstance(images, list) or len(images) != 1:
        failures.append(f"Expected exactly 1 stored image, got {images!r}")
        return failures

    image = images[0]
    if not isinstance(image, dict):
        failures.append(f"Expected image metadata object, got {image!r}")
        return failures

    image_id = image.get("id")
    if not isinstance(image_id, str) or not image_id.strip():
        failures.append(f"Expected non-empty image id, got {image_id!r}")
    if image.get("position") != 1:
        failures.append(f"Expected image position 1, got {image.get('position')!r}")
    if image.get("mime_type") != "image/jpeg":
        failures.append(f"Expected image mime_type 'image/jpeg', got {image.get('mime_type')!r}")
    size_bytes = image.get("size_bytes")
    if not isinstance(size_bytes, int) or size_bytes <= 0:
        failures.append(f"Expected positive image size_bytes, got {size_bytes!r}")
    expected_url = f"/api/images/{image_id}" if isinstance(image_id, str) else None
    if not expected_url or image.get("url") != expected_url:
        failures.append(f"Expected image url {expected_url!r}, got {image.get('url')!r}")
    if body.get("primary_image_url") != expected_url:
        failures.append(
            f"Expected primary_image_url {expected_url!r}, got {body.get('primary_image_url')!r}"
        )

    donation_id = body.get("id")
    if not isinstance(donation_id, str) or not donation_id.strip():
        failures.append(f"Expected non-empty donation id, got {donation_id!r}")
    else:
        stored_files = list((storage_dir / "donations" / donation_id).glob("*.jpg"))
        if len(stored_files) != 1:
            failures.append(
                f"Expected 1 JPEG file in isolated storage, found {len(stored_files)}"
            )

    return failures


def main() -> int:
    """Run end-to-end multipart verification inside an isolated temp directory."""
    with tempfile.TemporaryDirectory(prefix="seva_verify_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        db_path, storage_dir = _configure_isolated_env(tmp_path)

        from fastapi.testclient import TestClient

        from app.core.config import get_settings

        get_settings.cache_clear()
        settings = get_settings()
        if settings.storage_path.resolve() != storage_dir.resolve():
            raise RuntimeError(
                f"Storage path escaped temp dir: {settings.storage_path} != {storage_dir}"
            )
        if db_path.as_posix() not in settings.database_url:
            raise RuntimeError(
                f"Database URL escaped temp dir: {settings.database_url}"
            )

        from app.core.database import Base, SessionLocal, engine
        from app.core.security import hash_password
        from app.main import app
        from app.models.donation import DonationCategory
        from app.models.user import User

        try:
            Base.metadata.create_all(bind=engine)

            db = SessionLocal()
            try:
                category = DonationCategory(
                    code="clothing", display_name="Clothing", is_active=True
                )
                db.add(category)
                db.add(
                    User(
                        email="verify@example.com",
                        password_hash=hash_password("VerifyPass123"),
                        full_name="Verify Donor",
                        role="donor",
                        status="active",
                    )
                )
                db.commit()
                category_id = category.id
            finally:
                db.close()

            failures: list[str] = []

            with TestClient(app) as client:
                login_response = client.post(
                    "/api/auth/login",
                    json={"email": "verify@example.com", "password": "VerifyPass123"},
                )
                if login_response.status_code != 200:
                    print(
                        f"Login failed -> HTTP {login_response.status_code}: "
                        f"{login_response.text[:300]}"
                    )
                    return 1
                token = login_response.json().get("access_token")
                if not isinstance(token, str) or not token:
                    print("Login response missing access_token")
                    return 1
                headers = {"Authorization": f"Bearer {token}"}

                fields = {
                    "title": "Winter jackets",
                    "category_id": category_id,
                    "quantity": "5",
                    "unit": "pieces",
                    "pickup_area": "Green Park area",
                    "location_consent": "false",
                }

                # --- 1. The OLD client behaviour -----------------------------
                # JSON.stringify(new FormData()) === "{}"; the old code sent
                # that string with Content-Type: application/json.
                old_response = client.post(
                    "/api/donations",
                    content="{}",
                    headers={**headers, "Content-Type": "application/json"},
                )
                print(
                    f"OLD client (JSON-stringified FormData) -> HTTP {old_response.status_code}"
                )
                print(f"   body: {old_response.text[:160]}")
                if old_response.status_code != 422:
                    failures.append(
                        f"OLD client expected HTTP 422, got {old_response.status_code}"
                    )
                else:
                    print("   => REJECTED with HTTP 422 as expected.")

                # --- 2. The NEW client behaviour -----------------------------
                new_response = client.post(
                    "/api/donations",
                    data=fields,
                    files=[("images", ("photo1.jpg", jpeg_bytes(), "image/jpeg"))],
                    headers=headers,
                )
                print(
                    f"NEW client (real multipart/form-data)  -> HTTP {new_response.status_code}"
                )
                if new_response.status_code != 201:
                    failures.append(
                        f"NEW client expected HTTP 201, got {new_response.status_code}: "
                        f"{new_response.text[:300]}"
                    )
                else:
                    body = new_response.json()
                    print(
                        f"   created donation {body.get('id')} reference={body.get('reference')}"
                    )
                    print(
                        f"   images stored: {len(body.get('images', []))}, title={body.get('title')!r}"
                    )
                    failures.extend(_verify_new_response(body, storage_dir))

            if failures:
                print("\nFAILED:")
                for failure in failures:
                    print(f"  - {failure}")
                return 1

            print(
                "\nPASSED: the old client body is rejected (422) and the new one is accepted (201)."
            )
            return 0
        finally:
            engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
