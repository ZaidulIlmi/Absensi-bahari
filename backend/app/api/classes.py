"""ADMIN: Kelas (/api/admin/classes) — API-10..13, SB9-F-06 (C300 3.2 classrooms, Tabel 3.5).

- Nama kelas unik (kolasi database, tidak membedakan huruf besar/kecil).
- Tingkat kelas 1–6 (SD, C200 SB9-D-04; D-36).
- Wali kelas wajib, harus guru yang aktif; satu guru boleh menjadi wali lebih dari satu kelas.
- Hapus ditolak bila kelas masih punya siswa (aktif maupun nonaktif) atau riwayat sesi absensi.
- Semua perubahan tercatat di log audit (SB9-NF-07).
"""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import case, exists, func, select
from sqlalchemy.orm import Session

from app.api.common import MSG_REQUIRED, clean_text, duplicate, invalid, saving
from app.api.deps import get_db, require_api
from app.api.schemas import Text, UtcDateTime
from app.core.config import Settings, get_settings
from app.core.errors import api_error
from app.core.permissions import KARYAWAN
from app.db.models import Classroom, Student, StudentSession, TeacherProfile, User
from app.services import qr_cards
from app.services.audit import record_audit, request_info

router = APIRouter(prefix="/admin/classes", tags=["admin"])

MAX_NAME = 80  # classrooms.name VARCHAR(80)
GRADES = ("1", "2", "3", "4", "5", "6")
MSG_NOT_FOUND = "Gagal: Data kelas tidak ditemukan"
MSG_GRADE = "Gagal: Tingkat kelas harus 1 sampai 6"


class ClassCreate(BaseModel):
    """API-11. Kolom boleh kosong di sini agar pesan "Kolom ini wajib diisi" per kolom terkirim."""

    model_config = ConfigDict(extra="forbid")

    name: Text | None = None
    grade: Text | None = None
    homeroom_teacher_id: int | None = None


class ClassUpdate(BaseModel):
    """API-12: ubah nama, tingkat, atau wali kelas."""

    model_config = ConfigDict(extra="forbid")

    name: Text | None = None
    grade: Text | None = None
    homeroom_teacher_id: int | None = None


class HomeroomTeacher(BaseModel):
    id: int
    full_name: str
    nip: str
    is_active: bool


class ClassOut(BaseModel):
    id: int
    name: str
    grade: str
    homeroom_teacher: HomeroomTeacher
    active_student_count: int
    student_count: int
    created_at: UtcDateTime


class ClassList(BaseModel):
    items: list[ClassOut]
    total: int


class ClassRef(BaseModel):
    id: int
    name: str


class MessageOut(BaseModel):
    message: str


def _clean_name(value: str | None) -> str:
    too_long = f"Gagal: Nama kelas maksimal {MAX_NAME} karakter"
    return clean_text(value, "name", max_length=MAX_NAME, too_long=too_long)


def _clean_grade(value: str | None) -> str:
    grade = (value or "").strip()
    if not grade:
        raise invalid("grade", MSG_REQUIRED)
    if grade not in GRADES:
        raise invalid("grade", MSG_GRADE)
    return grade


def _check_teacher(db: Session, teacher_id: int | None) -> int:
    """Wali kelas wajib ada, aktif (SB9-F-06), dan bukan karyawan (D-58: karyawan tidak memindai
    kartu siswa)."""
    if teacher_id is None:
        raise invalid("homeroom_teacher_id", MSG_REQUIRED)
    row = db.execute(
        select(User.is_active, User.role)
        .join(TeacherProfile, TeacherProfile.user_id == User.id)
        .where(TeacherProfile.id == teacher_id)
    ).first()
    if row is None:
        raise invalid("homeroom_teacher_id", "Gagal: Guru tidak ditemukan")
    if row.role == KARYAWAN:
        raise invalid("homeroom_teacher_id", "Gagal: Wali kelas harus guru, bukan karyawan")
    if not row.is_active:
        raise invalid("homeroom_teacher_id", "Gagal: Wali kelas harus guru yang aktif")
    return teacher_id


def _check_name_free(db: Session, name: str, *, classroom_id: int | None = None) -> None:
    same = Classroom.name == name
    if classroom_id is not None:
        same = same & (Classroom.id != classroom_id)
    if db.scalar(select(exists().where(same))):
        raise duplicate("name", "Gagal: Nama kelas sudah dipakai")


