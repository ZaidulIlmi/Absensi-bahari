"""Fixture bersama tes ML (F-08).

Model ONNX dan foto uji tidak di-commit. Unduh dulu (cek SHA-256 otomatis):

    python -m sb9_ml.download --test-data
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

DATA_DIR = Path(__file__).resolve().parent / "data"
FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


@pytest.fixture(scope="session")
def data_dir() -> Path:
    return DATA_DIR


@pytest.fixture(scope="session")
def photo():
    """Baca foto uji (RGB) lewat `sb9_ml.load_image`; gagal jelas bila belum diunduh."""
    import sb9_ml

    cache: dict[str, np.ndarray] = {}

    def _load(name: str) -> np.ndarray:
        if name not in cache:
            path = DATA_DIR / name
            if not path.exists():
                pytest.fail(f"{path} belum ada. Jalankan: python -m sb9_ml.download --test-data")
            cache[name] = sb9_ml.load_image(path.read_bytes())
        return cache[name]

    return _load


@pytest.fixture(scope="session")
def photo_bytes():
    def _read(name: str) -> bytes:
        path = DATA_DIR / name
        if not path.exists():
            pytest.fail(f"{path} belum ada. Jalankan: python -m sb9_ml.download --test-data")
        return path.read_bytes()

    return _read
