"""F-08: fixture kesamaan ONNX Runtime Python ↔ onnxruntime-web.

`tests/fixtures/parity.json` berisi masukan tensor tetap dan keluaran ONNX Runtime Python untuk
ketiga model. Tes ini memastikan fixture masih cocok dengan Python; tes frontend
`frontend/src/ml/parity.test.ts` menjalankan onnxruntime-web dengan masukan yang sama dan harus
menghasilkan angka yang sama (selisih ≤ PARITY_TOLERANCE).
Perbarui fixture: python -m sb9_ml.parity --write
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from sb9_ml.parity import PARITY_TOLERANCE, compute, inputs

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "parity.json"


def test_fixture_cocok_dengan_onnx_runtime_python():
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fixture["tolerance"] == PARITY_TOLERANCE
    current = compute()
    assert set(fixture["outputs"]) == set(current)
    for key, expected in fixture["outputs"].items():
        np.testing.assert_allclose(current[key], expected, atol=PARITY_TOLERANCE, err_msg=key)


def test_masukan_tetap_bisa_dibuat_ulang_tanpa_angka_acak():
    a, b = inputs(), inputs()
    for key in a:
        np.testing.assert_array_equal(a[key], b[key])
    assert a["detector"].shape == (1, 3, 640, 640)
    assert a["recognizer"].shape == (1, 3, 112, 112)
    assert a["liveness"].shape == (1, 3, 80, 80)


def test_perintah_parity_menulis_fixture(tmp_path, monkeypatch, capsys):
    from sb9_ml import parity

    target = tmp_path / "parity.json"
    monkeypatch.setattr(parity, "FIXTURE", target)
    assert parity.main([]) == 0  # tanpa --write: hanya mencetak ringkasan
    assert not target.exists()
    assert parity.main(["--write"]) == 0
    data = json.loads(target.read_text(encoding="utf-8"))
    assert data["tolerance"] == PARITY_TOLERANCE
    assert "recognizer.fc1" in data["outputs"]
    capsys.readouterr()
