"""Mesin wajah: deteksi YuNet, liveness MiniFASNetV2, embedding SFace (F-08, D-40).

Pra-pemrosesan ditulis dengan numpy + Pillow (tanpa OpenCV) agar bisa ditiru persis di browser
(onnxruntime-web, F-11). Rinciannya ada di docs/ml/models.md.
"""

from __future__ import annotations

import functools
import os
from dataclasses import dataclass

import numpy as np
import onnxruntime as ort
from PIL import Image

from sb9_ml.assets import MODELS, verify_file
from sb9_ml.errors import FaceTooSmallError, MultipleFacesError, NoFaceError
from sb9_ml.image import load_image
from sb9_ml.paths import models_dir

# --- konstanta pra-pemrosesan (harus sama dengan versi browser) --------------------------------
# F-18 (SB9-NF-02, SB9-NF-04): thread per inferensi. Bawaan ONNX Runtime = satu per inti CPU, yang
# membuat beberapa absen bersamaan saling berebut (22 inti: 1 foto 230 ms, 8 bersamaan 550 ms).
# 2 thread tanpa spinning: 90 ms dan 155 ms. Atur dengan SB9_ML_THREADS (1–64). Lihat D-52.
DEFAULT_THREADS = 2
MAX_THREADS = 64

DETECT_SIZE = 640  # YuNet 2023mar: masukan tetap 1×3×640×640, BGR 0–255
DETECT_STRIDES = (8, 16, 32)
SCORE_THRESHOLD = 0.9  # ambang skor wajah YuNet (bawaan demo OpenCV Zoo)
NMS_THRESHOLD = 0.3
MIN_FACE_PX = 64  # tinggi kotak wajah minimal pada gambar yang dibaca
LIVENESS_SIZE = 80  # MiniFASNetV2: 1×3×80×80, BGR 0–255, potongan 2,7× kotak wajah
LIVENESS_SCALE = 2.7
LIVENESS_REAL_INDEX = 1  # keluaran softmax [palsu-2D, asli, palsu-3D]
EMBED_SIZE = 112  # SFace: 1×3×112×112, RGB 0–255, wajah diluruskan dengan 5 titik
EMBED_DIM = 128
# Titik acuan wajah lurus 112×112 (sama dengan OpenCV FaceRecognizerSF::alignCrop).
ALIGN_TEMPLATE = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float64,
)


@dataclass(frozen=True)
class Face:
    """Satu wajah: kotak (x1, y1, x2, y2), skor deteksi, 5 titik (mata kanan, mata kiri, hidung,
    sudut mulut kanan, sudut mulut kiri) dalam koordinat gambar."""

    box: tuple[float, float, float, float]
    score: float
    landmarks: tuple[tuple[float, float], ...]


@dataclass(frozen=True)
class Analysis:
    face: Face
    liveness: float
    embedding: np.ndarray


def session_options() -> ort.SessionOptions:
    """Opsi sesi ONNX: `SB9_ML_THREADS` thread per inferensi (bawaan 2), tanpa spinning."""
    raw = os.environ.get("SB9_ML_THREADS", str(DEFAULT_THREADS))
    try:
        threads = int(raw)
    except ValueError:
        threads = 0
    if not 1 <= threads <= MAX_THREADS:
        raise ValueError(f"SB9_ML_THREADS harus angka 1–{MAX_THREADS}, bukan {raw!r}")
    options = ort.SessionOptions()
    options.log_severity_level = 3
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    # thread yang menunggu tidak memutar CPU: CPU dipakai permintaan lain di server yang sama
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    return options


def _session(key: str) -> ort.InferenceSession:
    asset = MODELS[key]
    path = verify_file(models_dir() / asset.filename, asset.sha256)
    return ort.InferenceSession(str(path), session_options(), providers=["CPUExecutionProvider"])


def _iou(box: np.ndarray, others: np.ndarray) -> np.ndarray:
    x1 = np.maximum(box[0], others[:, 0])
    y1 = np.maximum(box[1], others[:, 1])
    x2 = np.minimum(box[2], others[:, 2])
    y2 = np.minimum(box[3], others[:, 3])
    inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    area = (box[2] - box[0]) * (box[3] - box[1])
    areas = (others[:, 2] - others[:, 0]) * (others[:, 3] - others[:, 1])
    return inter / np.maximum(area + areas - inter, 1e-9)


def _nms(boxes: np.ndarray, scores: np.ndarray, threshold: float) -> list[int]:
    order = list(np.argsort(-scores))
    keep: list[int] = []
    while order:
        best = order.pop(0)
        keep.append(int(best))
        if order:
            rest = np.array(order)
            order = list(rest[_iou(boxes[best], boxes[rest]) <= threshold])
    return keep


