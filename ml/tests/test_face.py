"""F-08: deteksi, liveness, embedding, pencocokan (SB9-F-02, SB9-F-07, SB9-NF-02).

Data uji (lihat docs/ml/evaluation.md):
- potret resmi domain publik (Wikimedia Commons): Biden 2013/2021, Obama 2005/2012,
  Harris 2017/2021, Michelle Obama 2013, Pence 2017;
- contoh Silent-Face-Anti-Spoofing (Apache-2.0): image_F1/F2 = foto cetak difoto ulang (palsu),
  image_T1 = wajah asli di depan kamera.
"""

from __future__ import annotations

import itertools
import time

import numpy as np
import pytest
from PIL import Image

import sb9_ml
from sb9_ml import (
    Face,
    FaceTooSmallError,
    InvalidImageError,
    MultipleFacesError,
    NoFaceError,
)

FACE_THRESHOLD = (
    0.60  # C200 SB9-F-02: cosine similarity ≥ 0,60 (di aplikasi dibaca dari school_settings)
)
LIVENESS_THRESHOLD = 0.50  # C200 SB9-F-07: skor liveness ≥ 0,50
MAX_SECONDS = 3.0  # C200 SB9-NF-02: pencocokan wajah ≤ 3 detik

SAME_PERSON = [
    ("biden_2013.jpg", "biden_2021.jpg"),
    ("obama_2005.jpg", "obama_2012.jpg"),
    ("harris_2017.jpg", "harris_2021.jpg"),
]
ONE_PER_PERSON = [
    "biden_2021.jpg",
    "obama_2012.jpg",
    "harris_2021.jpg",
    "michelle_2013.jpg",
    "pence_2017.jpg",
]
DIFFERENT_PEOPLE = list(itertools.combinations(ONE_PER_PERSON, 2))


def side_by_side(a: np.ndarray, b: np.ndarray, height: int = 480) -> np.ndarray:
    """Gabungkan dua foto berdampingan (dua wajah dalam satu gambar)."""

    def fit(img: np.ndarray) -> np.ndarray:
        h, w = img.shape[:2]
        return np.asarray(Image.fromarray(img).resize((round(w * height / h), height)))

    return np.concatenate([fit(a), fit(b)], axis=1)


# --- gambar ------------------------------------------------------------------------------------


def test_load_image_rgb_uint8_dan_mengikuti_exif(photo_bytes):
    image = sb9_ml.load_image(photo_bytes("real_T1.jpg"))
    assert image.dtype == np.uint8
    assert image.ndim == 3 and image.shape[2] == 3
    # File disimpan 640×480 dengan tag EXIF "putar"; foto aslinya berdiri.
    assert image.shape[:2] == (640, 480)


def test_load_image_memperkecil_gambar_besar():
    big = Image.new("RGB", (4000, 3000), (120, 130, 140))
    import io

    buffer = io.BytesIO()
    big.save(buffer, format="JPEG")
    image = sb9_ml.load_image(buffer.getvalue())
    assert max(image.shape[:2]) == sb9_ml.MAX_IMAGE_SIDE


def test_load_image_menolak_gambar_raksasa(monkeypatch):
    """Gambar dengan piksel terlalu banyak ditolak sebelum di-decode."""
    import io

    import sb9_ml.image

    monkeypatch.setattr(sb9_ml.image, "MAX_PIXELS", 100)
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20)).save(buffer, format="PNG")
    with pytest.raises(InvalidImageError):
        sb9_ml.load_image(buffer.getvalue())


@pytest.mark.parametrize("data", [b"", b"bukan gambar", b"\x89PNG\r\n\x1a\n" + b"\x00" * 20])
def test_load_image_menolak_bukan_gambar(data):
    with pytest.raises(InvalidImageError) as info:
        sb9_ml.load_image(data)
    assert info.value.code == "invalid_image"
    assert info.value.message == "Gambar tidak bisa dibaca. Ambil ulang foto wajah."


# --- deteksi -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "image",
    [
        np.full((480, 640, 3), 128, dtype=np.uint8),
        np.random.default_rng(7).integers(0, 256, (480, 640, 3), dtype=np.uint8),
    ],
    ids=["abu-abu-polos", "derau-acak"],
)
def test_0_wajah_ditolak(image):
    with pytest.raises(NoFaceError) as info:
        sb9_ml.detect(image)
    assert info.value.code == "no_face"
    assert "Wajah tidak terdeteksi" in info.value.message


def test_2_wajah_ditolak(photo):
    image = side_by_side(photo("biden_2021.jpg"), photo("harris_2021.jpg"))
    assert len(sb9_ml.detect_all(image)) == 2
    with pytest.raises(MultipleFacesError) as info:
        sb9_ml.detect(image)
    assert info.value.code == "multiple_faces"
    assert info.value.count == 2
    assert "lebih dari satu wajah" in info.value.message


def test_satu_wajah_dengan_kotak_dan_5_titik(photo):
    image = photo("biden_2021.jpg")
    face = sb9_ml.detect(image)
    assert isinstance(face, Face)
    h, w = image.shape[:2]
    x1, y1, x2, y2 = face.box
    assert 0 <= x1 < x2 <= w and 0 <= y1 < y2 <= h
    assert face.score >= 0.9
    right_eye, left_eye, nose, mouth_right, mouth_left = face.landmarks
    assert right_eye[0] < left_eye[0]  # mata kanan subjek ada di kiri gambar
    assert right_eye[1] < nose[1] < mouth_right[1]
    assert mouth_right[0] < mouth_left[0]
    for x, y in face.landmarks:
        assert x1 <= x <= x2 and y1 <= y <= y2


