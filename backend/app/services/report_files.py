"""Berkas unduhan laporan rekap: Excel (.xlsx, openpyxl) dan PDF (ReportLab) — SB9-F-05 (F-14).

- Isi berkas = angka yang sama dengan API-40/42 (`app/services/reports.py`).
- Tema sekolah (biru bahari untuk judul tabel, pink untuk penanda), kertas A4 mendatar.
- Teks dari pengguna (nama, NIS) selalu ditulis sebagai teks di Excel, tidak pernah sebagai rumus
  (mencegah formula injection, mis. nama "=HYPERLINK(...)").
"""

from __future__ import annotations

import io
from collections.abc import Iterable, Sequence
from datetime import date, datetime

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.services.brand import LIGHT, SCHOOL_NAME
from app.services.early_arrivals import PERIOD_LABELS, EarlyReport, EarlyRow
from app.services.reports import (
    CODES,
    LABELS,
    STUDENT_STATUSES,
    StudentReport,
    TeacherReport,
    month_label,
)

XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PDF_TYPE = "application/pdf"
MAX_DAILY_PDF_DAYS = 31  # matriks harian guru di PDF hanya untuk rentang ±1 bulan

TEACHER_HEADER = [
    "No",
    "Nama",
    "NBM",
    "Hari efektif",
    "Hadir",
    "Terlambat",
    "Alpa",
    "% Kehadiran",
    "Rata-rata jam masuk",
]
SCHOOL_DAYS_NOTE = "Hari efektif = tanggal yang punya absen guru atau sesi kelas."
TEACHER_LEGEND = (
    "H = Hadir, T = Terlambat, A = Alpa (tidak absen masuk). Kosong = akun belum dibuat."
)
STUDENT_LEGEND = (
    "H = Hadir, T = Terlambat, S = Sakit, I = Izin, A = Alpa, - = belum dipindai (sesi masih "
    "dibuka). Kosong = belum terdaftar di kelas ini."
)


def dmy(value: date) -> str:
    return f"{value:%d/%m/%Y}"


def period_text(report: TeacherReport) -> str:
    return f"{dmy(report.date_from)} s.d. {dmy(report.date_to)}"


def percent_text(value: float | None) -> str:
    return "-" if value is None else f"{value:.1f}%".replace(".", ",")


# --- Excel --------------------------------------------------------------------------------------

_HEAD_FILL = PatternFill("solid", fgColor=LIGHT["primary"][1:])
_HEAD_FONT = Font(bold=True, color=LIGHT["on_primary"][1:])
_TOTAL_FILL = PatternFill("solid", fgColor=LIGHT["primary_soft"][1:])
_TITLE_FONT = Font(bold=True, size=14, color=LIGHT["primary"][1:])
_MUTED_FONT = Font(italic=True, color=LIGHT["text_muted"][1:])
_THIN = Side(style="thin", color=LIGHT["primary_soft"][1:])
_BORDER = Border(left=_THIN, right=_THIN, top=_THIN, bottom=_THIN)


def _put(ws: Worksheet, row: int, column: int, value) -> None:
    cell = ws.cell(row=row, column=column)
    cell.value = value
    if isinstance(value, str):
        cell.data_type = "s"  # teks tetap teks, tidak pernah jadi rumus
    if isinstance(value, float):
        cell.number_format = "0.0"


def _row(ws: Worksheet, row: int, values: Sequence, *, style: str | None = None) -> None:
    for column, value in enumerate(values, start=1):
        _put(ws, row, column, value)
        cell = ws.cell(row=row, column=column)
        if style == "head":
            cell.fill, cell.font = _HEAD_FILL, _HEAD_FONT
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        if style == "total":
            cell.fill, cell.font = _TOTAL_FILL, Font(bold=True)
        if style in ("head", "body", "total"):
            cell.border = _BORDER


def _titles(ws: Worksheet, lines: Iterable[str]) -> int:
    row = 1
    for index, line in enumerate(lines):
        _put(ws, row, 1, line)
        ws.cell(row=row, column=1).font = _TITLE_FONT if index == 0 else Font(bold=index == 1)
        row += 1
    return row + 1


def _widths(ws: Worksheet, widths: Sequence[int]) -> None:
    for index, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width


