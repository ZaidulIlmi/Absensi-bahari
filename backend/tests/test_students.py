"""F-06: kelola siswa — API-15..19 (SB9-F-06, SB9-F-04, SB9-D-02; C300 Tabel 3.5, 3.2 students)."""

from __future__ import annotations

import json
import re
import time

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import AuditLog, Student
from tests.factories import auth_headers, insert, make_session, make_user

URL = "/api/admin/students"
IMPORT_URL = f"{URL}/import"
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{24,80}")


@pytest.fixture
def admin(conn) -> dict[str, str]:
    return auth_headers(conn, "admin")


def classroom(conn, name: str = "4A", grade: str = "4") -> int:
    user_id = make_user(conn, role="guru")
    teacher_id = insert(conn, "teacher_profiles", user_id=user_id, nip=f"NIP-{user_id}")
    return insert(conn, "classrooms", name=name, grade=grade, homeroom_teacher_id=teacher_id)


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action).order_by(AuditLog.id))
    return [{"actor": r.actor_user_id, **json.loads(r.detail)} for r in rows]


def create(client, admin, classroom_id: int, **overrides) -> dict:
    body = {"nis": "2024001", "full_name": "Ahmad Fauzi", "classroom_id": classroom_id, **overrides}
    response = client.post(URL, headers=admin, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def token_of(session: Session, student_id: int) -> str:
    session.expire_all()
    return session.scalar(select(Student.qr_token).where(Student.id == student_id))


# --- hak akses ---------------------------------------------------------------------------------


@pytest.mark.parametrize(("role", "status"), [("admin", 200), ("kepsek", 200), ("guru", 403)])
def test_api15_daftar_siswa_admin_dan_kepsek(api_client, conn, role, status):
    assert api_client.get(URL, headers=auth_headers(conn, role)).status_code == status


@pytest.mark.parametrize("role", ["kepsek", "guru"])
def test_api16_19_hanya_admin(api_client, conn, role):
    headers = auth_headers(conn, role)
    kelas = classroom(conn)
    student_id = insert(
        conn, "students", nis="X1", full_name="X", classroom_id=kelas, qr_token="t1"
    )
    body = {"nis": "N1", "full_name": "Y", "classroom_id": kelas}
    assert api_client.post(URL, headers=headers, json=body).status_code == 403
    assert (
        api_client.patch(
            f"{URL}/{student_id}", headers=headers, json={"full_name": "Z"}
        ).status_code
        == 403
    )
    assert api_client.delete(f"{URL}/{student_id}", headers=headers).status_code == 403
    files = {"file": ("siswa.csv", b"nis,nama,kelas\n1,A,4A\n", "text/csv")}
    assert api_client.post(IMPORT_URL, headers=headers, files=files).status_code == 403


# --- API-16 tambah + qr_token ------------------------------------------------------------------


def test_api16_tambah_siswa_qr_token_acak(api_client, conn, session, admin):
    kelas = classroom(conn)
    body = create(api_client, admin, kelas, nis=" 2024001 ", full_name=" Ahmad Fauzi ")
    assert body == {
        "id": body["id"],
        "nis": "2024001",
        "full_name": "Ahmad Fauzi",
        "classroom": {"id": kelas, "name": "4A"},
        "is_active": True,
        "created_at": body["created_at"],
    }
    assert "qr_token" not in body  # kode kartu tidak dikirim ke layar (C300 3.6)
    token = token_of(session, body["id"])
    assert TOKEN_PATTERN.fullmatch(token)
    assert "2024001" not in token


def test_api16_qr_token_berbeda_tiap_siswa(api_client, conn, session, admin):
    kelas = classroom(conn)
    ids = [create(api_client, admin, kelas, nis=f"N{i}")["id"] for i in range(20)]
    tokens = {token_of(session, i) for i in ids}
    assert len(tokens) == 20


def test_api16_tercatat_tanpa_qr_token(api_client, conn, session, admin):
    body = create(api_client, admin, classroom(conn))
    [entry] = audits(session, "student_created")
    assert entry["student_id"] == body["id"]
    assert entry["nis"] == "2024001"
    assert entry["classroom"] == "4A"
    raw = session.scalar(select(AuditLog.detail).where(AuditLog.action == "student_created"))
    assert token_of(session, body["id"]) not in raw


def test_api16_nis_ganda_409(api_client, conn, session, admin):
    kelas = classroom(conn)
    create(api_client, admin, kelas)
    response = api_client.post(
        URL, headers=admin, json={"nis": "2024001", "full_name": "Lain", "classroom_id": kelas}
    )
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "duplicate",
        "message": "Gagal: NIS sudah terdaftar dalam basis data",
        "field": "nis",
    }
    assert session.scalar(select(func.count()).select_from(Student)) == 1


