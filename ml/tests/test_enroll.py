"""F-09: pendaftaran wajah guru dari beberapa foto (SB9-F-09, SB9-F-02, SB9-F-07).

Setiap foto wajib satu wajah asli (liveness ≥ ambang), dan semua foto harus orang yang sama
(cosine antar-foto ≥ ambang). Ambang dikirim pemanggil dari `school_settings`.
"""

from __future__ import annotations

import numpy as np
import pytest

import sb9_ml
from sb9_ml import InconsistentFacesError, MultipleFacesError, NoFaceError, SpoofError

LIVENESS = 0.50
FACE = 0.60


def test_tiga_foto_orang_sama_menghasilkan_tiga_embedding(photo_bytes):
    photos = [photo_bytes(n) for n in ("obama_2005.jpg", "obama_2012.jpg", "obama_2012.jpg")]
    result = sb9_ml.enroll_samples(photos, liveness_threshold=LIVENESS, face_threshold=FACE)
    assert len(result) == 3
    for item in result:
        assert item.embedding.shape == (128,)
        assert item.liveness >= LIVENESS


def test_foto_orang_berbeda_ditolak(photo_bytes):
    photos = [photo_bytes(n) for n in ("biden_2021.jpg", "biden_2013.jpg", "harris_2021.jpg")]
    with pytest.raises(InconsistentFacesError) as info:
        sb9_ml.enroll_samples(photos, liveness_threshold=LIVENESS, face_threshold=FACE)
    assert info.value.code == "faces_inconsistent"
    assert "bukan orang yang sama" in info.value.message


def test_foto_cetak_ditolak_dengan_nomor_foto(photo_bytes):
    photos = [photo_bytes(n) for n in ("real_T1.jpg", "spoof_F1.jpg", "real_T1.jpg")]
    with pytest.raises(SpoofError) as info:
        sb9_ml.enroll_samples(photos, liveness_threshold=LIVENESS, face_threshold=FACE)
    assert info.value.code == "liveness_failed"
    assert info.value.photo == 2
    assert "foto atau layar" in info.value.message


def test_error_wajah_membawa_nomor_foto(photo_bytes):
    import io

    from PIL import Image

    blank = io.BytesIO()
    Image.new("RGB", (640, 480), (128, 128, 128)).save(blank, format="JPEG")
    photos = [photo_bytes("real_T1.jpg"), photo_bytes("real_T1.jpg"), blank.getvalue()]
    with pytest.raises(NoFaceError) as info:
        sb9_ml.enroll_samples(photos, liveness_threshold=LIVENESS, face_threshold=FACE)
    assert info.value.photo == 3


def test_ambang_liveness_dari_pemanggil(photo_bytes):
    """Ambang lebih tinggi (diatur Admin TU) bisa menolak wajah yang lolos di ambang bawaan."""
    photos = [photo_bytes("obama_2005.jpg")] * 3  # liveness ±0,90
    with pytest.raises(SpoofError):
        sb9_ml.enroll_samples(photos, liveness_threshold=0.95, face_threshold=FACE)


@pytest.mark.parametrize("count", [0, 1, 2, 6])
def test_jumlah_foto_harus_3_sampai_5(photo_bytes, count):
    with pytest.raises(ValueError, match="3 sampai 5"):
        sb9_ml.enroll_samples(
            [photo_bytes("real_T1.jpg")] * count, liveness_threshold=LIVENESS, face_threshold=FACE
        )


def test_multiple_faces_tetap_membawa_jumlah(photo_bytes):
    import io

    from PIL import Image

    left = Image.open(io.BytesIO(photo_bytes("biden_2021.jpg"))).resize((400, 500))
    right = Image.open(io.BytesIO(photo_bytes("pence_2017.jpg"))).resize((400, 500))
    canvas = Image.new("RGB", (800, 500))
    canvas.paste(left, (0, 0))
    canvas.paste(right, (400, 0))
    two = io.BytesIO()
    canvas.save(two, format="JPEG")
    photos = [two.getvalue(), photo_bytes("biden_2021.jpg"), photo_bytes("biden_2021.jpg")]
    with pytest.raises(MultipleFacesError) as info:
        sb9_ml.enroll_samples(photos, liveness_threshold=LIVENESS, face_threshold=FACE)
    assert info.value.photo == 1
    assert info.value.count == 2


def test_best_similarity_mengambil_nilai_tertinggi():
    rng = np.random.default_rng(5)
    target = rng.normal(size=128).astype(np.float32)
    samples = [rng.normal(size=128).astype(np.float32), target * 2, -target]
    assert sb9_ml.best_similarity(target, samples) == pytest.approx(1.0, abs=1e-6)
    assert sb9_ml.best_similarity(target, [-target]) == pytest.approx(-1.0, abs=1e-6)
    with pytest.raises(ValueError):
        sb9_ml.best_similarity(target, [])