def _save(book: Workbook) -> bytes:
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def teacher_xlsx(report: TeacherReport, generated: str) -> bytes:
    """API-41: sheet "Rekap Guru"/"Rekap Karyawan" (D-59) dan "Harian" (H/T/A per hari efektif)."""
    book = Workbook()
    ws = book.active
    ws.title = f"Rekap {report.label}"
    row = _titles(
        ws,
        [
            f"REKAP KEHADIRAN {report.label.upper()}",
            SCHOOL_NAME,
            f"Periode: {period_text(report)}",
            f"Hari efektif: {len(report.school_days)} hari. {SCHOOL_DAYS_NOTE}",
            f"Dibuat: {generated}",
        ],
    )
    _row(ws, row, TEACHER_HEADER, style="head")
    ws.freeze_panes = ws.cell(row=row + 1, column=3)
    for number, r in enumerate(report.rows, start=1):
        row += 1
        _row(
            ws,
            row,
            [
                number,
                r.full_name,
                r.nip,
                r.days,
                r.counts["hadir"],
                r.counts["terlambat"],
                r.counts["alpa"],
                r.percent,
                r.average_check_in,
            ],
            style="body",
        )
    totals = report.totals
    row += 1
    _row(
        ws,
        row,
        [
            None,
            "Jumlah",
            None,
            totals["days"],
            totals["hadir"],
            totals["terlambat"],
            totals["alpa"],
            totals["percent"],
            None,
        ],
        style="total",
    )
    _put(ws, row + 2, 1, TEACHER_LEGEND)
    ws.cell(row=row + 2, column=1).font = _MUTED_FONT
    _widths(ws, [5, 34, 22, 12, 9, 11, 9, 13, 20])

    daily = book.create_sheet("Harian")
    row = _titles(
        daily, ["KEHADIRAN GURU PER HARI", SCHOOL_NAME, f"Periode: {period_text(report)}"]
    )
    _row(daily, row, ["Nama", *[f"{d:%d/%m}" for d in report.school_days]], style="head")
    daily.freeze_panes = daily.cell(row=row + 1, column=2)
    for r in report.rows:
        row += 1
        codes = [CODES[s] if s else None for s in r.statuses]
        _row(daily, row, [r.full_name, *codes], style="body")
    _put(daily, row + 2, 1, TEACHER_LEGEND)
    daily.cell(row=row + 2, column=1).font = _MUTED_FONT
    _widths(daily, [34, *([7] * len(report.school_days))])
    return _save(book)


def student_xlsx(report: StudentReport, generated: str) -> bytes:
    """API-43: sheet "Rekap Siswa" (matriks per tanggal sesi + jumlah) dan "Per Hari"."""
    book = Workbook()
    ws = book.active
    ws.title = "Rekap Siswa"
    days = [s.date for s in report.sessions]
    row = _titles(
        ws,
        [
            "REKAP KEHADIRAN SISWA",
            SCHOOL_NAME,
            f"Kelas {report.classroom.name} · Wali kelas: {report.homeroom_teacher_name}",
            f"Bulan: {month_label(report.month)} ({len(days)} hari sesi)",
            f"Dibuat: {generated}",
        ],
    )
    tail = ["H", "T", "S", "I", "A", "Belum", "% Kehadiran"]
    _row(ws, row, ["No", "NIS", "Nama", *[f"{d:%d}" for d in days], *tail], style="head")
    ws.freeze_panes = ws.cell(row=row + 1, column=4)
    for number, r in enumerate(report.rows, start=1):
        row += 1
        counts = r.counts
        _row(
            ws,
            row,
            [
                number,
                r.nis,
                r.full_name,
                *[CODES[s] if s else None for s in r.statuses],
                *[counts[s] for s in STUDENT_STATUSES],
                r.percent,
            ],
            style="body",
        )
    totals = report.totals
    row += 1
    _row(
        ws,
        row,
        [
            None,
            None,
            "Jumlah",
            *[None] * len(days),
            *[totals[s] for s in STUDENT_STATUSES],
            totals["percent"],
        ],
        style="total",
    )
    _put(ws, row + 2, 1, STUDENT_LEGEND)
    ws.cell(row=row + 2, column=1).font = _MUTED_FONT
    _widths(ws, [5, 14, 30, *([5] * len(days)), 6, 6, 6, 6, 6, 8, 13])

    per_day = book.create_sheet("Per Hari")
    row = _titles(per_day, ["KEHADIRAN SISWA PER HARI", f"Kelas {report.classroom.name}"])
    _row(per_day, row, ["Tanggal", *[LABELS[s] for s in STUDENT_STATUSES]], style="head")
    for index, d in enumerate(days):
        row += 1
        counts = report.day_counts(index)
        _row(per_day, row, [dmy(d), *[counts[s] for s in STUDENT_STATUSES]], style="body")
    _widths(per_day, [14, 9, 11, 9, 9, 9, 9])
    return _save(book)


