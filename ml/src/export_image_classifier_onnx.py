"""Export the trained SEVA-AI MobileNetV2 v1 classifier to ONNX and verify
PyTorch-vs-ONNX parity on the validation split ONLY.

Honesty rules:
- Loads ONLY a real trained SEVA-AI checkpoint (never ImageNet-only weights).
- Evaluates parity on `split == "val"` from `ml/data/processed/labels.csv`.
  The held-out `test` split is NEVER touched here.
- Verifies that predicted classes and confidence scores match between PyTorch
  and ONNX Runtime (with pure PIL + NumPy preprocessing used by the backend).

CLI:
  ml/.venv/Scripts/python.exe ml/src/export_image_classifier_onnx.py --version v1
"""

from __future__ import annotations

import argparse
import csv
import datetime as _dt
import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np

ML_DIR = Path(__file__).resolve().parents[1]
PROCESSED_DIR = ML_DIR / "data" / "processed"
MODELS_DIR = ML_DIR / "models"

if str(ML_DIR / "src") not in sys.path:
    sys.path.insert(0, str(ML_DIR / "src"))

from predict_image import (  # noqa: E402
    CLASSES,
    IMAGENET_MEAN,
    IMAGENET_STD,
    INPUT_SIZE,
    TOP_ALTERNATIVES,
    load_model,
    preprocess,
)

ONNX_INPUT_NAME = "input"
ONNX_OUTPUT_NAME = "logits"
DEFAULT_OPSET = 18


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def preprocess_pil_numpy(image) -> np.ndarray:
    """Backend-equivalent PIL + NumPy preprocessing (no PyTorch/torchvision)."""
    from PIL import Image

    rgb = image.convert("RGB")
    resized = rgb.resize((INPUT_SIZE, INPUT_SIZE), Image.Resampling.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32) / 255.0
    mean = np.array(IMAGENET_MEAN, dtype=np.float32)
    std = np.array(IMAGENET_STD, dtype=np.float32)
    chw = np.transpose((arr - mean) / std, (2, 0, 1))
    return np.ascontiguousarray(chw[np.newaxis, :, :, :], dtype=np.float32)


def softmax_numpy(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits)
    exps = np.exp(shifted)
    return exps / np.sum(exps)


def export_onnx(
    weights_path: Path,
    onnx_path: Path,
    *,
    opset: int = DEFAULT_OPSET,
) -> dict:
    """Export the trained PyTorch MobileNetV2 checkpoint to a single-file ONNX model."""
    import onnx
    import torch

    if not weights_path.is_file():
        raise FileNotFoundError(f"Trained checkpoint not found: {weights_path}")

    onnx_path.parent.mkdir(parents=True, exist_ok=True)
    external_data_path = Path(f"{onnx_path}.data")
    if external_data_path.exists():
        external_data_path.unlink()

    model = load_model(weights_path, device="cpu")
    dummy_input = torch.randn(1, 3, INPUT_SIZE, INPUT_SIZE, dtype=torch.float32)

    torch.onnx.export(
        model,
        (dummy_input,),
        str(onnx_path),
        input_names=[ONNX_INPUT_NAME],
        output_names=[ONNX_OUTPUT_NAME],
        dynamic_axes={
            ONNX_INPUT_NAME: {0: "batch"},
            ONNX_OUTPUT_NAME: {0: "batch"},
        },
        opset_version=opset,
        do_constant_folding=True,
        external_data=False,
    )

    if external_data_path.exists():
        raise RuntimeError(
            f"Unexpected external ONNX data file created at {external_data_path}; "
            "expected a single self-contained ONNX artifact."
        )

    model_proto = onnx.load(str(onnx_path))
    onnx.checker.check_model(model_proto)

    return {
        "weights_path": str(weights_path),
        "weights_size_bytes": weights_path.stat().st_size,
        "weights_sha256": sha256_file(weights_path),
        "onnx_path": str(onnx_path),
        "onnx_size_bytes": onnx_path.stat().st_size,
        "onnx_sha256": sha256_file(onnx_path),
        "opset_version": opset,
        "input_name": ONNX_INPUT_NAME,
        "output_name": ONNX_OUTPUT_NAME,
        "classes": list(CLASSES),
    }


def load_validation_rows(limit: int | None = None) -> list[tuple[Path, str]]:
    labels_path = PROCESSED_DIR / "labels.csv"
    if not labels_path.is_file():
        raise FileNotFoundError(f"Validation labels CSV not found: {labels_path}")
    rows: list[tuple[Path, str]] = []
    with labels_path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            # Strict split guard: validation split only, NEVER touch test split.
            if row["split"] != "val":
                continue
            rows.append((PROCESSED_DIR / row["image_path"], row["label"]))
            if limit is not None and len(rows) >= limit:
                break
    if not rows:
        raise RuntimeError("No validation rows found in labels.csv")
    return rows


