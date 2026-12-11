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


# --- F-20 (SB9-NF-16): cek tanpa unduh dan pasang dari salinan lokal saat pindah server ---------


def _fake_models(tmp_path, monkeypatch):
    """Dua model palsu kecil; urlopen dilarang agar terbukti tidak ada unduhan."""
    from sb9_ml import download
    from sb9_ml.assets import Asset

    models = {}
    for key, body in (("detector", b"model-a"), ("recognizer", b"model-b")):
        sha = hashlib.sha256(body).hexdigest()
        models[key] = Asset(f"{key}.onnx", "https://contoh.invalid/x", sha, "MIT", "uji")
    monkeypatch.setattr(download, "MODELS", models)

    def no_network(*_a, **_k):
        raise AssertionError("tidak boleh mengunduh")

    monkeypatch.setattr(download.urllib.request, "urlopen", no_network)
    target = tmp_path / "models"
    monkeypatch.setenv("SB9_ML_MODELS_DIR", str(target))
    return models, target


def test_verify_lulus_bila_semua_model_ada_dan_hash_cocok(tmp_path, monkeypatch, capsys):
    from sb9_ml import download

    _models, target = _fake_models(tmp_path, monkeypatch)
    target.mkdir()
    (target / "detector.onnx").write_bytes(b"model-a")
    (target / "recognizer.onnx").write_bytes(b"model-b")
    assert download.main(["--verify"]) == 0
    out = capsys.readouterr().out
    assert out.count("OK") == 2


def test_verify_gagal_bila_model_hilang_atau_berubah(tmp_path, monkeypatch, capsys):
    from sb9_ml import download

    _models, target = _fake_models(tmp_path, monkeypatch)
    target.mkdir()
    (target / "detector.onnx").write_bytes(b"model-a-diubah")
    assert download.main(["--verify"]) == 1
    out = capsys.readouterr().out
    assert "SALAH" in out and "detector.onnx" in out
    assert "HILANG" in out and "recognizer.onnx" in out


def test_from_menyalin_model_dari_folder_lokal_tanpa_internet(tmp_path, monkeypatch):
    from sb9_ml import download

    _models, target = _fake_models(tmp_path, monkeypatch)
    kit = tmp_path / "kit"
    kit.mkdir()
    (kit / "detector.onnx").write_bytes(b"model-a")
    (kit / "recognizer.onnx").write_bytes(b"model-b")
    assert download.main(["--from", str(kit)]) == 0
    assert (target / "detector.onnx").read_bytes() == b"model-a"
    assert (target / "recognizer.onnx").read_bytes() == b"model-b"


def test_from_menolak_salinan_yang_rusak(tmp_path, monkeypatch, capsys):
    from sb9_ml import download

    _models, target = _fake_models(tmp_path, monkeypatch)
    kit = tmp_path / "kit"
    kit.mkdir()
    (kit / "detector.onnx").write_bytes(b"rusak")
    (kit / "recognizer.onnx").write_bytes(b"model-b")
    assert download.main(["--from", str(kit)]) == 1
    assert not (target / "detector.onnx").exists()
    assert "SHA-256" in capsys.readouterr().out
