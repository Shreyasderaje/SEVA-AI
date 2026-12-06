"""Stage 2 storage abstraction, Supabase Storage REST mock, rollback, and auth tests."""

from __future__ import annotations

import asyncio
import json
from io import BytesIO
from urllib.parse import unquote

import httpx
import pytest
from fastapi import HTTPException
from PIL import Image
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.services import storage as storage_module
from tests.conftest import (
    admin_verify,
    apply_organization,
    create_donation,
    create_need,
    get_or_register,
    get_org_id,
    make_jpeg_bytes,
    make_pdf_bytes,
    make_png_bytes,
)

FAKE_SUPABASE_URL = "https://exampleproj.supabase.co"
FAKE_SUPABASE_SECRET = "unit-test-supabase-key-placeholder"
FAKE_BUCKET = "seva-private"


class FakeSupabaseTransport(httpx.AsyncBaseTransport):
    """In-memory mock of Supabase Storage REST endpoints verifying headers & methods."""

    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.requests: list[dict] = []
        self.force_timeout: str | None = None
        self.force_network_error: str | None = None
        self.force_status: dict[str, int] = {}

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        raw_body = request.content
        headers_lower = {k.lower(): v for k, v in request.headers.items()}
        self.requests.append(
            {
                "method": request.method,
                "url": str(request.url),
                "path": request.url.raw_path.decode("ascii"),
                "headers": headers_lower,
                "body": raw_body,
            }
        )

        # Require opaque sb_secret key via apikey, never Bearer JWT.
        if headers_lower.get("apikey") != FAKE_SUPABASE_SECRET:
            return httpx.Response(401, json={"error": "Invalid apikey"})
        if "authorization" in headers_lower:
            return httpx.Response(400, json={"error": "Authorization Bearer forbidden for sb_secret"})

        if self.force_timeout == request.method:
            raise httpx.ReadTimeout("simulated read timeout", request=request)
        if self.force_network_error == request.method:
            raise httpx.ConnectError("simulated connect error", request=request)
        if request.method in self.force_status:
            return httpx.Response(self.force_status[request.method], json={"error": "forced"})

        prefix = f"/storage/v1/object/{FAKE_BUCKET}"
        raw_path = request.url.raw_path.decode("ascii")
        if not raw_path.startswith(prefix):
            return httpx.Response(404, json={"error": "bucket not found"})

        suffix = raw_path[len(prefix) :]
        object_key = unquote(suffix.lstrip("/"))

        if request.method == "POST":
            upsert = headers_lower.get("x-upsert", "false").lower() == "true"
            if not upsert and object_key in self.objects:
                return httpx.Response(409, json={"statusCode": "409", "error": "Duplicate"})
            content_type = headers_lower.get("content-type", "application/octet-stream")
            self.objects[object_key] = (raw_body, content_type)
            return httpx.Response(200, json={"Key": f"{FAKE_BUCKET}/{object_key}"})

        if request.method == "GET":
            if object_key not in self.objects:
                return httpx.Response(404, json={"statusCode": "404", "error": "not_found"})
            data, mime = self.objects[object_key]
            return httpx.Response(200, content=data, headers={"content-type": mime})

        if request.method == "HEAD":
            if object_key not in self.objects:
                return httpx.Response(404)
            _, mime = self.objects[object_key]
            return httpx.Response(200, headers={"content-type": mime})

        if request.method == "DELETE":
            if object_key:
                if object_key not in self.objects:
                    return httpx.Response(404, json={"error": "not_found"})
                del self.objects[object_key]
                return httpx.Response(200, json={"message": "Deleted"})
            payload = json.loads(raw_body.decode("utf-8"))
            removed = []
            for key in payload.get("prefixes", []):
                if key in self.objects:
                    del self.objects[key]
                    removed.append({"name": key})
            return httpx.Response(200, json=removed)

        return httpx.Response(405)


