"""F-13: cetak kartu QR siswa — API-14 (SB9-F-04, C200 Fitur 4 dan UC-04).

- PDF A4, 8 kartu per lembar, ≤ 5 detik;
- QR di PDF terbaca: PDF dirender ke gambar (pypdfium2) lalu didekode ZXing, dan jsQR (dekoder
  yang dipakai S04 F-12) bila Node dan frontend/node_modules tersedia;
- hanya siswa aktif; bisa per kelas atau siswa terpilih (C200: "per rombongan dan per orangan").
"""

from __future__ import annotations

import io
import json
import shutil
import subprocess
import time
from pathlib import Path

import pypdfium2 as pdfium
import pytest
import zxingcpp
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import AuditLog
from tests.factories import auth_headers, insert, make_user

A4 = (595.28, 841.89)  # titik PDF (1/72 inci)
FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
# Node: baca piksel abu-abu dari stdin, dekode dengan jsQR (sama dengan QrScanner di S04).
JSQR_SCRIPT = ";".join(
    [
        "const jsQR=require('jsqr')",
        "let b=[]",
        "process.stdin.on('data',d=>b.push(d))",
        "process.stdin.on('end',()=>{const g=Buffer.concat(b)",
        "const [w,h]=process.argv.slice(1).map(Number)",
        "const rgba=new Uint8ClampedArray(w*h*4)",
        "for(let i=0;i<w*h;i++){rgba[i*4]=rgba[i*4+1]=rgba[i*4+2]=g[i];rgba[i*4+3]=255}",
        "const r=jsQR(rgba,w,h)",
        "process.stdout.write(r?r.data:'')})",
    ]
)


def url(classroom_id: int) -> str:
    return f"/api/admin/classes/{classroom_id}/qr-cards.pdf"


@pytest.fixture
def admin(conn) -> dict[str, str]:
    return auth_headers(conn, "admin")


def classroom(conn, name: str = "4A") -> int:
    user_id = make_user(conn, role="guru")
    teacher_id = insert(conn, "teacher_profiles", user_id=user_id, nip=f"NIP-{user_id}")
    return insert(conn, "classrooms", name=name, grade=name[0], homeroom_teacher_id=teacher_id)


def students(conn, classroom_id: int, count: int, *, prefix: str = "Siswa", active: bool = True):
    rows = []
    for n in range(count):
        token = f"Tk{classroom_id:03d}{n:03d}_{prefix[:3]}-abcdefghijKLMNOPQRS"[:32]
        name = f"{prefix} {chr(65 + n % 26)}{n:02d}"
        student_id = insert(
            conn,
            "students",
            nis=f"{classroom_id:03d}{n:04d}{prefix[:2]}",
            full_name=name,
            classroom_id=classroom_id,
            qr_token=token,
            is_active=1 if active else 0,
        )
        rows.append({"id": student_id, "token": token, "name": name})
    return rows


def pdf_pages(content: bytes) -> pdfium.PdfDocument:
    return pdfium.PdfDocument(content)


def render(page, dpi: int = 200) -> Image.Image:
    return page.render(scale=dpi / 72).to_pil().convert("L")


def decode_all(content: bytes, dpi: int = 200) -> list[list[str]]:
    """Isi QR per halaman (ZXing)."""
    found = []
    for page in pdf_pages(content):
        codes = zxingcpp.read_barcodes(render(page, dpi), formats=zxingcpp.BarcodeFormat.QRCode)
        found.append(sorted(c.text for c in codes))
    return found


def page_text(content: bytes) -> str:
    return "\n".join(p.get_textpage().get_text_range() for p in pdf_pages(content))


def audits(session: Session, action: str) -> list[dict]:
    rows = session.scalars(select(AuditLog).where(AuditLog.action == action))
    return [json.loads(r.detail) for r in rows]


# --- hak akses dan error ------------------------------------------------------------------------


@pytest.mark.parametrize("role", ["kepsek", "guru"])
def test_api14_hanya_admin(api_client, conn, role):
    kelas = classroom(conn)
    students(conn, kelas, 1)
    assert api_client.get(url(kelas), headers=auth_headers(conn, role)).status_code == 403


def test_api14_kelas_tidak_ada(api_client, admin):
    response = api_client.get(url(999_999), headers=admin)
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "classroom_not_found"


def test_api14_kelas_tanpa_siswa_aktif_pesan_c200(api_client, conn, admin):
    """C200 Fitur 4 skenario negatif: "Gagal: Tidak ada data siswa pada kelas yang dipilih"."""
    kelas = classroom(conn)
    students(conn, kelas, 2, active=False)
    response = api_client.get(url(kelas), headers=admin)
    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "no_students",
        "message": "Gagal: Tidak ada data siswa pada kelas yang dipilih",
    }


