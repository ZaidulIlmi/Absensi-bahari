"""F-03: pembatasan percobaan login (BUILD_PLAN F-03; melindungi SB9-F-08 dari tebak kata sandi)."""

from __future__ import annotations

from app.core.rate_limit import LoginAttemptLimiter


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make(max_attempts=3, lockout_seconds=60):
    clock = FakeClock()
    return LoginAttemptLimiter(max_attempts, lockout_seconds, clock=clock), clock


def test_belum_terkunci_sebelum_batas():
    limiter, _ = make()
    limiter.register_failure("k")
    limiter.register_failure("k")
    assert limiter.retry_after("k") is None


def test_terkunci_setelah_batas_dan_terbuka_setelah_waktu_habis():
    limiter, clock = make()
    for _ in range(3):
        limiter.register_failure("k")
    assert limiter.retry_after("k") == 60
    clock.now += 59.2
    assert limiter.retry_after("k") == 1
    clock.now += 1
    assert limiter.retry_after("k") is None
    # setelah kunci habis, hitungan mulai dari nol
    limiter.register_failure("k")
    assert limiter.retry_after("k") is None


def test_kegagalan_lama_tidak_dihitung():
    limiter, clock = make()
    limiter.register_failure("k")
    limiter.register_failure("k")
    clock.now += 61
    limiter.register_failure("k")
    assert limiter.retry_after("k") is None


def test_reset_menghapus_hitungan():
    limiter, _ = make()
    limiter.register_failure("k")
    limiter.register_failure("k")
    limiter.reset("k")
    limiter.register_failure("k")
    assert limiter.retry_after("k") is None


def test_kunci_lain_tidak_terpengaruh():
    limiter, _ = make()
    for _ in range(3):
        limiter.register_failure("a")
    assert limiter.retry_after("a") is not None
    assert limiter.retry_after("b") is None


def test_memori_dibatasi():
    limiter, clock = make()
    limiter.max_keys = 10
    for i in range(50):
        limiter.register_failure(f"k{i}")
        clock.now += 0.01
    assert len(limiter) <= 10


def test_register_block_menghitung_penolakan_selama_kunci():
    """D-57: hitungan penolakan dipakai agar `login_blocked` tidak ditulis tiap permintaan."""
    limiter, clock = make()
    assert limiter.register_block("k") == 0  # belum terkunci
    for _ in range(3):
        limiter.register_failure("k")
    assert limiter.register_block("k") == 1
    assert limiter.register_block("k") == 2
    assert limiter.register_block("k") == 3


def test_register_block_mulai_dari_nol_pada_kunci_baru():
    limiter, clock = make()
    for _ in range(3):
        limiter.register_failure("k")
    assert limiter.register_block("k") == 1
    clock.now += 61  # kunci habis
    assert limiter.register_block("k") == 0
    for _ in range(3):
        limiter.register_failure("k")
    assert limiter.register_block("k") == 1  # kunci baru, bukan melanjutkan hitungan lama