@pytest.fixture()
def fake_supabase(monkeypatch):
    transport = FakeSupabaseTransport()
    monkeypatch.setenv("STORAGE_BACKEND", "supabase")
    monkeypatch.setenv("SUPABASE_URL", FAKE_SUPABASE_URL)
    monkeypatch.setenv("SUPABASE_SECRET_KEY", FAKE_SUPABASE_SECRET)
    monkeypatch.setenv("SUPABASE_STORAGE_BUCKET", FAKE_BUCKET)
    get_settings.cache_clear()

    orig_backend_factory = storage_module.get_storage_backend

    def _mock_backend():
        return storage_module.SupabaseStorageBackend(
            base_url=FAKE_SUPABASE_URL,
            secret_key=FAKE_SUPABASE_SECRET,
            bucket=FAKE_BUCKET,
            transport=transport,
        )

    monkeypatch.setattr(storage_module, "get_storage_backend", _mock_backend)
    try:
        yield transport
    finally:
        monkeypatch.setattr(storage_module, "get_storage_backend", orig_backend_factory)
        get_settings.cache_clear()


def test_storage_config_validation_dev_and_production():
    dev_default = Settings()
    assert dev_default.storage_backend_effective == "local"
    dev_default.validate_storage_settings()

    with pytest.raises(RuntimeError):
        Settings(storage_backend="s3").validate_storage_settings()

    with pytest.raises(RuntimeError):
        Settings(
            seva_env="production",
            storage_backend="supabase",
            supabase_url="",
            supabase_secret_key=FAKE_SUPABASE_SECRET,
        ).validate_storage_settings()

    with pytest.raises(RuntimeError):
        Settings(
            seva_env="production",
            storage_backend="supabase",
            supabase_url="http://insecure.supabase.co",
            supabase_secret_key=FAKE_SUPABASE_SECRET,
        ).validate_storage_settings()

    with pytest.raises(RuntimeError):
        Settings(
            seva_env="production",
            storage_backend="supabase",
            supabase_url=FAKE_SUPABASE_URL,
            supabase_secret_key="replace-me",
        ).validate_storage_settings()

    prod_ok = Settings(
        seva_env="production",
        storage_backend="supabase",
        supabase_url=f"  {FAKE_SUPABASE_URL}/  ",
        supabase_secret_key=FAKE_SUPABASE_SECRET,
        supabase_storage_bucket="seva-private",
    )
    prod_ok.validate_storage_settings()
    assert prod_ok.supabase_url_effective == FAKE_SUPABASE_URL


def test_local_backend_upload_read_exists_delete_and_duplicate():
    backend = storage_module.LocalStorageBackend()
    key = "unit_test/local/sample.jpg"

    async def _run():
        await backend.delete_object(key, missing_ok=True)
        assert await backend.exists(key) is False
        stored = await backend.upload_bytes(key, b"\xff\xd8\xffabc", "image/jpeg")
        assert stored == key
        assert await backend.exists(key) is True
        data, mime = await backend.download_bytes(key)
        assert data == b"\xff\xd8\xffabc"
        assert mime == "image/jpeg"
        with pytest.raises(storage_module.StorageObjectExistsError):
            await backend.upload_bytes(key, b"overwrite", "image/jpeg", upsert=False)
        await backend.delete_object(key, missing_ok=False)
        assert await backend.exists(key) is False

    asyncio.run(_run())


