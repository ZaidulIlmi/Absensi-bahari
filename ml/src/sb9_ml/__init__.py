"""Paket ML SD Bahari Muhammadiyah 9: deteksi wajah, liveness, embedding, enkripsi (F-08).

Backend memakai paket ini hanya lewat nama yang diekspor di sini (docs/ml/interface.md).
F-09: `enroll_samples` dan `best_similarity` untuk pendaftaran wajah guru.
F-10: `verify` untuk absen masuk guru.
Model: YuNet (deteksi), MiniFASNetV2 (liveness), SFace (embedding) — docs/ml/models.md, D-40.
"""

from __future__ import annotations

from sb9_ml.crypto import decrypt_embedding, encrypt_embedding, generate_key
from sb9_ml.engine import (
    Analysis,
    Face,
    analyze,
    check_liveness,
    compare,
    detect,
    detect_all,
    embed,
    engine,
    warm_up,
)
from sb9_ml.enroll import MAX_ENROLL_PHOTOS, MIN_ENROLL_PHOTOS, best_similarity, enroll_samples
from sb9_ml.errors import (
    DecryptionError,
    FaceError,
    FaceMismatchError,
    FaceTooSmallError,
    InconsistentFacesError,
    InvalidImageError,
    MultipleFacesError,
    NoFaceError,
    SpoofError,
)
from sb9_ml.image import MAX_IMAGE_SIDE, load_image
from sb9_ml.paths import models_dir
from sb9_ml.verify import Verification, verify

__version__ = "0.4.0"

__all__ = [
    "MAX_ENROLL_PHOTOS",
    "MAX_IMAGE_SIDE",
    "MIN_ENROLL_PHOTOS",
    "Analysis",
    "DecryptionError",
    "Face",
    "FaceError",
    "FaceMismatchError",
    "FaceTooSmallError",
    "InconsistentFacesError",
    "InvalidImageError",
    "MultipleFacesError",
    "NoFaceError",
    "SpoofError",
    "Verification",
    "__version__",
    "analyze",
    "best_similarity",
    "check_liveness",
    "compare",
    "decrypt_embedding",
    "detect",
    "detect_all",
    "embed",
    "encrypt_embedding",
    "engine",
    "enroll_samples",
    "generate_key",
    "load_image",
    "models_dir",
    "verify",
    "warm_up",
]