def _query():
    counts = (
        select(
            Student.classroom_id.label("classroom_id"),
            func.count().label("total"),
            func.sum(case((Student.is_active.is_(True), 1), else_=0)).label("active"),
        )
        .group_by(Student.classroom_id)
        .subquery()
    )
    return (
        select(Classroom, TeacherProfile, User, counts.c.total, counts.c.active)
        .join(TeacherProfile, TeacherProfile.id == Classroom.homeroom_teacher_id)
        .join(User, User.id == TeacherProfile.user_id)
        .outerjoin(counts, counts.c.classroom_id == Classroom.id)
    )


def _to_out(row) -> ClassOut:
    classroom, profile, user, total, active = row
    return ClassOut(
        id=classroom.id,
        name=classroom.name,
        grade=classroom.grade,
        homeroom_teacher=HomeroomTeacher(
            id=profile.id, full_name=user.full_name, nip=profile.nip, is_active=user.is_active
        ),
        active_student_count=int(active or 0),
        student_count=int(total or 0),
        created_at=classroom.created_at,
    )


def _one(db: Session, classroom_id: int) -> ClassOut:
    """Kelas yang baru dibuat/diubah (sudah pasti ada) dalam bentuk respons."""
    return _to_out(db.execute(_query().where(Classroom.id == classroom_id)).one())


def _load(db: Session, classroom_id: int) -> Classroom:
    classroom = db.get(Classroom, classroom_id)
    if classroom is None:
        raise api_error(404, "classroom_not_found", MSG_NOT_FOUND)
    return classroom


@router.get("", response_model=ClassList, openapi_extra={"x-api-id": "API-10"})
def list_classes(
    _user: User = Depends(require_api("API-10")),
    db: Session = Depends(get_db),
) -> ClassList:
    """API-10 (SB9-F-06): semua kelas + jumlah siswa aktif, urut tingkat lalu nama."""
    rows = db.execute(_query().order_by(Classroom.grade, Classroom.name)).all()
    items = [_to_out(r) for r in rows]
    return ClassList(items=items, total=len(items))


@router.post("", response_model=ClassOut, status_code=201, openapi_extra={"x-api-id": "API-11"})
def create_class(
    body: ClassCreate,
    request: Request,
    admin: User = Depends(require_api("API-11")),
    db: Session = Depends(get_db),
) -> ClassOut:
    """API-11 (SB9-F-06): tambah kelas dengan wali kelas."""
    name = _clean_name(body.name)
    grade = _clean_grade(body.grade)
    teacher_id = _check_teacher(db, body.homeroom_teacher_id)
    _check_name_free(db, name)
    with saving(db):
        classroom = Classroom(name=name, grade=grade, homeroom_teacher_id=teacher_id)
        db.add(classroom)
        db.flush()
        record_audit(
            db,
            "classroom_created",
            actor_user_id=admin.id,
            detail={
                "classroom_id": classroom.id,
                "name": name,
                "grade": grade,
                "homeroom_teacher_id": teacher_id,
                **request_info(request),
            },
        )
    return _one(db, classroom.id)


@router.patch("/{classroom_id}", response_model=ClassOut, openapi_extra={"x-api-id": "API-12"})
def update_class(
    classroom_id: int,
    body: ClassUpdate,
    request: Request,
    admin: User = Depends(require_api("API-12")),
    db: Session = Depends(get_db),
) -> ClassOut:
    """API-12 (SB9-F-06): ubah nama, tingkat, atau wali kelas."""
    classroom = _load(db, classroom_id)
    sent = body.model_fields_set
    changes: dict[str, list] = {}
    if "name" in sent:
        name = _clean_name(body.name)
        if name != classroom.name:
            _check_name_free(db, name, classroom_id=classroom.id)
            changes["name"] = [classroom.name, name]
            classroom.name = name
    if "grade" in sent:
        grade = _clean_grade(body.grade)
        if grade != classroom.grade:
            changes["grade"] = [classroom.grade, grade]
            classroom.grade = grade
    if "homeroom_teacher_id" in sent and body.homeroom_teacher_id != classroom.homeroom_teacher_id:
        teacher_id = _check_teacher(db, body.homeroom_teacher_id)
        changes["homeroom_teacher_id"] = [classroom.homeroom_teacher_id, teacher_id]
        classroom.homeroom_teacher_id = teacher_id

    if changes:
        with saving(db):
            record_audit(
                db,
                "classroom_updated",
                actor_user_id=admin.id,
                detail={
                    "classroom_id": classroom.id,
                    "name": classroom.name,
                    "changes": changes,
                    **request_info(request),
                },
            )
    return _one(db, classroom.id)