def test_supabase_backend_rest_headers_encoding_errors_and_lifecycle():
    transport = FakeSupabaseTransport()
    backend = storage_module.SupabaseStorageBackend(
        base_url=FAKE_SUPABASE_URL,
        secret_key=FAKE_SUPABASE_SECRET,
        bucket=FAKE_BUCKET,
        transport=transport,
    )

    async def _run():
        # Special characters are percent-encoded in URL, key stays canonical.
        special_key = "verification/org 1/file #1.pdf"
        pdf = make_pdf_bytes()
        returned_key = await backend.upload_bytes(special_key, pdf, "application/pdf")
        assert returned_key == special_key

        upload_req = transport.requests[-1]
        assert upload_req["method"] == "POST"
        assert upload_req["path"] == f"/storage/v1/object/{FAKE_BUCKET}/verification/org%201/file%20%231.pdf"
        assert upload_req["headers"]["apikey"] == FAKE_SUPABASE_SECRET
        assert "authorization" not in upload_req["headers"]
        assert upload_req["headers"]["content-type"] == "application/pdf"
        assert upload_req["headers"]["x-upsert"] == "false"

        assert await backend.exists(special_key) is True
        assert transport.requests[-1]["method"] == "HEAD"

        downloaded, mime = await backend.download_bytes(special_key)
        assert downloaded == pdf
        assert mime == "application/pdf"
        assert "authorization" not in transport.requests[-1]["headers"]

        # Duplicate upload rejected cleanly.
        with pytest.raises(storage_module.StorageObjectExistsError):
            await backend.upload_bytes(special_key, pdf, "application/pdf", upsert=False)

        # Delete removes object using JSON prefixes body and apikey only.
        await backend.delete_object(special_key, missing_ok=False)
        del_req = transport.requests[-1]
        assert del_req["method"] == "DELETE"
        assert del_req["headers"]["apikey"] == FAKE_SUPABASE_SECRET
        assert "authorization" not in del_req["headers"]
        assert json.loads(del_req["body"].decode()) == {"prefixes": [special_key]}
        assert await backend.exists(special_key) is False

        # Remote 404 maps to FileNotFoundError.
        with pytest.raises(FileNotFoundError):
            await backend.download_bytes("missing/file.pdf")

        # Remote timeout & 500/401 map to StorageUnavailableError without secret leakage.
        transport.force_timeout = "GET"
        with pytest.raises(storage_module.StorageUnavailableError) as timeout_exc:
            await backend.download_bytes(special_key)
        assert FAKE_SUPABASE_SECRET not in str(timeout_exc.value)
        transport.force_timeout = None

        transport.force_status["POST"] = 502
        with pytest.raises(storage_module.StorageUnavailableError):
            await backend.upload_bytes("donations/d1/x.jpg", b"123", "image/jpeg")
        transport.force_status.clear()

        transport.force_status["GET"] = 401
        with pytest.raises(storage_module.StorageUnavailableError):
            await backend.download_bytes(special_key)
        transport.force_status.clear()

    asyncio.run(_run())


@pytest.mark.parametrize(
    "bad_key",
    [
        "",
        "   ",
        "../secret.txt",
        "donations/../../secret.txt",
        "/etc/passwd",
        "donations\\evil.jpg",
        "C:\\Windows\\win.ini",
        "donations//empty.jpg",
        "bad\x00key.jpg",
    ],
)
def test_path_traversal_and_malformed_keys_rejected(bad_key):
    transport = FakeSupabaseTransport()
    local = storage_module.LocalStorageBackend()
    supa = storage_module.SupabaseStorageBackend(
        base_url=FAKE_SUPABASE_URL,
        secret_key=FAKE_SUPABASE_SECRET,
        bucket=FAKE_BUCKET,
        transport=transport,
    )

    async def _check():
        for backend in (local, supa):
            with pytest.raises(storage_module.InvalidStoragePathError):
                await backend.upload_bytes(bad_key, b"x", "image/jpeg")
            with pytest.raises(storage_module.InvalidStoragePathError):
                await backend.download_bytes(bad_key)
            with pytest.raises(storage_module.InvalidStoragePathError):
                await backend.delete_object(bad_key)

    asyncio.run(_check())
    assert transport.requests == []


def test_donation_image_flow_on_mocked_supabase_and_auth_boundaries(
    client, fake_supabase, donor_token, admin_token
):
    other_donor = get_or_register(
        client, "other.supa@example.com", "DonorPass123", "donor", "Other Donor"
    )
    created = create_donation(client, donor_token, title="Supa Jacket Donation")
    assert created.status_code == 201, created.text
    detail = created.json()
    img_url = detail["images"][0]["url"]
    assert img_url.startswith("/api/images/")
    assert len(fake_supabase.objects) == 1
    stored_key = next(iter(fake_supabase.objects))
    assert stored_key.startswith(f"donations/{detail['id']}/")
    assert stored_key.endswith(".jpg")
    assert FAKE_SUPABASE_URL not in stored_key

    # Owner and admin download through FastAPI proxy with secure inline headers.
    for tok in (donor_token, admin_token):
        res = client.get(img_url, headers={"Authorization": f"Bearer {tok}"})
        assert res.status_code == 200
        assert res.headers["content-type"].startswith("image/jpeg")
        assert res.headers["content-disposition"] == "inline"
        assert res.headers["cache-control"] == "private, no-store"
        assert res.headers["x-content-type-options"] == "nosniff"
        assert res.content[:3] == b"\xff\xd8\xff"

    # Unauthenticated and unrelated user remain blocked (401 / 404 anti-leak).
    assert client.get(img_url).status_code == 401
    assert client.get(img_url, headers={"Authorization": f"Bearer {other_donor}"}).status_code == 404

    # Remote missing object -> 404; remote failure -> safe 503 without leaking secrets.
    fake_supabase.objects.clear()
    assert client.get(img_url, headers={"Authorization": f"Bearer {donor_token}"}).status_code == 404

    fake_supabase.force_timeout = "GET"
    err_res = client.get(img_url, headers={"Authorization": f"Bearer {donor_token}"})
    assert err_res.status_code == 503
    assert FAKE_SUPABASE_SECRET not in err_res.text


