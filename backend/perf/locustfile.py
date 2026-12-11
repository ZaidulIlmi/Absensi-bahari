"""F-18 (SB9-NF-01..04): skenario uji beban "pagi sibuk" dengan Locust.

Setiap pengguna Guru memakai akun uji berikutnya (perf/out/manifest.json) dan menjalani satu pagi:
beranda → status hari ini (nonce) → jeda kamera → absen masuk GPS + wajah (foto sungguhan,
diverifikasi model ONNX di server) → riwayat; bila wali kelas: buka sesi kelas, pindai 25 kartu
satu per satu (jeda 1–3 detik, seperti guru memegang kartu), tutup sesi. Lalu "guru berikutnya
datang" (akun baru). Bila akun habis, pengguna hanya membuka beranda/riwayat sesekali.

Pengguna Pimpinan (Admin TU / Kepala Sekolah bergantian) membuka dashboard, rekap, peringkat, dan
log audit, sesekali mengunduh Excel.

Contoh (server: uvicorn di 127.0.0.1:8001, lihat docs/backend/tasks/F-18):
    PERF_PIMPINAN=1 PERF_ACCOUNTS=1-3,26-45 locust -f perf/locustfile.py --headless -u 2 -r 2 \
        --run-time 6m -H http://127.0.0.1:8001 --csv perf/out/ringan
    locust -f perf/locustfile.py --headless -u 50 -r 5 --run-time 4m -H http://127.0.0.1:8001 \
        --csv perf/out/beban
"""

from __future__ import annotations

import base64
import itertools
import json
import os
import random
import uuid
from collections import deque
from datetime import UTC, datetime
from pathlib import Path

import gevent
from locust import HttpUser, between, task

from perf.endpoints import name, url

PERF_DIR = Path(__file__).resolve().parent
MANIFEST = json.loads(
    Path(os.environ.get("PERF_MANIFEST", PERF_DIR / "out" / "manifest.json")).read_text("utf-8")
)
PHOTO = base64.b64encode(
    (PERF_DIR.parents[1] / "ml" / "tests" / "data" / "obama_2012.jpg").read_bytes()
).decode()
TOKENS = {k["id"]: k["qr_tokens"] for k in MANIFEST["classes"]}
SCHOOL = MANIFEST["school"]


def _accounts(spec: str | None) -> deque:
    """PERF_ACCOUNTS="1-3,26-45" → akun guru001..003 dan guru026..045; kosong = semua."""
    teachers = MANIFEST["teachers"]
    if not spec:
        return deque(teachers)
    chosen = []
    for part in spec.split(","):
        start, _, end = part.partition("-")
        chosen.extend(teachers[int(start) - 1 : int(end or start)])
    return deque(chosen)


POOL = _accounts(os.environ.get("PERF_ACCOUNTS"))
LEADERS = itertools.count(1)  # Pimpinan ke-1, 3, 5 = Admin TU; ke-2, 4 = Kepala Sekolah


def ep(key: str, **params: object) -> tuple[str, str]:
    """(path, nama statistik) untuk endpoint dari perf.endpoints."""
    return url(key, **params), name(key)


def _json(response) -> dict:
    try:
        return response.json()
    except ValueError:
        return {}