def similarity_transform(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """Matriks 2×3 (putar + skala + geser) yang memetakan `src` ke `dst` (Umeyama, 1991)."""
    src_mean, dst_mean = src.mean(axis=0), dst.mean(axis=0)
    src_c, dst_c = src - src_mean, dst - dst_mean
    cov = dst_c.T @ src_c / len(src)
    u, s, vt = np.linalg.svd(cov)
    d = np.ones(2)
    if np.linalg.det(cov) < 0:
        d[-1] = -1
    rotation = u @ np.diag(d) @ vt
    scale = (s * d).sum() / src_c.var(axis=0).sum()
    translation = dst_mean - scale * rotation @ src_mean
    return np.hstack([scale * rotation, translation[:, None]])


class FaceEngine:
    """Ketiga model dimuat sekali (BUILD_PLAN: bukan per permintaan, agar ≤ 3 detik)."""

    def __init__(self) -> None:
        self.detector = _session("detector")
        self.recognizer = _session("recognizer")
        self.liveness = _session("liveness")
        self._detector_outputs = [o.name for o in self.detector.get_outputs()]

    # -- deteksi --------------------------------------------------------------------------------

    @staticmethod
    def detector_input(image: np.ndarray) -> tuple[np.ndarray, float]:
        """Perkecil/perbesar sisi terpanjang jadi 640, isi sisa kanan/bawah dengan hitam, BGR."""
        h, w = image.shape[:2]
        scale = DETECT_SIZE / max(h, w)
        new_w, new_h = max(1, round(w * scale)), max(1, round(h * scale))
        resized = np.asarray(
            Image.fromarray(image).resize((new_w, new_h), Image.Resampling.BILINEAR)
        )
        canvas = np.zeros((DETECT_SIZE, DETECT_SIZE, 3), dtype=np.float32)
        canvas[:new_h, :new_w] = resized
        return canvas[:, :, ::-1].transpose(2, 0, 1)[None].copy(), scale

    def detect_all(self, image: np.ndarray) -> list[Face]:
        """SB9-F-02: semua wajah dengan skor ≥ `SCORE_THRESHOLD`, skor tertinggi dulu."""
        blob, scale = self.detector_input(image)
        values = dict(
            zip(
                self._detector_outputs,
                self.detector.run(self._detector_outputs, {"input": blob}),
                strict=True,
            )
        )
        boxes, scores, points = [], [], []
        for stride in DETECT_STRIDES:
            cols = DETECT_SIZE // stride
            cls = np.clip(values[f"cls_{stride}"][0, :, 0], 0, 1)
            obj = np.clip(values[f"obj_{stride}"][0, :, 0], 0, 1)
            score = np.sqrt(cls * obj)
            index = np.nonzero(score >= SCORE_THRESHOLD)[0]
            if index.size == 0:
                continue
            row, col = (index // cols).astype(np.float32), (index % cols).astype(np.float32)
            bbox = values[f"bbox_{stride}"][0, index]
            kps = values[f"kps_{stride}"][0, index]
            cx, cy = (col + bbox[:, 0]) * stride, (row + bbox[:, 1]) * stride
            bw, bh = np.exp(bbox[:, 2]) * stride, np.exp(bbox[:, 3]) * stride
            boxes.append(np.stack([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2], axis=1))
            px = (kps[:, 0::2] + col[:, None]) * stride
            py = (kps[:, 1::2] + row[:, None]) * stride
            points.append(np.stack([px, py], axis=2))
            scores.append(score[index])
        if not boxes:
            return []
        all_boxes = np.concatenate(boxes) / scale
        all_points = np.concatenate(points) / scale
        all_scores = np.concatenate(scores)
        h, w = image.shape[:2]
        faces = []
        for i in _nms(all_boxes, all_scores, NMS_THRESHOLD):
            x1, y1, x2, y2 = all_boxes[i]
            box = (
                max(0.0, float(x1)),
                max(0.0, float(y1)),
                min(float(w), float(x2)),
                min(float(h), float(y2)),
            )
            landmarks = tuple((float(x), float(y)) for x, y in all_points[i])
            faces.append(Face(box=box, score=float(all_scores[i]), landmarks=landmarks))
        return faces

    def detect(self, image: np.ndarray) -> Face:
        """SB9-F-02: tepat satu wajah yang cukup besar; selain itu error berbahasa Indonesia."""
        faces = self.detect_all(image)
        if not faces:
            raise NoFaceError()
        if len(faces) > 1:
            raise MultipleFacesError(len(faces))
        face = faces[0]
        if face.box[3] - face.box[1] < MIN_FACE_PX:
            raise FaceTooSmallError()
        return face

    # -- liveness -------------------------------------------------------------------------------

    @staticmethod
    def liveness_input(image: np.ndarray, face: Face) -> np.ndarray:
        """Potongan 2,7× kotak wajah (dibatasi tepi gambar) → 80×80 BGR (Silent-Face)."""
        src_h, src_w = image.shape[:2]
        x, y = int(face.box[0]), int(face.box[1])
        box_w, box_h = int(face.box[2] - face.box[0]), int(face.box[3] - face.box[1])
        scale = min((src_h - 1) / box_h, (src_w - 1) / box_w, LIVENESS_SCALE)
        new_w, new_h = box_w * scale, box_h * scale
        center_x, center_y = x + box_w / 2, y + box_h / 2
        x1 = max(0, int(center_x - new_w / 2))
        y1 = max(0, int(center_y - new_h / 2))
        x2 = min(src_w - 1, int(center_x + new_w / 2))
        y2 = min(src_h - 1, int(center_y + new_h / 2))
        crop = Image.fromarray(image[y1 : y2 + 1, x1 : x2 + 1])
        resized = np.asarray(
            crop.resize((LIVENESS_SIZE, LIVENESS_SIZE), Image.Resampling.BILINEAR),
            dtype=np.float32,
        )
        return resized[:, :, ::-1].transpose(2, 0, 1)[None].copy()

    def check_liveness(self, image: np.ndarray, face: Face) -> float:
        """SB9-F-07: peluang wajah asli (0–1). Ambang (≥ 0,50) dibaca pemanggil dari pengaturan."""
        logits = self.liveness.run(None, {"input": self.liveness_input(image, face)})[0][0]
        exp = np.exp(logits - logits.max())
        return float(exp[LIVENESS_REAL_INDEX] / exp.sum())

    # -- embedding ------------------------------------------------------------------------------

    @staticmethod
    def embed_input(image: np.ndarray, face: Face) -> np.ndarray:
        """Luruskan wajah dengan 5 titik ke acuan 112×112 (interpolasi bilinear), RGB 0–255."""
        matrix = similarity_transform(np.array(face.landmarks, dtype=np.float64), ALIGN_TEMPLATE)
        inverse = np.linalg.inv(np.vstack([matrix, [0, 0, 1]]))[:2]
        aligned = Image.fromarray(image).transform(
            (EMBED_SIZE, EMBED_SIZE),
            Image.Transform.AFFINE,
            data=tuple(inverse.ravel()),
            resample=Image.Resampling.BILINEAR,
        )
        return np.asarray(aligned, dtype=np.float32).transpose(2, 0, 1)[None].copy()

    def embed(self, image: np.ndarray, face: Face) -> np.ndarray:
        """SB9-F-02: vektor 128 dimensi ternormalisasi (panjang 1), `float32`."""
        output = self.recognizer.run(None, {"data": self.embed_input(image, face)})[0][0]
        vector = output.astype(np.float32)
        return vector / np.linalg.norm(vector)


@functools.cache
def engine() -> FaceEngine:
    """Satu `FaceEngine` untuk seluruh proses (dimuat saat pertama dipakai atau `warm_up()`)."""
    return FaceEngine()


def warm_up() -> None:
    """Muat model sekarang (dipanggil backend saat mulai, agar permintaan pertama cepat)."""
    engine()


def detect_all(image: np.ndarray) -> list[Face]:
    return engine().detect_all(image)


def detect(image: np.ndarray) -> Face:
    """SB9-F-02: tepat satu wajah; `NoFaceError` / `MultipleFacesError` / `FaceTooSmallError`."""
    return engine().detect(image)


def check_liveness(image: np.ndarray, face: Face) -> float:
    """SB9-F-07: skor liveness 0–1 (asli ≥ ambang `school_settings.liveness_threshold`)."""
    return engine().check_liveness(image, face)


def embed(image: np.ndarray, face: Face) -> np.ndarray:
    """SB9-F-02: embedding SFace 128 dimensi ternormalisasi."""
    return engine().embed(image, face)


def compare(a: np.ndarray, b: np.ndarray) -> float:
    """SB9-F-02: cosine similarity (−1..1); cocok bila ≥ `school_settings.face_threshold`."""
    va = np.asarray(a, dtype=np.float64).reshape(-1)
    vb = np.asarray(b, dtype=np.float64).reshape(-1)
    if va.shape != (EMBED_DIM,) or vb.shape != (EMBED_DIM,):
        raise ValueError(f"Embedding harus {EMBED_DIM} angka")
    na, nb = np.linalg.norm(va), np.linalg.norm(vb)
    if not (np.isfinite(na) and np.isfinite(nb)) or na == 0 or nb == 0:
        raise ValueError("Embedding kosong atau tidak valid")
    return float(np.clip(va @ vb / (na * nb), -1.0, 1.0))


def analyze(data: bytes) -> Analysis:
    """Satu langkah untuk backend: baca foto → tepat satu wajah → liveness → embedding."""
    image = load_image(data)
    current = engine()
    face = current.detect(image)
    return Analysis(
        face=face,
        liveness=current.check_liveness(image, face),
        embedding=current.embed(image, face),
    )
