"""Jarak dua titik GPS (F-10; SB9-F-01, SB9-C-03): rumus haversine di bola bumi.

Server selalu menghitung ulang jarak dari koordinat kiriman HP ke titik sekolah di
`school_settings` (C300 3.6: validasi ulang jarak di server), tidak percaya jarak dari perangkat.
"""

from __future__ import annotations

import math

EARTH_RADIUS_M = 6_371_008.8  # jari-jari rata-rata bumi (IUGG)


def distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """SB9-F-01: jarak lingkaran besar dalam meter."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = phi2 - phi1
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))