@pytest.mark.parametrize(
    ("override", "field", "message"),
    [
        ({"nis": ""}, "nis", "Gagal: Kolom ini wajib diisi"),
        (
            {"nis": "20 24"},
            "nis",
            "Gagal: NIS hanya boleh angka, huruf, titik, atau tanda minus (maks. 40 karakter)",
        ),
        ({"full_name": "  "}, "full_name", "Gagal: Kolom ini wajib diisi"),
        ({"full_name": "x" * 121}, "full_name", "Gagal: Nama maksimal 120 karakter"),
        ({"classroom_id": None}, "classroom_id", "Gagal: Kolom ini wajib diisi"),
        ({"classroom_id": 999999}, "classroom_id", "Gagal: Kelas tidak ditemukan"),
    ],
)
def test_api16_isian_tidak_valid_422(api_client, conn, admin, override, field, message):
    body = {"nis": "1", "full_name": "A", "classroom_id": classroom(conn), **override}
    response = api_client.post(URL, headers=admin, json=body)
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "invalid_field",
        "message": message,
        "field": field,
    }


def test_api16_simpan_maksimal_1_detik(api_client, conn, admin):
    """SB9-F-06: simpan data siswa ≤ 1 detik per entri."""
    kelas = classroom(conn)
    durations = []
    for i in range(10):
        start = time.perf_counter()
        create(api_client, admin, kelas, nis=f"T{i}")
        durations.append(time.perf_counter() - start)
    assert max(durations) <= 1.0


# --- API-15 daftar -----------------------------------------------------------------------------


def test_api15_filter_kelas_cari_status_dan_halaman(api_client, conn, admin):
    a, b = classroom(conn, "1A", "1"), classroom(conn, "2A", "2")
    for i in range(30):
        insert(
            conn,
            "students",
            nis=f"A{i:03d}",
            full_name=f"Siswa A{i:03d}",
            classroom_id=a,
            qr_token=f"a{i}",
        )
    insert(conn, "students", nis="B001", full_name="Bunga Citra", classroom_id=b, qr_token="b1")
    insert(
        conn, "students", nis="B002", full_name="Dodi", classroom_id=b, qr_token="b2", is_active=0
    )

    def get(**params):
        response = api_client.get(URL, headers=admin, params=params)
        assert response.status_code == 200
        return response.json()

    page = get(classroom_id=a, limit=25, offset=0)
    assert page["total"] == 30 and len(page["items"]) == 25
    assert page["items"][0]["full_name"] == "Siswa A000"
    assert page["limit"] == 25 and page["offset"] == 0
    assert len(get(classroom_id=a, limit=25, offset=25)["items"]) == 5
    assert [s["nis"] for s in get(q="bunga")["items"]] == ["B001"]
    assert [s["nis"] for s in get(q="B00", is_active="false")["items"]] == ["B002"]
    assert all("qr_token" not in s for s in page["items"])


def test_api15_siswa_tanpa_kelas(api_client, conn, admin):
    insert(conn, "students", nis="L1", full_name="Lulus", classroom_id=None, qr_token="l1")
    item = api_client.get(URL, headers=admin, params={"q": "L1"}).json()["items"][0]
    assert item["classroom"] is None


def test_api15_batas_limit(api_client, admin):
    assert api_client.get(URL, headers=admin, params={"limit": 201}).status_code == 422


