"""F-18 (SB9-NF-02, SB9-NF-04): thread ONNX Runtime untuk server dengan banyak permintaan.

Bawaan ONNX Runtime memakai satu thread per inti CPU untuk SETIAP inferensi. Di server, beberapa
guru absen bersamaan sehingga thread saling berebut: di komputer uji (22 inti) satu foto 230 ms dan
8 foto bersamaan rata-rata 550 ms. Dengan 2 thread per inferensi tanpa "spinning": 90 ms dan 155 ms
(docs/ml/evaluation.md bagian F-18).
"""

from __future__ import annotations

import os
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

import sb9_ml
from sb9_ml.engine import DEFAULT_THREADS, session_options


def test_bawaan_dua_thread_tanpa_spinning(monkeypatch):
    monkeypatch.delenv("SB9_ML_THREADS", raising=False)
    options = session_options()
    assert DEFAULT_THREADS == 2
    assert options.intra_op_num_threads == 2
    assert options.inter_op_num_threads == 1
    assert options.get_session_config_entry("session.intra_op.allow_spinning") == "0"


def test_jumlah_thread_bisa_diatur_lewat_env(monkeypatch):
    monkeypatch.setenv("SB9_ML_THREADS", "4")
    assert session_options().intra_op_num_threads == 4


@pytest.mark.parametrize("value", ["0", "-1", "abc", "65"])
def test_nilai_thread_tidak_masuk_akal_ditolak(monkeypatch, value):
    monkeypatch.setenv("SB9_ML_THREADS", value)
    with pytest.raises(ValueError, match="SB9_ML_THREADS"):
        session_options()


def test_delapan_foto_bersamaan_tidak_jauh_lebih_lambat(photo_bytes):
    """SB9-NF-04: tiap foto ≤ 3 detik; di mesin ≥ 8 inti, 8 verifikasi bersamaan rata-rata ≤ 2×
    satu verifikasi (bawaan ONNX Runtime: 2,4×). Di mesin kecil (CI 2 inti) hanya batas 3 detik."""
    photo = photo_bytes("obama_2012.jpg")
    sb9_ml.analyze(photo)  # pemanasan
    single = []
    for _ in range(5):
        start = time.perf_counter()
        sb9_ml.analyze(photo)
        single.append(time.perf_counter() - start)

    def one(_: int) -> float:
        start = time.perf_counter()
        sb9_ml.analyze(photo)
        return time.perf_counter() - start

    with ThreadPoolExecutor(8) as pool:
        together = list(pool.map(one, range(16)))
    print(
        f"\nWAKTU satu {statistics.median(single) * 1000:.0f} ms;"
        f" 8 bersamaan rata-rata {statistics.fmean(together) * 1000:.0f} ms"
    )
    assert max(together) <= 3.0  # SB9-NF-02
    if (os.cpu_count() or 1) >= 8:
        assert statistics.fmean(together) <= 2 * statistics.median(single)
