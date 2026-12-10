"""Cetak angka evaluasi F-08 untuk docs/ml/evaluation.md (bukan bagian tes otomatis).

    python scripts/evaluate.py

Mengukur: skor deteksi, cosine similarity semua pasangan foto uji, skor liveness, dan waktu proses
per langkah (CPU, rata-rata dan maksimum dari 20 kali setelah model dimuat).
"""

from __future__ import annotations

import itertools
import platform
import statistics
import time
from pathlib import Path

import onnxruntime as ort

import sb9_ml
from sb9_ml.engine import FaceEngine

DATA = Path(__file__).resolve().parents[1] / "tests" / "data"
PEOPLE = {
    "biden": ["biden_2013.jpg", "biden_2021.jpg"],
    "obama": ["obama_2005.jpg", "obama_2012.jpg"],
    "harris": ["harris_2017.jpg", "harris_2021.jpg"],
    "michelle": ["michelle_2013.jpg"],
    "pence": ["pence_2017.jpg"],
}
LIVENESS = ["spoof_F1.jpg", "spoof_F2.jpg", "real_T1.jpg"]


def timed(fn, runs=20):
    values = []
    for _ in range(runs):
        start = time.perf_counter()
        result = fn()
        values.append(time.perf_counter() - start)
    return result, statistics.mean(values), max(values)


def main() -> None:
    print(
        f"CPU: {platform.processor()} | Python {platform.python_version()} | ORT {ort.__version__}"
    )
    start = time.perf_counter()
    FaceEngine()
    print(f"Muat 3 model (dingin, termasuk cek SHA-256): {time.perf_counter() - start:.3f} s")
    sb9_ml.warm_up()

    vectors, detections = {}, {}
    for files in PEOPLE.values():
        for name in files:
            image = sb9_ml.load_image((DATA / name).read_bytes())
            face = sb9_ml.detect(image)
            detections[name] = face
            vectors[name] = sb9_ml.embed(image, face)
            h = face.box[3] - face.box[1]
            print(f"deteksi {name:18s} skor {face.score:.3f}  tinggi wajah {h:.0f} px")

    print("\nOrang sama (harus ≥ 0,60):")
    for files in PEOPLE.values():
        for a, b in itertools.combinations(files, 2):
            print(f"  {a:18s} {b:18s} {sb9_ml.compare(vectors[a], vectors[b]):.4f}")
    print("\nOrang berbeda (harus < 0,60), semua pasangan lintas orang:")
    different = []
    names = [n for files in PEOPLE.values() for n in files]
    for a, b in itertools.combinations(names, 2):
        if a.split("_")[0] != b.split("_")[0]:
            score = sb9_ml.compare(vectors[a], vectors[b])
            different.append(score)
            print(f"  {a:18s} {b:18s} {score:.4f}")
    mean = statistics.mean(different)
    print(f"  jumlah {len(different)}, maks {max(different):.4f}, rata {mean:.4f}")

    print("\nLiveness (asli harus ≥ 0,50):")
    for name in LIVENESS:
        image = sb9_ml.load_image((DATA / name).read_bytes())
        face = sb9_ml.detect(image)
        print(f"  {name:14s} {sb9_ml.check_liveness(image, face):.4f}")
    print("Liveness potret resmi (foto digital asli, bukan foto ulang):")
    for name in names:
        image = sb9_ml.load_image((DATA / name).read_bytes())
        print(f"  {name:18s} {sb9_ml.check_liveness(image, detections[name]):.4f}")

    data = (DATA / "biden_2021.jpg").read_bytes()
    image, t_load, m_load = timed(lambda: sb9_ml.load_image(data))
    face, t_det, m_det = timed(lambda: sb9_ml.detect(image))
    _, t_live, m_live = timed(lambda: sb9_ml.check_liveness(image, face))
    vec, t_emb, m_emb = timed(lambda: sb9_ml.embed(image, face))
    _, t_cmp, m_cmp = timed(lambda: sb9_ml.compare(vec, vectors["biden_2013.jpg"]))
    _, t_all, m_all = timed(lambda: sb9_ml.analyze(data))
    print("\nWaktu (20 kali, foto 960×1200):")
    for label, mean, peak in [
        ("baca foto", t_load, m_load),
        ("deteksi", t_det, m_det),
        ("liveness", t_live, m_live),
        ("embedding", t_emb, m_emb),
        ("compare", t_cmp, m_cmp),
        ("analyze (semua)", t_all, m_all),
    ]:
        print(f"  {label:16s} rata {mean * 1000:7.1f} ms  maks {peak * 1000:7.1f} ms")


if __name__ == "__main__":
    main()