# --- API-17 ubah -------------------------------------------------------------------------------


def test_api17_ubah_pindah_kelas_nonaktifkan_tercatat(api_client, conn, session, admin):
    a, b = classroom(conn, "4A"), classroom(conn, "5A", "5")
    siswa = create(api_client, admin, a)
    response = api_client.patch(
        f"{URL}/{siswa['id']}",
        headers=admin,
        json={"full_name": "Ahmad F.", "classroom_id": b, "is_active": False},
    )
    assert response.status_code == 200
    assert response.json()["classroom"] == {"id": b, "name": "5A"}
    assert response.json()["is_active"] is False
    [entry] = audits(session, "student_updated")
    assert entry["changes"] == {
        "full_name": ["Ahmad Fauzi", "Ahmad F."],
        "classroom": ["4A", "5A"],
        "is_active": [True, False],
    }


def test_api17_lepas_dari_kelas(api_client, conn, admin):
    siswa = create(api_client, admin, classroom(conn))
    response = api_client.patch(f"{URL}/{siswa['id']}", headers=admin, json={"classroom_id": None})
    assert response.status_code == 200
    assert response.json()["classroom"] is None


def test_api17_buat_ulang_qr_token(api_client, conn, session, admin):
    """Kartu hilang: kode lama tidak berlaku lagi (SB9-F-04)."""
    siswa = create(api_client, admin, classroom(conn))
    old = token_of(session, siswa["id"])
    response = api_client.patch(
        f"{URL}/{siswa['id']}", headers=admin, json={"reset_qr_token": True}
    )
    assert response.status_code == 200
    new = token_of(session, siswa["id"])
    assert new != old and TOKEN_PATTERN.fullmatch(new)
    [entry] = audits(session, "student_updated")
    assert entry["changes"] == {"qr_token": "dibuat ulang"}
    raw = session.scalar(select(AuditLog.detail).where(AuditLog.action == "student_updated"))
    assert old not in raw and new not in raw


def test_api17_ubah_nis(api_client, conn, session, admin):
    siswa = create(api_client, admin, classroom(conn))
    response = api_client.patch(f"{URL}/{siswa['id']}", headers=admin, json={"nis": "2025999"})
    assert response.json()["nis"] == "2025999"
    [entry] = audits(session, "student_updated")
    assert entry["changes"] == {"nis": ["2024001", "2025999"]}


def test_api17_nis_ganda_409(api_client, conn, admin):
    kelas = classroom(conn)
    create(api_client, admin, kelas)
    other = create(api_client, admin, kelas, nis="2024002")
    response = api_client.patch(f"{URL}/{other['id']}", headers=admin, json={"nis": "2024001"})
    assert response.status_code == 409
    assert response.json()["detail"]["field"] == "nis"


def test_api17_tanpa_perubahan_tidak_dicatat(api_client, conn, session, admin):
    siswa = create(api_client, admin, classroom(conn))
    response = api_client.patch(f"{URL}/{siswa['id']}", headers=admin, json={"nis": "2024001"})
    assert response.status_code == 200
    assert audits(session, "student_updated") == []


def test_api17_siswa_tidak_ada_404(api_client, admin):
    response = api_client.patch(f"{URL}/999999", headers=admin, json={"full_name": "X"})
    assert response.status_code == 404
    assert response.json()["detail"] == {
        "code": "student_not_found",
        "message": "Gagal: Data siswa tidak ditemukan",
    }


# --- API-18 hapus ------------------------------------------------------------------------------


def test_api18_hapus_siswa_tanpa_riwayat(api_client, conn, session, admin):
    siswa = create(api_client, admin, classroom(conn))
    response = api_client.delete(f"{URL}/{siswa['id']}", headers=admin)
    assert response.status_code == 200
    assert response.json() == {"message": "Berhasil: Data siswa dihapus"}
    assert session.get(Student, siswa["id"]) is None
    [entry] = audits(session, "student_deleted")
    assert entry["nis"] == "2024001"