# --- PDF ----------------------------------------------------------------------------------------

_C = {name: HexColor(value) for name, value in LIGHT.items()}
_TITLE = ParagraphStyle("judul", fontName="Helvetica-Bold", fontSize=15, textColor=_C["primary"])
_SUB = ParagraphStyle("sub", fontName="Helvetica", fontSize=9.5, textColor=_C["text"], leading=13)
_NOTE = ParagraphStyle("catatan", fontName="Helvetica", fontSize=8, textColor=_C["text_muted"])
_CELL = ParagraphStyle("sel", fontName="Helvetica", fontSize=8, leading=9.5, textColor=_C["text"])


CODE_COLORS = {"A": "danger", "T": "warning", "S": "primary", "I": "primary"}


def _table(
    data: list[list],
    widths: Sequence[float],
    *,
    total: bool,
    font_size: float = 8,
    code_columns: range | None = None,
) -> Table:
    """Tabel bertema; `code_columns` = kolom kode harian berwarna (A merah, T kuning, S/I biru)."""
    table = Table(data, colWidths=widths, repeatRows=1)
    style = [
        ("FONT", (0, 0), (-1, -1), "Helvetica", font_size),
        ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", font_size),
        ("BACKGROUND", (0, 0), (-1, 0), _C["primary"]),
        ("TEXTCOLOR", (0, 0), (-1, 0), _C["on_primary"]),
        ("TEXTCOLOR", (0, 1), (-1, -1), _C["text"]),
        ("GRID", (0, 0), (-1, -1), 0.4, _C["primary_soft"]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
    ]
    for index in range(1, len(data) - (1 if total else 0)):
        if index % 2 == 0:
            style.append(("BACKGROUND", (0, index), (-1, index), _C["surface"]))
    for row_index, row in enumerate(data[1:], start=1):
        for column in code_columns or ():
            color = CODE_COLORS.get(row[column]) if isinstance(row[column], str) else None
            if color:
                style.append(("TEXTCOLOR", (column, row_index), (column, row_index), _C[color]))
                style.append(
                    ("FONT", (column, row_index), (column, row_index), "Helvetica-Bold", font_size)
                )
    if total:
        style += [
            ("BACKGROUND", (0, -1), (-1, -1), _C["primary_soft"]),
            ("FONT", (0, -1), (-1, -1), "Helvetica-Bold", font_size),
        ]
    table.setStyle(TableStyle(style))
    return table


def _document(story: list, title: str) -> bytes:
    buffer = io.BytesIO()

    def decorate(canvas, doc) -> None:
        width, height = landscape(A4)
        canvas.saveState()
        canvas.setFillColor(_C["primary"])
        canvas.rect(0, height - 6 * mm, width, 6 * mm, stroke=0, fill=1)
        canvas.setFillColor(_C["accent"])
        canvas.rect(0, height - 7.2 * mm, width, 1.2 * mm, stroke=0, fill=1)
        canvas.setFillColor(_C["text_muted"])
        canvas.setFont("Helvetica", 8)
        canvas.drawString(12 * mm, 8 * mm, f"{SCHOOL_NAME} · {title}")
        canvas.drawRightString(width - 12 * mm, 8 * mm, f"Halaman {doc.page}")
        canvas.restoreState()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=14 * mm,
        bottomMargin=15 * mm,
        title=title,
        author="Sistem Kehadiran SD Bahari Muhammadiyah 9",
    )
    doc.build(story, onFirstPage=decorate, onLaterPages=decorate)
    return buffer.getvalue()


def _escape(value: str) -> str:
    return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _name(value: str) -> Paragraph:
    return Paragraph(_escape(value), _CELL)


