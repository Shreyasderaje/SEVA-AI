"""ONNX production image classifier loading, storage bootstrap, and endpoint tests."""

from __future__ import annotations

import asyncio
import base64
import hashlib
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

import numpy as np
import onnxruntime as ort
from PIL import Image
import pytest

from app.core.config import BACKEND_DIR, get_settings
from app.core.constants import CLASSIFIER_CLASSES
from app.core.rate_limit import limiter
from app.ml import classifier as classifier_module
from app.services import storage as storage_module
from tests.test_storage_supabase import FAKE_BUCKET, FAKE_SUPABASE_SECRET, FAKE_SUPABASE_URL, FakeSupabaseTransport

# Minimal 315-byte 5-class opset-18 ONNX fixture:
#   input: (batch, 3, 224, 224) float32 -> GlobalAveragePool -> Flatten -> Gemm(W, B) -> logits (batch, 5)
# Colors map deterministically:
#   red (255,0,0) -> index 0 (clothing)
#   green (0,255,0) -> index 1 (grains_rice)
#   blue (0,0,255) -> index 2 (packaged_food)
#   white (255,255,255) -> index 3 (utensils)
#   black (0,0,0) -> index 4 (other)
_TINY_ONNX_B64 = (
    "CAk6sAIKHwoFaW5wdXQSA2dhcCIRR2xvYmFsQXZlcmFnZVBvb2wKIQoDZ2FwEgRmbGF0IgdGbGF0dGVu"
    "KgsKBGF4aXMYAaABAgopCgRmbGF0CgFXCgFCEgZsb2dpdHMiBEdlbW0qDQoGdHJhbnNCGACgAQISEHRp"
    "bnlfc2V2YV81Y2xhc3MqRwgDCAUQASI8AAAgQQAAoMAAAKDAAABAQAAAoMAAAKDAAAAgQQAAoMAAAEBA"
    "AACgwAAAoMAAAKDAAAAgQQAAQEAAAKDAQgFXKh0IBRABIhQAAAAAAAAAAAAAAAAAAKBAAAAAAEIBQlom"
    "CgVpbnB1dBIdChsIARIXCgcSBWJhdGNoCgIIAwoDCOABCgMI4AFiHQoGbG9naXRzEhMKEQgBEg0KBxIF"
    "YmF0Y2gKAggFQgQKABAS"
)
_TINY_ONNX_BYTES = base64.b64decode(_TINY_ONNX_B64)
_TINY_ONNX_SHA256 = hashlib.sha256(_TINY_ONNX_BYTES).hexdigest()
_REAL_ONNX_PATH = BACKEND_DIR.parent / "ml" / "models" / "image_classifier_v1.onnx"


def _make_rgb_jpeg(rgb: tuple[int, int, int]) -> bytes:
    buf = BytesIO()
    Image.new("RGB", (32, 32), color=rgb).save(buf, "JPEG")
    return buf.getvalue()


@pytest.fixture(autouse=True)
def _reset_classifier_and_rate_limit():
    classifier_module.reset_classifier_cache()
    get_settings.cache_clear()
    limiter._storage.reset()
    yield
    classifier_module.reset_classifier_cache()
    get_settings.cache_clear()
    limiter._storage.reset()


