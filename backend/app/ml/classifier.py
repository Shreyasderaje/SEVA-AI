"""SEVA-AI image classifier wrapper (ONNX Runtime CPU in production, PyTorch optional).

Production runs CPU-only ONNX Runtime against the exported five-class
MobileNetV2 artifact downloaded from private Supabase Storage and verified via
SHA-256. Development/tests also retain optional PyTorch compatibility and the
honest `model_not_configured` fallback whenever weights, checksums, or runtimes
are unavailable. No fabricated predictions are ever returned.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from io import BytesIO
import logging
from pathlib import Path
import sys
import threading
import time
import weakref

from app.core.config import BACKEND_DIR, get_settings
from app.core.constants import CLASSIFIER_CLASSES
from app.services import storage as storage_service

logger = logging.getLogger("seva")

PROJECT_ROOT = BACKEND_DIR.parent
ML_SRC_DIR = PROJECT_ROOT / "ml" / "src"

CLASSES: tuple[str, ...] = tuple(code for code, _ in CLASSIFIER_CLASSES)
INPUT_SIZE = 224
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)
TOP_ALTERNATIVES = 3

_TRANSIENT_FAILURE_COOLDOWN_SECONDS = 30.0


@dataclass(frozen=True)
class ClassifierStatus:
    configured: bool
    weights_path: Path
    reason: str | None = None
    runtime: str | None = None


@dataclass(frozen=True)
class _CachedOnnxSession:
    cache_key: tuple[str, int, int, str]
    session: object
    input_name: str
    output_name: str


_SESSION_LOCK = threading.Lock()
_cached_onnx: _CachedOnnxSession | None = None
_verified_checksums: dict[tuple[str, int, int], str] = {}
_last_bootstrap_failure: tuple[str, float, bool] | None = None
_loop_locks: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = (
    weakref.WeakKeyDictionary()
)


def _get_bootstrap_lock() -> asyncio.Lock:
    loop = asyncio.get_running_loop()
    lock = _loop_locks.get(loop)
    if lock is None:
        lock = asyncio.Lock()
        _loop_locks[loop] = lock
    return lock


def reset_classifier_cache() -> None:
    """Clear cached ONNX session, checksum state, and failure backoff (for tests)."""
    global _cached_onnx, _last_bootstrap_failure
    with _SESSION_LOCK:
        _cached_onnx = None
        _verified_checksums.clear()
        _last_bootstrap_failure = None


def _canonical_classes() -> tuple[str, ...]:
    """Import the canonical class list from ml/src (lazily, without torch)."""
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "seva_predict_image", ML_SRC_DIR / "predict_image.py"
    )
    if spec is None or spec.loader is None:  # pragma: no cover — layout changed
        raise RuntimeError("ml/src/predict_image.py not found")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return tuple(module.CLASSES)


def _torch_available() -> bool:
    try:
        import torch  # noqa: F401
        import torchvision  # noqa: F401

        return True
    except ImportError:
        return False


def _onnxruntime_available() -> bool:
    try:
        import numpy  # noqa: F401
        import onnxruntime  # noqa: F401

        return True
    except ImportError:
        return False


def _file_fingerprint(path: Path) -> tuple[str, int, int]:
    st = path.stat()
    return (str(path.resolve()), st.st_size, st.st_mtime_ns)


def _verify_file_sha256(path: Path, expected_sha256: str) -> bool:
    normalized = expected_sha256.strip().lower()
    if not normalized:
        return True
    fp = _file_fingerprint(path)
    with _SESSION_LOCK:
        cached = _verified_checksums.get(fp)
    if cached is not None:
        return cached == normalized

    actual = storage_service.compute_file_sha256(path)
    with _SESSION_LOCK:
        _verified_checksums[fp] = actual
    return actual == normalized


def is_onnx_session_loaded() -> bool:
    with _SESSION_LOCK:
        return _cached_onnx is not None


def _load_onnx_session(
    model_path: Path,
    expected_sha256: str | None = None,
) -> _CachedOnnxSession:
    """Return a cached CPU ONNX Runtime session, verifying checksum before loading."""
    global _cached_onnx
    import onnxruntime as ort  # noqa: PLC0415

    if not model_path.is_file():
        raise FileNotFoundError(f"ONNX model artifact not found at {model_path}")

    normalized_sha = expected_sha256.strip().lower() if expected_sha256 else ""
    fp = _file_fingerprint(model_path)
    cache_key = (*fp, normalized_sha)

    with _SESSION_LOCK:
        if _cached_onnx is not None and _cached_onnx.cache_key == cache_key:
            return _cached_onnx

    if normalized_sha and not _verify_file_sha256(model_path, normalized_sha):
        raise storage_service.ChecksumMismatchError(
            "ONNX model artifact failed SHA-256 verification"
        )

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    session = ort.InferenceSession(
        str(model_path),
        sess_options=opts,
        providers=["CPUExecutionProvider"],
    )

    inputs = session.get_inputs()
    outputs = session.get_outputs()
    if not inputs or not outputs:
        raise ValueError("ONNX model must define at least one input and output")
    out_shape = outputs[0].shape
    if len(out_shape) >= 2 and isinstance(out_shape[-1], int) and out_shape[-1] != len(CLASSES):
        raise ValueError(
            f"ONNX model output dimension {out_shape[-1]} does not match {len(CLASSES)} SEVA classes"
        )

    loaded = _CachedOnnxSession(
        cache_key=cache_key,
        session=session,
        input_name=inputs[0].name,
        output_name=outputs[0].name,
    )
    with _SESSION_LOCK:
        # Re-check in case another thread loaded concurrently while we created session.
        if _cached_onnx is not None and _cached_onnx.cache_key == cache_key:
            return _cached_onnx
        _cached_onnx = loaded
        return loaded


def preprocess_image_bytes(image_bytes: bytes):
    """Preprocess encoded image bytes to NCHW float32 tensor matching MobileNetV2."""
    import numpy as np  # noqa: PLC0415
    from PIL import Image  # noqa: PLC0415

    with Image.open(BytesIO(image_bytes)) as pil_image:
        rgb = pil_image.convert("RGB")
        resized = rgb.resize((INPUT_SIZE, INPUT_SIZE), Image.Resampling.BILINEAR)
        arr = np.asarray(resized, dtype=np.float32) / 255.0

    mean = np.array(IMAGENET_MEAN, dtype=np.float32)
    std = np.array(IMAGENET_STD, dtype=np.float32)
    chw = np.transpose((arr - mean) / std, (2, 0, 1))
    return np.ascontiguousarray(chw[np.newaxis, :, :, :], dtype=np.float32)


def _softmax(logits):
    import numpy as np  # noqa: PLC0415

    shifted = logits - np.max(logits)
    exps = np.exp(shifted)
    return exps / np.sum(exps)


def _predict_onnx_bytes(
    image_bytes: bytes,
    model_path: Path,
    *,
    expected_sha256: str | None = None,
    top_alternatives: int = TOP_ALTERNATIVES,
) -> dict:
    import numpy as np  # noqa: PLC0415

    cached = _load_onnx_session(model_path, expected_sha256=expected_sha256)
    tensor = preprocess_image_bytes(image_bytes)
    raw_outputs = cached.session.run(
        [cached.output_name],
        {cached.input_name: tensor},
    )
    logits = np.asarray(raw_outputs[0], dtype=np.float32)[0]
    if logits.shape[0] != len(CLASSES):
        raise ValueError(
            f"Unexpected classifier output size {logits.shape[0]} (expected {len(CLASSES)})"
        )

    probabilities = _softmax(logits)
    order = np.argsort(-probabilities, kind="stable")
    top = order[: max(1, top_alternatives)]
    predicted_index = int(order[0])
    alternatives = [
        {
            "category": CLASSES[int(i)],
            "probability": round(float(probabilities[int(i)]), 4),
        }
        for i in top[1:]
    ]
    return {
        "predicted_category": CLASSES[predicted_index],
        "confidence": round(float(probabilities[predicted_index]), 4),
        "top_alternatives": alternatives,
    }


def _weights_file() -> Path:
    return get_settings().classifier_weights_file


def _torch_status(path: Path) -> ClassifierStatus:
    if not path.is_file():
        return ClassifierStatus(
            configured=False,
            weights_path=path,
            reason="trained weights file not found at the configured path",
            runtime="torch",
        )
    if not _torch_available():
        return ClassifierStatus(
            configured=False,
            weights_path=path,
            reason="weights exist but PyTorch/torchvision are not installed in this environment",
            runtime="torch",
        )
    return ClassifierStatus(
        configured=True,
        weights_path=path,
        reason=None,
        runtime="torch",
    )


def _onnx_status(
    path: Path,
    *,
    expected_sha256: str = "",
    object_key: str = "",
    is_development: bool = True,
) -> ClassifierStatus:
    if not _onnxruntime_available():
        return ClassifierStatus(
            configured=False,
            weights_path=path,
            reason="ONNX Runtime is not installed in this environment",
            runtime="onnx",
        )
    if object_key and not is_development and not expected_sha256:
        return ClassifierStatus(
            configured=False,
            weights_path=path,
            reason="CLASSIFIER_MODEL_SHA256 is required for remote artifacts outside development",
            runtime="onnx",
        )
    if not path.is_file():
        return ClassifierStatus(
            configured=False,
            weights_path=path,
            reason="ONNX model file not found at the configured path",
            runtime="onnx",
        )
    if expected_sha256:
        try:
            if not _verify_file_sha256(path, expected_sha256):
                return ClassifierStatus(
                    configured=False,
                    weights_path=path,
                    reason="ONNX model failed SHA-256 checksum verification",
                    runtime="onnx",
                )
        except OSError:
            return ClassifierStatus(
                configured=False,
                weights_path=path,
                reason="ONNX model file could not be read",
                runtime="onnx",
            )
    return ClassifierStatus(
        configured=True,
        weights_path=path,
        reason=None,
        runtime="onnx",
    )


def classifier_status(weights_file: Path | None = None) -> ClassifierStatus:
    """Why the classifier can or cannot run right now (no secrets logged)."""
    settings = get_settings()
    if weights_file is not None:
        if weights_file.suffix.lower() == ".onnx":
            try:
                sha = settings.classifier_model_sha256_effective
            except RuntimeError:
                sha = ""
            return _onnx_status(weights_file, expected_sha256=sha)
        return _torch_status(weights_file)

    try:
        runtime = settings.classifier_runtime_effective
    except RuntimeError as exc:
        return ClassifierStatus(
            configured=False,
            weights_path=settings.classifier_weights_file,
            reason=str(exc),
            runtime="invalid",
        )

    if runtime == "disabled":
        return ClassifierStatus(
            configured=False,
            weights_path=settings.classifier_weights_file,
            reason="classifier disabled via configuration",
            runtime="disabled",
        )

    if runtime == "onnx":
        try:
            expected_sha = settings.classifier_model_sha256_effective
        except RuntimeError as exc:
            return ClassifierStatus(
                configured=False,
                weights_path=settings.classifier_model_file,
                reason=str(exc),
                runtime="onnx",
            )
        return _onnx_status(
            settings.classifier_model_file,
            expected_sha256=expected_sha,
            object_key=settings.classifier_model_object_key.strip(),
            is_development=settings.is_development,
        )

    return _torch_status(settings.classifier_weights_file)


async def ensure_classifier_ready(*, force: bool = False) -> ClassifierStatus:
    """Ensure remote ONNX model (if configured) is downloaded, verified, and cached."""
    global _last_bootstrap_failure
    settings = get_settings()

    try:
        runtime = settings.classifier_runtime_effective
    except RuntimeError as exc:
        logger.warning("Classifier disabled due to invalid configuration: %s", exc)
        return classifier_status()

    if runtime != "onnx":
        return classifier_status()

    if not _onnxruntime_available():
        return classifier_status()

    try:
        expected_sha = settings.classifier_model_sha256_effective
    except RuntimeError as exc:
        logger.warning("Classifier disabled due to invalid checksum setting: %s", exc)
        return classifier_status()

    model_path = settings.classifier_model_file
    object_key = settings.classifier_model_object_key.strip()

    if object_key and not settings.is_development and not expected_sha:
        logger.warning(
            "Classifier disabled: CLASSIFIER_MODEL_SHA256 must be set for remote model artifacts outside development"
        )
        return classifier_status()

    async with _get_bootstrap_lock():
        if not force and _last_bootstrap_failure is not None:
            reason, failed_at, retryable = _last_bootstrap_failure
            if not retryable or (time.monotonic() - failed_at) < _TRANSIENT_FAILURE_COOLDOWN_SECONDS:
                return ClassifierStatus(
                    configured=False,
                    weights_path=model_path,
                    reason=reason,
                    runtime="onnx",
                )

        if object_key:
            try:
                await storage_service.download_private_artifact(
                    object_key,
                    model_path,
                    expected_sha256=expected_sha or None,
                )
            except storage_service.ChecksumMismatchError:
                msg = "ONNX model artifact failed SHA-256 verification"
                logger.error("Classifier artifact rejected: %s", msg)
                _last_bootstrap_failure = (msg, time.monotonic(), False)
                return ClassifierStatus(
                    configured=False,
                    weights_path=model_path,
                    reason=msg,
                    runtime="onnx",
                )
            except FileNotFoundError:
                msg = "ONNX model artifact not found in private storage"
                logger.warning("Classifier skipped: %s", msg)
                _last_bootstrap_failure = (msg, time.monotonic(), True)
                return ClassifierStatus(
                    configured=False,
                    weights_path=model_path,
                    reason=msg,
                    runtime="onnx",
                )
            except (
                storage_service.InvalidStoragePathError,
                storage_service.StorageUnavailableError,
            ) as exc:
                msg = f"Classifier artifact download unavailable ({type(exc).__name__})"
                logger.warning("%s", msg)
                _last_bootstrap_failure = (msg, time.monotonic(), True)
                return ClassifierStatus(
                    configured=False,
                    weights_path=model_path,
                    reason=msg,
                    runtime="onnx",
                )
            except Exception as exc:  # noqa: BLE001 — keep API healthy on bootstrap glitch
                msg = f"Classifier bootstrap failed ({type(exc).__name__})"
                logger.warning("%s", msg)
                _last_bootstrap_failure = (msg, time.monotonic(), True)
                return ClassifierStatus(
                    configured=False,
                    weights_path=model_path,
                    reason=msg,
                    runtime="onnx",
                )

        status = _onnx_status(
            model_path,
            expected_sha256=expected_sha,
            object_key=object_key,
            is_development=settings.is_development,
        )
        if not status.configured:
            return status

        try:
            import anyio  # noqa: PLC0415

            await anyio.to_thread.run_sync(
                lambda: _load_onnx_session(model_path, expected_sha256=expected_sha or None)
            )
            _last_bootstrap_failure = None
        except Exception as exc:  # noqa: BLE001
            msg = f"Failed to initialize ONNX classifier session ({type(exc).__name__})"
            logger.warning("%s", msg)
            reset_classifier_cache()
            _last_bootstrap_failure = (msg, time.monotonic(), False)
            return ClassifierStatus(
                configured=False,
                weights_path=model_path,
                reason=msg,
                runtime="onnx",
            )

        return status


def predict(image_bytes: bytes) -> dict | None:
    """Run inference. Returns None when the model is not configured (the caller
    maps that to the documented `model_not_configured` response)."""
    settings = get_settings()
    status = classifier_status()
    if not status.configured:
        logger.info("classify skipped: %s", status.reason)
        return None

    if status.runtime == "onnx":
        try:
            expected_sha = settings.classifier_model_sha256_effective
            return _predict_onnx_bytes(
                image_bytes,
                status.weights_path,
                expected_sha256=expected_sha or None,
            )
        except Exception as exc:  # noqa: BLE001 — fallback cleanly, never fake predictions
            logger.warning("ONNX classification failed (%s)", type(exc).__name__)
            return None

    # Lazy, path-based import of the canonical PyTorch module (optional dev fallback).
    sys.path.insert(0, str(ML_SRC_DIR))
    try:
        from predict_image import ModelNotConfiguredError, predict_bytes  # noqa: PLC0415
    except ImportError as exc:  # pragma: no cover — defensive
        logger.warning("classifier runtime unavailable: %s", exc)
        return None

    try:
        return predict_bytes(image_bytes, status.weights_path)
    except ModelNotConfiguredError:
        logger.info("classify skipped: weights file disappeared")
        return None