def teacher_pdf(report: TeacherReport, generated: str) -> bytes:
    """API-41: ringkasan per guru; matriks harian bila rentang ≤ 31 hari efektif."""
    totals = report.totals
    story: list = [
        Paragraph(f"REKAP KEHADIRAN {report.label.upper()}", _TITLE),
        Spacer(1, 2 * mm),
        Paragraph(
            f"{SCHOOL_NAME}<br/>Periode: {period_text(report)} · Hari efektif: "
            f"{len(report.school_days)} hari · Dibuat: {generated}",
            _SUB,
        ),
        Spacer(1, 4 * mm),
    ]
    data: list[list] = [TEACHER_HEADER]
    for number, r in enumerate(report.rows, start=1):
        data.append(
            [
                number,
                _name(r.full_name + ("" if r.is_active else " (nonaktif)")),
                r.nip,
                r.days,
                r.counts["hadir"],
                r.counts["terlambat"],
                r.counts["alpa"],
                percent_text(r.percent),
                r.average_check_in or "-",
            ]
        )
    data.append(
        [
            "",
            "Jumlah",
            "",
            totals["days"],
            totals["hadir"],
            totals["terlambat"],
            totals["alpa"],
            percent_text(totals["percent"]),
            "",
        ]
    )
    widths = [10 * mm, 75 * mm, 42 * mm, 22 * mm, 17 * mm, 20 * mm, 17 * mm, 24 * mm, 30 * mm]
    story += [_table(data, widths, total=True), Spacer(1, 2 * mm)]
    story.append(Paragraph(f"{SCHOOL_DAYS_NOTE} {TEACHER_LEGEND}", _NOTE))

    if report.school_days and len(report.school_days) <= MAX_DAILY_PDF_DAYS:
        story += [Spacer(1, 6 * mm), Paragraph("Kehadiran per hari", _SUB), Spacer(1, 2 * mm)]
        days = report.school_days
        matrix = [["Nama", *[f"{d:%d/%m}" for d in days]]]
        for r in report.rows:
            matrix.append([_name(r.full_name), *[CODES[s] if s else "" for s in r.statuses]])
        name_width = 60 * mm
        cell = min(14 * mm, (landscape(A4)[0] - 24 * mm - name_width) / len(days))
        story.append(
            _table(
                matrix,
                [name_width, *[cell] * len(days)],
                total=False,
                font_size=7,
                code_columns=range(1, len(days) + 1),
            )
        )
    return _document(story, f"Rekap Kehadiran {report.label}")


def student_pdf(report: StudentReport, generated: str) -> bytes:
    """API-43: matriks per tanggal sesi + jumlah status + % kehadiran per siswa."""
    days = [s.date for s in report.sessions]
    totals = report.totals
    story: list = [
        Paragraph("REKAP KEHADIRAN SISWA", _TITLE),
        Spacer(1, 2 * mm),
        Paragraph(
            f"{SCHOOL_NAME}<br/>Kelas {report.classroom.name} · Wali kelas: "
            f"{_escape(report.homeroom_teacher_name)} · Bulan: {month_label(report.month)} "
            f"({len(days)} hari sesi) · Dibuat: {generated}",
            _SUB,
        ),
        Spacer(1, 4 * mm),
    ]
    tail = ["H", "T", "S", "I", "A", "Blm", "%"]
    data: list[list] = [["No", "NIS", "Nama", *[f"{d:%d}" for d in days], *tail]]
    for number, r in enumerate(report.rows, start=1):
        counts = r.counts
        data.append(
            [
                number,
                r.nis,
                _name(r.full_name + ("" if r.is_active else " (nonaktif)")),
                *[CODES[s] if s else "" for s in r.statuses],
                *[counts[s] for s in STUDENT_STATUSES],
                percent_text(r.percent),
            ]
        )
    data.append(
        [
            "",
            "",
            "Jumlah",
            *[""] * len(days),
            *[totals[s] for s in STUDENT_STATUSES],
            percent_text(totals["percent"]),
        ]
    )
    fixed = 8 * mm + 22 * mm + 50 * mm + 6 * 9 * mm + 15 * mm
    cell = min(10 * mm, max(5 * mm, (landscape(A4)[0] - 24 * mm - fixed) / max(len(days), 1)))
    widths = [8 * mm, 22 * mm, 50 * mm, *[cell] * len(days), *[9 * mm] * 6, 15 * mm]
    table = _table(data, widths, total=True, font_size=7.5, code_columns=range(3, 3 + len(days)))
    story += [table, Spacer(1, 2 * mm)]
    story.append(Paragraph(STUDENT_LEGEND, _NOTE))
    return _document(story, f"Rekap Kehadiran Siswa Kelas {report.classroom.name}")