def test_onnx_local_model_loading_schema_and_five_class_mapping(tmp_path, monkeypatch):
    model_file = tmp_path / "classifier.onnx"
    model_file.write_bytes(_TINY_ONNX_BYTES)

    monkeypatch.setenv("CLASSIFIER_RUNTIME", "onnx")
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(model_file))
    monkeypatch.setenv("CLASSIFIER_MODEL_SHA256", _TINY_ONNX_SHA256)
    get_settings.cache_clear()

    status = classifier_module.classifier_status()
    assert status.configured is True
    assert status.runtime == "onnx"
    assert status.weights_path == model_file.resolve()

    expected_mapping = [
        ((255, 0, 0), "clothing"),
        ((0, 255, 0), "grains_rice"),
        ((0, 0, 255), "packaged_food"),
        ((255, 255, 255), "utensils"),
        ((0, 0, 0), "other"),
    ]
    assert tuple(c for c, _ in expected_mapping)  # non-empty sanity
    assert classifier_module.CLASSES == tuple(code for code, _ in CLASSIFIER_CLASSES)

    for rgb, expected_category in expected_mapping:
        img_bytes = _make_rgb_jpeg(rgb)
        prediction = classifier_module.predict(img_bytes)
        assert prediction is not None
        assert prediction["predicted_category"] == expected_category
        assert isinstance(prediction["confidence"], float)
        assert 0.0 <= prediction["confidence"] <= 1.0
        assert len(prediction["top_alternatives"]) == 2
        for alt in prediction["top_alternatives"]:
            assert alt["category"] in classifier_module.CLASSES
            assert alt["category"] != expected_category
            assert 0.0 <= alt["probability"] <= prediction["confidence"]


def test_onnx_confidence_calculation_matches_softmax(tmp_path, monkeypatch):
    model_file = tmp_path / "classifier.onnx"
    model_file.write_bytes(_TINY_ONNX_BYTES)

    monkeypatch.setenv("CLASSIFIER_RUNTIME", "onnx")
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(model_file))
    monkeypatch.setenv("CLASSIFIER_MODEL_SHA256", _TINY_ONNX_SHA256)
    get_settings.cache_clear()

    img_bytes = _make_rgb_jpeg((0, 0, 255))
    tensor = classifier_module.preprocess_image_bytes(img_bytes)
    assert tensor.shape == (1, 3, 224, 224)

    # Manually evaluate tiny Gemm(GAP(tensor), W, B) + softmax.
    channel_means = tensor.mean(axis=(2, 3))[0]
    w = np.array(
        [
            [10.0, -5.0, -5.0, 3.0, -5.0],
            [-5.0, 10.0, -5.0, 3.0, -5.0],
            [-5.0, -5.0, 10.0, 3.0, -5.0],
        ],
        dtype=np.float32,
    )
    b = np.array([0.0, 0.0, 0.0, 5.0, 0.0], dtype=np.float32)
    logits = channel_means @ w + b
    exps = np.exp(logits - np.max(logits))
    probs = exps / np.sum(exps)
    order = np.argsort(-probs, kind="stable")

    prediction = classifier_module.predict(img_bytes)
    assert prediction is not None
    assert prediction["predicted_category"] == classifier_module.CLASSES[int(order[0])]
    assert prediction["confidence"] == round(float(probs[int(order[0])]), 4)
    assert prediction["top_alternatives"] == [
        {
            "category": classifier_module.CLASSES[int(order[1])],
            "probability": round(float(probs[int(order[1])]), 4),
        },
        {
            "category": classifier_module.CLASSES[int(order[2])],
            "probability": round(float(probs[int(order[2])]), 4),
        },
    ]


