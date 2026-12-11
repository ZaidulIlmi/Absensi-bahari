"""F-20 (SB9-NF-16): ubah berkas .env server dengan aman. Hanya pustaka standar (python3 bawaan
Ubuntu 22.04), dipanggil install.sh.

    python3 envfile.py get    FILE KEY          # cetak nilai (keluar 1 bila tidak ada)
    python3 envfile.py set    FILE KEY VALUE    # ganti atau tambah
    python3 envfile.py ensure FILE KEY VALUE    # tambah bila belum ada (kunci wajah TIDAK ditimpa)
    python3 envfile.py dbpass FILE KEY          # cetak password dari URL database
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit


def _read(path: Path) -> list[str]:
    return path.read_text(encoding="utf-8").splitlines() if path.exists() else []


def _write(path: Path, lines: list[str]) -> None:
    mode = path.stat().st_mode if path.exists() else 0o600
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text("".join(line + "\n" for line in lines), encoding="utf-8")
    os.chmod(tmp, mode & 0o777)
    tmp.replace(path)


def get(path: Path, key: str) -> str | None:
    for line in _read(path):
        name, sep, value = line.partition("=")
        if sep and name.strip() == key and not line.lstrip().startswith("#"):
            return value
    return None


def set_value(path: Path, key: str, value: str, *, keep: bool = False) -> None:
    if "\n" in value or "\r" in value or "\n" in key or "=" in key:
        raise ValueError("kunci/nilai tidak boleh berisi baris baru atau '=' di nama")
    lines = _read(path)
    for i, line in enumerate(lines):
        name, sep, _ = line.partition("=")
        if sep and name.strip() == key and not line.lstrip().startswith("#"):
            if keep:
                return
            lines[i] = f"{key}={value}"
            _write(path, lines)
            return
    lines.append(f"{key}={value}")
    _write(path, lines)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) < 3:
        print(__doc__, file=sys.stderr)
        return 2
    command, path, key = args[0], Path(args[1]), args[2]
    if command in ("get", "dbpass"):
        value = get(path, key)
        if value is None:
            return 1
        print(unquote(urlsplit(value).password or "") if command == "dbpass" else value)
        return 0
    if command in ("set", "ensure") and len(args) == 4:
        set_value(path, key, args[3], keep=command == "ensure")
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
