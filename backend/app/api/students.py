"""ADMIN: Siswa (/api/admin/students) — API-15..19, SB9-F-06, SB9-F-04, SB9-D-02.

- NIS unik (C200 Fitur 6: "Gagal: NIS sudah terdaftar dalam basis data"; D-36).
- `qr_token` dibuat acak oleh server (app/services/qr_tokens.py) dan **tidak pernah dikirim** di
  respons API-15..18; kode hanya dicetak di kartu PDF (API-14, F-13). Kartu hilang → API-17
  `reset_qr_token` membuat kode baru dan kartu lama tidak berlaku.
- Hapus ditolak bila siswa sudah punya riwayat absensi; siswa seperti itu dinonaktifkan.
- API-19: impor CSV (kolom nis, nama, kelas) dari berkas lama sekolah. Baris yang valid disimpan,
  baris yang gagal dilaporkan dengan nomor baris dan alasannya (D-37).
- Semua perubahan tercatat di log audit (SB9-NF-07), tanpa kode kartu.
"""

from __future__ import annotations

import csv
import io

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile
from pydantic import BaseModel, ConfigDict
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from app.api.common import (
    CODE_PATTERN,
    MSG_REQUIRED,
    clean_code,
    clean_text,
    duplicate,
    invalid,
    like_pattern,
    saving,
)
from app.api.deps import get_db, require_api
from app.api.schemas import Text, UtcDateTime
from app.core.errors import api_error
from app.db.models import Classroom, Student, StudentAttendance, User
from app.services.audit import record_audit, request_info
from app.services.qr_tokens import new_qr_token, new_qr_tokens

router = APIRouter(prefix="/admin/students", tags=["admin"])

MAX_NAME = 120  # students.full_name VARCHAR(120)
MAX_QUERY = 80
DEFAULT_LIMIT = 50
MAX_LIMIT = 200
MAX_IMPORT_BYTES = 1024 * 1024  # 1 MB ≈ 20.000 baris pendek; cukup untuk ±180 siswa (SB9-D-04)
MAX_IMPORT_ROWS = 2000
MAX_FILENAME = 255

MSG_NOT_FOUND = "Gagal: Data siswa tidak ditemukan"
MSG_NIS_FORMAT = "Gagal: NIS hanya boleh angka, huruf, titik, atau tanda minus (maks. 40 karakter)"
MSG_NIS_TAKEN = "Gagal: NIS sudah terdaftar dalam basis data"  # C200 Fitur 6 (NISN → NIS, D-36)
MSG_HAS_HISTORY = "Gagal: Siswa sudah punya riwayat absensi. Nonaktifkan siswa, jangan dihapus"
QR_RESET_NOTE = "dibuat ulang"

# Judul kolom CSV yang diterima (huruf kecil, spasi di tepi dibuang).
HEADER_ALIASES = {
    "nis": ("nis", "nisn"),
    "nama": ("nama", "nama lengkap", "nama siswa", "full_name"),
    "kelas": ("kelas", "rombel", "class"),
}


class StudentCreate(BaseModel):
    """API-16. Kolom boleh kosong di sini agar pesan "Kolom ini wajib diisi" per kolom terkirim."""

    model_config = ConfigDict(extra="forbid")

    nis: Text | None = None
    full_name: Text | None = None
    classroom_id: int | None = None


class StudentUpdate(BaseModel):
    """API-17: ubah data, pindah/lepas kelas (`classroom_id: null`), nonaktifkan, kartu baru."""

    model_config = ConfigDict(extra="forbid")

    nis: Text | None = None
    full_name: Text | None = None
    classroom_id: int | None = None
    is_active: bool | None = None
    reset_qr_token: bool = False


class ClassRef(BaseModel):
    id: int
    name: str


class StudentOut(BaseModel):
    id: int
    nis: str
    full_name: str
    classroom: ClassRef | None
    is_active: bool
    created_at: UtcDateTime


class StudentPage(BaseModel):
    items: list[StudentOut]
    total: int
    limit: int
    offset: int


class MessageOut(BaseModel):
    message: str


class ImportFailure(BaseModel):
    line: int
    nis: str
    full_name: str
    kelas: str
    reason: str