@router.delete("/{classroom_id}", response_model=MessageOut, openapi_extra={"x-api-id": "API-13"})
def delete_class(
    classroom_id: int,
    request: Request,
    admin: User = Depends(require_api("API-13")),
    db: Session = Depends(get_db),
) -> MessageOut:
    """API-13 (SB9-F-06): hapus kelas; dicegah bila masih ada siswa atau riwayat sesi (C300)."""
    classroom = _load(db, classroom_id)
    students = db.scalar(
        select(func.count()).select_from(Student).where(Student.classroom_id == classroom.id)
    )
    if students:
        raise api_error(
            409,
            "classroom_has_students",
            f"Gagal: Kelas {classroom.name} masih punya {students} siswa. "
            "Pindahkan atau hapus siswanya dulu",
        )
    if db.scalar(select(exists().where(StudentSession.classroom_id == classroom.id))):
        raise api_error(
            409,
            "classroom_has_history",
            f"Gagal: Kelas {classroom.name} sudah punya riwayat sesi absensi, tidak bisa dihapus",
        )
    name = classroom.name
    detail = {
        "classroom_id": classroom.id,
        "name": name,
        "grade": classroom.grade,
        "homeroom_teacher_id": classroom.homeroom_teacher_id,
        **request_info(request),
    }
    with saving(db):
        db.delete(classroom)
        record_audit(db, "classroom_deleted", actor_user_id=admin.id, detail=detail)
    return MessageOut(message=f"Berhasil: Kelas {name} dihapus")


MSG_NO_STUDENTS = "Gagal: Tidak ada data siswa pada kelas yang dipilih"  # C200 Fitur 4
MAX_SELECTED = 200


def _file_name(classroom: Classroom, selected: int | None) -> str:
    safe = re.sub(r"[^A-Za-z0-9_-]+", "-", classroom.name).strip("-") or f"kelas-{classroom.id}"
    suffix = f"-{selected}-siswa" if selected is not None else ""
    return f"kartu-qr-{safe}{suffix}.pdf"


