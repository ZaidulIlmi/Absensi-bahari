"""F-18 (SB9-NF-11): ukur waktu kueri baca di server sungguhan pada data kecil vs satu tahun ajaran.

    python -m perf.seed --days 20  && (jalankan server) && python -m perf.bench_queries kecil
    python -m perf.seed            && (jalankan server) && python -m perf.bench_queries penuh
    python -m perf.bench_queries --compare perf/out/bench_kecil.json perf/out/bench_penuh.json

Setiap kueri: 2 kali pemanasan lalu 20 kali berurutan (satu pengguna, tanpa beban lain).
"Tanpa penurunan performa" (D-52) dinilai pada kueri berlingkup **bulan berjalan**: isi bulan itu
sama di kedua data, jadi waktunya tidak boleh naik > 20% (atau > 20 ms) hanya karena tabel makin
besar. Kueri berentang panjang (semester) memang membaca lebih banyak data; ia dinilai terhadap
batas mutlak C200 (lihat 2 detik, unduh 4 detik).
"""

from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
import time
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from perf.endpoints import name, url

OUT_DIR = Path(__file__).resolve().parent / "out"
RUNS = 20
WARMUP = 2
MAX_RATIO = 1.20
MIN_DELTA_S = 0.020


@dataclass(frozen=True)
class Query:
    label: str
    endpoint: str
    role: str  # admin | kepsek | guru
    params: dict
    scope: str  # "bulan" (dinilai rasio) | "panjang" (dinilai batas mutlak)
    limit_s: float  # C200: lihat ≤ 2 detik, unduh ≤ 4 detik (SB9-F-05)


def _queries(today: date, classroom_id: int) -> list[Query]:
    month = today.strftime("%Y-%m")
    first = today.replace(day=1).isoformat()
    semester = date(today.year, 7 if today.month >= 7 else 1, 1).isoformat()
    end = today.isoformat()
    return [
        Query("Dashboard hari ini", "dashboard", "kepsek", {}, "bulan", 2.0),
        Query("Rekap guru bulan ini", "report_teachers", "admin",
              {"date_from": first, "date_to": end}, "bulan", 2.0),
        Query("Rekap siswa 1 kelas bulan ini", "report_students", "admin",
              {"month": month, "classroom_id": classroom_id}, "bulan", 2.0),
        Query("Peringkat guru bulan ini", "early", "kepsek",
              {"type": "teacher", "period": "month"}, "bulan", 2.0),
        Query("Peringkat siswa bulan ini", "early", "kepsek",
              {"type": "student", "period": "month"}, "bulan", 2.0),
        Query("Riwayat absen guru 30 hari", "history", "guru", {}, "bulan", 2.0),
        Query("Log audit halaman 1", "audit_logs", "admin", {"limit": 50}, "bulan", 2.0),
        Query("Unduh rekap guru bulan ini (xlsx)", "report_teachers_export", "admin",
              {"format": "xlsx", "date_from": first, "date_to": end}, "bulan", 4.0),
        Query("Unduh rekap siswa bulan ini (pdf)", "report_students_export", "admin",
              {"format": "pdf", "month": month, "classroom_id": classroom_id}, "bulan", 4.0),
        Query("Rekap guru semester", "report_teachers", "admin",
              {"date_from": semester, "date_to": end}, "panjang", 2.0),
        Query("Peringkat siswa semester", "early", "kepsek",
              {"type": "student", "period": "semester"}, "panjang", 2.0),
        Query("Unduh rekap guru semester (xlsx)", "report_teachers_export", "admin",
              {"format": "xlsx", "date_from": semester, "date_to": end}, "panjang", 4.0),
    ]  # fmt: skip


QUERIES = _queries(date(2026, 12, 11), 1)  # bentuk tetap untuk tes; nilai asli dari manifest


def summarize(samples: list[float]) -> dict[str, float]:
    """Median, p95 (peringkat terdekat), maksimum, rata-rata — dalam detik."""
    ordered = sorted(samples)
    p95 = ordered[max(0, math.ceil(0.95 * len(ordered)) - 1)]
    return {
        "median": statistics.median(ordered),
        "p95": p95,
        "max": ordered[-1],
        "mean": statistics.fmean(ordered),
    }