class ImportResult(BaseModel):
    total_rows: int
    imported: int
    failed: list[ImportFailure]


# --- validasi ----------------------------------------------------------------------------------


def _clean_nis(value: str | None) -> str:
    return clean_code(value, "nis", format_message=MSG_NIS_FORMAT)


def _clean_name(value: str | None) -> str:
    too_long = f"Gagal: Nama maksimal {MAX_NAME} karakter"
    return clean_text(value, "full_name", max_length=MAX_NAME, too_long=too_long)


def _load_classroom(db: Session, classroom_id: int | None) -> Classroom:
    if classroom_id is None:
        raise invalid("classroom_id", MSG_REQUIRED)
    classroom = db.get(Classroom, classroom_id)
    if classroom is None:
        raise invalid("classroom_id", "Gagal: Kelas tidak ditemukan")
    return classroom


def _check_nis_free(db: Session, nis: str, *, student_id: int | None = None) -> None:
    same = Student.nis == nis
    if student_id is not None:
        same = same & (Student.id != student_id)
    if db.scalar(select(exists().where(same))):
        raise duplicate("nis", MSG_NIS_TAKEN)


# --- pembentuk respons -------------------------------------------------------------------------


def _to_out(student: Student, classroom: Classroom | None) -> StudentOut:
    return StudentOut(
        id=student.id,
        nis=student.nis,
        full_name=student.full_name,
        classroom=ClassRef(id=classroom.id, name=classroom.name) if classroom else None,
        is_active=student.is_active,
        created_at=student.created_at,
    )


def _load(db: Session, student_id: int) -> Student:
    student = db.get(Student, student_id)
    if student is None:
        raise api_error(404, "student_not_found", MSG_NOT_FOUND)
    return student


def _class_of(db: Session, student: Student) -> Classroom | None:
    return db.get(Classroom, student.classroom_id) if student.classroom_id else None


# --- endpoint ----------------------------------------------------------------------------------