def test_api18_punya_riwayat_absensi_ditolak(api_client, conn, admin):
    kelas = classroom(conn)
    siswa = create(api_client, admin, kelas)
    session_id = make_session(conn, classroom_id=kelas)
    insert(
        conn,
        "student_attendances",
        session_id=session_id,
        student_id=siswa["id"],
        status="hadir",
        method="qr",
        client_event_id=f"evt-{siswa['id']}",
    )
    response = api_client.delete(f"{URL}/{siswa['id']}", headers=admin)
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "code": "student_has_history",
        "message": "Gagal: Siswa sudah punya riwayat absensi. Nonaktifkan siswa, jangan dihapus",
    }


def test_api18_siswa_tidak_ada_404(api_client, admin):
    response = api_client.delete(f"{URL}/999999", headers=admin)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "student_not_found"


# --- API-19 impor CSV --------------------------------------------------------------------------


def upload(client, admin, content: bytes | str, filename: str = "siswa.csv"):
    data = content.encode("utf-8") if isinstance(content, str) else content
    return client.post(IMPORT_URL, headers=admin, files={"file": (filename, data, "text/csv")})


def six_classes(conn) -> list[str]:
    names = [f"{g}A" for g in range(1, 7)]
    for g, name in enumerate(names, start=1):
        classroom(conn, name, str(g))
    return names


def test_api19_impor_180_siswa(api_client, conn, session, admin):
    """SB9-D-02/D-04: impor ±180 siswa (6 kelas × 30) dari CSV lama sekolah."""
    names = six_classes(conn)
    rows = ["nis,nama,kelas"] + [f"2024{i:04d},Siswa Nomor {i},{names[i % 6]}" for i in range(180)]
    start = time.perf_counter()
    response = upload(api_client, admin, "\n".join(rows) + "\n")
    elapsed = time.perf_counter() - start
    assert response.status_code == 200, response.text
    assert response.json() == {"total_rows": 180, "imported": 180, "failed": []}
    assert elapsed <= 3.0
    print(f"\nimpor 180 siswa: {elapsed:.3f} s")
    tokens = session.scalars(select(Student.qr_token)).all()
    assert len(tokens) == 180 and len(set(tokens)) == 180
    assert all(TOKEN_PATTERN.fullmatch(t) for t in tokens)
    [entry] = audits(session, "students_imported")
    assert entry == {
        "actor": entry["actor"],
        "filename": "siswa.csv",
        "total_rows": 180,
        "imported": 180,
        "failed": 0,
        "ip": entry["ip"],
        "user_agent": entry["user_agent"],
    }


def test_api19_laporan_baris_gagal_dan_baris_valid_tetap_masuk(api_client, conn, session, admin):
    six_classes(conn)
    insert(
        conn, "students", nis="LAMA1", full_name="Sudah Ada", classroom_id=None, qr_token="lama1"
    )
    csv = "\n".join(
        [
            "nis,nama,kelas",
            "1001,Ani,1A",  # 2 ok
            ",Tanpa NIS,1A",  # 3
            "1003,,1A",  # 4
            "1004,Tanpa Kelas,",  # 5
            "1005,Kelas Salah,7Z",  # 6
            "1001,Ganda Di Berkas,1A",  # 7
            "LAMA1,Sudah Terdaftar,1A",  # 8
            "10 06,Format Salah,1A",  # 9
            "1007,Budi,2a",  # 10 ok (huruf kecil)
            ",,",  # 11 baris kosong dilewati
            "1008,Cici , 3A ",  # 12 ok (spasi dibuang)
        ]
    )
    response = upload(api_client, admin, csv)
    assert response.status_code == 200
    body = response.json()
    assert body["total_rows"] == 10
    assert body["imported"] == 3
    assert body["failed"] == [
        {
            "line": 3,
            "nis": "",
            "full_name": "Tanpa NIS",
            "kelas": "1A",
            "reason": "NIS wajib diisi",
        },
        {"line": 4, "nis": "1003", "full_name": "", "kelas": "1A", "reason": "Nama wajib diisi"},
        {
            "line": 5,
            "nis": "1004",
            "full_name": "Tanpa Kelas",
            "kelas": "",
            "reason": "Kelas wajib diisi",
        },
        {
            "line": 6,
            "nis": "1005",
            "full_name": "Kelas Salah",
            "kelas": "7Z",
            "reason": 'Kelas "7Z" tidak ditemukan',
        },
        {
            "line": 7,
            "nis": "1001",
            "full_name": "Ganda Di Berkas",
            "kelas": "1A",
            "reason": "NIS ganda di berkas (sama dengan baris 2)",
        },
        {
            "line": 8,
            "nis": "LAMA1",
            "full_name": "Sudah Terdaftar",
            "kelas": "1A",
            "reason": "NIS sudah terdaftar",
        },
        {
            "line": 9,
            "nis": "10 06",
            "full_name": "Format Salah",
            "kelas": "1A",
            "reason": "Format NIS tidak valid",
        },
    ]
    names = set(session.scalars(select(Student.full_name)).all())
    assert {"Ani", "Budi", "Cici", "Sudah Ada"} == names


