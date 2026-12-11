"""Storage service: validated uploads across local disk (dev) or Supabase Private Storage.

Rules implemented here (§6.5, §11, addendum §8):
- Magic-byte checks — never trust the filename, extension, or client MIME type.
- Size limits enforced on the actual bytes.
- Uploaded filenames are discarded; files are stored under generated UUID names.
- Donation photos are re-encoded (resized, metadata/EXIF stripped) before storage.
- Files live outside the web root (local STORAGE_DIR or private Supabase bucket)
  and are served only through ownership/role-checked FastAPI proxy endpoints.
"""

from __future__ import annotations

import hashlib
import logging
import os
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from typing import Protocol
from urllib.parse import quote

import anyio
import httpx
from fastapi import HTTPException, Response, UploadFile, status
from fastapi.responses import FileResponse
from PIL import Image

from app.core.config import get_settings

logger = logging.getLogger("seva")

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB per donation image (§6.5)
MAX_IMAGE_DIMENSION = 1600  # resized long edge; also guarantees EXIF removal via re-encode
JPEG_QUALITY = 85

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024  # 10 MB per verification document (addendum §8)

_STORAGE_TIMEOUT = httpx.Timeout(connect=5.0, read=15.0, write=20.0, pool=5.0)
_ARTIFACT_TIMEOUT = httpx.Timeout(connect=5.0, read=60.0, write=20.0, pool=5.0)
_DOWNLOAD_SECURITY_HEADERS = {
    "Content-Disposition": "inline",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
}

# magic-number signatures → canonical MIME we accept for donation images
IMAGE_SIGNATURES: tuple[tuple[bytes, str], ...] = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)

# Verification documents & receipts: PDF, JPEG, PNG only (addendum §8).
DOCUMENT_SIGNATURES: tuple[tuple[bytes, str], ...] = (
    (b"%PDF", "application/pdf"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)

_MIME_EXTENSIONS = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
}

_EXT_TO_MIME = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}


class InvalidStoragePathError(ValueError):
    """Raised when an object key attempts traversal, backslash escape, or invalid characters."""


class StorageObjectExistsError(FileExistsError):
    """Raised when uploading without upsert collides with an existing object."""


class StorageUnavailableError(RuntimeError):
    """Raised when remote storage fails, times out, or rejects backend credentials."""


class ChecksumMismatchError(RuntimeError):
    """Raised when a downloaded or cached private artifact fails SHA-256 verification."""