def run(base_url: str, manifest: dict, label: str) -> dict:
    import httpx

    client = httpx.Client(base_url=base_url, timeout=60)
    tokens = {}
    for role, username in (
        ("admin", manifest["admin"]),
        ("kepsek", manifest["kepsek"]),
        ("guru", manifest["teachers"][0]["username"]),
    ):
        response = client.post(
            url("login"), json={"username": username, "password": manifest["password"]}
        )
        response.raise_for_status()
        tokens[role] = {"Authorization": f"Bearer {response.json()['access_token']}"}
    today = date.fromisoformat(manifest["today"])
    counts = client.get(
        url("report_classes"), headers=tokens["admin"]
    )  # pemanasan koneksi + cek token
    counts.raise_for_status()

    results = []
    for query in _queries(today, manifest["classes"][0]["id"]):
        samples = []
        for i in range(WARMUP + RUNS):
            start = time.perf_counter()
            response = client.get(
                url(query.endpoint), headers=tokens[query.role], params=query.params
            )
            elapsed = time.perf_counter() - start
            if response.status_code != 200:
                raise SystemExit(f"{query.label}: {response.status_code} {response.text[:200]}")
            if i >= WARMUP:
                samples.append(elapsed)
        results.append(
            {
                "label": query.label,
                "api": name(query.endpoint),
                "scope": query.scope,
                "limit_s": query.limit_s,
                **summarize(samples),
            }
        )
        print(f"{query.label:40s} median {results[-1]['median'] * 1000:7.1f} ms")
    return {"label": label, "days": manifest["days"], "results": results}


def compare(small: dict, full: dict) -> tuple[str, bool]:
    lines = [
        f"| Kueri | Lingkup | Median {small['label']} (ms) | Median {full['label']} (ms) | Rasio"
        f" | p95 {full['label']} (ms) | Batas | Hasil |",
        "|---|---|---|---|---|---|---|---|",
    ]
    all_ok = True
    before = {r["label"]: r for r in small["results"]}
    for row in full["results"]:
        base = before[row["label"]]
        ratio = row["median"] / base["median"] if base["median"] else math.inf
        within_limit = row["p95"] <= row["limit_s"]
        if row["scope"] == "bulan":
            ok = within_limit and (
                ratio <= MAX_RATIO or row["median"] - base["median"] <= MIN_DELTA_S
            )
        else:
            ok = within_limit
        all_ok &= ok
        lines.append(
            f"| {row['label']} | {row['scope']} | {base['median'] * 1000:.0f}"
            f" | {row['median'] * 1000:.0f} | {ratio:.2f} | {row['p95'] * 1000:.0f}"
            f" | ≤ {row['limit_s']:.0f} s | {'Lulus' if ok else '**Gagal**'} |".replace(".", ",")
        )
    return "\n".join(lines), all_ok


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="SB9-NF-11: ukur kueri baca")
    parser.add_argument("label", nargs="?", default="penuh")
    parser.add_argument("--base-url", default="http://127.0.0.1:8001")
    parser.add_argument("--manifest", type=Path, default=OUT_DIR / "manifest.json")
    parser.add_argument("--compare", nargs=2, type=Path)
    args = parser.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")  # konsol Windows (cp1252) tidak punya "≤"
    if args.compare:
        small, full = (json.loads(p.read_text("utf-8")) for p in args.compare)
        table, ok = compare(small, full)
        (OUT_DIR / "bench_banding.md").write_text(table + "\n", encoding="utf-8")
        print(table)
        print(f"\nSB9-NF-11: {'LULUS' if ok else 'GAGAL'}")
        return 0 if ok else 1
    manifest = json.loads(args.manifest.read_text("utf-8"))
    result = run(args.base_url, manifest, args.label)
    out = OUT_DIR / f"bench_{args.label}.json"
    out.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"Hasil: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