def test_organization_document_and_payment_assets_on_mocked_supabase(
    client, fake_supabase, admin_token
):
    org_token = get_or_register(
        client, "supa.org@example.com", "OrgPass12345", "organization", "Supa Org"
    )
    other_org = get_or_register(
        client, "supa.otherorg@example.com", "OrgPass12345", "organization", "Other Org"
    )
    donor_tok = get_or_register(
        client, "supa.donor@example.com", "DonorPass123", "donor", "Supa Donor"
    )

    apply_res = apply_organization(client, org_token, name="Supabase Relief Org")
    assert apply_res.status_code == 201
    org_id = get_org_id(client, org_token)
    admin_verify(client, admin_token, org_id)
    create_need(client, org_token, title="Supa Blankets")

    # Verification document downloaded inline by owner/admin; 404 for others.
    doc_res = client.get(
        f"/api/organizations/{org_id}/verification-document",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert doc_res.status_code == 200
    assert doc_res.headers["content-type"].startswith("application/pdf")
    assert doc_res.headers["content-disposition"] == "inline"
    assert doc_res.headers["cache-control"] == "private, no-store"
    assert doc_res.headers["x-content-type-options"] == "nosniff"
    assert doc_res.content.startswith(b"%PDF")
    assert (
        client.get(
            f"/api/organizations/{org_id}/verification-document",
            headers={"Authorization": f"Bearer {other_org}"},
        ).status_code
        == 404
    )

    # UPI QR upload rejects PDF (JPEG/PNG only) and oversized files, stores PNG via Supabase.
    bad_qr = client.post(
        "/api/payments/setup",
        data={"upi_id": "supaorg@okbank"},
        files={"qr_image": ("qr.pdf", make_pdf_bytes(), "application/pdf")},
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert bad_qr.status_code == 422

    ok_qr = client.post(
        "/api/payments/setup",
        data={"upi_id": "supaorg@okbank"},
        files={"qr_image": ("qr.png", make_png_bytes((24, 24)), "image/png")},
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert ok_qr.status_code == 201
    assert ok_qr.json()["has_qr"] is True
    assert any(k.startswith(f"upi/{org_id}/") and k.endswith(".png") for k in fake_supabase.objects)

    # Approve UPI, match donation, submit payment receipt, verify downloads.
    assert (
        client.post(
            f"/api/organizations/admin/{org_id}/upi-approve",
            headers={"Authorization": f"Bearer {admin_token}"},
        ).status_code
        == 200
    )
    donation_id = create_donation(client, donor_tok, category_code="clothing", quantity="5").json()["id"]
    offer_id = client.post(
        f"/api/offers/initiate/{donation_id}",
        headers={"Authorization": f"Bearer {donor_tok}"},
    ).json()["offer"]["id"]
    client.post(f"/api/offers/{offer_id}/accept", headers={"Authorization": f"Bearer {org_token}"})

    qr_res = client.get(
        f"/api/payments/upi/organizations/{org_id}/qr",
        headers={"Authorization": f"Bearer {donor_tok}"},
    )
    assert qr_res.status_code == 200
    assert qr_res.headers["content-type"].startswith("image/png")
    assert qr_res.headers["x-content-type-options"] == "nosniff"

    # Receipt rejects >5MB and invalid bytes; accepts PNG/JPEG/PDF.
    bad_receipt = client.post(
        "/api/payments",
        data={
            "donation_id": donation_id,
            "organization_id": org_id,
            "transaction_reference": "SUPAREF0001",
        },
        files={"receipt": ("bad.bin", b"not-an-image", "application/octet-stream")},
        headers={"Authorization": f"Bearer {donor_tok}"},
    )
    assert bad_receipt.status_code == 422

    ok_receipt = client.post(
        "/api/payments",
        data={
            "donation_id": donation_id,
            "organization_id": org_id,
            "transaction_reference": "SUPAREF0002",
            "amount": "150",
        },
        files={"receipt": ("receipt.jpg", make_jpeg_bytes((16, 16)), "image/jpeg")},
        headers={"Authorization": f"Bearer {donor_tok}"},
    )
    assert ok_receipt.status_code == 201
    receipt_url = ok_receipt.json()["receipt_url"]
    assert receipt_url.startswith("/api/payments/")

    assert (
        client.get(receipt_url, headers={"Authorization": f"Bearer {donor_tok}"}).status_code == 200
    )
    assert (
        client.get(receipt_url, headers={"Authorization": f"Bearer {admin_token}"}).status_code == 200
    )
    assert (
        client.get(receipt_url, headers={"Authorization": f"Bearer {org_token}"}).status_code == 404
    )


def test_rollback_cleans_up_new_uploads_without_deleting_existing_valid_files(
    client, fake_supabase, donor_token, admin_token, monkeypatch
):
    # 1. Second donation photo fails validation -> first uploaded photo is cleaned up.
    cat_id = client.get("/api/categories").json()[0]["id"]
    bad_multi = client.post(
        "/api/donations",
        data={"title": "Rollback Test", "category_id": cat_id, "quantity": "2", "unit": "pieces", "pickup_area": "Area"},
        files=[
            ("images", ("first.jpg", make_jpeg_bytes(), "image/jpeg")),
            ("images", ("second.txt", b"not-an-image", "text/plain")),
        ],
        headers={"Authorization": f"Bearer {donor_token}"},
    )
    assert bad_multi.status_code == 422
    assert fake_supabase.objects == {}

    # 2. DB commit failure on org apply -> uploaded verification PDF is cleaned up.
    org_token = get_or_register(
        client, "rollback.org@example.com", "OrgPass12345", "organization", "Rollback Org"
    )
    orig_commit = Session.commit

    def _boom_commit(self):
        raise RuntimeError("simulated db commit error")

    monkeypatch.setattr(Session, "commit", _boom_commit)
    with pytest.raises(RuntimeError, match="simulated db commit error"):
        apply_organization(client, org_token, name="Should Rollback")
    assert fake_supabase.objects == {}
    monkeypatch.setattr(Session, "commit", orig_commit)

    # 3. Payment QR update failure cleans ONLY the newly uploaded QR and preserves existing valid QR.
    assert apply_organization(client, org_token, name="Rollback Org Valid").status_code == 201
    org_id = get_org_id(client, org_token)
    admin_verify(client, admin_token, org_id)

    first_qr = client.post(
        "/api/payments/setup",
        data={"upi_id": "keepqr@okbank"},
        files={"qr_image": ("qr1.png", make_png_bytes((20, 20)), "image/png")},
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert first_qr.status_code == 201
    existing_qr_keys = [k for k in fake_supabase.objects if k.startswith(f"upi/{org_id}/")]
    assert len(existing_qr_keys) == 1
    existing_qr_key = existing_qr_keys[0]

    monkeypatch.setattr(Session, "commit", _boom_commit)
    with pytest.raises(RuntimeError, match="simulated db commit error"):
        client.post(
            "/api/payments/setup",
            data={"upi_id": "newqr@okbank"},
            files={"qr_image": ("qr2.png", make_png_bytes((24, 24)), "image/png")},
            headers={"Authorization": f"Bearer {org_token}"},
        )
    monkeypatch.setattr(Session, "commit", orig_commit)

    remaining_qr_keys = [k for k in fake_supabase.objects if k.startswith(f"upi/{org_id}/")]
    assert remaining_qr_keys == [existing_qr_key]
