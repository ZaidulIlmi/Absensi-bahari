"""Hak akses per endpoint (F-03). SB9-C-01: RBAC per peran, dicek di server (AGENTS.md 6.5).

Sumber: Tabel 3.5 C300 (kolom Pengguna), disesuaikan dengan Tabel 3.7 C300 dan C200 SB9-F-05
(docs/decisions.md D-27), ditambah peran Karyawan (D-58). Setiap rute memakai
`require_api("API-xx")` dari app/api/deps.py, sehingga peta ini satu-satunya tempat aturan peran
ditulis.
"""

from __future__ import annotations

from collections.abc import Mapping
from types import MappingProxyType

ADMIN, KEPSEK, GURU, KARYAWAN = "admin", "kepsek", "guru", "karyawan"
ROLES: tuple[str, ...] = (ADMIN, KEPSEK, GURU, KARYAWAN)

# D-58: peran yang datanya dibatasi milik sendiri di laporan dan peringkat (guru: ditambah kelas
# walinya; karyawan tidak punya kelas wali). Admin TU dan Kepala Sekolah melihat seluruh sekolah.
OWN_DATA_ROLES: frozenset[str] = frozenset({GURU, KARYAWAN})

_ALL = frozenset(ROLES)
_AKG = frozenset({ADMIN, KEPSEK, GURU})
_A = frozenset({ADMIN})
_AK = frozenset({ADMIN, KEPSEK})
_G = frozenset({GURU})
_GA = frozenset({GURU, ADMIN})
_GKY = frozenset({GURU, KEPSEK, KARYAWAN})

# API-00 /api/health dan API-01 /api/auth/login tidak memerlukan token (C300 3.5).
PUBLIC_APIS: frozenset[str] = frozenset({"API-00", "API-01"})

_ROLES_BY_API: dict[str, frozenset[str]] = {
    # AUTH
    "API-02": _ALL,
    "API-03": _ALL,
    # ADMIN: guru — kepsek hanya melihat (Tabel 3.7)
    "API-04": _AK,
    "API-05": _A,
    "API-06": _A,
    "API-07": _A,
    "API-08": _A,
    "API-09": _A,
    # ADMIN: kelas
    "API-10": _AK,
    "API-11": _A,
    "API-12": _A,
    "API-13": _A,
    "API-14": _A,
    # ADMIN: siswa
    "API-15": _AK,
    "API-16": _A,
    "API-17": _A,
    "API-18": _A,
    "API-19": _A,
    # ADMIN: pengaturan dan audit
    "API-20": _AK,
    "API-21": _A,
    "API-22": _AK,
    # GURU
    **{f"API-{n}": _G for n in range(23, 32)},
    # Kepala Sekolah dan Karyawan (D-58) juga absen masuk dan rekam wajah seperti guru (akun dengan
    # profil NBM dibuat Admin TU lewat API-05). Pindai kartu siswa (API-24) tetap guru.
    **{f"API-{n}": _GKY for n in (23, 25, 26, 27, 28, 29, 30, 31)},
    # SESI ABSENSI SISWA — buka sesi, bundel offline, dan pindai hanya guru (D-46: Tabel 3.7
    # memberi Admin TU R, U; `opened_by_teacher_id` NOT NULL). Admin melihat, mengoreksi, menutup.
    **{f"API-{n}": _GA for n in range(32, 39)},
    "API-33": _G,
    "API-35": _G,
    "API-36": _G,
    # LAPORAN — guru hanya kelas walinya (dibatasi di F-14); karyawan tidak punya kelas wali (D-58)
    "API-39": _AKG,
    "API-40": _AK,
    "API-41": _AK,
    "API-42": _AKG,
    "API-43": _AKG,
    # DASHBOARD
    "API-44": _AK,
    # PERINGKAT DATANG PALING AWAL (F-16, SB9-F-10 sementara, D-03/D-50) — di luar Tabel 3.5 C300.
    # Guru hanya siswa kelas walinya dan posisinya sendiri; Karyawan hanya posisinya sendiri
    # (dibatasi di endpoint, D-58).
    "API-45": _ALL,
    "API-46": _ALL,
    # KENAIKAN KELAS: pindahkan siswa ke kelas tujuan atau luluskan (di luar Tabel 3.5 C300).
    "API-47": _A,
}

API_ROLES: Mapping[str, frozenset[str]] = MappingProxyType(_ROLES_BY_API)


def roles_for(api_id: str) -> frozenset[str]:
    """Peran yang boleh memanggil `api_id`. KeyError bila ID tidak ada di C300."""
    return API_ROLES[api_id]
