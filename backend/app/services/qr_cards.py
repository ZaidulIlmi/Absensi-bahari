"""Kartu presensi QR siswa dalam PDF A4 — SB9-F-04 (F-13, C200 Fitur 4 dan UC-04, C300 API-14).

- Kartu seukuran KTP (85,6 × 54 mm), 8 kartu per lembar A4 (2 kolom × 4 baris).
- Isi QR = `students.qr_token` (acak, D-36), digambar sebagai vektor (kotak-kotak, bukan gambar),
  koreksi galat tingkat Q (±25% rusak masih terbaca) agar tahan kartu yang lecek.
- Tema logo sekolah: biru bahari (header), pink (garis dan badge kelas), putih (AGENTS.md 5).
- Logo dari `SCHOOL_LOGO_PATH` bila ada; tanpa logo dipakai lingkaran bertulisan "SD BM9" (D-13).
- Kode kartu hanya ada sebagai QR; tidak ditulis sebagai teks di kartu.
"""

from __future__ import annotations

import io
import logging
from dataclasses import dataclass
from pathlib import Path

import segno
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas

logger = logging.getLogger(__name__)

SCHOOL_NAME = "SD BAHARI MUHAMMADIYAH 9"
CARD_TITLE = "KARTU PRESENSI SISWA"
CARDS_PER_PAGE = 8
COLUMNS, ROWS = 2, 4
CARD_W, CARD_H = 85.6 * mm, 54 * mm  # ISO/IEC 7810 ID-1 (ukuran KTP)
GAP_X, GAP_Y = 8 * mm, 6 * mm
HEADER_H = 13 * mm
STRIPE_H = 1.2 * mm
QR_SIZE = 33 * mm  # termasuk zona tenang 4 modul
QR_BORDER = 4
PAD = 3.5 * mm

# Token warna mode terang (AGENTS.md bagian 5); PDF dicetak di kertas putih.
COLORS = {
    "primary": HexColor("#1B5FAA"),
    "on_primary": HexColor("#FFFFFF"),
    "primary_soft": HexColor("#E3EEFA"),
    "accent": HexColor("#C2255C"),
    "accent_soft": HexColor("#FCE4EC"),
    "background": HexColor("#FFFFFF"),
    "text": HexColor("#0F2540"),
    "text_muted": HexColor("#4A5D75"),
    "qr": HexColor("#000000"),  # QR selalu hitam di atas putih agar kontras terbaik untuk kamera
}


@dataclass(frozen=True)
class CardData:
    full_name: str
    nis: str
    classroom: str
    token: str


def page_count(cards: int) -> int:
    return (cards + CARDS_PER_PAGE - 1) // CARDS_PER_PAGE


def _draw_qr(c: Canvas, token: str, x: float, y: float, size: float) -> None:
    """QR vektor: latar putih (zona tenang), modul gelap per baris digabung jadi persegi."""
    qr = segno.make(token, error="q", micro=False, boost_error=False)
    modules = qr.matrix
    count = len(modules) + 2 * QR_BORDER
    cell = size / count
    c.setFillColor(COLORS["background"])
    c.rect(x, y, size, size, stroke=0, fill=1)
    path = c.beginPath()
    for row, line in enumerate(modules):
        col = 0
        while col < len(line):
            if line[col]:
                start = col
                while col < len(line) and line[col]:
                    col += 1
                top = y + size - (row + QR_BORDER + 1) * cell
                path.rect(x + (start + QR_BORDER) * cell, top, (col - start) * cell, cell)
            else:
                col += 1
    c.setFillColor(COLORS["qr"])
    c.drawPath(path, stroke=0, fill=1)


def _draw_logo(c: Canvas, logo: ImageReader | None, cx: float, cy: float, radius: float) -> None:
    c.setFillColor(COLORS["background"])
    c.circle(cx, cy, radius, stroke=0, fill=1)
    if logo is not None:
        size = radius * 1.7
        c.drawImage(
            logo, cx - size / 2, cy - size / 2, size, size, mask="auto", preserveAspectRatio=True
        )
        return
    # D-13: pengganti logo asli (tidak meniru logo sekolah).
    c.setFillColor(COLORS["primary"])
    c.setFont("Helvetica-Bold", 5)
    c.drawCentredString(cx, cy - 1.7, "SD BM9")


def _name_lines(name: str, width: float) -> tuple[list[str], float]:
    """Nama muat di kolom teks: 11 pt maks. 2 baris, dikecilkan sampai 8 pt maks. 3 baris;
    bila masih lebih, baris ketiga dipotong dengan "..." (students.full_name maks. 120 karakter)."""
    for size, max_lines in ((11, 2), (10, 2), (9, 3), (8, 3)):
        lines = simpleSplit(name, "Helvetica-Bold", size, width)
        if len(lines) <= max_lines:
            return lines, size
    last = lines[2]
    while last and stringWidth(last + "...", "Helvetica-Bold", 8) > width:
        last = last[:-1]
    return [*lines[:2], last.rstrip() + "..."], 8