def test_api19_excel_titik_koma_bom_dan_judul_kolom_lain(api_client, conn, session, admin):
    six_classes(conn)
    csv = "﻿NISN;Nama Lengkap;Kelas\r\n2001;Siti Aminah;1A\r\n2002;Rudi;2A\r\n"
    response = upload(api_client, admin, csv.encode("utf-8"))
    assert response.status_code == 200
    assert response.json()["imported"] == 2


def test_api19_berkas_ansi_windows(api_client, conn, session, admin):
    six_classes(conn)
    csv = "nis;nama;kelas\r\n3001;André Café;1A\r\n".encode("cp1252")
    response = upload(api_client, admin, csv)
    assert response.json()["imported"] == 1
    assert session.scalar(select(Student.full_name).where(Student.nis == "3001")) == "André Café"


@pytest.mark.parametrize(
    ("content", "message"),
    [
        ("nama,kelas\nAni,1A\n", "Gagal: Baris pertama harus berisi judul kolom nis, nama, kelas"),
        ("nis,nama,kelas\n", "Gagal: Berkas CSV tidak berisi data siswa"),
        ("", "Gagal: Berkas CSV tidak berisi data siswa"),
        (b"\x89PNG\r\n\x1a\n\x00\x00\x00", "Gagal: Berkas bukan CSV yang bisa dibaca"),
    ],
)
def test_api19_berkas_tidak_valid_422(api_client, conn, admin, content, message):
    response = upload(api_client, admin, content)
    assert response.status_code == 422
    assert response.json()["detail"] == {"code": "invalid_csv", "message": message}


def test_api19_nama_terlalu_panjang(api_client, conn, admin):
    six_classes(conn)
    response = upload(api_client, admin, f"nis,nama,kelas\n1,{'x' * 121},1A\n")
    assert response.json()["failed"][0]["reason"] == "Nama maksimal 120 karakter"


def test_api19_sel_raksasa_bukan_csv(api_client, admin):
    response = upload(api_client, admin, "nis,nama,kelas\n1," + "x" * 200_000 + ",1A\n")
    assert response.status_code == 422
    assert response.json()["detail"]["message"] == "Gagal: Berkas bukan CSV yang bisa dibaca"


def test_api19_terlalu_banyak_baris(api_client, conn, admin):
    six_classes(conn)
    rows = ["nis,nama,kelas"] + [f"{i},S{i},1A" for i in range(2001)]
    response = upload(api_client, admin, "\n".join(rows))
    assert response.status_code == 422
    assert response.json()["detail"]["message"] == "Gagal: Maksimal 2000 baris siswa per berkas"


def test_api19_berkas_terlalu_besar(api_client, admin):
    response = upload(api_client, admin, b"nis,nama,kelas\n" + b"x" * (1024 * 1024 + 1))
    assert response.status_code == 413
    assert response.json()["detail"] == {
        "code": "file_too_large",
        "message": "Gagal: Ukuran berkas maksimal 1 MB",
    }


def test_api19_tanpa_berkas_422(api_client, admin):
    assert api_client.post(IMPORT_URL, headers=admin).status_code == 422