def test_private_storage_model_download_and_checksum_acceptance(tmp_path, monkeypatch):
    transport = FakeSupabaseTransport()
    object_key = "ml-models/image classifier v1.onnx"
    transport.objects[object_key] = (_TINY_ONNX_BYTES, "application/octet-stream")
    dest_path = tmp_path / "cache" / "image_classifier_v1.onnx"

    monkeypatch.setenv("SEVA_ENV", "production")
    monkeypatch.setenv("JWT_SECRET", "prod-jwt-secret-at-least-32-characters-long")
    monkeypatch.setenv("CORS_ORIGINS", "https://seva.example")
    monkeypatch.setenv("STORAGE_BACKEND", "supabase")
    monkeypatch.setenv("SUPABASE_URL", FAKE_SUPABASE_URL)
    monkeypatch.setenv("SUPABASE_SECRET_KEY", FAKE_SUPABASE_SECRET)
    monkeypatch.setenv("SUPABASE_STORAGE_BUCKET", FAKE_BUCKET)
    monkeypatch.setenv("CLASSIFIER_RUNTIME", "onnx")
    monkeypatch.setenv("CLASSIFIER_MODEL_OBJECT_KEY", object_key)
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(dest_path))
    monkeypatch.setenv("CLASSIFIER_MODEL_SHA256", _TINY_ONNX_SHA256)
    get_settings.cache_clear()

    backend = storage_module.SupabaseStorageBackend(
        base_url=FAKE_SUPABASE_URL,
        secret_key=FAKE_SUPABASE_SECRET,
        bucket=FAKE_BUCKET,
        transport=transport,
    )
    monkeypatch.setattr(storage_module, "get_storage_backend", lambda: backend)

    status = asyncio.run(classifier_module.ensure_classifier_ready())
    assert status.configured is True
    assert status.runtime == "onnx"
    assert dest_path.is_file()
    assert len(list(dest_path.parent.glob("*.tmp"))) == 0

    assert len(transport.requests) == 1
    req = transport.requests[0]
    assert req["method"] == "GET"
    assert req["path"] == f"/storage/v1/object/{FAKE_BUCKET}/ml-models/image%20classifier%20v1.onnx"
    assert req["headers"]["apikey"] == FAKE_SUPABASE_SECRET
    assert "authorization" not in req["headers"]

    prediction = classifier_module.predict(_make_rgb_jpeg((0, 255, 0)))
    assert prediction is not None
    assert prediction["predicted_category"] == "grains_rice"

    # Second bootstrap reuses the checksum-verified cached file with zero HTTP requests.
    status_again = asyncio.run(classifier_module.ensure_classifier_ready(force=True))
    assert status_again.configured is True
    assert len(transport.requests) == 1


def test_incorrect_checksum_rejects_local_and_remote_artifacts(tmp_path, monkeypatch):
    bad_file = tmp_path / "tampered.onnx"
    bad_file.write_bytes(_TINY_ONNX_BYTES)
    wrong_sha = "0" * 64

    monkeypatch.setenv("CLASSIFIER_RUNTIME", "onnx")
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(bad_file))
    monkeypatch.setenv("CLASSIFIER_MODEL_SHA256", wrong_sha)
    get_settings.cache_clear()

    assert classifier_module.classifier_status().configured is False
    assert classifier_module.predict(_make_rgb_jpeg((255, 0, 0))) is None
    assert not classifier_module.is_onnx_session_loaded()

    # Remote download with wrong checksum must clean up temp files and leave no destination artifact.
    classifier_module.reset_classifier_cache()
    transport = FakeSupabaseTransport()
    object_key = "ml-models/image_classifier_v1.onnx"
    transport.objects[object_key] = (_TINY_ONNX_BYTES, "application/octet-stream")
    remote_dest = tmp_path / "remote" / "image_classifier_v1.onnx"

    monkeypatch.setenv("STORAGE_BACKEND", "supabase")
    monkeypatch.setenv("SUPABASE_URL", FAKE_SUPABASE_URL)
    monkeypatch.setenv("SUPABASE_SECRET_KEY", FAKE_SUPABASE_SECRET)
    monkeypatch.setenv("SUPABASE_STORAGE_BUCKET", FAKE_BUCKET)
    monkeypatch.setenv("CLASSIFIER_MODEL_OBJECT_KEY", object_key)
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(remote_dest))
    monkeypatch.setenv("CLASSIFIER_MODEL_SHA256", wrong_sha)
    get_settings.cache_clear()

    backend = storage_module.SupabaseStorageBackend(
        base_url=FAKE_SUPABASE_URL,
        secret_key=FAKE_SUPABASE_SECRET,
        bucket=FAKE_BUCKET,
        transport=transport,
    )
    monkeypatch.setattr(storage_module, "get_storage_backend", lambda: backend)

    status = asyncio.run(classifier_module.ensure_classifier_ready())
    assert status.configured is False
    assert "SHA-256" in (status.reason or "")
    assert not remote_dest.exists()
    assert len(list(remote_dest.parent.glob("*.tmp"))) == 0


