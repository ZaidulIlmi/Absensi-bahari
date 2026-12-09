"""Paket ML SD Bahari Muhammadiyah 9: deteksi wajah, liveness, embedding.

F-00 hanya berisi kerangka. Fungsi `detect`, `check_liveness`, `embed`, `compare`
dibangun di F-08 dan ditulis antarmukanya di docs/ml/interface.md.
"""

from __future__ import annotations

import os
from pathlib import Path

__version__ = "0.1.0"

__all__ = ["__version__", "models_dir"]

# Folder ml/models/ (paket ini ada di ml/src/sb9_ml/).
_DEFAULT_MODELS_DIR = Path(__file__).resolve().parents[2] / "models"


def models_dir() -> Path:
    """Kembalikan folder file ONNX. SB9-NF-02: model dimuat sekali dari satu tempat.

    Bisa diganti lewat env `SB9_ML_MODELS_DIR` (mis. di server: /opt/sb9/models).
    """
    override = os.environ.get("SB9_ML_MODELS_DIR")
    if override:
        return Path(override)
    return _DEFAULT_MODELS_DIR
