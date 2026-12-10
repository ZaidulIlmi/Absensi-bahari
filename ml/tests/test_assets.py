"""F-08: file model dan foto uji tercatat dengan SHA-256 (docs/ml/models.md, evaluation.md).

Server dan browser harus memakai file ONNX yang sama persis (BUILD_PLAN bagian A).
"""

from __future__ import annotations

import hashlib

import pytest

import sb9_ml
from sb9_ml.assets import MODELS, TEST_DATA, ModelFileError, verify_file


def test_tiga_model_terdaftar_dengan_lisensi_terbuka():
    assert set(MODELS) == {"detector", "recognizer", "liveness"}
    for asset in MODELS.values():
        assert asset.filename.endswith(".onnx")
        assert len(asset.sha256) == 64
        assert asset.license in {"MIT", "Apache-2.0"}
        assert asset.url.startswith("https://")


@pytest.mark.parametrize("key", sorted(MODELS))
def test_file_model_ada_dan_hash_cocok(key):
    asset = MODELS[key]
    path = sb9_ml.models_dir() / asset.filename
    assert path.exists(), "jalankan: python -m sb9_ml.download"
    assert hashlib.sha256(path.read_bytes()).hexdigest() == asset.sha256


@pytest.mark.parametrize("name", sorted(TEST_DATA))
def test_foto_uji_ada_dan_hash_cocok(data_dir, name):
    path = data_dir / name
    assert path.exists(), "jalankan: python -m sb9_ml.download --test-data"
    assert hashlib.sha256(path.read_bytes()).hexdigest() == TEST_DATA[name].sha256


def test_verify_file_menolak_hash_berbeda(tmp_path):
    path = tmp_path / "palsu.onnx"
    path.write_bytes(b"bukan model")
    with pytest.raises(ModelFileError, match="SHA-256"):
        verify_file(path, "0" * 64)


def test_verify_file_menolak_file_hilang(tmp_path):
    with pytest.raises(ModelFileError, match="tidak ditemukan"):
        verify_file(tmp_path / "tidak-ada.onnx", "0" * 64)


# --- unduhan (python -m sb9_ml.download) -------------------------------------------------------


def _asset_for(path, sha256):
    from sb9_ml.assets import Asset

    return Asset(path.name, path.resolve().as_uri(), sha256, "MIT", "uji")


def test_fetch_mengunduh_dan_memeriksa_hash(tmp_path):
    from sb9_ml.download import fetch

    source = tmp_path / "sumber" / "model.onnx"
    source.parent.mkdir()
    source.write_bytes(b"isi model")
    sha = hashlib.sha256(b"isi model").hexdigest()
    target = fetch(_asset_for(source, sha), tmp_path / "tujuan")
    assert target.read_bytes() == b"isi model"
    # Sudah ada dan hash cocok: tidak diunduh ulang.
    source.unlink()
    assert fetch(_asset_for(source, sha), tmp_path / "tujuan") == target


def test_fetch_menolak_hash_salah_dan_membuang_file(tmp_path):
    from sb9_ml.download import fetch

    source = tmp_path / "model.onnx"
    source.write_bytes(b"isi lain")
    with pytest.raises(ModelFileError, match="SHA-256"):
        fetch(_asset_for(source, "0" * 64), tmp_path / "tujuan")
    assert list((tmp_path / "tujuan").iterdir()) == []


def test_fetch_berhenti_setelah_beberapa_kali_gagal(tmp_path, monkeypatch):
    from sb9_ml import download

    monkeypatch.setattr(download.time, "sleep", lambda _s: None)
    missing = tmp_path / "tidak-ada.onnx"
    with pytest.raises(ModelFileError, match="Gagal mengunduh"):
        download.fetch(_asset_for(missing, "0" * 64), tmp_path / "tujuan", attempts=2)


def test_main_mengunduh_model_dan_foto_uji(monkeypatch, capsys):
    from sb9_ml import download

    fetched = []
    monkeypatch.setattr(download, "fetch", lambda asset, folder: fetched.append(asset) or folder)
    assert download.main([]) == 0
    assert len(fetched) == len(MODELS)
    assert download.main(["--test-data"]) == 0
    assert len(fetched) == 2 * len(MODELS) + len(TEST_DATA)
    assert "OK" in capsys.readouterr().out
