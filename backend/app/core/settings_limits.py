"""Batas nilai pengaturan sekolah (school_settings) — SB9-F-01, SB9-F-02, SB9-F-07 (F-07, D-38).

Satu-satunya tempat angka batas C200 ditulis (AGENTS.md 6.2). Nilai yang dipakai saat absen tetap
dibaca dari `school_settings`; modul ini hanya membatasi isian Admin TU di API-21 dan dikirim ke
frontend lewat API-20, sehingga frontend tidak menulis angka sendiri.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Range:
    min: float
    max: float


# C200 SB9-F-01 / SB9-C-03: presensi sah dalam radius ≤ 100 m. Minimal 10 m karena akurasi GPS HP
# jarang lebih baik dari ±5–10 m.
RADIUS_M = Range(10, 100)
# Akurasi GPS terburuk yang masih diterima (C200 kamus data: accuracy_m > 0). Tidak lebih longgar
# dari radius maksimum.
MAX_ACCURACY_M = Range(5, 100)
# C200 SB9-F-02: cosine similarity ≥ 0,60. Di bawah 1 agar wajah yang sama masih bisa lolos.
FACE_THRESHOLD = Range(0.60, 0.99)
# C200 SB9-F-07: skor liveness ≥ 0,50.
LIVENESS_THRESHOLD = Range(0.50, 0.99)
# Umur maksimal absen offline sebelum disinkronkan (F-11).
MAX_SYNC_AGE_HOURS = Range(1, 72)

LIMITS: dict[str, Range] = {
    "radius_m": RADIUS_M,
    "max_accuracy_m": MAX_ACCURACY_M,
    "face_threshold": FACE_THRESHOLD,
    "liveness_threshold": LIVENESS_THRESHOLD,
    "max_sync_age_hours": MAX_SYNC_AGE_HOURS,
}

# Zona waktu Indonesia yang boleh dipilih (SB9-D-05; bawaan Asia/Jakarta).
TIMEZONES: dict[str, str] = {
    "Asia/Jakarta": "WIB",
    "Asia/Makassar": "WITA",
    "Asia/Jayapura": "WIT",
}
