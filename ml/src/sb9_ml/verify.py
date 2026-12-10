"""Verifikasi wajah saat absen masuk guru (F-10; SB9-F-02, SB9-F-07, SB9-NF-02).

Urutan sesuai C200 UC-02 langkah 12: liveness dulu, lalu kemiripan tertinggi terhadap sampel
tersimpan. Ambang dari `school_settings` lewat pemanggil (AGENTS.md 6.2).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from sb9_ml.engine import Face, analyze
from sb9_ml.enroll import best_similarity
from sb9_ml.errors import FaceMismatchError, SpoofError


@dataclass(frozen=True)
class Verification:
    face: Face
    liveness: float
    similarity: float


def verify(
    data: bytes,
    samples: Sequence[np.ndarray],
    *,
    liveness_threshold: float,
    face_threshold: float,
) -> Verification:
    """SB9-F-02/F-07: satu foto absen → lolos, atau `SpoofError` / `FaceMismatchError`.

    Error yang dilempar membawa skor yang sudah dihitung (`liveness`, `similarity`) untuk log.
    """
    if not samples:
        raise ValueError("Belum ada sampel wajah")
    result = analyze(data)
    if result.liveness < liveness_threshold:
        error = SpoofError()
        error.liveness = result.liveness
        raise error
    similarity = best_similarity(result.embedding, samples)
    if similarity < face_threshold:
        error = FaceMismatchError()
        error.liveness, error.similarity = result.liveness, similarity
        raise error
    return Verification(face=result.face, liveness=result.liveness, similarity=similarity)