# --- Peringkat datang paling awal (F-16, API-46, SB9-F-10 sementara) ------------------------------

EARLY_TITLES = {"teacher": "GURU", "employee": "KARYAWAN", "student": "SISWA"}  # D-60
STUDENT_SCAN_NOTE = (
    "Jam siswa = jam guru memindai kartu di kelas, bukan jam siswa tiba di gerbang sekolah."
)


def _early_header(report: EarlyReport) -> list[str]:
    code = "NIS" if report.type == "student" else "NBM"
    room = ["Kelas"] if report.type == "student" else []
    return [
        "Peringkat",
        "Nama",
        code,
        *room,
        "Hari datang awal",
        "Hari hadir",
        "% datang awal",
        "Rata-rata jam datang",
    ]


def _early_values(report: EarlyReport, row: EarlyRow) -> list:
    room = [row.classroom_name or "-"] if report.type == "student" else []
    return [
        row.rank,
        row.full_name,
        row.code,
        *room,
        row.early_days,
        row.present_days,
        row.early_percent,
        row.average_arrival,
    ]


def _early_lines(report: EarlyReport, zone: str, generated: str) -> list[str]:
    period = f"{PERIOD_LABELS[report.period]}: {dmy(report.start)} s.d. {dmy(report.end)}"
    room = f" · Kelas {report.classroom.name}" if report.classroom is not None else ""
    lines = [
        f"PERINGKAT DATANG PALING AWAL — {EARLY_TITLES[report.type]}",
        SCHOOL_NAME,
        f"Periode {period}{room}",
        f"Datang awal = datang paling lambat pukul {report.late_after.replace(':', '.')} {zone} "
        "(batas terlambat). Seri → rata-rata jam datang paling pagi.",
    ]
    if report.type == "student":
        lines.append(STUDENT_SCAN_NOTE)
    lines.append(f"Dibuat: {generated}")
    return lines


def early_xlsx(report: EarlyReport, zone: str, generated: str) -> bytes:
    """API-46: sheet "Paling Awal" berisi semua yang diperingkat (angka sama dengan API-45)."""
    book = Workbook()
    ws = book.active
    ws.title = "Paling Awal"
    row = _titles(ws, _early_lines(report, zone, generated))
    _row(ws, row, _early_header(report), style="head")
    ws.freeze_panes = ws.cell(row=row + 1, column=3)
    for r in report.ranked:
        row += 1
        _row(ws, row, _early_values(report, r), style="body")
    room = [10] if report.type == "student" else []
    _widths(ws, [11, 34, 22, *room, 16, 12, 14, 20])
    return _save(book)


def early_pdf(report: EarlyReport, zone: str, generated: str) -> bytes:
    """API-46: tabel peringkat; peringkat 1–3 diberi penanda pink (accent) seperti badge layar."""
    lines = _early_lines(report, zone, generated)
    story: list = [Paragraph(_escape(lines[0]), _TITLE), Spacer(1, 2 * mm)]
    story += [Paragraph(_escape(line), _SUB) for line in lines[1:]]
    story.append(Spacer(1, 3 * mm))
    data: list[list] = [_early_header(report)]
    for r in report.ranked:
        values = _early_values(report, r)
        values[1] = _name(r.full_name)
        values[-2] = percent_text(r.early_percent)
        values[-1] = r.average_arrival or "-"
        data.append(values)
    room = [18 * mm] if report.type == "student" else []
    widths = [22 * mm, 80 * mm, 40 * mm, *room, 30 * mm, 24 * mm, 26 * mm, 34 * mm]
    table = _table(data, widths, total=False, font_size=9)
    badges = []
    for index, r in enumerate(report.ranked, start=1):
        if r.rank is not None and r.rank <= 3:
            badges += [
                ("BACKGROUND", (0, index), (0, index), _C["accent_soft"]),
                ("TEXTCOLOR", (0, index), (0, index), _C["accent"]),
                ("FONT", (0, index), (0, index), "Helvetica-Bold", 9),
            ]
    table.setStyle(TableStyle(badges))
    story.append(table)
    return _document(story, f"Peringkat Datang Paling Awal {EARLY_TITLES[report.type].title()}")


def generated_text(now: datetime, zone_label: str) -> str:
    return f"{now:%d/%m/%Y %H.%M} {zone_label}"
