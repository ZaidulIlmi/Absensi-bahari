"""Pembatas percobaan login (F-03, melindungi SB9-F-08 dari tebak kata sandi).

Disimpan di memori proses: cukup untuk satu proses uvicorn (deployment F-20). Jika server
dijalankan dengan beberapa worker, setiap worker punya hitungan sendiri (docs/decisions.md D-29).

Dua kunci dipakai API-01: `(IP, username)` untuk tebak kata sandi per akun, dan `IP` saja untuk
membatasi banjir permintaan dari satu jaringan (sekolah memakai satu IP publik, D-57).
"""

from __future__ import annotations

import math
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field


@dataclass
class _Entry:
    failures: list[float] = field(default_factory=list)
    locked_until: float = 0.0
    # D-57: berapa permintaan yang sudah ditolak selama kunci ini berlaku (1 = yang pertama).
    blocked: int = 0


class LoginAttemptLimiter:
    """Kunci sebuah kunci (mis. 'ip|username') selama `lockout_seconds` setelah
    `max_attempts` kegagalan dalam jendela `lockout_seconds` terakhir."""

    max_keys = 10_000

    def __init__(
        self,
        max_attempts: int,
        lockout_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_attempts = max_attempts
        self.lockout_seconds = lockout_seconds
        self._clock = clock
        self._entries: dict[str, _Entry] = {}
        self._lock = threading.Lock()

    def __len__(self) -> int:
        return len(self._entries)

    def retry_after(self, key: str) -> int | None:
        """Detik sampai boleh mencoba lagi, atau None bila tidak terkunci."""
        now = self._clock()
        with self._lock:
            entry = self._entries.get(key)
            if entry is None or entry.locked_until <= now:
                if entry is not None and entry.locked_until:
                    del self._entries[key]  # kunci habis: mulai dari nol
                return None
            return max(1, math.ceil(entry.locked_until - now))

    def register_failure(self, key: str) -> None:
        now = self._clock()
        with self._lock:
            entry = self._entries.setdefault(key, _Entry())
            entry.failures = [t for t in entry.failures if now - t < self.lockout_seconds]
            entry.failures.append(now)
            if len(entry.failures) >= self.max_attempts:
                entry.locked_until = now + self.lockout_seconds
                entry.failures.clear()
                entry.blocked = 0  # D-57: kunci baru, hitungan blokir mulai lagi
            if len(self._entries) > self.max_keys:
                self._prune(now)

    def register_block(self, key: str) -> int:
        """Catat satu permintaan yang ditolak karena kunci masih aktif (D-57).

        Kembalian: urutan penolakan selama kunci ini (1 = penolakan pertama), atau 0 bila kunci
        ternyata sudah habis. Dipakai API-01 agar `login_blocked` tidak ditulis setiap permintaan.
        """
        now = self._clock()
        with self._lock:
            entry = self._entries.get(key)
            if entry is None or entry.locked_until <= now:
                return 0
            entry.blocked += 1
            return entry.blocked

    def reset(self, key: str) -> None:
        with self._lock:
            self._entries.pop(key, None)

    def _prune(self, now: float) -> None:
        stale = [
            k
            for k, e in self._entries.items()
            if e.locked_until <= now and all(now - t >= self.lockout_seconds for t in e.failures)
        ]
        for k in stale:
            del self._entries[k]
        # masih terlalu banyak: buang yang paling lama tidak aktif
        if len(self._entries) > self.max_keys:

            def last_seen(item: tuple[str, _Entry]) -> float:
                return max([item[1].locked_until, *item[1].failures])

            ordered = sorted(self._entries.items(), key=last_seen)
            for k, _ in ordered[: len(self._entries) - self.max_keys]:
                del self._entries[k]