def verify_parity(
    weights_path: Path,
    onnx_path: Path,
    *,
    max_val_images: int | None = None,
    prob_tolerance: float = 1e-4,
) -> dict:
    """Compare PyTorch vs ONNX Runtime outputs across validation images."""
    import onnxruntime as ort
    import torch
    from PIL import Image

    torch_model = load_model(weights_path, device="cpu")
    session_opts = ort.SessionOptions()
    session_opts.intra_op_num_threads = 1
    session_opts.inter_op_num_threads = 1
    ort_session = ort.InferenceSession(
        str(onnx_path),
        sess_options=session_opts,
        providers=["CPUExecutionProvider"],
    )

    val_rows = load_validation_rows(limit=max_val_images)
    seen_predicted_classes: set[str] = set()
    seen_ground_truth_classes: set[str] = set()

    max_logit_diff = 0.0
    max_prob_diff = 0.0
    max_preprocess_diff = 0.0
    class_mismatches = 0
    top_alt_mismatches = 0

    for image_path, label in val_rows:
        seen_ground_truth_classes.add(label)
        raw_bytes = image_path.read_bytes()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            torch_tensor = preprocess(img)
            numpy_tensor = preprocess_pil_numpy(img)

        prep_diff = float(np.max(np.abs(torch_tensor.numpy() - numpy_tensor)))
        max_preprocess_diff = max(max_preprocess_diff, prep_diff)

        with torch.no_grad():
            torch_logits = torch_model(torch_tensor)[0].numpy()
        ort_logits = ort_session.run([ONNX_OUTPUT_NAME], {ONNX_INPUT_NAME: numpy_tensor})[0][0]

        logit_diff = float(np.max(np.abs(torch_logits - ort_logits)))
        max_logit_diff = max(max_logit_diff, logit_diff)

        torch_probs = softmax_numpy(torch_logits)
        ort_probs = softmax_numpy(ort_logits)
        prob_diff = float(np.max(np.abs(torch_probs - ort_probs)))
        max_prob_diff = max(max_prob_diff, prob_diff)

        torch_order = np.argsort(-torch_probs, kind="stable")
        ort_order = np.argsort(-ort_probs, kind="stable")

        torch_idx = int(torch_order[0])
        ort_idx = int(ort_order[0])
        seen_predicted_classes.add(CLASSES[ort_idx])

        if torch_idx != ort_idx or CLASSES[torch_idx] != CLASSES[ort_idx]:
            class_mismatches += 1
        if [int(i) for i in torch_order[:TOP_ALTERNATIVES]] != [
            int(i) for i in ort_order[:TOP_ALTERNATIVES]
        ]:
            top_alt_mismatches += 1

    all_five_classes_mapped = (
        seen_ground_truth_classes == set(CLASSES)
        and seen_predicted_classes == set(CLASSES)
    )
    parity_ok = (
        class_mismatches == 0
        and max_prob_diff <= prob_tolerance
        and all_five_classes_mapped
    )
    return {
        "split": "val",
        "images_checked": len(val_rows),
        "classes": list(CLASSES),
        "ground_truth_classes_seen": sorted(seen_ground_truth_classes),
        "predicted_classes_seen": sorted(seen_predicted_classes),
        "all_five_classes_mapped": all_five_classes_mapped,
        "class_mismatches": class_mismatches,
        "top_k_order_mismatches": top_alt_mismatches,
        "max_preprocess_abs_diff": round(max_preprocess_diff, 8),
        "max_logit_abs_diff": round(max_logit_diff, 8),
        "max_probability_abs_diff": round(max_prob_diff, 8),
        "probability_tolerance": prob_tolerance,
        "parity_passed": parity_ok,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Export SEVA-AI classifier to ONNX and verify validation parity")
    parser.add_argument("--version", type=str, default="v1")
    parser.add_argument("--opset", type=int, default=DEFAULT_OPSET)
    parser.add_argument("--max-val-images", type=int, default=None)
    parser.add_argument("--tolerance", type=float, default=1e-4)
    parser.add_argument("--skip-parity", action="store_true")
    args = parser.parse_args()

    weights_path = MODELS_DIR / f"image_classifier_{args.version}.pt"
    onnx_path = MODELS_DIR / f"image_classifier_{args.version}.onnx"
    manifest_path = MODELS_DIR / f"image_classifier_{args.version}_onnx_metadata.json"

    export_info = export_onnx(weights_path, onnx_path, opset=args.opset)
    parity_info = None
    if not args.skip_parity:
        parity_info = verify_parity(
            weights_path,
            onnx_path,
            max_val_images=args.max_val_images,
            prob_tolerance=args.tolerance,
        )

    manifest = {
        "exported_at": _dt.datetime.now(_dt.timezone.utc).isoformat(),
        "version": args.version,
        "export": {
            "weights_filename": weights_path.name,
            "weights_size_bytes": export_info["weights_size_bytes"],
            "weights_sha256": export_info["weights_sha256"],
            "onnx_filename": onnx_path.name,
            "onnx_size_bytes": export_info["onnx_size_bytes"],
            "onnx_sha256": export_info["onnx_sha256"],
            "opset_version": export_info["opset_version"],
            "input_name": export_info["input_name"],
            "output_name": export_info["output_name"],
            "classes": export_info["classes"],
            "input_size": INPUT_SIZE,
            "normalization": {
                "mean": list(IMAGENET_MEAN),
                "std": list(IMAGENET_STD),
            },
        },
        "validation_parity": parity_info,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2))

    if parity_info is not None and not parity_info["parity_passed"]:
        print("ERROR: PyTorch vs ONNX parity check failed!", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
