"""Proof that the frontend multipart fix is real, end to end.

This script replays the EXACT bytes the old frontend client sent (a JSON
stringified FormData, i.e. the literal string "{}" with Content-Type
application/json) against the real FastAPI app, and then replays what the
fixed client sends (a real multipart/form-data body). It asserts that:

  1. the old body is REJECTED by the backend (the upload was broken), and
  2. the new body is ACCEPTED (the upload works).

Run:  backend/.venv/Scripts/python.exe scripts/verify_multipart_fix.py
"""

import io
import os
import sys
import tempfile

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND_DIR)

# Environment must be set BEFORE importing the app.
os.environ["SEVA_ENV"] = "development"
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(tempfile.gettempdir(), 'seva_verify.db')}"
os.environ["JWT_SECRET"] = "verify-only-secret-not-for-production"
os.environ["JWT_EXPIRE_MINUTES"] = "60"
os.environ["CORS_ORIGINS"] = "http://localhost:5173"
os.environ["RATE_LIMIT_LOGIN"] = "1000/minute"
os.environ["STORAGE_DIR"] = os.path.join(tempfile.gettempdir(), "seva_verify_storage")

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app.core.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.donation import DonationCategory  # noqa: E402
from app.models.user import User  # noqa: E402
from app.core.security import hash_password  # noqa: E402


def jpeg_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (32, 32), color=(120, 160, 90)).save(buffer, "JPEG")
    return buffer.getvalue()


def main() -> int:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    from app.core.database import SessionLocal

    db = SessionLocal()
    try:
        category = DonationCategory(code="clothing", display_name="Clothing", is_active=True)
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
        token = client.post(
            "/api/auth/login",
            json={"email": "verify@example.com", "password": "VerifyPass123"},
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        fields = {
            "title": "Winter jackets",
            "category_id": category_id,
            "quantity": "5",
            "unit": "pieces",
            "pickup_area": "Green Park area",
            "location_consent": "false",
        }

        # --- 1. The OLD client behaviour -------------------------------------
        # JSON.stringify(new FormData()) === "{}"; the old code sent that
        # string with Content-Type: application/json.
        old_response = client.post(
            "/api/donations",
            content="{}",
            headers={**headers, "Content-Type": "application/json"},
        )
        print(f"OLD client (JSON-stringified FormData) -> HTTP {old_response.status_code}")
        print(f"   body: {old_response.text[:160]}")
        if old_response.status_code in (200, 201):
            failures.append(
                "OLD client body was unexpectedly accepted — the bug may not reproduce"
            )
        else:
            print("   => REJECTED as expected: this is the bug that was shipped.")

        # --- 2. The NEW client behaviour -------------------------------------
        new_response = client.post(
            "/api/donations",
            data=fields,
            files=[("images", ("photo1.jpg", jpeg_bytes(), "image/jpeg"))],
            headers=headers,
        )
        print(f"NEW client (real multipart/form-data)  -> HTTP {new_response.status_code}")
        if new_response.status_code not in (200, 201):
            failures.append(
                f"NEW client body was rejected: {new_response.status_code} {new_response.text[:300]}"
            )
        else:
            body = new_response.json()
            print(f"   created donation {body['id']} reference={body['reference']}")
            print(f"   images stored: {len(body['images'])}, title={body['title']!r}")
            if len(body["images"]) != 1:
                failures.append("NEW client upload stored no images")

    Base.metadata.drop_all(bind=engine)

    if failures:
        print("\nFAILED:")
        for failure in failures:
            print(f"  - {failure}")
        return 1

    print("\nPASSED: the old client body is rejected and the new one is accepted.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
