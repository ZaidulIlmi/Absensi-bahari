"""Fixture kesamaan ONNX Runtime Python ↔ onnxruntime-web (F-08, BUILD_PLAN bagian A).

Masukan dibuat dari rumus bilangan bulat (bukan acak) agar bisa dibuat ulang persis di JavaScript:
    nilai[i] = (i × A + B) mod 256   untuk indeks datar i
Keluaran yang dicatat: SFace 128 angka mentah, MiniFASNetV2 3 logit, dan untuk setiap keluaran YuNet
64 angka pertama + jumlah seluruh angka.

    python -m sb9_ml.parity --write   # tulis ulang ml/tests/fixtures/parity.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

from sb9_ml.engine import engine

# Selisih mutlak maksimum yang diterima antara Python dan browser (per angka).
PARITY_TOLERANCE = 1e-3
YUNET_HEAD = 64
FIXTURE = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "parity.json"

# (bentuk, A, B) per model.
FORMULAS = {
    "detector": ((1, 3, 640, 640), 37, 11),
    "recognizer": ((1, 3, 112, 112), 53, 7),
    "liveness": ((1, 3, 80, 80), 29, 3),
}


def inputs() -> dict[str, np.ndarray]:
    result = {}
    for key, (shape, a, b) in FORMULAS.items():
        index = np.arange(int(np.prod(shape)), dtype=np.int64)
        result[key] = ((index * a + b) % 256).astype(np.float32).reshape(shape)
    return result


def compute() -> dict[str, list[float]]:
    """Keluaran ONNX Runtime Python untuk `inputs()`, sebagai daftar angka per nama."""
    current = engine()
    tensors = inputs()
    outputs: dict[str, list[float]] = {}
    names = [o.name for o in current.detector.get_outputs()]
    for name, value in zip(
        names, current.detector.run(names, {"input": tensors["detector"]}), strict=True
    ):
        flat = value.reshape(-1).astype(np.float64)
        outputs[f"detector.{name}.head"] = flat[:YUNET_HEAD].tolist()
        outputs[f"detector.{name}.sum"] = [float(flat.sum())]
    recognizer = current.recognizer.run(None, {"data": tensors["recognizer"]})[0]
    outputs["recognizer.fc1"] = recognizer.reshape(-1).astype(np.float64).tolist()
    liveness = current.liveness.run(None, {"input": tensors["liveness"]})[0]
    outputs["liveness.output"] = liveness.reshape(-1).astype(np.float64).tolist()
    return outputs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Tulis fixture kesamaan Python ↔ browser")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args(argv)
    data = {
        "note": "Dibuat oleh python -m sb9_ml.parity --write (ONNX Runtime Python).",
        "tolerance": PARITY_TOLERANCE,
        "formulas": {k: {"shape": list(s), "a": a, "b": b} for k, (s, a, b) in FORMULAS.items()},
        "yunet_head": YUNET_HEAD,
        "outputs": compute(),
    }
    if args.write:
        FIXTURE.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
        print(f"ditulis: {FIXTURE}")
    else:
        print(json.dumps({k: v[:3] for k, v in data["outputs"].items()}, indent=1))
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
