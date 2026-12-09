"""F-00: kerangka paket ML.

Belum ada model; tes ini memastikan paket bisa diimpor dan folder model
ditemukan dari satu tempat (dipakai F-08 untuk memuat file ONNX sekali saja).
"""

from pathlib import Path

import sb9_ml


def test_package_has_version():
    assert isinstance(sb9_ml.__version__, str)
    assert sb9_ml.__version__.count(".") == 2


def test_models_dir_points_to_ml_models_folder():
    path = sb9_ml.models_dir()
    assert isinstance(path, Path)
    assert path.is_dir()
    assert path.name == "models"
    assert path.parent.name == "ml"


def test_models_dir_can_be_overridden_by_env(monkeypatch, tmp_path):
    monkeypatch.setenv("SB9_ML_MODELS_DIR", str(tmp_path))
    assert sb9_ml.models_dir() == tmp_path