# --- isi PDF ------------------------------------------------------------------------------------


def test_api14_pdf_a4_delapan_kartu_per_lembar(api_client, conn, admin):
    kelas = classroom(conn, "4A")
    rows = students(conn, kelas, 10)
    response = api_client.get(url(kelas), headers=admin)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == 'attachment; filename="kartu-qr-4A.pdf"'
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-card-count"] == "10"
    pdf = pdf_pages(response.content)
    assert len(pdf) == 2
    for page in pdf:
        width, height = page.get_size()
        assert width == pytest.approx(A4[0], abs=0.5)
        assert height == pytest.approx(A4[1], abs=0.5)
    codes = decode_all(response.content)
    assert [len(c) for c in codes] == [8, 2]
    assert sorted(sum(codes, [])) == sorted(r["token"] for r in rows)


def test_api14_qr_terbaca_resolusi_kamera(api_client, conn, admin):
    """Kartu difoto kamera HP ±30 cm kira-kira setara 100 dpi; QR tetap terbaca."""
    kelas = classroom(conn)
    rows = students(conn, kelas, 8)
    response = api_client.get(url(kelas), headers=admin)
    assert sorted(decode_all(response.content, dpi=100)[0]) == sorted(r["token"] for r in rows)


def test_api14_kartu_berisi_nama_nis_kelas_sekolah(api_client, conn, admin):
    kelas = classroom(conn, "5B")
    rows = students(conn, kelas, 3)
    text = page_text(api_client.get(url(kelas), headers=admin).content)
    assert "SD BAHARI MUHAMMADIYAH 9" in text
    assert "KARTU PRESENSI SISWA" in text
    for row in rows:
        assert row["name"] in text
    assert "NIS" in text
    assert "Kelas 5B" in text
    for row in rows:  # kode kartu hanya ada sebagai gambar QR, tidak sebagai teks
        assert row["token"] not in text


def test_api14_hanya_siswa_aktif_urut_nama(api_client, conn, admin):
    kelas = classroom(conn)
    aktif = students(conn, kelas, 3, prefix="Zahra")
    nonaktif = students(conn, kelas, 2, prefix="Budi", active=False)
    content = api_client.get(url(kelas), headers=admin).content
    codes = decode_all(content)[0]
    assert sorted(codes) == sorted(r["token"] for r in aktif)
    assert not set(codes) & {r["token"] for r in nonaktif}


def test_api14_siswa_terpilih_saja(api_client, conn, admin):
    """C200: cetak per orangan, mis. kartu pengganti setelah kode dibuat ulang (API-17)."""
    kelas = classroom(conn)
    rows = students(conn, kelas, 5)
    pick = [rows[1]["id"], rows[3]["id"]]
    response = api_client.get(url(kelas), headers=admin, params=[("student_id", i) for i in pick])
    assert response.status_code == 200
    assert (
        response.headers["content-disposition"] == 'attachment; filename="kartu-qr-4A-2-siswa.pdf"'
    )
    assert decode_all(response.content) == [sorted([rows[1]["token"], rows[3]["token"]])]


def test_api14_siswa_terpilih_harus_aktif_di_kelas_itu(api_client, conn, admin):
    kelas = classroom(conn)
    lain = classroom(conn, "6C")
    students(conn, kelas, 2)
    asing = students(conn, lain, 1)[0]
    response = api_client.get(url(kelas), headers=admin, params={"student_id": asing["id"]})
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == "student_id"


def test_api14_nama_panjang_tetap_muat(api_client, conn, admin):
    kelas = classroom(conn)
    name = "Muhammad Raihan Alfarizqi Putra Pratama Wijayakusuma Hadiningrat"
    insert(conn, "students", nis="99001", full_name=name, classroom_id=kelas, qr_token="L" * 32)
    content = api_client.get(url(kelas), headers=admin).content
    text = page_text(content).replace("\r", " ").replace("\n", " ")
    assert "Muhammad Raihan" in text
    assert decode_all(content) == [["L" * 32]]


def test_api14_maksimal_5_detik_untuk_40_siswa(api_client, conn, admin):
    """SB9-F-04: PDF kelas ≤ 5 detik (kelas besar 40 siswa = 5 lembar)."""
    kelas = classroom(conn)
    students(conn, kelas, 40)
    start = time.perf_counter()
    response = api_client.get(url(kelas), headers=admin)
    elapsed = time.perf_counter() - start
    assert response.status_code == 200
    assert len(pdf_pages(response.content)) == 5
    assert elapsed < 5.0, f"{elapsed:.2f} detik"


