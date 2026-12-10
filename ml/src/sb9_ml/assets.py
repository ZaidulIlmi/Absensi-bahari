"""Daftar file model ONNX dan foto uji beserta SHA-256 (F-08; docs/ml/models.md, evaluation.md).

Hanya pustaka standar, agar `python -m sb9_ml.download` bisa jalan sebelum dependensi lain siap.
Server (ONNX Runtime) dan browser (onnxruntime-web) memakai file yang sama persis (cek hash).
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

_ZOO = "https://huggingface.co/opencv/opencv_zoo/resolve/d4938dfc9d4ec5d098bfa33e98b3f3345a236586/models"
_WIKI = "https://upload.wikimedia.org/wikipedia/commons"
_SILENT_FACE = (
    "https://raw.githubusercontent.com/minivision-ai/Silent-Face-Anti-Spoofing/"
    "b6d5f04ad78778917853b25c778acef6d5626d15/images/sample"
)


class ModelFileError(RuntimeError):
    """File model/foto uji tidak ada atau isinya berbeda dari yang tercatat."""


@dataclass(frozen=True)
class Asset:
    filename: str
    url: str
    sha256: str
    license: str
    source: str


# SB9-F-02, SB9-F-07: tiga model ONNX (D-40). Lisensi MIT/Apache-2.0, boleh dipakai sekolah.
MODELS: dict[str, Asset] = {
    "detector": Asset(
        filename="face_detection_yunet_2023mar.onnx",
        url=f"{_ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx",
        sha256="8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
        license="MIT",
        source="OpenCV Zoo — YuNet (Shiqi Yu dkk.)",
    ),
    "recognizer": Asset(
        filename="face_recognition_sface_2021dec.onnx",
        url=f"{_ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx",
        sha256="0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
        license="Apache-2.0",
        source="OpenCV Zoo — SFace (Zhong dkk., 2021)",
    ),
    "liveness": Asset(
        filename="MiniFASNetV2.onnx",
        url="https://github.com/yakhyo/face-anti-spoofing/releases/download/weights/MiniFASNetV2.onnx",
        sha256="b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907",
        license="Apache-2.0",
        source="MiniFASNetV2 (Minivision Silent-Face-Anti-Spoofing), ekspor ONNX yakhyo",
    ),
}

_PD = "Public domain (karya pemerintah AS)"

# Foto uji (tidak di-commit), lihat docs/ml/evaluation.md.
TEST_DATA: dict[str, Asset] = {
    "biden_2013.jpg": Asset(
        "biden_2013.jpg",
        f"{_WIKI}/thumb/9/9a/Joe_Biden_official_portrait_2013_%28cropped%29_2.jpg/"
        "960px-Joe_Biden_official_portrait_2013_%28cropped%29_2.jpg",
        "37237d49070baa80c58935654d34d3fbaa71a3028b8c948e252084ba3bf8111c",
        _PD,
        "Wikimedia Commons: Joe Biden official portrait 2013 cropped.jpg",
    ),
    "biden_2021.jpg": Asset(
        "biden_2021.jpg",
        f"{_WIKI}/thumb/6/68/Joe_Biden_presidential_portrait.jpg/960px-Joe_Biden_presidential_portrait.jpg",
        "97b6d17c2fbee83aaf9e81b1bae81d52e711c52a9c89a2715e0e19b203922589",
        _PD,
        "Wikimedia Commons: Joe Biden presidential portrait.jpg",
    ),
    "obama_2005.jpg": Asset(
        "obama_2005.jpg",
        f"{_WIKI}/9/9d/Barack_Obama.jpg",
        "fde858d90f3922cf071832799b3ff9139dd0cd889d87cb6084fa754edf8268f2",
        _PD,
        "Wikimedia Commons: Barack Obama.jpg (potret Senat 2005)",
    ),
    "obama_2012.jpg": Asset(
        "obama_2012.jpg",
        f"{_WIKI}/thumb/8/8d/President_Barack_Obama.jpg/960px-President_Barack_Obama.jpg",
        "44b332991ff9ab23aac3c6389fe8abff53722941b40fe655aa46bff6db584638",
        _PD,
        "Wikimedia Commons: President Barack Obama.jpg",
    ),
    "harris_2017.jpg": Asset(
        "harris_2017.jpg",
        f"{_WIKI}/thumb/d/dd/Senator_Harris_official_senate_portrait.jpg/"
        "960px-Senator_Harris_official_senate_portrait.jpg",
        "26cee887e7c7bd0e5e2fd385c01c0abf3aae8388623c4621f2c2aa9d0cb9c3f0",
        _PD,
        "Wikimedia Commons: Senator Harris official senate portrait.jpg",
    ),
    "harris_2021.jpg": Asset(
        "harris_2021.jpg",
        f"{_WIKI}/thumb/4/41/Kamala_Harris_Vice_Presidential_Portrait.jpg/"
        "960px-Kamala_Harris_Vice_Presidential_Portrait.jpg",
        "22fd8e58884f35e04a237ecdc926dcf927f742c71552fe04a23472858ad166bf",
        _PD,
        "Wikimedia Commons: Kamala Harris Vice Presidential Portrait.jpg",
    ),
    "michelle_2013.jpg": Asset(
        "michelle_2013.jpg",
        f"{_WIKI}/thumb/4/4b/Michelle_Obama_2013_official_portrait.jpg/"
        "960px-Michelle_Obama_2013_official_portrait.jpg",
        "197a4440f457360ef71694a77e785ba5d0055879aa82da3129897ffb630a2443",
        _PD,
        "Wikimedia Commons: Michelle Obama 2013 official portrait.jpg",
    ),
    "pence_2017.jpg": Asset(
        "pence_2017.jpg",
        f"{_WIKI}/thumb/b/b9/Mike_Pence_official_Vice_Presidential_portrait.jpg/"
        "960px-Mike_Pence_official_Vice_Presidential_portrait.jpg",
        "18a9c868441bffab41b10289db1e11988baf11813e9c8d919c4c17ae5f0cb759",
        _PD,
        "Wikimedia Commons: Mike Pence official Vice Presidential portrait.jpg",
    ),
    "spoof_F1.jpg": Asset(
        "spoof_F1.jpg",
        f"{_SILENT_FACE}/image_F1.jpg",
        "4b11b5d7a8a8e4a88f5f16a5426a0a7692e39e5bb45bb03b4ebe5e1606336860",
        "Apache-2.0",
        "Silent-Face-Anti-Spoofing: image_F1.jpg (foto cetak difoto ulang)",
    ),
    "spoof_F2.jpg": Asset(
        "spoof_F2.jpg",
        f"{_SILENT_FACE}/image_F2.jpg",
        "fbbea73450ae9d9bb555c8ccac77bf39d234261fe3be4190e3ed2999690c485f",
        "Apache-2.0",
        "Silent-Face-Anti-Spoofing: image_F2.jpg (foto cetak difoto ulang)",
    ),
    "real_T1.jpg": Asset(
        "real_T1.jpg",
        f"{_SILENT_FACE}/image_T1.jpg",
        "f4455149f488f76205fdee5499ec5261d08ef6279a1cff7b778ea85405331e94",
        "Apache-2.0",
        "Silent-Face-Anti-Spoofing: image_T1.jpg (wajah asli)",
    ),
}


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_file(path: Path, sha256: str) -> Path:
    """Pastikan file ada dan SHA-256-nya sama dengan yang tercatat."""
    if not path.exists():
        raise ModelFileError(f"{path} tidak ditemukan. Jalankan: python -m sb9_ml.download")
    actual = sha256_of(path)
    if actual != sha256:
        raise ModelFileError(f"SHA-256 {path.name} berbeda: {actual} (seharusnya {sha256})")
    return path