def _draw_card(c: Canvas, card: CardData, x: float, y: float, logo: ImageReader | None) -> None:
    # badan kartu + garis potong
    c.setStrokeColor(COLORS["primary_soft"])
    c.setLineWidth(0.8)
    c.setFillColor(COLORS["background"])
    c.roundRect(x, y, CARD_W, CARD_H, 3 * mm, stroke=1, fill=1)
    # header biru bahari
    top = y + CARD_H
    c.saveState()
    clip = c.beginPath()
    clip.roundRect(x, y, CARD_W, CARD_H, 3 * mm)
    c.clipPath(clip, stroke=0, fill=0)
    c.setFillColor(COLORS["primary"])
    c.rect(x, top - HEADER_H, CARD_W, HEADER_H, stroke=0, fill=1)
    c.setFillColor(COLORS["accent"])
    c.rect(x, top - HEADER_H - STRIPE_H, CARD_W, STRIPE_H, stroke=0, fill=1)
    c.restoreState()
    _draw_logo(c, logo, x + PAD + 4.5 * mm, top - HEADER_H / 2, 4.5 * mm)
    c.setFillColor(COLORS["on_primary"])
    c.setFont("Helvetica-Bold", 8.5)
    c.drawString(x + PAD + 11 * mm, top - 5.6 * mm, SCHOOL_NAME)
    c.setFont("Helvetica", 6.5)
    c.drawString(x + PAD + 11 * mm, top - 9.6 * mm, CARD_TITLE)

    # QR di kanan
    body_top = top - HEADER_H - STRIPE_H
    qr_x = x + CARD_W - PAD - QR_SIZE
    qr_y = y + (body_top - y - QR_SIZE) / 2
    _draw_qr(c, card.token, qr_x, qr_y, QR_SIZE)

    # teks di kiri
    text_x = x + PAD
    text_w = qr_x - text_x - 2 * mm
    lines, size = _name_lines(card.full_name, text_w)
    cursor = body_top - 6 * mm
    c.setFillColor(COLORS["text"])
    c.setFont("Helvetica-Bold", size)
    for line in lines:
        c.drawString(text_x, cursor, line)
        cursor -= size * 1.2
    cursor -= 1.5 * mm
    c.setFillColor(COLORS["text_muted"])
    c.setFont("Helvetica", 8)
    c.drawString(text_x, cursor, f"NIS {card.nis}")
    # badge kelas (pink = penanda)
    label = f"Kelas {card.classroom}"
    c.setFont("Helvetica-Bold", 8)
    badge_w = c.stringWidth(label, "Helvetica-Bold", 8) + 4 * mm
    badge_y = cursor - 7.5 * mm
    c.setFillColor(COLORS["accent_soft"])
    c.roundRect(text_x, badge_y, badge_w, 5.2 * mm, 2.6 * mm, stroke=0, fill=1)
    c.setFillColor(COLORS["accent"])
    c.drawString(text_x + 2 * mm, badge_y + 1.6 * mm, label)
    c.setFillColor(COLORS["text_muted"])
    c.setFont("Helvetica", 5.5)
    c.drawString(text_x, y + 3 * mm, "Tunjukkan kartu ke guru untuk presensi.")


def _load_logo(path: str | None) -> ImageReader | None:
    """Logo sekolah; berkas tidak ada atau rusak → None (pakai pengganti, kartu tetap tercetak)."""
    if not path or not Path(path).is_file():
        return None
    try:
        logo = ImageReader(path)
        logo.getSize()
    except Exception:  # noqa: BLE001 - berkas logo dari admin server, bukan dari pengguna
        logger.warning("SCHOOL_LOGO_PATH tidak bisa dibaca sebagai gambar: %s", path)
        return None
    return logo


def render_cards(cards: list[CardData], *, title: str, logo_path: str | None = None) -> bytes:
    """SB9-F-04: PDF A4, 8 kartu per lembar, urut sesuai `cards`."""
    logo = _load_logo(logo_path)
    buffer = io.BytesIO()
    c = Canvas(buffer, pagesize=A4, pageCompression=1)
    c.setTitle(title)
    c.setAuthor("Sistem Kehadiran SD Bahari Muhammadiyah 9")
    page_w, page_h = A4
    grid_w = COLUMNS * CARD_W + (COLUMNS - 1) * GAP_X
    grid_h = ROWS * CARD_H + (ROWS - 1) * GAP_Y
    left = (page_w - grid_w) / 2
    bottom = (page_h - grid_h) / 2
    pages = page_count(len(cards))
    for page in range(pages):
        chunk = cards[page * CARDS_PER_PAGE : (page + 1) * CARDS_PER_PAGE]
        for i, card in enumerate(chunk):
            col, row = i % COLUMNS, i // COLUMNS
            x = left + col * (CARD_W + GAP_X)
            y = bottom + (ROWS - 1 - row) * (CARD_H + GAP_Y)
            _draw_card(c, card, x, y, logo)
        c.setFillColor(COLORS["text_muted"])
        c.setFont("Helvetica", 7)
        c.drawCentredString(
            page_w / 2,
            bottom / 2,
            f"{title} · lembar {page + 1}/{pages} · gunting mengikuti tepi kartu",
        )
        c.showPage()
    c.save()
    return buffer.getvalue()
