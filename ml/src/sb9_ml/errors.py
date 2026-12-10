"""Error paket ML. `code` dipakai backend untuk kode error API; `message` berbahasa Indonesia
dan boleh langsung ditampilkan ke guru (SDBM-UI-03)."""

from __future__ import annotations


class FaceError(Exception):
    """Gambar wajah tidak bisa diproses. Semua error wajah turunan kelas ini."""

    code = "face_error"
    message = "Wajah tidak bisa diproses. Coba lagi."
    # F-09: nomor foto (mulai 1) saat beberapa foto diproses sekaligus; None bila satu foto.
    photo: int | None = None
    # F-10: skor yang sudah dihitung sebelum ditolak (untuk log audit); None bila belum sampai.
    liveness: float | None = None
    similarity: float | None = None

    def __init__(self, message: str | None = None) -> None:
        if message:
            self.message = message
        super().__init__(self.message)


class InvalidImageError(FaceError):
    code = "invalid_image"
    message = "Gambar tidak bisa dibaca. Ambil ulang foto wajah."


class NoFaceError(FaceError):
    """SB9-F-02: 0 wajah ditolak."""

    code = "no_face"
    message = "Wajah tidak terdeteksi. Hadapkan wajah ke kamera dengan cahaya cukup."


class MultipleFacesError(FaceError):
    """SB9-F-02: lebih dari satu wajah ditolak (mencegah absen titip)."""

    code = "multiple_faces"
    message = "Terdeteksi lebih dari satu wajah. Pastikan hanya Anda yang ada di depan kamera."

    def __init__(self, count: int) -> None:
        self.count = count
        super().__init__()


class FaceTooSmallError(FaceError):
    code = "face_too_small"
    message = "Wajah terlalu jauh. Dekatkan wajah ke kamera."


class SpoofError(FaceError):
    """SB9-F-07: skor liveness di bawah ambang (foto cetak/layar)."""

    code = "liveness_failed"
    message = "Wajah terindikasi foto atau layar. Gunakan wajah asli langsung di depan kamera."


class InconsistentFacesError(FaceError):
    """F-09: foto-foto pendaftaran bukan orang yang sama."""

    code = "faces_inconsistent"
    message = "Foto-foto yang diambil bukan orang yang sama. Ulangi rekam wajah."


class FaceMismatchError(FaceError):
    """SB9-F-02: kemiripan tertinggi dengan sampel terdaftar di bawah ambang (C200 Fitur 2)."""

    code = "face_mismatch"
    message = "Wajah tidak cocok dengan data induk terdaftar."


class DecryptionError(Exception):
    """SB9-NF-05: embedding terenkripsi rusak, diubah, atau kuncinya salah."""
