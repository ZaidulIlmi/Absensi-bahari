"""Pendaftaran wajah guru dari beberapa foto (F-09; SB9-F-09, SB9-F-02, SB9-F-07).

Beberapa sampel (3–5) membuat pencocokan saat absen lebih tahan terhadap perbedaan cahaya dan
sudut: saat absen dipakai kemiripan tertinggi terhadap semua sampel (`best_similarity`).
"""

from __future__ import annotations

import itertools
from collections.abc import Iterable, Sequence

import numpy as np

from sb9_ml.engine import Analysis, analyze, compare
from sb9_ml.errors import FaceError, InconsistentFacesError, SpoofError

MIN_ENROLL_PHOTOS = 3
MAX_ENROLL_PHOTOS = 5


def enroll_samples(
    photos: Sequence[bytes], *, liveness_threshold: float, face_threshold: float
) -> list[Analysis]:
    """SB9-F-09: periksa setiap foto (satu wajah, asli) dan pastikan semuanya orang yang sama.

    Error wajah membawa `photo` (nomor foto mulai 1). Ambang dari `school_settings`.
    """
    if not MIN_ENROLL_PHOTOS <= len(photos) <= MAX_ENROLL_PHOTOS:
        raise ValueError(f"Jumlah foto harus {MIN_ENROLL_PHOTOS} sampai {MAX_ENROLL_PHOTOS}")
    results: list[Analysis] = []
    for number, data in enumerate(photos, start=1):
        try:
            result = analyze(data)
            if result.liveness < liveness_threshold:
                raise SpoofError()
        except FaceError as error:
            error.photo = number
            raise
        results.append(result)
    for a, b in itertools.combinations(results, 2):
        if compare(a.embedding, b.embedding) < face_threshold:
            raise InconsistentFacesError()
    return results


def best_similarity(embedding: np.ndarray, samples: Iterable[np.ndarray]) -> float:
    """SB9-F-02: kemiripan tertinggi `embedding` terhadap sampel wajah tersimpan."""
    scores = [compare(embedding, sample) for sample in samples]
    if not scores:
        raise ValueError("Belum ada sampel wajah")
    return max(scores)
