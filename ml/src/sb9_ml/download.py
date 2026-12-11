"""Unduh model ONNX (dan foto uji) lalu cek SHA-256 (F-08).

    python -m sb9_ml.download              # model ke ml/models (atau SB9_ML_MODELS_DIR)
    python -m sb9_ml.download --test-data  # juga foto uji ke ml/tests/data
    python -m sb9_ml.download --verify     # F-20: hanya cek file dan SHA-256, tanpa unduh
    python -m sb9_ml.download --from DIR   # F-20: salin dari folder lokal (kit pindah server)

Hanya pustaka standar. Koneksi yang terputus dicoba ulang; file yang hash-nya salah dibuang.
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
import time
import urllib.request
from pathlib import Path

from sb9_ml.assets import MODELS, TEST_DATA, Asset, ModelFileError, sha256_of

_USER_AGENT = "sb9-ml-download/0.1"
_TEST_DATA_DIR = Path(__file__).resolve().parents[2] / "tests" / "data"


def _models_dir() -> Path:
    override = os.environ.get("SB9_ML_MODELS_DIR")
    return Path(override) if override else Path(__file__).resolve().parents[2] / "models"


def fetch(asset: Asset, folder: Path, *, attempts: int = 8) -> Path:
    """Unduh `asset` ke `folder` bila belum ada atau hash-nya salah."""
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / asset.filename
    if target.exists() and sha256_of(target) == asset.sha256:
        return target
    partial = target.with_suffix(target.suffix + ".part")
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            request = urllib.request.Request(asset.url, headers={"User-Agent": _USER_AGENT})
            with urllib.request.urlopen(request, timeout=60) as response, partial.open("wb") as out:
                while chunk := response.read(1 << 20):
                    out.write(chunk)
            break
        except OSError as error:  # koneksi terputus/timeout: coba lagi
            last_error = error
            time.sleep(min(2 * attempt, 10))
    else:
        raise ModelFileError(f"Gagal mengunduh {asset.url}: {last_error}")
    actual = sha256_of(partial)
    if actual != asset.sha256:
        partial.unlink()
        raise ModelFileError(
            f"SHA-256 {asset.filename} berbeda: {actual} (seharusnya {asset.sha256})"
        )
    partial.replace(target)
    return target


def verify_models(folder: Path) -> list[str]:
    """SB9-NF-16 (F-20): cek ketiga model tanpa unduh. Hasil: daftar masalah (kosong = lulus)."""
    problems = []
    for asset in MODELS.values():
        path = folder / asset.filename
        if not path.exists():
            problems.append(f"HILANG  {path}")
        elif sha256_of(path) != asset.sha256:
            problems.append(f"SALAH   {path} (SHA-256 berbeda)")
        else:
            print(f"OK  {path}")
    return problems


def copy_models(source: Path, folder: Path) -> None:
    """SB9-NF-16 (F-20): pasang model dari salinan lokal (kit pindah server); hash dicek dulu."""
    folder.mkdir(parents=True, exist_ok=True)
    for asset in MODELS.values():
        origin = source / asset.filename
        if not origin.exists():
            raise ModelFileError(f"{origin} tidak ada di salinan")
        actual = sha256_of(origin)
        if actual != asset.sha256:
            raise ModelFileError(f"SHA-256 {origin} berbeda: {actual} (seharusnya {asset.sha256})")
        partial = folder / (asset.filename + ".part")
        shutil.copyfile(origin, partial)
        partial.replace(folder / asset.filename)
        print(f"OK  {folder / asset.filename}  (dari {source})")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Unduh model ONNX SB9 dan cek SHA-256")
    parser.add_argument("--test-data", action="store_true", help="juga unduh foto uji")
    parser.add_argument(
        "--verify", action="store_true", help="hanya cek file dan SHA-256 (tanpa unduh)"
    )
    parser.add_argument("--from", dest="source", type=Path, help="salin model dari folder lokal")
    args = parser.parse_args(argv)
    if args.verify:
        problems = verify_models(_models_dir())
        for line in problems:
            print(line)
        return 1 if problems else 0
    if args.source:
        try:
            copy_models(args.source, _models_dir())
        except ModelFileError as error:
            print(f"GAGAL  {error}")
            return 1
        return 0
    jobs = [(asset, _models_dir()) for asset in MODELS.values()]
    if args.test_data:
        jobs += [(asset, _TEST_DATA_DIR) for asset in TEST_DATA.values()]
    for asset, folder in jobs:
        path = fetch(asset, folder)
        print(f"OK  {path}  ({asset.license})")
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
