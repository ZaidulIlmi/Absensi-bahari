"""Pencatat log audit (SB9-NF-07), dipakai semua fitur. Hanya menambah baris.

Tidak ada fungsi ubah/hapus, dan model `AuditLog` dijaga event ORM (app/db/models.py) sehingga
perubahan lewat aplikasi menimbulkan `AuditLogImmutableError`.

Setiap `action` baru WAJIB didaftarkan di `ACTION_LABELS` (label bahasa Indonesia untuk halaman
Log Audit); `record_audit` menolak aksi yang belum terdaftar.
"""

from __future__ import annotations

import json
from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session

from app.db.models import AuditLog, AuditLogImmutableError

__all__ = [
    "ACTION_LABELS",
    "AuditLogImmutableError",
    "action_label",
    "record_audit",
    "request_info",
]

MAX_USER_AGENT = 255

# Urutan = urutan di filter halaman Log Audit.
ACTION_LABELS: dict[str, str] = {
    # F-03 login dan akun (SB9-F-08)
    "login_success": "Masuk berhasil",
    "login_failed": "Masuk gagal",
    "login_blocked": "Masuk diblokir (terlalu banyak percobaan)",
    "password_changed": "Kata sandi diganti",
    "password_change_failed": "Ganti kata sandi gagal",
    # F-05 kelola guru (SB9-F-06, SB9-F-09)
    "teacher_created": "Guru ditambahkan",
    "teacher_updated": "Data guru diubah",
    "teacher_deleted": "Guru dihapus",
    # F-06 kelola kelas dan siswa (SB9-F-06, SB9-F-04)
    "classroom_created": "Kelas ditambahkan",
    "classroom_updated": "Data kelas diubah",
    "classroom_deleted": "Kelas dihapus",
    "student_created": "Siswa ditambahkan",
    "student_updated": "Data siswa diubah",
    "student_deleted": "Siswa dihapus",
    "students_promoted": "Kenaikan kelas / kelulusan siswa",
    "students_imported": "Siswa diimpor dari CSV",
    # F-07 pengaturan sekolah (SB9-F-01, SB9-F-02, SB9-F-07)
    "settings_updated": "Pengaturan sekolah diubah",
    # F-09 wajah guru (SB9-F-09, SB9-NF-05)
    "face_enrolled": "Wajah guru direkam",
    "face_enroll_failed": "Rekam wajah gagal",
    "face_deleted": "Data wajah guru dihapus",
    # F-10 absen masuk guru (SB9-F-01, SB9-F-02, SB9-F-07, SB9-NF-07)
    "teacher_checkin": "Absen masuk guru",
    "teacher_checkin_failed": "Absen masuk guru gagal",
    # F-11 absen tanpa internet (SB9-NF-05, SB9-NF-07)
    "offline_pack_issued": "Paket absen offline diunduh",
    # F-12 sesi kelas dan pindai kartu siswa (SB9-F-03, SB9-NF-07)
    "student_session_opened": "Sesi absensi siswa dibuka",
    "student_scan_synced": "Pindaian kartu siswa dikirim",
    "student_attendance_updated": "Status absensi siswa diubah manual",
    "student_session_closed": "Sesi absensi siswa ditutup",
    # F-13 (SB9-F-04)
    "qr_cards_printed": "Kartu QR siswa dicetak (PDF)",
    # F-14 (SB9-F-05)
    "report_downloaded": "Laporan rekap diunduh",
    # F-02 seed
    "seed_settings_created": "Pengaturan awal sekolah dibuat",
    "seed_admin_created": "Akun Admin TU pertama dibuat",
}


def action_label(action: str) -> str:
    """Label bahasa Indonesia; aksi lama yang tidak terdaftar ditampilkan apa adanya."""
    return ACTION_LABELS.get(action, action)


def request_info(request: Request) -> dict[str, str]:
    """SB9-NF-07: alamat IP dan info perangkat (user agent) pelaku."""
    return {
        "ip": request.client.host if request.client else "unknown",
        "user_agent": request.headers.get("user-agent", "")[:MAX_USER_AGENT],
    }


def record_audit(
    db: Session, action: str, *, actor_user_id: int | None, detail: dict[str, Any]
) -> AuditLog:
    """SB9-NF-07: tambahkan satu baris audit ke sesi; di-commit pemanggil bersama perubahannya.

    `detail` disimpan sebagai JSON. Jangan pernah memasukkan kata sandi atau embedding wajah.
    """
    if action not in ACTION_LABELS:
        raise ValueError(f"Aksi audit '{action}' belum terdaftar di ACTION_LABELS")
    row = AuditLog(
        actor_user_id=actor_user_id,
        action=action,
        detail=json.dumps(detail, ensure_ascii=False, sort_keys=True),
    )
    db.add(row)
    return row