class GuruPagi(HttpUser):
    """SB9-NF-01, SB9-NF-02, SB9-NF-03: absen masuk dan pindai kartu oleh guru."""

    wait_time = between(5, 10)  # hanya untuk bacaan ringan setelah akun habis

    def on_start(self) -> None:
        self.headers: dict[str, str] = {}
        self.session_id: int | None = None

    def _login(self, username: str) -> bool:
        path, label = ep("login")
        with self.client.post(
            path,
            json={"username": username, "password": MANIFEST["password"]},
            name=label,
            catch_response=True,
        ) as response:
            token = _json(response).get("access_token")
            if response.status_code != 200 or not token:
                response.failure(f"login {username}: {response.status_code}")
                return False
        self.headers = {"Authorization": f"Bearer {token}"}
        return True

    def _get(self, key: str, **params: object):
        path, label = ep(key, **params)
        return self.client.get(path, headers=self.headers, name=label)

    def _check_in(self) -> None:
        path, label = ep("today")
        nonce = _json(self.client.get(path, headers=self.headers, name=label)).get("nonce")
        gevent.sleep(random.uniform(2, 4))  # guru membuka kamera dan menghadap layar
        path, label = ep("check_in")
        offset = random.uniform(-0.0001, 0.0001)  # ± 11 m dari titik sekolah
        with self.client.post(
            path,
            headers=self.headers,
            name=label,
            json={
                "nonce": nonce,
                "latitude": SCHOOL["latitude"] + offset,
                "longitude": SCHOOL["longitude"] - offset,
                "accuracy_m": 12.0,
                "photo": PHOTO,
                "client_event_id": f"beban-{uuid.uuid4().hex}",
                "captured_at": datetime.now(UTC).isoformat(),
            },
            catch_response=True,
        ) as response:
            if response.status_code != 201:
                response.failure(f"absen masuk {response.status_code}: {response.text[:120]}")

    def _scan_class(self, classroom_id: int) -> None:
        self._get("teacher_classes")
        path, label = ep("open_session")
        opened = self.client.post(
            path, headers=self.headers, name=label, json={"classroom_id": classroom_id}
        )
        session_id = _json(opened).get("id")
        if not session_id:
            return
        self.session_id = session_id
        self._get("session_detail", session_id=session_id)
        for token in TOKENS[classroom_id]:
            gevent.sleep(random.uniform(1, 3))  # siswa maju, kartu diarahkan ke kamera
            path, label = ep("scan", session_id=session_id)
            with self.client.post(
                path,
                headers=self.headers,
                name=label,
                json={
                    "events": [
                        {
                            "client_event_id": f"beban-{uuid.uuid4().hex}",
                            "qr_token": token,
                            "scanned_at": datetime.now(UTC).isoformat(),
                            "device_info": "locust",
                        }
                    ]
                },
                catch_response=True,
            ) as response:
                results = _json(response).get("results") or [{}]
                if response.status_code != 200 or results[0].get("result") != "recorded":
                    response.failure(f"pindai {response.status_code}: {response.text[:120]}")
        path, label = ep("close_session", session_id=session_id)
        self.client.post(path, headers=self.headers, name=label)

    @task
    def pagi(self) -> None:
        try:
            account = POOL.popleft()
        except IndexError:
            if self.headers:  # akun habis: guru sesekali membuka beranda/riwayat
                self._get(random.choice(["today", "history", "teacher_me"]))
            return
        if not self._login(account["username"]):
            return
        self._get("teacher_me")
        self._check_in()
        self._get("history")
        if account["classroom_id"]:
            self._scan_class(account["classroom_id"])


class Pimpinan(HttpUser):
    """SB9-F-05, SB9-NF-11: Admin TU / Kepala Sekolah membaca data (dashboard, rekap, peringkat)."""

    fixed_count = int(os.environ.get("PERF_PIMPINAN", "5"))
    wait_time = between(5, 15)

    def on_start(self) -> None:
        self.is_admin = next(LEADERS) % 2 == 1
        username = MANIFEST["admin"] if self.is_admin else MANIFEST["kepsek"]
        path, label = ep("login")
        response = self.client.post(
            path, json={"username": username, "password": MANIFEST["password"]}, name=label
        )
        self.headers = {"Authorization": f"Bearer {_json(response).get('access_token')}"}
        today = datetime.fromisoformat(MANIFEST["today"]).date()
        self.month = today.strftime("%Y-%m")
        self.month_start = today.replace(day=1).isoformat()
        self.today = today.isoformat()
        self.classroom_id = MANIFEST["classes"][0]["id"]

    def _get(self, key: str, params: dict | None = None) -> None:
        path, label = ep(key)
        self.client.get(path, headers=self.headers, params=params, name=label)

    @task(3)
    def dashboard(self) -> None:
        self._get("dashboard")

    @task(2)
    def rekap_guru(self) -> None:
        self._get("report_teachers", {"date_from": self.month_start, "date_to": self.today})

    @task(2)
    def rekap_siswa(self) -> None:
        self._get("report_students", {"month": self.month, "classroom_id": self.classroom_id})

    @task(2)
    def peringkat(self) -> None:
        self._get("early", {"type": random.choice(["teacher", "student"]), "period": "month"})

    @task(1)
    def log_audit(self) -> None:
        self._get("audit_logs", {"limit": 50})

    @task(1)
    def sesi_hari_ini(self) -> None:
        if self.is_admin:  # API-32: Admin TU dan Guru (Tabel 3.7); Kepala Sekolah lewat dashboard
            self._get("sessions")
        else:
            self._get("dashboard")

    @task(1)
    def unduh_rekap(self) -> None:
        self._get(
            "report_teachers_export",
            {"format": "xlsx", "date_from": self.month_start, "date_to": self.today},
        )
