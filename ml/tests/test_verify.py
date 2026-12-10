"""F-10: verifikasi wajah saat absen masuk (SB9-F-02, SB9-F-07, SB9-NF-02).

Urutan C200 UC-02 langkah 12: liveness dulu (≥ ambang), lalu cosine terhadap sampel tersimpan
(kemiripan tertinggi ≥ ambang). Ambang dari `school_settings` lewat pemanggil.
"""

from __future__ import annotations

import time

import pytest

import sb9_ml
from sb9_ml import FaceMismatchError, NoFaceError, SpoofError

LIVENESS = 0.50
FACE = 0.60


@pytest.fixture(scope="module")
def obama_samples(photo_bytes):
    return [sb9_ml.analyze(photo_bytes("obama_2005.jpg")).embedding]


def test_wajah_terdaftar_lolos_dengan_skor(photo_bytes, obama_samples):
    result = sb9_ml.verify(
        photo_bytes("obama_2012.jpg"),
        obama_samples,
        liveness_threshold=LIVENESS,
        face_threshold=FACE,
    )
    assert result.liveness >= LIVENESS
    assert result.similarity >= FACE
    assert result.face.score >= 0.9


def test_orang_lain_ditolak_wajah_tidak_cocok(photo_bytes, obama_samples):
    with pytest.raises(FaceMismatchError) as info:
        sb9_ml.verify(
            photo_bytes("biden_2021.jpg"),
            obama_samples,
            liveness_threshold=LIVENESS,
            face_threshold=FACE,
        )
    assert info.value.code == "face_mismatch"
    assert info.value.message == "Wajah tidak cocok dengan data induk terdaftar."
    assert info.value.similarity < FACE
    assert info.value.liveness >= LIVENESS


def test_foto_cetak_ditolak_sebelum_dicocokkan(photo_bytes, obama_samples):
    with pytest.raises(SpoofError) as info:
        sb9_ml.verify(
            photo_bytes("spoof_F1.jpg"),
            obama_samples,
            liveness_threshold=LIVENESS,
            face_threshold=FACE,
        )
    assert info.value.liveness < LIVENESS
    assert info.value.similarity is None  # tidak sampai tahap pencocokan


def test_tanpa_wajah_tetap_error_deteksi(obama_samples):
    import io

    from PIL import Image

    buffer = io.BytesIO()
    Image.new("RGB", (640, 480), (100, 100, 100)).save(buffer, format="JPEG")
    with pytest.raises(NoFaceError):
        sb9_ml.verify(
            buffer.getvalue(), obama_samples, liveness_threshold=LIVENESS, face_threshold=FACE
        )


def test_kemiripan_tertinggi_dari_beberapa_sampel(photo_bytes, obama_samples):
    biden = sb9_ml.analyze(photo_bytes("biden_2013.jpg")).embedding
    result = sb9_ml.verify(
        photo_bytes("obama_2012.jpg"),
        [biden, *obama_samples],
        liveness_threshold=LIVENESS,
        face_threshold=FACE,
    )
    assert result.similarity >= FACE


def test_ambang_wajah_lebih_ketat_menolak(photo_bytes, obama_samples):
    """Admin TU menaikkan ambang (F-07) → pasangan 0,83 ditolak pada ambang 0,90."""
    with pytest.raises(FaceMismatchError):
        sb9_ml.verify(
            photo_bytes("obama_2012.jpg"),
            obama_samples,
            liveness_threshold=LIVENESS,
            face_threshold=0.9,
        )


def test_tanpa_sampel_ditolak(photo_bytes):
    with pytest.raises(ValueError):
        sb9_ml.verify(
            photo_bytes("obama_2012.jpg"), [], liveness_threshold=LIVENESS, face_threshold=FACE
        )


def test_verifikasi_maksimal_3_detik(photo_bytes, obama_samples):
    """SB9-NF-02: pencocokan wajah ≤ 3 detik."""
    sb9_ml.warm_up()
    data = photo_bytes("obama_2012.jpg")
    start = time.perf_counter()
    sb9_ml.verify(data, obama_samples * 5, liveness_threshold=LIVENESS, face_threshold=FACE)
    assert time.perf_counter() - start <= 3.0
