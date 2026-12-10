"""Membaca foto wajah dari byte (JPEG/PNG/WebP) menjadi larik RGB (F-08).

Foto hanya ada di memori selama diproses dan tidak pernah disimpan (SB9-NF-05, SB9-D-06).
"""

from __future__ import annotations

import io
import warnings

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from sb9_ml.errors import InvalidImageError

# Sisi terpanjang setelah dibaca. Kamera HP 12 MP diperkecil agar proses ≤ 3 detik (SB9-NF-02);
# wajah selfie tetap ratusan piksel.
MAX_IMAGE_SIDE = 1280
# Tolak gambar raksasa sebelum di-decode (bom dekompresi).
MAX_PIXELS = 50_000_000


def load_image(data: bytes) -> np.ndarray:
    """Byte foto → larik `uint8` (tinggi, lebar, 3) RGB, orientasi EXIF sudah diterapkan."""
    if not data:
        raise InvalidImageError()
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                if image.width * image.height > MAX_PIXELS:
                    raise InvalidImageError()
                image = ImageOps.exif_transpose(image).convert("RGB")
                if max(image.size) > MAX_IMAGE_SIDE:
                    image.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE), Image.Resampling.BILINEAR)
                return np.asarray(image, dtype=np.uint8).copy()
    except InvalidImageError:
        raise
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombWarning,
        Image.DecompressionBombError,
    ) as error:
        raise InvalidImageError() from error