def test_wajah_terlalu_kecil_ditolak(photo):
    tiny = np.asarray(Image.fromarray(photo("biden_2021.jpg")).resize((96, 120)))
    with pytest.raises(FaceTooSmallError) as info:
        sb9_ml.detect(tiny)
    assert info.value.code == "face_too_small"


# --- embedding dan pencocokan ------------------------------------------------------------------


def test_embedding_128_dimensi_ternormalisasi(photo):
    image = photo("biden_2021.jpg")
    vector = sb9_ml.embed(image, sb9_ml.detect(image))
    assert vector.shape == (128,)
    assert vector.dtype == np.float32
    assert np.linalg.norm(vector) == pytest.approx(1.0, abs=1e-5)


def test_compare_foto_yang_sama_bernilai_1(photo):
    image = photo("obama_2012.jpg")
    vector = sb9_ml.embed(image, sb9_ml.detect(image))
    assert sb9_ml.compare(vector, vector) == pytest.approx(1.0, abs=1e-5)


def test_compare_simetris_dan_memeriksa_bentuk():
    rng = np.random.default_rng(1)
    a, b = rng.normal(size=128).astype(np.float32), rng.normal(size=128).astype(np.float32)
    assert sb9_ml.compare(a, b) == pytest.approx(sb9_ml.compare(b, a))
    assert -1.0 <= sb9_ml.compare(a, b) <= 1.0
    with pytest.raises(ValueError):
        sb9_ml.compare(a, np.zeros(64, dtype=np.float32))
    with pytest.raises(ValueError):
        sb9_ml.compare(a, np.zeros(128, dtype=np.float32))


def _vector(photo, name: str) -> np.ndarray:
    image = photo(name)
    return sb9_ml.embed(image, sb9_ml.detect(image))


@pytest.mark.parametrize(("a", "b"), SAME_PERSON, ids=lambda n: n.split(".")[0])
def test_orang_sama_similarity_minimal_060(photo, a, b):
    """BUILD_PLAN F-08: dua foto orang yang sama → similarity ≥ 0,60 (SB9-F-02)."""
    assert sb9_ml.compare(_vector(photo, a), _vector(photo, b)) >= FACE_THRESHOLD


@pytest.mark.parametrize(("a", "b"), DIFFERENT_PEOPLE, ids=lambda n: n.split("_")[0])
def test_orang_berbeda_similarity_di_bawah_060(photo, a, b):
    """BUILD_PLAN F-08: orang berbeda → similarity < 0,60 (SB9-F-02)."""
    assert sb9_ml.compare(_vector(photo, a), _vector(photo, b)) < FACE_THRESHOLD


# --- liveness ----------------------------------------------------------------------------------


@pytest.mark.parametrize("name", ["spoof_F1.jpg", "spoof_F2.jpg"])
def test_foto_cetak_ditolak_liveness(photo, name):
    """BUILD_PLAN F-08: foto cetak/layar ditolak liveness (SB9-F-07, skor < 0,50)."""
    image = photo(name)
    score = sb9_ml.check_liveness(image, sb9_ml.detect(image))
    assert 0.0 <= score < LIVENESS_THRESHOLD


def test_wajah_asli_lolos_liveness(photo):
    image = photo("real_T1.jpg")
    score = sb9_ml.check_liveness(image, sb9_ml.detect(image))
    assert LIVENESS_THRESHOLD <= score <= 1.0


# --- satu langkah lengkap dan waktu ------------------------------------------------------------


def test_analyze_mengembalikan_wajah_liveness_dan_embedding(photo_bytes):
    result = sb9_ml.analyze(photo_bytes("real_T1.jpg"))
    assert isinstance(result.face, Face)
    assert result.liveness >= LIVENESS_THRESHOLD
    assert result.embedding.shape == (128,)


def test_analyze_menolak_dua_wajah(photo):
    import io

    buffer = io.BytesIO()
    Image.fromarray(side_by_side(photo("obama_2012.jpg"), photo("pence_2017.jpg"))).save(
        buffer, format="JPEG"
    )
    with pytest.raises(MultipleFacesError):
        sb9_ml.analyze(buffer.getvalue())


def test_model_dimuat_sekali():
    """Model dimuat sekali lalu dipakai ulang (BUILD_PLAN: bukan per permintaan)."""
    sb9_ml.warm_up()
    assert sb9_ml.engine() is sb9_ml.engine()


def test_waktu_proses_maksimal_3_detik_di_cpu(photo_bytes):
    """SB9-NF-02: decode + deteksi + liveness + embedding + compare ≤ 3 detik (CPU)."""
    sb9_ml.warm_up()
    data = photo_bytes("biden_2021.jpg")
    reference = sb9_ml.analyze(photo_bytes("biden_2013.jpg")).embedding
    durations = []
    for _ in range(5):
        start = time.perf_counter()
        result = sb9_ml.analyze(data)
        sb9_ml.compare(result.embedding, reference)
        durations.append(time.perf_counter() - start)
    assert max(durations) <= MAX_SECONDS
