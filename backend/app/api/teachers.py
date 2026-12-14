"""ADMIN: Guru (/api/admin/teachers) — API-04..07, SB9-F-06 dan SB9-F-09.

C200 UC-06/UC-07 dan Fitur 9:
- data yang sudah dipakai (NBM/username) ditolak dan formulir tetap terisi (409 + `field`);
- kolom wajib kosong → "Kolom ini wajib diisi" (422 + `field`);
- simpan ≤ 1 detik per entri (diuji di tests/test_teachers.py);
- semua perubahan tercatat di log audit (SB9-NF-07), tanpa kata sandi.

Login memakai "username atau NBM" (API-01), jadi username tidak boleh sama dengan NBM akun lain
dan sebaliknya (D-30). Di layar nomor induk disebut NBM (Nomor Baku Muhammadiyah); kolomnya tetap
`teacher_profiles.nip` sesuai C300 (D-58). Hapus ditolak bila guru masih wali kelas atau sudah
punya riwayat; guru seperti itu dinonaktifkan saja (D-34).
"""

from __future__ import annotations

import re
from functools import partial

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.api.common import (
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
from app.core.permissions import GURU, KARYAWAN, KEPSEK
from app.core.security import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, hash_password
from app.db.models import (
    AuditLog,
    Classroom,
    StudentAttendance,
    StudentSession,
    TeacherAttendance,
    TeacherProfile,
    User,
)
from app.services.audit import record_audit, request_info

router = APIRouter(prefix="/admin/teachers", tags=["admin"])

MAX_NAME = 120  # users.full_name VARCHAR(120)
MAX_QUERY = 80
USERNAME_PATTERN = re.compile(r"[A-Za-z0-9._-]{3,80}")

MSG_USERNAME_FORMAT = (
    "Gagal: Username hanya boleh huruf, angka, titik, garis bawah, atau tanda minus (3–80 karakter)"
)
MSG_NIP_FORMAT = "Gagal: NBM hanya boleh angka, huruf, titik, atau tanda minus (maks. 40 karakter)"
MSG_NOT_FOUND = "Gagal: Data guru tidak ditemukan"
MSG_HAS_HISTORY = "Gagal: Guru sudah punya riwayat di sistem. Nonaktifkan guru, jangan dihapus"
MSG_DUPLICATE_RACE = "Gagal: NBM/Username sudah terdaftar atau format data tidak valid"
PASSWORD_RESET_NOTE = "diatur ulang"
# Peran akun yang dikelola di menu Guru & Karyawan: guru biasa, Kepala Sekolah, atau Karyawan
# (D-58). Ketiganya punya profil NBM dan absen masuk; hanya guru yang memindai kartu siswa.
STAFF_ROLES = (GURU, KEPSEK, KARYAWAN)
MSG_ROLE = "Gagal: Peran harus Guru, Kepala Sekolah, atau Karyawan"


class TeacherCreate(BaseModel):
    """Isi formulir tambah guru. Format diperiksa manual agar pesan per kolom bisa ditampilkan."""

    model_config = ConfigDict(extra="forbid")

    full_name: Text
    nip: Text
    username: Text
    password: Text
    # Akun guru (bawaan), Kepala Sekolah, atau Karyawan. Semuanya punya profil NBM dan absen masuk.
    role: Text = GURU


class TeacherUpdate(BaseModel):
    """API-06: ubah nama, NBM, status aktif, atau atur ulang kata sandi. Username tetap."""

    model_config = ConfigDict(extra="forbid")

    full_name: Text | None = None
    nip: Text | None = None
    is_active: bool | None = None
    password: Text | None = None
    role: Text | None = None


class ClassRef(BaseModel):
    id: int
    name: str


class TeacherOut(BaseModel):
    id: int
    user_id: int
    username: str
    full_name: str
    role: str
    nip: str
    is_active: bool
    face_enrolled: bool
    face_enrolled_at: UtcDateTime | None
    homeroom_classes: list[ClassRef]
    created_at: UtcDateTime


class TeacherList(BaseModel):
    items: list[TeacherOut]
    total: int


class MessageOut(BaseModel):
    message: str


# --- validasi ----------------------------------------------------------------------------------


_saving = partial(saving, race_message=MSG_DUPLICATE_RACE)


def _clean_name(value: str) -> str:
    too_long = f"Gagal: Nama maksimal {MAX_NAME} karakter"
    return clean_text(value, "full_name", max_length=MAX_NAME, too_long=too_long)


def _clean_nip(value: str) -> str:
    return clean_code(value, "nip", format_message=MSG_NIP_FORMAT)


def _clean_username(value: str) -> str:
    username = value.strip()
    if not username:
        raise invalid("username", MSG_REQUIRED)
    if not USERNAME_PATTERN.fullmatch(username):
        raise invalid("username", MSG_USERNAME_FORMAT)
    return username


def _check_password(value: str) -> str:
    if not value:
        raise invalid("password", MSG_REQUIRED)
    if len(value) < MIN_PASSWORD_LENGTH:
        raise invalid("password", f"Gagal: Kata sandi minimal {MIN_PASSWORD_LENGTH} karakter")
    if len(value) > MAX_PASSWORD_LENGTH:
        raise invalid("password", f"Gagal: Kata sandi maksimal {MAX_PASSWORD_LENGTH} karakter")
    return value


def _clean_role(value: str) -> str:
    role = value.strip()
    if role not in STAFF_ROLES:
        raise invalid("role", MSG_ROLE)
    return role


def _check_username_free(db: Session, username: str) -> None:
    """SB9-F-09: username unik untuk semua akun, dan tidak sama dengan NBM mana pun (D-30).

    Perbandingan memakai kolasi database (tidak membedakan huruf besar/kecil), sama seperti login.
    """
    if db.scalar(select(exists().where(User.username == username))):
        raise duplicate("username", "Gagal: Username sudah dipakai")
    if db.scalar(select(exists().where(TeacherProfile.nip == username))):
        raise duplicate("username", "Gagal: Username sudah dipakai sebagai NBM akun lain")


def _check_nip_free(db: Session, nip: str, *, teacher: TeacherProfile | None = None) -> None:
    """SB9-F-09: NBM unik (D-18), dan tidak sama dengan username akun lain (D-30)."""
    same_nip = TeacherProfile.nip == nip
    same_username = User.username == nip
    if teacher is not None:
        same_nip = same_nip & (TeacherProfile.id != teacher.id)
        same_username = same_username & (User.id != teacher.user_id)
    if db.scalar(select(exists().where(same_nip))):
        raise duplicate("nip", "Gagal: NBM sudah terdaftar")
    if db.scalar(select(exists().where(same_username))):
        raise duplicate("nip", "Gagal: NBM sudah dipakai sebagai username akun lain")


def _check_not_homeroom(db: Session, profile: TeacherProfile) -> None:
    """D-58: karyawan tidak memindai kartu siswa, jadi guru yang masih wali kelas tidak bisa
    diubah menjadi karyawan sebelum wali kelasnya diganti."""
    classes = _homerooms(db, [profile.id])[profile.id]
    if classes:
        names = ", ".join(c.name for c in classes)
        raise api_error(
            409,
            "teacher_is_homeroom",
            f"Gagal: Karyawan tidak bisa menjadi wali kelas. Ganti wali kelas {names} dulu",
        )


# --- pembentuk respons -------------------------------------------------------------------------


def _homerooms(db: Session, teacher_ids: list[int]) -> dict[int, list[ClassRef]]:
    result: dict[int, list[ClassRef]] = {tid: [] for tid in teacher_ids}
    if not teacher_ids:
        return result
    rows = db.execute(
        select(Classroom.id, Classroom.name, Classroom.homeroom_teacher_id)
        .where(Classroom.homeroom_teacher_id.in_(teacher_ids))
        .order_by(Classroom.name)
    )
    for class_id, name, teacher_id in rows:
        result[teacher_id].append(ClassRef(id=class_id, name=name))
    return result


def _to_out(profile: TeacherProfile, user: User, classes: list[ClassRef]) -> TeacherOut:
    return TeacherOut(
        id=profile.id,
        user_id=user.id,
        username=user.username,
        full_name=user.full_name,
        role=user.role,
        nip=profile.nip,
        is_active=user.is_active,
        face_enrolled=profile.face_enrolled,
        face_enrolled_at=profile.face_enrolled_at,
        homeroom_classes=classes,
        created_at=profile.created_at,
    )


def _load(db: Session, teacher_id: int) -> tuple[TeacherProfile, User]:
    row = db.execute(
        select(TeacherProfile, User)
        .join(User, User.id == TeacherProfile.user_id)
        .where(TeacherProfile.id == teacher_id)
    ).first()
    if row is None:
        raise api_error(404, "teacher_not_found", MSG_NOT_FOUND)
    return row[0], row[1]


def _one_out(db: Session, profile: TeacherProfile, user: User) -> TeacherOut:
    return _to_out(profile, user, _homerooms(db, [profile.id])[profile.id])


# --- endpoint ----------------------------------------------------------------------------------


@router.get("", response_model=TeacherList, openapi_extra={"x-api-id": "API-04"})
def list_teachers(
    _user: User = Depends(require_api("API-04")),
    db: Session = Depends(get_db),
    q: str | None = Query(None, max_length=MAX_QUERY, description="Cari nama, username, NBM"),
    is_active: bool | None = Query(None, description="Filter status akun"),
) -> TeacherList:
    """API-04 (SB9-F-09): daftar guru urut nama. Admin TU dan Kepala Sekolah (baca saja)."""
    conditions = []
    if q and q.strip():
        pattern = like_pattern(q.strip())
        conditions.append(
            or_(
                User.full_name.like(pattern, escape="!"),
                User.username.like(pattern, escape="!"),
                TeacherProfile.nip.like(pattern, escape="!"),
            )
        )
    if is_active is not None:
        conditions.append(User.is_active == is_active)
    rows = db.execute(
        select(TeacherProfile, User)
        .join(User, User.id == TeacherProfile.user_id)
        .where(*conditions)
        .order_by(User.full_name, TeacherProfile.id)
    ).all()
    classes = _homerooms(db, [p.id for p, _ in rows])
    items = [_to_out(p, u, classes[p.id]) for p, u in rows]
    return TeacherList(items=items, total=len(items))


@router.post("", response_model=TeacherOut, status_code=201, openapi_extra={"x-api-id": "API-05"})
def create_teacher(
    body: TeacherCreate,
    request: Request,
    admin: User = Depends(require_api("API-05")),
    db: Session = Depends(get_db),
) -> TeacherOut:
    """API-05 (SB9-F-06, SB9-F-09): buat akun guru + profil NIP; kata sandi hanya hash."""
    full_name = _clean_name(body.full_name)
    nip = _clean_nip(body.nip)
    username = _clean_username(body.username)
    password = _check_password(body.password)
    role = _clean_role(body.role)
    _check_username_free(db, username)
    _check_nip_free(db, nip)

    with _saving(db):
        user = User(
            username=username,
            password_hash=hash_password(password),
            full_name=full_name,
            role=role,
        )
        db.add(user)
        db.flush()
        profile = TeacherProfile(user_id=user.id, nip=nip)
        db.add(profile)
        db.flush()
        record_audit(
            db,
            "teacher_created",
            actor_user_id=admin.id,
            detail={
                "teacher_id": profile.id,
                "user_id": user.id,
                "username": username,
                "nip": nip,
                "full_name": full_name,
                "role": role,
                **request_info(request),
            },
        )
    db.refresh(user)
    db.refresh(profile)
    return _one_out(db, profile, user)


@router.patch("/{teacher_id}", response_model=TeacherOut, openapi_extra={"x-api-id": "API-06"})
def update_teacher(
    teacher_id: int,
    body: TeacherUpdate,
    request: Request,
    admin: User = Depends(require_api("API-06")),
    db: Session = Depends(get_db),
) -> TeacherOut:
    """API-06 (SB9-F-09): ubah nama, NBM, peran, status aktif, atau atur ulang kata sandi guru."""
    profile, user = _load(db, teacher_id)
    changes: dict[str, object] = {}

    if body.full_name is not None:
        full_name = _clean_name(body.full_name)
        if full_name != user.full_name:
            changes["full_name"] = [user.full_name, full_name]
            user.full_name = full_name
    if body.nip is not None:
        nip = _clean_nip(body.nip)
        if nip != profile.nip:
            _check_nip_free(db, nip, teacher=profile)
            changes["nip"] = [profile.nip, nip]
            profile.nip = nip
    if body.is_active is not None and body.is_active != user.is_active:
        changes["is_active"] = [user.is_active, body.is_active]
        user.is_active = body.is_active
    if body.role is not None:
        role = _clean_role(body.role)
        if role != user.role:
            if role == KARYAWAN:
                _check_not_homeroom(db, profile)
            changes["role"] = [user.role, role]
            user.role = role
    if body.password is not None:
        user.password_hash = hash_password(_check_password(body.password))
        changes["password"] = PASSWORD_RESET_NOTE

    if changes:
        with _saving(db):
            record_audit(
                db,
                "teacher_updated",
                actor_user_id=admin.id,
                detail={
                    "teacher_id": profile.id,
                    "username": user.username,
                    "changes": changes,
                    **request_info(request),
                },
            )
        db.refresh(user)
        db.refresh(profile)
    return _one_out(db, profile, user)


def _has_history(db: Session, profile: TeacherProfile) -> bool:
    """Riwayat yang harus tetap utuh: absen, sesi kelas, pindaian siswa, dan log audit akunnya."""
    checks = (
        exists().where(TeacherAttendance.teacher_id == profile.id),
        exists().where(StudentSession.opened_by_teacher_id == profile.id),
        exists().where(StudentAttendance.scanned_by_teacher_id == profile.id),
        exists().where(AuditLog.actor_user_id == profile.user_id),
    )
    return any(db.scalar(select(check)) for check in checks)


@router.delete("/{teacher_id}", response_model=MessageOut, openapi_extra={"x-api-id": "API-07"})
def delete_teacher(
    teacher_id: int,
    request: Request,
    admin: User = Depends(require_api("API-07")),
    db: Session = Depends(get_db),
) -> MessageOut:
    """API-07 (SB9-F-09): hapus guru yang belum pernah dipakai; selain itu 409 (D-34)."""
    profile, user = _load(db, teacher_id)
    classes = _homerooms(db, [profile.id])[profile.id]
    if classes:
        names = ", ".join(c.name for c in classes)
        raise api_error(
            409,
            "teacher_is_homeroom",
            f"Gagal: Guru masih menjadi wali kelas {names}. "
            "Ganti wali kelas dulu, atau nonaktifkan guru",
        )
    if _has_history(db, profile):
        raise api_error(409, "teacher_has_history", MSG_HAS_HISTORY)

    detail = {
        "teacher_id": profile.id,
        "user_id": user.id,
        "username": user.username,
        "nip": profile.nip,
        "full_name": user.full_name,
        **request_info(request),
    }
    # teacher_face_samples dan teacher_nonces ikut terhapus (FK ON DELETE CASCADE, C300 3.2).
    with _saving(db):
        db.delete(profile)
        db.flush()
        db.delete(user)
        record_audit(db, "teacher_deleted", actor_user_id=admin.id, detail=detail)
    return MessageOut(message="Berhasil: Data guru dihapus")
