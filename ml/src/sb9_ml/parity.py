"""Fixture kesamaan ONNX Runtime Python ↔ onnxruntime-web (F-08, BUILD_PLAN bagian A).

Masukan dibuat dari rumus bilangan bulat (bukan acak) agar bisa dibuat ulang persis di JavaScript:
    nilai[i] = (i × A + B) mod 256   untuk indeks datar i
Keluaran yang dicatat: SFace 128 angka mentah, MiniFASNetV2 3 logit, dan untuk setiap keluaran YuNet
64 angka pertama + jumlah seluruh angka. F-11: `pipeline` = hasil lengkap Python (kotak, titik,
liveness, embedding) untuk beberapa foto uji, pembanding pipeline browser.

    python -m sb9_ml.parity --write       # tulis ulang ml/tests/fixtures/parity.json
    python -m sb9_ml.parity --write-rgb   # F-11: piksel foto uji untuk tes pipeline browser
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

from sb9_ml.engine import engine
from sb9_ml.image import load_image

# Selisih mutlak maksimum yang diterima antara Python dan browser (per angka).
PARITY_TOLERANCE = 1e-3
YUNET_HEAD = 64
FIXTURE = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "parity.json"
TEST_DATA = Path(__file__).resolve().parents[2] / "tests" / "data"
# F-11: foto uji yang hasil pipeline Python-nya dicatat untuk dibandingkan dengan pipeline browser
# (frontend/src/ml). obama_2005 juga dipakai sebagai sampel wajah terdaftar di tes offline.
PIPELINE_PHOTOS = (
    "obama_2005.jpg",
    "obama_2012.jpg",
    "biden_2021.jpg",
    "real_T1.jpg",
    "spoof_F1.jpg",
)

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


def pipeline() -> dict[str, dict]:
    """F-11: kotak, 5 titik, liveness, embedding Python untuk setiap foto `PIPELINE_PHOTOS`."""
    current = engine()
    result = {}
    for name in PIPELINE_PHOTOS:
        image = load_image((TEST_DATA / name).read_bytes())
        face = current.detect(image)
        result[name] = {
            "size": [int(image.shape[1]), int(image.shape[0])],
            "box": [round(v, 3) for v in face.box],
            "landmarks": [[round(x, 3), round(y, 3)] for x, y in face.landmarks],
            "score": round(face.score, 5),
            "liveness": round(current.check_liveness(image, face), 6),
            "embedding": [round(float(v), 7) for v in current.embed(image, face)],
        }
    return result


def write_rgb(folder: Path = TEST_DATA) -> list[Path]:
    """F-11: piksel RGB hasil `load_image` (Pillow + EXIF) untuk setiap `PIPELINE_PHOTOS`.

    Tes pipeline browser (frontend/src/ml/engine.test.ts) memakai piksel yang sama persis, sehingga
    perbedaan hanya berasal dari pipeline, bukan dari pembaca JPEG. Disimpan `<nama>.rgb` (tanpa
    header; ukuran ada di fixture `pipeline[nama].size`).
    """
    written = []
    for name in PIPELINE_PHOTOS:
        image = load_image((TEST_DATA / name).read_bytes())
        target = folder / (Path(name).stem + ".rgb")
        target.write_bytes(image.tobytes())
        written.append(target)
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Tulis fixture kesamaan Python ↔ browser")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--write-rgb", action="store_true", help="tulis piksel foto uji (*.rgb)")
    args = parser.parse_args(argv)
    if args.write_rgb:
        for path in write_rgb():
            print(f"ditulis: {path}")
    data = {
        "note": "Dibuat oleh python -m sb9_ml.parity --write (ONNX Runtime Python).",
        "tolerance": PARITY_TOLERANCE,
        "formulas": {k: {"shape": list(s), "a": a, "b": b} for k, (s, a, b) in FORMULAS.items()},
        "yunet_head": YUNET_HEAD,
        "outputs": compute(),
        "pipeline": pipeline(),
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