def test_missing_artifact_and_missing_onnxruntime_fallbacks(tmp_path, monkeypatch, client, donor_token):
    missing_file = tmp_path / "missing.onnx"
    monkeypatch.setenv("CLASSIFIER_RUNTIME", "onnx")
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(missing_file))
    get_settings.cache_clear()

    status = classifier_module.classifier_status()
    assert status.configured is False

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["classifier"] == "not_configured"

    resp = client.post(
        "/api/classify",
        files=[("image", ("p.jpg", _make_rgb_jpeg((255, 0, 0)), "image/jpeg"))],
        headers={"Authorization": f"Bearer {donor_token}"},
    )
    assert resp.status_code == 200
    assert resp.json() == {"status": "model_not_configured"}

    # Missing ONNX Runtime dependency fallback
    existing = tmp_path / "present.onnx"
    existing.write_bytes(_TINY_ONNX_BYTES)
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(existing))
    get_settings.cache_clear()
    monkeypatch.setattr(classifier_module, "_onnxruntime_available", lambda: False)

    status_no_ort = classifier_module.classifier_status()
    assert status_no_ort.configured is False
    assert "ONNX Runtime" in (status_no_ort.reason or "")
    assert classifier_module.predict(_make_rgb_jpeg((255, 0, 0))) is None


def test_session_caching_and_classify_endpoint_prediction(tmp_path, monkeypatch, client, donor_token):
    model_file = tmp_path / "cached.onnx"
    model_file.write_bytes(_TINY_ONNX_BYTES)

    monkeypatch.setenv("CLASSIFIER_RUNTIME", "onnx")
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(model_file))
    monkeypatch.setenv("CLASSIFIER_MODEL_SHA256", _TINY_ONNX_SHA256)
    get_settings.cache_clear()

    real_session_cls = ort.InferenceSession
    init_calls = 0

    def spy_inference_session(*args, **kwargs):
        nonlocal init_calls
        init_calls += 1
        return real_session_cls(*args, **kwargs)

    with patch("onnxruntime.InferenceSession", side_effect=spy_inference_session):
        for _ in range(3):
            resp = client.post(
                "/api/classify",
                files=[("image", ("item.jpg", _make_rgb_jpeg((255, 0, 0)), "image/jpeg"))],
                headers={"Authorization": f"Bearer {donor_token}"},
            )
            assert resp.status_code == 200
            body = resp.json()
            assert body["status"] == "ok"
            assert body["predicted_category"] == "clothing"
            assert isinstance(body["confidence"], float)
            assert len(body["top_alternatives"]) == 2

    assert init_calls == 1

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["classifier"] == "ok"


@pytest.mark.skipif(not _REAL_ONNX_PATH.is_file(), reason="Local exported ONNX artifact absent in CI")
def test_real_exported_onnx_checkpoint_loads_and_predicts(monkeypatch, client, donor_token):
    real_sha = storage_module.compute_file_sha256(_REAL_ONNX_PATH)
    monkeypatch.setenv("CLASSIFIER_RUNTIME", "onnx")
    monkeypatch.setenv("CLASSIFIER_MODEL_PATH", str(_REAL_ONNX_PATH))
    monkeypatch.setenv("CLASSIFIER_MODEL_SHA256", real_sha)
    get_settings.cache_clear()

    resp = client.post(
        "/api/classify",
        files=[("image", ("sample.jpg", _make_rgb_jpeg((200, 150, 90)), "image/jpeg"))],
        headers={"Authorization": f"Bearer {donor_token}"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["predicted_category"] in classifier_module.CLASSES
    assert 0.0 <= body["confidence"] <= 1.0
    assert len(body["top_alternatives"]) == 2