@router.get("", response_model=StudentPage, openapi_extra={"x-api-id": "API-15"})
def list_students(
    _user: User = Depends(require_api("API-15")),
    db: Session = Depends(get_db),
    classroom_id: int | None = Query(None, ge=1, description="Filter kelas"),
    q: str | None = Query(None, max_length=MAX_QUERY, description="Cari nama atau NIS"),
    is_active: bool | None = Query(None, description="Filter status"),
    limit: int = Query(DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(0, ge=0),
) -> StudentPage:
    """API-15 (SB9-F-06): daftar siswa urut nama, filter kelas/nama/NIS/status, berhalaman."""
    conditions = []
    if classroom_id is not None:
        conditions.append(Student.classroom_id == classroom_id)
    if is_active is not None:
        conditions.append(Student.is_active == is_active)
    if q and q.strip():
        pattern = like_pattern(q.strip())
        conditions.append(
            or_(Student.full_name.like(pattern, escape="!"), Student.nis.like(pattern, escape="!"))
        )
    base = (
        select(Student, Classroom)
        .outerjoin(Classroom, Classroom.id == Student.classroom_id)
        .where(*conditions)
    )
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.execute(
        base.order_by(Student.full_name, Student.id).limit(limit).offset(offset)
    ).all()
    return StudentPage(
        items=[_to_out(s, c) for s, c in rows], total=total, limit=limit, offset=offset
    )


@router.post("", response_model=StudentOut, status_code=201, openapi_extra={"x-api-id": "API-16"})
def create_student(
    body: StudentCreate,
    request: Request,
    admin: User = Depends(require_api("API-16")),
    db: Session = Depends(get_db),
) -> StudentOut:
    """API-16 (SB9-F-06, SB9-F-04): tambah siswa; kode kartu QR dibuat otomatis."""
    nis = _clean_nis(body.nis)
    full_name = _clean_name(body.full_name)
    classroom = _load_classroom(db, body.classroom_id)
    _check_nis_free(db, nis)
    with saving(db, MSG_NIS_TAKEN):
        student = Student(
            nis=nis, full_name=full_name, classroom_id=classroom.id, qr_token=new_qr_token(db)
        )
        db.add(student)
        db.flush()
        record_audit(
            db,
            "student_created",
            actor_user_id=admin.id,
            detail={
                "student_id": student.id,
                "nis": nis,
                "full_name": full_name,
                "classroom": classroom.name,
                **request_info(request),
            },
        )
    db.refresh(student)
    return _to_out(student, classroom)


@router.patch("/{student_id}", response_model=StudentOut, openapi_extra={"x-api-id": "API-17"})
def update_student(
    student_id: int,
    body: StudentUpdate,
    request: Request,
    admin: User = Depends(require_api("API-17")),
    db: Session = Depends(get_db),
) -> StudentOut:
    """API-17 (SB9-F-06): ubah data siswa, pindah kelas, nonaktifkan, atau buat kartu baru."""
    student = _load(db, student_id)
    classroom = _class_of(db, student)
    sent = body.model_fields_set
    changes: dict[str, object] = {}

    if "nis" in sent:
        nis = _clean_nis(body.nis)
        if nis != student.nis:
            _check_nis_free(db, nis, student_id=student.id)
            changes["nis"] = [student.nis, nis]
            student.nis = nis
    if "full_name" in sent:
        full_name = _clean_name(body.full_name)
        if full_name != student.full_name:
            changes["full_name"] = [student.full_name, full_name]
            student.full_name = full_name
    if "classroom_id" in sent and body.classroom_id != student.classroom_id:
        # null = lepas dari kelas (lulus/pindah sekolah, D-17).
        target = _load_classroom(db, body.classroom_id) if body.classroom_id is not None else None
        changes["classroom"] = [
            classroom.name if classroom else None,
            target.name if target else None,
        ]
        student.classroom_id = target.id if target else None
        classroom = target
    if body.is_active is not None and body.is_active != student.is_active:
        changes["is_active"] = [student.is_active, body.is_active]
        student.is_active = body.is_active
    if body.reset_qr_token:
        student.qr_token = new_qr_token(db)
        changes["qr_token"] = QR_RESET_NOTE

    if changes:
        with saving(db, MSG_NIS_TAKEN):
            record_audit(
                db,
                "student_updated",
                actor_user_id=admin.id,
                detail={
                    "student_id": student.id,
                    "nis": student.nis,
                    "changes": changes,
                    **request_info(request),
                },
            )
        db.refresh(student)
    return _to_out(student, classroom)


@router.delete("/{student_id}", response_model=MessageOut, openapi_extra={"x-api-id": "API-18"})
def delete_student(
    student_id: int,
    request: Request,
    admin: User = Depends(require_api("API-18")),
    db: Session = Depends(get_db),
) -> MessageOut:
    """API-18 (SB9-F-06): hapus siswa; dicegah bila sudah punya riwayat absensi (C300)."""
    student = _load(db, student_id)
    if db.scalar(select(exists().where(StudentAttendance.student_id == student.id))):
        raise api_error(409, "student_has_history", MSG_HAS_HISTORY)
    classroom = _class_of(db, student)
    detail = {
        "student_id": student.id,
        "nis": student.nis,
        "full_name": student.full_name,
        "classroom": classroom.name if classroom else None,
        **request_info(request),
    }
    with saving(db):
        db.delete(student)
        record_audit(db, "student_deleted", actor_user_id=admin.id, detail=detail)
    return MessageOut(message="Berhasil: Data siswa dihapus")


# --- API-19 impor CSV --------------------------------------------------------------------------


def _invalid_csv(message: str):
    return api_error(422, "invalid_csv", message)


def _decode(raw: bytes) -> str:
    """UTF-8 (dengan/tanpa BOM), atau ANSI Windows (cp1252) dari Excel lama."""
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(encoding)
        except UnicodeDecodeError:
            continue
        if "\x00" not in text:
            return text
    raise _invalid_csv("Gagal: Berkas bukan CSV yang bisa dibaca")


def _header_index(header: list[str]) -> dict[str, int]:
    names = [h.strip().lower() for h in header]
    index: dict[str, int] = {}
    for key, aliases in HEADER_ALIASES.items():
        for i, name in enumerate(names):
            if name in aliases:
                index[key] = i
                break
    if len(index) < len(HEADER_ALIASES):
        raise _invalid_csv("Gagal: Baris pertama harus berisi judul kolom nis, nama, kelas")
    return index


def _read_rows(text: str) -> list[tuple[int, str, str, str]]:
    """(nomor baris, nis, nama, kelas) untuk setiap baris data yang tidak kosong."""
    first_line = text.split("\n", 1)[0]
    delimiter = ";" if first_line.count(";") > first_line.count(",") else ","  # Excel Indonesia
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    index = _header_index(next(reader))  # berkas kosong sudah ditolak pemanggil
    rows: list[tuple[int, str, str, str]] = []
    try:
        for cells in reader:
            if not any(c.strip() for c in cells):
                continue
            values = [
                cells[index[key]].strip() if index[key] < len(cells) else ""
                for key in ("nis", "nama", "kelas")
            ]
            rows.append((reader.line_num, *values))
            if len(rows) > MAX_IMPORT_ROWS:
                raise _invalid_csv(f"Gagal: Maksimal {MAX_IMPORT_ROWS} baris siswa per berkas")
    except csv.Error:
        raise _invalid_csv("Gagal: Berkas bukan CSV yang bisa dibaca") from None
    if not rows:
        raise _invalid_csv("Gagal: Berkas CSV tidak berisi data siswa")
    return rows


@router.post("/import", response_model=ImportResult, openapi_extra={"x-api-id": "API-19"})
def import_students(
    request: Request,
    file: UploadFile = File(..., description="CSV dengan kolom nis, nama, kelas"),
    admin: User = Depends(require_api("API-19")),
    db: Session = Depends(get_db),
) -> ImportResult:
    """API-19 (SB9-F-06, SB9-D-02): impor massal siswa dari CSV, laporan baris gagal."""
    raw = file.file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise api_error(413, "file_too_large", "Gagal: Ukuran berkas maksimal 1 MB")
    if not raw.strip():
        raise _invalid_csv("Gagal: Berkas CSV tidak berisi data siswa")
    rows = _read_rows(_decode(raw))

    classes = {c.name.casefold(): c for c in db.scalars(select(Classroom))}
    candidates = {nis for _, nis, _, _ in rows if nis}
    taken = (
        {n.casefold() for n in db.scalars(select(Student.nis).where(Student.nis.in_(candidates)))}
        if candidates
        else set()
    )

    failed: list[ImportFailure] = []
    valid: list[tuple[str, str, Classroom]] = []
    first_line: dict[str, int] = {}
    for line, nis, name, kelas in rows:
        reason = None
        key = nis.casefold()
        if not nis:
            reason = "NIS wajib diisi"
        elif not name:
            reason = "Nama wajib diisi"
        elif not kelas:
            reason = "Kelas wajib diisi"
        elif not CODE_PATTERN.fullmatch(nis):
            reason = "Format NIS tidak valid"
        elif len(name) > MAX_NAME:
            reason = f"Nama maksimal {MAX_NAME} karakter"
        elif kelas.casefold() not in classes:
            reason = f'Kelas "{kelas}" tidak ditemukan'
        elif key in first_line:
            reason = f"NIS ganda di berkas (sama dengan baris {first_line[key]})"
        elif key in taken:
            reason = "NIS sudah terdaftar"
        if nis and key not in first_line:
            first_line[key] = line
        if reason:
            failed.append(
                ImportFailure(line=line, nis=nis, full_name=name, kelas=kelas, reason=reason)
            )
        else:
            valid.append((nis, name, classes[kelas.casefold()]))

    filename = (file.filename or "")[:MAX_FILENAME]
    with saving(db, "Gagal: Sebagian NIS baru saja didaftarkan pengguna lain, ulangi impor"):
        tokens = new_qr_tokens(db, len(valid))
        db.add_all(
            Student(nis=nis, full_name=name, classroom_id=classroom.id, qr_token=token)
            for (nis, name, classroom), token in zip(valid, tokens, strict=True)
        )
        record_audit(
            db,
            "students_imported",
            actor_user_id=admin.id,
            detail={
                "filename": filename,
                "total_rows": len(rows),
                "imported": len(valid),
                "failed": len(failed),
                **request_info(request),
            },
        )
    return ImportResult(total_rows=len(rows), imported=len(valid), failed=failed)