def compute_file_sha256(path: Path) -> str:
    """Compute lowercase hexadecimal SHA-256 digest of a file."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


@dataclass
class StoredImage:
    stored_path: str  # canonical relative object key (never a URL)
    mime_type: str
    size_bytes: int
    sha256: str


class StorageBackend(Protocol):
    async def upload_bytes(
        self,
        object_key: str,
        data: bytes,
        content_type: str,
        *,
        upsert: bool = False,
    ) -> str: ...

    async def download_bytes(self, object_key: str) -> tuple[bytes, str | None]: ...

    async def delete_object(self, object_key: str, *, missing_ok: bool = True) -> None: ...

    async def exists(self, object_key: str) -> bool: ...


def canonicalize_object_key(raw_key: str) -> str:
    """Validate and canonicalize a relative forward-slash storage key."""
    key = raw_key.strip()
    if not key or "\x00" in key or "\\" in key or key.startswith("/"):
        raise InvalidStoragePathError("Invalid storage object path")
    if len(key) >= 2 and key[1] == ":" and key[0].isalpha():
        raise InvalidStoragePathError("Invalid storage object path")
    parts = key.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise InvalidStoragePathError("Invalid storage object path")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in key):
        raise InvalidStoragePathError("Invalid storage object path")
    return "/".join(parts)


def _infer_mime_from_key(object_key: str) -> str:
    suffix = Path(object_key).suffix.lower()
    return _EXT_TO_MIME.get(suffix, "application/octet-stream")


def detect_document_mime(data: bytes) -> str | None:
    """MIME implied by magic bytes for verification documents, or None."""
    for signature, mime in DOCUMENT_SIGNATURES:
        if data.startswith(signature):
            return mime
    return None


def detect_image_mime(data: bytes) -> str | None:
    """Return the MIME type implied by the file's magic bytes, or None.

    WebP is handled separately: RIFF....WEBP (bytes 8-12)."""
    for signature, mime in IMAGE_SIGNATURES:
        if data.startswith(signature):
            return mime
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _validate_image_bytes(data: bytes) -> None:
    if len(data) == 0:
        raise HTTPException(422, "The uploaded image is empty")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(422, "Each image must be 5 MB or smaller")
    if detect_image_mime(data) is None:
        raise HTTPException(
            422, "Unsupported image type. Upload a JPEG, PNG, or WebP image."
        )


def _reencode_as_jpeg(data: bytes) -> bytes:
    """Decode, strip all metadata, cap the long edge, and re-encode as JPEG."""
    try:
        with Image.open(BytesIO(data)) as image:
            image = image.convert("RGB")
            image.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION))
            buffer = BytesIO()
            image.save(buffer, "JPEG", quality=JPEG_QUALITY)
            return buffer.getvalue()
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 — a corrupt image is a user error
        raise HTTPException(422, "The image could not be processed") from exc


def _reencode_payment_image(data: bytes, mime: str) -> bytes:
    """Strip EXIF/metadata on QR and payment receipt images while preserving format."""
    if mime == "application/pdf":
        return data
    if mime == "image/jpeg":
        return _reencode_as_jpeg(data)
    if mime == "image/png":
        try:
            with Image.open(BytesIO(data)) as image:
                if image.mode not in ("RGB", "RGBA"):
                    image = image.convert("RGBA")
                image.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION))
                buffer = BytesIO()
                image.save(buffer, "PNG")
                return buffer.getvalue()
        except Exception as exc:  # noqa: BLE001 — corrupt PNG is a user error
            raise HTTPException(422, "The image could not be processed") from exc
    raise HTTPException(422, "Unsupported image type")


def storage_root() -> Path:
    root = get_settings().storage_path
    root.mkdir(parents=True, exist_ok=True)
    return root


def _resolve_local_destination(object_key: str) -> Path:
    canonical = canonicalize_object_key(object_key)
    root = storage_root().resolve()
    candidate = (root / canonical).resolve()
    if not candidate.is_relative_to(root):
        raise InvalidStoragePathError("Invalid storage object path")
    return candidate


def resolve_stored_path(stored_path: str) -> Path:
    """Resolve a local stored relative path, refusing escapes from storage root."""
    try:
        candidate = _resolve_local_destination(stored_path)
    except InvalidStoragePathError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found") from exc
    if not candidate.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
    return candidate


class LocalStorageBackend:
    """Local filesystem storage backend used in development and tests."""

    async def upload_bytes(
        self,
        object_key: str,
        data: bytes,
        content_type: str,  # noqa: ARG002 — parity with remote storage interface
        *,
        upsert: bool = False,
    ) -> str:
        canonical = canonicalize_object_key(object_key)
        destination = _resolve_local_destination(canonical)

        def _write() -> None:
            destination.parent.mkdir(parents=True, exist_ok=True)
            if not upsert and destination.exists():
                raise StorageObjectExistsError(f"Object already exists: {canonical}")
            destination.write_bytes(data)

        await anyio.to_thread.run_sync(_write)
        return canonical

    async def download_bytes(self, object_key: str) -> tuple[bytes, str | None]:
        canonical = canonicalize_object_key(object_key)
        candidate = _resolve_local_destination(canonical)

        def _read() -> bytes:
            if not candidate.is_file():
                raise FileNotFoundError(canonical)
            return candidate.read_bytes()

        data = await anyio.to_thread.run_sync(_read)
        return data, _infer_mime_from_key(canonical)

    async def delete_object(self, object_key: str, *, missing_ok: bool = True) -> None:
        canonical = canonicalize_object_key(object_key)
        candidate = _resolve_local_destination(canonical)

        def _delete() -> None:
            if not candidate.is_file():
                if not missing_ok:
                    raise FileNotFoundError(canonical)
                return
            candidate.unlink()

        await anyio.to_thread.run_sync(_delete)

    async def exists(self, object_key: str) -> bool:
        canonical = canonicalize_object_key(object_key)
        candidate = _resolve_local_destination(canonical)
        return await anyio.to_thread.run_sync(candidate.is_file)


def _is_remote_not_found(response: httpx.Response) -> bool:
    if response.status_code == 404:
        return True
    if response.status_code == 400:
        body = response.text.lower()
        return "not_found" in body or "not found" in body or '"statuscode":"404"' in body
    return False


def _is_remote_duplicate(response: httpx.Response) -> bool:
    if response.status_code == 409:
        return True
    if response.status_code == 400:
        body = response.text.lower()
        return "already exists" in body or "duplicate" in body or '"statuscode":"409"' in body
    return False


class SupabaseStorageBackend:
    """Async Supabase Private Storage REST client using `apikey` (`sb_secret_*`)."""

    def __init__(
        self,
        *,
        base_url: str,
        secret_key: str,
        bucket: str,
        timeout: httpx.Timeout = _STORAGE_TIMEOUT,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.secret_key = secret_key.strip()
        self.bucket = bucket.strip()
        self.timeout = timeout
        self._transport = transport
        if not self.base_url or not self.secret_key or not self.bucket:
            raise StorageUnavailableError("Supabase storage configuration is incomplete")

    def _auth_headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        # Supabase new opaque secret keys (`sb_secret_*`) authenticate via `apikey`
        # only — never as `Authorization: Bearer <jwt>`.
        headers = {"apikey": self.secret_key}
        if extra:
            headers.update(extra)
        return headers

    def _object_url(self, object_key: str) -> str:
        canonical = canonicalize_object_key(object_key)
        encoded_bucket = quote(self.bucket, safe="")
        encoded_key = quote(canonical, safe="/")
        return f"{self.base_url}/storage/v1/object/{encoded_bucket}/{encoded_key}"

    def _bucket_objects_url(self) -> str:
        encoded_bucket = quote(self.bucket, safe="")
        return f"{self.base_url}/storage/v1/object/{encoded_bucket}"

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=self.timeout, transport=self._transport)

    async def upload_bytes(
        self,
        object_key: str,
        data: bytes,
        content_type: str,
        *,
        upsert: bool = False,
    ) -> str:
        canonical = canonicalize_object_key(object_key)
        url = self._object_url(canonical)
        headers = self._auth_headers(
            {
                "Content-Type": content_type,
                "x-upsert": "true" if upsert else "false",
            }
        )
        try:
            async with self._client() as client:
                response = await client.post(url, headers=headers, content=data)
        except httpx.TimeoutException as exc:
            logger.warning("Supabase storage upload timed out for key=%s", canonical)
            raise StorageUnavailableError("File storage upload timed out") from exc
        except httpx.RequestError as exc:
            logger.warning(
                "Supabase storage upload request error (%s) for key=%s",
                type(exc).__name__,
                canonical,
            )
            raise StorageUnavailableError("File storage is temporarily unavailable") from exc

        if response.status_code in (200, 201):
            return canonical
        if _is_remote_duplicate(response):
            raise StorageObjectExistsError(f"Object already exists: {canonical}")
        if response.status_code == 413:
            raise HTTPException(422, "Uploaded file exceeds storage size limit")
        if response.status_code in (401, 403):
            logger.error(
                "Supabase storage upload rejected (status=%s) for key=%s",
                response.status_code,
                canonical,
            )
            raise StorageUnavailableError("File storage authentication failed")
        logger.error(
            "Supabase storage upload failed (status=%s) for key=%s",
            response.status_code,
            canonical,
        )
        raise StorageUnavailableError("File storage upload failed")

    async def download_bytes(self, object_key: str) -> tuple[bytes, str | None]:
        canonical = canonicalize_object_key(object_key)
        url = self._object_url(canonical)
        try:
            async with self._client() as client:
                response = await client.get(url, headers=self._auth_headers())
        except httpx.TimeoutException as exc:
            logger.warning("Supabase storage download timed out for key=%s", canonical)
            raise StorageUnavailableError("File storage request timed out") from exc
        except httpx.RequestError as exc:
            logger.warning(
                "Supabase storage download request error (%s) for key=%s",
                type(exc).__name__,
                canonical,
            )
            raise StorageUnavailableError("File storage is temporarily unavailable") from exc

        if response.status_code == 200:
            return response.content, response.headers.get("content-type")
        if _is_remote_not_found(response):
            raise FileNotFoundError(canonical)
        if response.status_code in (401, 403):
            logger.error(
                "Supabase storage download rejected (status=%s) for key=%s",
                response.status_code,
                canonical,
            )
            raise StorageUnavailableError("File storage authentication failed")
        logger.error(
            "Supabase storage download failed (status=%s) for key=%s",
            response.status_code,
            canonical,
        )
        raise StorageUnavailableError("File storage download failed")

    async def download_to_file(
        self,
        object_key: str,
        dest_path: Path,
        *,
        expected_sha256: str | None = None,
    ) -> Path:
        """Stream a private object atomically to disk, verifying SHA-256 before committing."""
        canonical = canonicalize_object_key(object_key)
        url = self._object_url(canonical)
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = dest_path.parent / f".{dest_path.name}.{uuid.uuid4().hex}.tmp"
        normalized_sha = expected_sha256.strip().lower() if expected_sha256 else None
        digest = hashlib.sha256()

        try:
            async with httpx.AsyncClient(
                timeout=_ARTIFACT_TIMEOUT,
                transport=self._transport,
            ) as client:
                async with client.stream("GET", url, headers=self._auth_headers()) as response:
                    if response.status_code != 200:
                        await response.aread()
                        if _is_remote_not_found(response):
                            raise FileNotFoundError(canonical)
                        if response.status_code in (401, 403):
                            logger.error(
                                "Supabase artifact download rejected (status=%s) for key=%s",
                                response.status_code,
                                canonical,
                            )
                            raise StorageUnavailableError("File storage authentication failed")
                        logger.error(
                            "Supabase artifact download failed (status=%s) for key=%s",
                            response.status_code,
                            canonical,
                        )
                        raise StorageUnavailableError("Artifact download failed")

                    with tmp_path.open("wb") as handle:
                        async for chunk in response.aiter_bytes(chunk_size=1024 * 256):
                            if not chunk:
                                continue
                            digest.update(chunk)
                            handle.write(chunk)
        except httpx.TimeoutException as exc:
            tmp_path.unlink(missing_ok=True)
            logger.warning("Supabase artifact download timed out for key=%s", canonical)
            raise StorageUnavailableError("Artifact download timed out") from exc
        except httpx.RequestError as exc:
            tmp_path.unlink(missing_ok=True)
            logger.warning(
                "Supabase artifact download request error (%s) for key=%s",
                type(exc).__name__,
                canonical,
            )
            raise StorageUnavailableError("Artifact storage is temporarily unavailable") from exc
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise

        actual_sha = digest.hexdigest()
        if normalized_sha and actual_sha != normalized_sha:
            tmp_path.unlink(missing_ok=True)
            raise ChecksumMismatchError("Private artifact failed SHA-256 verification")

        try:
            os.replace(tmp_path, dest_path)
        finally:
            tmp_path.unlink(missing_ok=True)
        return dest_path

    async def delete_object(self, object_key: str, *, missing_ok: bool = True) -> None:
        canonical = canonicalize_object_key(object_key)
        url = self._bucket_objects_url()
        headers = self._auth_headers({"Content-Type": "application/json"})
        try:
            async with self._client() as client:
                response = await client.request(
                    "DELETE",
                    url,
                    headers=headers,
                    json={"prefixes": [canonical]},
                )
        except httpx.TimeoutException as exc:
            logger.warning("Supabase storage delete timed out for key=%s", canonical)
            raise StorageUnavailableError("File storage delete timed out") from exc
        except httpx.RequestError as exc:
            logger.warning(
                "Supabase storage delete request error (%s) for key=%s",
                type(exc).__name__,
                canonical,
            )
            raise StorageUnavailableError("File storage is temporarily unavailable") from exc

        if response.status_code in (200, 204):
            if not missing_ok and response.status_code == 200:
                try:
                    payload = response.json()
                    if isinstance(payload, list) and len(payload) == 0:
                        raise FileNotFoundError(canonical)
                except ValueError:
                    pass
            return
        if _is_remote_not_found(response):
            if not missing_ok:
                raise FileNotFoundError(canonical)
            return
        if response.status_code in (401, 403):
            logger.error(
                "Supabase storage delete rejected (status=%s) for key=%s",
                response.status_code,
                canonical,
            )
            raise StorageUnavailableError("File storage authentication failed")
        logger.error(
            "Supabase storage delete failed (status=%s) for key=%s",
            response.status_code,
            canonical,
        )
        raise StorageUnavailableError("File storage delete failed")

    async def exists(self, object_key: str) -> bool:
        canonical = canonicalize_object_key(object_key)
        url = self._object_url(canonical)
        try:
            async with self._client() as client:
                response = await client.head(url, headers=self._auth_headers())
        except httpx.TimeoutException as exc:
            logger.warning("Supabase storage head timed out for key=%s", canonical)
            raise StorageUnavailableError("File storage check timed out") from exc
        except httpx.RequestError as exc:
            logger.warning(
                "Supabase storage head request error (%s) for key=%s",
                type(exc).__name__,
                canonical,
            )
            raise StorageUnavailableError("File storage is temporarily unavailable") from exc

        if response.status_code == 200:
            return True
        if _is_remote_not_found(response):
            return False
        if response.status_code in (401, 403):
            logger.error(
                "Supabase storage head rejected (status=%s) for key=%s",
                response.status_code,
                canonical,
            )
            raise StorageUnavailableError("File storage authentication failed")
        logger.error(
            "Supabase storage head failed (status=%s) for key=%s",
            response.status_code,
            canonical,
        )
        raise StorageUnavailableError("File storage check failed")


def get_storage_backend() -> StorageBackend:
    """Return the configured active storage backend (local or supabase)."""
    settings = get_settings()
    try:
        backend_name = settings.storage_backend_effective
    except RuntimeError as exc:
        raise StorageUnavailableError("Storage backend configuration is invalid") from exc

    if backend_name == "local":
        return LocalStorageBackend()

    try:
        base_url = settings.supabase_url_effective
        bucket = settings.supabase_storage_bucket_effective
    except RuntimeError as exc:
        raise StorageUnavailableError("Supabase storage configuration is invalid") from exc

    secret_key = settings.supabase_secret_key.strip()
    if not base_url or not secret_key or secret_key == "replace-me":
        raise StorageUnavailableError("Supabase storage credentials are not configured")

    return SupabaseStorageBackend(
        base_url=base_url,
        secret_key=secret_key,
        bucket=bucket,
    )


async def download_private_artifact(
    object_key: str,
    dest_path: Path,
    *,
    expected_sha256: str | None = None,
    backend: StorageBackend | None = None,
) -> Path:
    """Server-side download of a private storage artifact (e.g. ML weights).

    Reuses an existing cached file only when expected_sha256 matches. Uses
    atomic temp-file + replace and refuses unverified files on checksum error.
    """
    canonical = canonicalize_object_key(object_key)
    normalized_sha = expected_sha256.strip().lower() if expected_sha256 else None

    if dest_path.is_file() and normalized_sha:
        cached_sha = await anyio.to_thread.run_sync(compute_file_sha256, dest_path)
        if cached_sha == normalized_sha:
            return dest_path
        logger.warning("Cached artifact failed checksum; refreshing from storage")
        dest_path.unlink(missing_ok=True)

    active_backend = backend if backend is not None else get_storage_backend()
    if isinstance(active_backend, SupabaseStorageBackend):
        return await active_backend.download_to_file(
            canonical,
            dest_path,
            expected_sha256=normalized_sha,
        )

    data, _ = await active_backend.download_bytes(canonical)
    actual_sha = hashlib.sha256(data).hexdigest()
    if normalized_sha and actual_sha != normalized_sha:
        raise ChecksumMismatchError("Private artifact failed SHA-256 verification")

    def _atomic_write() -> Path:
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = dest_path.parent / f".{dest_path.name}.{uuid.uuid4().hex}.tmp"
        try:
            tmp_path.write_bytes(data)
            os.replace(tmp_path, dest_path)
        finally:
            tmp_path.unlink(missing_ok=True)
        return dest_path

    return await anyio.to_thread.run_sync(_atomic_write)


async def _upload_bytes_mapped(object_key: str, data: bytes, content_type: str) -> str:
    try:
        backend = get_storage_backend()
        return await backend.upload_bytes(object_key, data, content_type, upsert=False)
    except InvalidStoragePathError as exc:
        raise HTTPException(422, "Invalid upload path") from exc
    except StorageObjectExistsError as exc:
        raise HTTPException(409, "A file with this identifier already exists; please retry.") from exc
    except StorageUnavailableError as exc:
        raise HTTPException(503, "File storage is temporarily unavailable. Please try again.") from exc


async def delete_stored_objects(object_keys: Iterable[str]) -> None:
    """Best-effort cleanup for newly uploaded objects when a transaction rolls back."""
    keys = [key for key in object_keys if key]
    if not keys:
        return
    try:
        backend = get_storage_backend()
    except StorageUnavailableError:
        logger.warning("Skipping rollback storage cleanup: storage backend unavailable")
        return

    for key in reversed(keys):
        try:
            await backend.delete_object(key, missing_ok=True)
        except (InvalidStoragePathError, StorageUnavailableError) as exc:
            logger.warning("Rollback cleanup failed for key=%s (%s)", key, type(exc).__name__)


async def build_stored_file_response(
    stored_path: str,
    *,
    media_type: str | None = None,
    not_found_detail: str = "File not found",
) -> Response:
    """Build a protected inline download response from the active storage backend."""
    try:
        canonical = canonicalize_object_key(stored_path)
    except InvalidStoragePathError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, not_found_detail) from exc

    try:
        backend = get_storage_backend()
    except StorageUnavailableError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "File storage is temporarily unavailable",
        ) from exc

    if isinstance(backend, LocalStorageBackend):
        try:
            candidate = _resolve_local_destination(canonical)
        except InvalidStoragePathError as exc:
            raise HTTPException(status.HTTP_404_NOT_FOUND, not_found_detail) from exc
        exists = await anyio.to_thread.run_sync(candidate.is_file)
        if not exists:
            raise HTTPException(status.HTTP_404_NOT_FOUND, not_found_detail)
        resolved_mime = media_type or _infer_mime_from_key(canonical)
        return FileResponse(
            candidate,
            media_type=resolved_mime,
            headers=dict(_DOWNLOAD_SECURITY_HEADERS),
        )

    try:
        data, remote_mime = await backend.download_bytes(canonical)
    except InvalidStoragePathError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, not_found_detail) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, not_found_detail) from exc
    except StorageUnavailableError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "File storage is temporarily unavailable",
        ) from exc

    resolved_mime = media_type or (remote_mime.split(";", 1)[0].strip() if remote_mime else None) or _infer_mime_from_key(canonical)
    return Response(
        content=data,
        media_type=resolved_mime,
        headers=dict(_DOWNLOAD_SECURITY_HEADERS),
    )


async def save_donation_image(upload: UploadFile, donation_id: str) -> StoredImage:
    """Validate and store one donation image. Position is assigned by the caller."""
    data = await upload.read()
    _validate_image_bytes(data)  # raises 422 with no file written

    reencoded = _reencode_as_jpeg(data)  # strips EXIF/metadata, resizes

    relative = canonicalize_object_key(f"donations/{donation_id}/{uuid.uuid4().hex}.jpg")
    stored_key = await _upload_bytes_mapped(relative, reencoded, "image/jpeg")

    return StoredImage(
        stored_path=stored_key,
        mime_type="image/jpeg",
        size_bytes=len(reencoded),
        sha256=hashlib.sha256(reencoded).hexdigest(),
    )


async def read_upload(upload: UploadFile, *, max_bytes: int, label: str) -> bytes:
    """Read an UploadFile enforcing a size limit (shared by future endpoints)."""
    data = await upload.read()
    if len(data) > max_bytes:
        raise HTTPException(422, f"{label} must be {max_bytes // (1024 * 1024)} MB or smaller")
    return data


async def save_verification_document(upload: UploadFile, organization_id: str) -> StoredImage:
    """Validate and store one verification document (addendum §8).

    PDF/JPEG/PNG only, magic-byte checked, ≤ 10 MB, stored under a generated
    UUID name outside the web root. Documents are NOT re-encoded (a PDF must
    stay a PDF); image documents keep their validated bytes as-is.
    """
    data = await upload.read()
    if len(data) == 0:
        raise HTTPException(422, "The uploaded document is empty")
    if len(data) > MAX_DOCUMENT_BYTES:
        raise HTTPException(422, "Verification documents must be 10 MB or smaller")
    mime = detect_document_mime(data)
    if mime is None:
        raise HTTPException(
            422, "Unsupported document type. Upload a PDF, JPEG, or PNG file."
        )

    extension = _MIME_EXTENSIONS[mime]
    relative = canonicalize_object_key(f"verification/{organization_id}/{uuid.uuid4().hex}{extension}")
    stored_key = await _upload_bytes_mapped(relative, data, mime)

    return StoredImage(
        stored_path=stored_key,
        mime_type=mime,
        size_bytes=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
    )


async def save_payment_asset(
    upload: UploadFile,
    *,
    subdir: str,
    max_bytes: int,
    label: str,
    allowed_mimes: tuple[str, ...],
) -> StoredImage:
    """Validate, sanitize images (EXIF strip), and store UPI QR or receipt files."""
    data = await upload.read()
    if len(data) == 0:
        raise HTTPException(422, f"The uploaded {label} is empty")
    if len(data) > max_bytes:
        raise HTTPException(422, f"{label} must be {max_bytes // (1024 * 1024)} MB or smaller")
    mime = detect_document_mime(data)
    if mime is None or mime not in allowed_mimes:
        if set(allowed_mimes) == {"image/jpeg", "image/png"}:
            raise HTTPException(422, f"{label} must be a JPEG or PNG image")
        raise HTTPException(422, f"{label} must be a JPEG, PNG, or PDF file")

    clean_bytes = _reencode_payment_image(data, mime)
    extension = _MIME_EXTENSIONS[mime]
    relative = canonicalize_object_key(f"{subdir}/{uuid.uuid4().hex}{extension}")
    stored_key = await _upload_bytes_mapped(relative, clean_bytes, mime)

    return StoredImage(
        stored_path=stored_key,
        mime_type=mime,
        size_bytes=len(clean_bytes),
        sha256=hashlib.sha256(clean_bytes).hexdigest(),
    )
