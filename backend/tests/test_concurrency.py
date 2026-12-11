"""F-18 (SB9-NF-04): permintaan bersamaan tidak boleh saling mengunci (deadlock).

Uji beban 50 pengguna menemukan galat 500 di API-27: MariaDB 1213 "Deadlock found when trying to get
lock" pada `issue_nonce`. Penyebabnya:
- DELETE nonce lama `WHERE teacher_id = ? AND date < ?` yang tidak menemukan baris tetap memasang
  *gap lock* (REPEATABLE READ);
- dua guru yang meminta nonce bersamaan lalu saling menghalangi INSERT berikutnya.

Tes ini memakai data yang benar-benar di-commit (bukan transaksi yang dibatalkan), karena kunci
hanya terjadi antar-koneksi. Data dihapus lagi di akhir tes.
"""

from __future__ import annotations

import threading
from datetime import UTC, date, datetime

from sqlalchemy import text
from sqlalchemy.orm import Session

import app.main  # noqa: F401 - muat aplikasi dulu (urutan impor sama dengan server)
from app.services.attendance import issue_nonce

GURU = 30
ROUNDS = 3


def test_api27_banyak_guru_meminta_nonce_bersamaan_tanpa_deadlock(migrated_engine):
    with migrated_engine.begin() as conn:
        teacher_ids = []
        for n in range(GURU):
            user_id = conn.execute(
                text(
                    "INSERT INTO users (username, password_hash, full_name, role)"
                    " VALUES (:u, 'x', :f, 'guru')"
                ),
                {"u": f"serentak{n:02d}", "f": f"Guru Serentak {n}"},
            ).lastrowid
            teacher_ids.append(
                conn.execute(
                    text("INSERT INTO teacher_profiles (user_id, nip) VALUES (:u, :n)"),
                    {"u": user_id, "n": f"SERENTAK{n:02d}"},
                ).lastrowid
            )
    errors: list[BaseException] = []
    try:
        for round_no in range(ROUNDS):
            barrier = threading.Barrier(GURU)
            day = date(2026, 12, 7 + round_no)  # hari berganti: nonce kemarin ikut dihapus
            now = datetime(2026, 12, 7 + round_no, 0, 0, tzinfo=UTC)

            def ask(
                teacher_id: int,
                day: date = day,
                now: datetime = now,
                barrier: threading.Barrier = barrier,
            ) -> None:
                try:
                    with Session(migrated_engine) as db:
                        barrier.wait(timeout=30)
                        issue_nonce(db, teacher_id, day, now)
                except BaseException as error:  # noqa: BLE001 - dikumpulkan untuk assert
                    errors.append(error)

            threads = [threading.Thread(target=ask, args=(t,)) for t in teacher_ids]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(timeout=60)
        assert errors == [], f"{len(errors)} permintaan gagal, mis. {errors[:1]}"
        with migrated_engine.connect() as conn:
            left = conn.execute(
                text("SELECT COUNT(*), MIN(date) FROM teacher_nonces WHERE teacher_id IN :ids"),
                {"ids": tuple(teacher_ids)},
            ).one()
        assert left[0] == GURU  # satu nonce per guru: hanya hari terakhir yang tersisa
        assert left[1] == date(2026, 12, 7 + ROUNDS - 1)
    finally:
        with migrated_engine.begin() as conn:
            ids = {"ids": tuple(teacher_ids)}
            conn.execute(text("DELETE FROM teacher_nonces WHERE teacher_id IN :ids"), ids)
            users = [
                r[0]
                for r in conn.execute(
                    text("SELECT user_id FROM teacher_profiles WHERE id IN :ids"), ids
                )
            ]
            conn.execute(text("DELETE FROM teacher_profiles WHERE id IN :ids"), ids)
            conn.execute(text("DELETE FROM users WHERE id IN :ids"), {"ids": tuple(users)})