def test_api14_tercatat_di_log_audit_tanpa_kode(api_client, conn, session, admin):
    kelas = classroom(conn)
    rows = students(conn, kelas, 9)
    api_client.get(url(kelas), headers=admin)
    detail = audits(session, "qr_cards_printed")
    assert len(detail) == 1
    assert detail[0]["classroom_id"] == kelas
    assert detail[0]["cards"] == 9
    assert detail[0]["pages"] == 2
    assert detail[0]["selected"] is False
    assert not any(r["token"] in json.dumps(detail) for r in rows)


def test_api14_logo_sekolah_dipakai_bila_ada(api_client, conn, admin, tmp_path):
    """Logo dari SCHOOL_LOGO_PATH; tanpa logo dipakai lingkaran "SD BM9" (D-13)."""
    logo = tmp_path / "logo.png"
    Image.new("RGB", (64, 64), (27, 95, 170)).save(logo)
    kelas = classroom(conn)
    students(conn, kelas, 1)
    # Tanpa logo ditulis eksplisit: tidak bergantung pada SCHOOL_LOGO_PATH di backend/.env pengembang.
    api_client.app.dependency_overrides[get_settings] = lambda: Settings(school_logo_path=None)
    without = api_client.get(url(kelas), headers=admin).content
    page = pdf_pages(without)[0]
    assert len(list(page.get_objects(filter=[pdfium.raw.FPDF_PAGEOBJ_IMAGE]))) == 0
    assert "SD BM9" in page_text(without)

    api_client.app.dependency_overrides[get_settings] = lambda: Settings(school_logo_path=str(logo))
    with_logo = api_client.get(url(kelas), headers=admin).content
    page = pdf_pages(with_logo)[0]
    assert len(list(page.get_objects(filter=[pdfium.raw.FPDF_PAGEOBJ_IMAGE]))) == 1


@pytest.mark.skipif(
    shutil.which("node") is None or not (FRONTEND / "node_modules" / "jsqr").exists(),
    reason="butuh Node dan frontend/node_modules (npm install di frontend)",
)
def test_api14_qr_terbaca_jsqr_dekoder_s04(api_client, conn, admin):
    """BUILD_PLAN F-13: QR hasil PDF terbaca pemindai F-12 (jsQR, sama dengan QrScanner)."""
    kelas = classroom(conn)
    rows = students(conn, kelas, 1)
    content = api_client.get(url(kelas), headers=admin).content
    image = render(pdf_pages(content)[0], dpi=150)
    # potong kartu pertama saja (kiri atas; kartu di 31,5–85,5 mm dari atas A4), seperti isi
    # bingkai persegi kamera
    width, height = image.size
    card = image.crop((0, 0, width // 2, int(height * 0.30)))
    raw = io.BytesIO(card.tobytes())
    result = subprocess.run(
        ["node", "-e", JSQR_SCRIPT, str(card.width), str(card.height)],
        input=raw.getvalue(),
        capture_output=True,
        cwd=FRONTEND,
        timeout=60,
        check=True,
    )
    assert result.stdout.decode() == rows[0]["token"]


# --- tata letak (tanpa HTTP) --------------------------------------------------------------------


def test_nama_120_karakter_dipotong_rapi_tiga_baris():
    """Nama terpanjang (students.full_name VARCHAR(120)) tidak keluar dari kolom teks kartu."""
    from app.services.qr_cards import _name_lines

    width = 40 * 2.834645669  # 40 mm
    lines, size = _name_lines("Abdurrahman " * 10, width)
    assert len(lines) == 3
    assert size == 8
    assert lines[-1].endswith("...")
    short, size = _name_lines("Bima Sakti", width)
    assert short == ["Bima Sakti"]
    assert size == 11


def test_logo_rusak_atau_tidak_ada_pakai_pengganti(tmp_path):
    from app.services.qr_cards import CardData, render_cards

    card = CardData(full_name="Bima", nis="1", classroom="4A", token="T" * 32)
    content = render_cards([card], title="Uji", logo_path=str(tmp_path / "tidak-ada.png"))
    assert "SD BM9" in page_text(content)
    rusak = tmp_path / "rusak.png"
    rusak.write_bytes(b"bukan gambar")
    content = render_cards([card], title="Uji", logo_path=str(rusak))
    assert "SD BM9" in page_text(content)


def test_api14_siswa_terpilih_maksimal_200(api_client, conn, admin):
    kelas = classroom(conn)
    students(conn, kelas, 1)
    params = [("student_id", i) for i in range(1, 202)]
    response = api_client.get(url(kelas), headers=admin, params=params)
    assert response.status_code == 422
    assert response.json()["detail"]["field"] == "student_id"
