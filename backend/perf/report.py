"""F-18 (SB9-NF-04): bandingkan statistik Locust beban ringan vs 50 pengguna.

    python -m perf.report perf/out/ringan_stats.csv perf/out/beban_stats.csv

Aturan lulus per permintaan (D-52):
- semua permintaan: gagal ≤ 1% dan p95 saat 50 pengguna ≤ batas mutlak C200 (`LIMIT_MS`);
- "permintaan presensi" (C200 SB9-NF-04: API-27, API-29, API-33, API-36): waktu respons rata-rata
  naik ≤ 20% dari beban ringan, ATAU naiknya ≤ 20 ms (di bawah resolusi ukur: jitter jaringan
  4G/Wi-Fi sendiri puluhan ms). Rasio permintaan lain dicatat sebagai informasi.
"""

from __future__ import annotations

import csv
import sys
from dataclasses import dataclass
from pathlib import Path

from perf.endpoints import DEFAULT_LIMIT_MS, LIMIT_MS, PRESENCE, key_for

MAX_RATIO = 1.20
MIN_DELTA_MS = 20.0
MAX_FAILURE_PCT = 1.0


@dataclass(frozen=True)
class Stat:
    count: int
    failures: int
    avg_ms: float
    median_ms: float
    p95_ms: float
    max_ms: float
    rps: float


@dataclass(frozen=True)
class Row:
    name: str
    base_avg: float | None
    load_avg: float
    ratio: float | None
    load_p95: float
    failure_pct: float
    count: int
    presence: bool
    limit_ms: float
    ok: bool


def load_stats(path: Path | str) -> dict[str, Stat]:
    """Baca `<prefix>_stats.csv` dari `locust --csv`; baris "Aggregated" dilewati."""
    stats: dict[str, Stat] = {}
    with open(path, encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row["Name"] == "Aggregated" or not row["Type"]:
                continue
            stats[row["Name"]] = Stat(
                count=int(row["Request Count"]),
                failures=int(row["Failure Count"]),
                avg_ms=float(row["Average Response Time"]),
                median_ms=float(row["Median Response Time"]),
                p95_ms=float(row["95%"]),
                max_ms=float(row["Max Response Time"]),
                rps=float(row["Requests/s"]),
            )
    return stats


def compare(baseline: dict[str, Stat], load: dict[str, Stat]) -> list[Row]:
    rows = []
    for name in sorted(load):
        now = load[name]
        before = baseline.get(name)
        failure_pct = 100.0 * now.failures / now.count if now.count else 0.0
        ratio = now.avg_ms / before.avg_ms if before and before.avg_ms > 0 else None
        key = key_for(name)
        presence = key in PRESENCE
        limit_ms = LIMIT_MS.get(key, DEFAULT_LIMIT_MS)
        steady = ratio is None or ratio <= MAX_RATIO or now.avg_ms - before.avg_ms <= MIN_DELTA_MS
        fast_enough = now.p95_ms <= limit_ms and (steady or not presence)
        rows.append(
            Row(
                name=name,
                base_avg=before.avg_ms if before else None,
                load_avg=now.avg_ms,
                ratio=ratio,
                load_p95=now.p95_ms,
                failure_pct=failure_pct,
                count=now.count,
                presence=presence,
                limit_ms=limit_ms,
                ok=fast_enough and failure_pct <= MAX_FAILURE_PCT,
            )
        )
    return rows


def overall(rows: list[Row]) -> bool:
    return all(row.ok for row in rows)


def _num(value: float | None, digits: int = 0) -> str:
    if value is None:
        return "—"
    return f"{value:,.{digits}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def markdown(rows: list[Row]) -> str:
    lines = [
        "| Permintaan | Dinilai | Rata-rata ringan (ms) | Rata-rata 50 pengguna (ms) | Rasio"
        " | p95 50 pengguna (ms) | Batas p95 (ms) | Gagal | Hasil |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for row in rows:
        verdict = "Lulus" if row.ok else "**Gagal**"
        lines.append(
            f"| {row.name} | {'presensi' if row.presence else 'batas'} | {_num(row.base_avg)}"
            f" | {_num(row.load_avg)} | {_num(row.ratio, 2)} | {_num(row.load_p95)}"
            f" | {_num(row.limit_ms)} | {_num(row.failure_pct, 1)}% | {verdict} |"
        )
    return "\n".join(lines)


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    sys.stdout.reconfigure(encoding="utf-8")
    rows = compare(load_stats(argv[0]), load_stats(argv[1]))
    Path(argv[1]).with_name("banding_beban.md").write_text(markdown(rows) + "\n", encoding="utf-8")
    print(markdown(rows))
    print(f"\nSB9-NF-04: {'LULUS' if overall(rows) else 'GAGAL'}")
    return 0 if overall(rows) else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