@router.get(
    "/{classroom_id}/qr-cards.pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}, "description": "PDF kartu QR"}},
    openapi_extra={"x-api-id": "API-14"},
)
def print_qr_cards(
    classroom_id: int,
    request: Request,
    student_id: list[int] = Query(default=[], max_length=1000),
    admin: User = Depends(require_api("API-14")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """API-14 (SB9-F-04, UC-04): PDF A4 kartu QR siswa aktif, 8 kartu per lembar.

    Tanpa `student_id` = seluruh siswa aktif kelas; dengan `student_id` (boleh berulang) = siswa
    terpilih saja (kartu pengganti). Kode kartu hanya keluar di sini, sebagai gambar QR (D-36).
    """
    classroom = _load(db, classroom_id)
    picked = sorted(set(student_id))
    if len(picked) > MAX_SELECTED:
        raise invalid("student_id", f"Gagal: Maksimal {MAX_SELECTED} siswa per cetak")
    query = select(Student).where(Student.classroom_id == classroom.id, Student.is_active.is_(True))
    if picked:
        query = query.where(Student.id.in_(picked))
    rows = list(db.scalars(query.order_by(Student.full_name, Student.id)))
    if picked and len(rows) != len(picked):
        raise invalid(
            "student_id", f"Gagal: Siswa terpilih harus siswa aktif kelas {classroom.name}"
        )
    if not rows:
        raise api_error(422, "no_students", MSG_NO_STUDENTS)

    cards = [
        qr_cards.CardData(
            full_name=s.full_name, nis=s.nis, classroom=classroom.name, token=s.qr_token
        )
        for s in rows
    ]
    content = qr_cards.render_cards(
        cards, title=f"Kartu QR Kelas {classroom.name}", logo_path=settings.school_logo_path
    )
    detail = {
        "classroom_id": classroom.id,
        "classroom_name": classroom.name,
        "cards": len(cards),
        "pages": qr_cards.page_count(len(cards)),
        "selected": bool(picked),
        **({"student_ids": picked} if picked else {}),
        **request_info(request),
    }
    with saving(db):
        record_audit(db, "qr_cards_printed", actor_user_id=admin.id, detail=detail)
    name = _file_name(classroom, len(rows) if picked else None)
    return Response(
        content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{name}"',
            "Cache-Control": "no-store",
            "X-Card-Count": str(len(cards)),
        },
    )


# --- KENAIKAN KELAS (API-47) -------------------------------------------------------------------

MAX_PROMOTE = 500


class PromoteIn(BaseModel):
    """API-47. `target_classroom_id` kosong = siswa terpilih lulus (nonaktif, tanpa kelas)."""

    model_config = ConfigDict(extra="forbid")

    target_classroom_id: int | None = None
    student_ids: list[int] = Field(max_length=MAX_PROMOTE)
    # Kelas tujuan masih berisi siswa aktif: harus dikonfirmasi agar dua angkatan tidak tercampur
    # karena urutan salah (naikkan dari kelas tertinggi dulu).
    confirm_nonempty: bool = False


class PromoteOut(BaseModel):
    moved: int
    graduated: bool
    target: ClassRef | None
    remaining: int
    message: str


@router.post(
    "/{classroom_id}/promote", response_model=PromoteOut, openapi_extra={"x-api-id": "API-47"}
)
def promote_students(
    classroom_id: int,
    body: PromoteIn,
    request: Request,
    admin: User = Depends(require_api("API-47")),
    db: Session = Depends(get_db),
) -> PromoteOut:
    """API-47: kenaikan kelas. Siswa terpilih pindah ke kelas tujuan atau lulus; sisanya tinggal."""
    source = _load(db, classroom_id)
    ids = sorted(set(body.student_ids))
    if not ids:
        raise invalid("student_ids", "Gagal: Pilih minimal satu siswa")
    if len(ids) > MAX_PROMOTE:
        raise invalid("student_ids", f"Gagal: Maksimal {MAX_PROMOTE} siswa sekali proses")

    target: Classroom | None = None
    if body.target_classroom_id is not None:
        if body.target_classroom_id == source.id:
            raise invalid(
                "target_classroom_id", "Gagal: Kelas tujuan harus berbeda dari kelas asal"
            )
        target = db.get(Classroom, body.target_classroom_id)
        if target is None:
            raise invalid("target_classroom_id", "Gagal: Kelas tujuan tidak ditemukan")

    students = db.scalars(
        select(Student).where(
            Student.id.in_(ids),
            Student.classroom_id == source.id,
            Student.is_active.is_(True),
        )
    ).all()
    if len(students) != len(ids):
        raise invalid("student_ids", "Gagal: Ada siswa yang bukan anggota aktif kelas ini")

    if target is not None and not body.confirm_nonempty:
        occupied = db.scalar(
            select(func.count())
            .select_from(Student)
            .where(Student.classroom_id == target.id, Student.is_active.is_(True))
        )
        if occupied:
            raise api_error(
                409,
                "target_not_empty",
                f"Gagal: Kelas {target.name} masih berisi {occupied} siswa. Naikkan kelas "
                "itu dulu (mulai dari kelas tertinggi), atau centang konfirmasi untuk tetap "
                "menggabungkan",
            )

    with saving(db):
        for student in students:
            if target is None:
                student.classroom_id = None
                student.is_active = False
            else:
                student.classroom_id = target.id
        record_audit(
            db,
            "students_promoted",
            actor_user_id=admin.id,
            detail={
                "from_classroom_id": source.id,
                "from_name": source.name,
                "to_classroom_id": target.id if target else None,
                "to_name": target.name if target else None,
                "graduated": target is None,
                "student_ids": ids,
                "count": len(ids),
                **request_info(request),
            },
        )
    remaining = db.scalar(
        select(func.count())
        .select_from(Student)
        .where(Student.classroom_id == source.id, Student.is_active.is_(True))
    )
    if target is None:
        message = f"Berhasil: {len(ids)} siswa lulus dari kelas {source.name}"
    else:
        message = f"Berhasil: {len(ids)} siswa naik ke kelas {target.name}"
    return PromoteOut(
        moved=len(ids),
        graduated=target is None,
        target=ClassRef(id=target.id, name=target.name) if target else None,
        remaining=int(remaining or 0),
        message=message,
    )
