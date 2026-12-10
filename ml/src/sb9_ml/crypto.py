"""Enkripsi embedding wajah AES-256-GCM (SB9-NF-05, SB9-D-07, AGENTS.md 6.3).

Format teks (disimpan di `teacher_face_samples.embedding`, TEXT):

    "v1:" + base64( nonce 12 byte ‖ ciphertext 512 byte ‖ tag 16 byte )

Isi ciphertext: 128 × float32 little-endian.

`associated_data` (mis. b"teacher:7") ikut diautentikasi tetapi tidak disimpan, sehingga embedding
satu guru tidak bisa dipindah ke baris guru lain. Kunci 32 byte disimpan di `.env` backend.
"""

from __future__ import annotations

import base64
import binascii
import os

import numpy as np
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from sb9_ml.errors import DecryptionError

KEY_BYTES = 32  # AES-256
NONCE_BYTES = 12
TAG_BYTES = 16
PREFIX = "v1:"
_EMBED_DIM = 128
_PAYLOAD_BYTES = _EMBED_DIM * 4


def generate_key() -> bytes:
    """Kunci acak 32 byte (simpan base64-nya di `.env`, mis. FACE_EMBEDDING_KEY)."""
    return AESGCM.generate_key(bit_length=256)


def _check_key(key: bytes) -> AESGCM:
    if len(key) != KEY_BYTES:
        raise ValueError("Kunci AES-256 harus 32 byte")
    return AESGCM(key)


def encrypt_embedding(
    vector: np.ndarray, key: bytes, *, associated_data: bytes | None = None
) -> str:
    """SB9-NF-05: embedding 128 angka → teks terenkripsi; nonce acak baru setiap kali."""
    cipher = _check_key(key)
    values = np.asarray(vector, dtype="<f4").reshape(-1)
    if values.shape != (_EMBED_DIM,):
        raise ValueError(f"Embedding harus {_EMBED_DIM} angka")
    nonce = os.urandom(NONCE_BYTES)
    sealed = cipher.encrypt(nonce, values.tobytes(), associated_data)
    return PREFIX + base64.b64encode(nonce + sealed).decode("ascii")


def decrypt_embedding(
    token: str, key: bytes, *, associated_data: bytes | None = None
) -> np.ndarray:
    """Kebalikan `encrypt_embedding`. Token rusak/diubah atau kunci salah → `DecryptionError`."""
    cipher = _check_key(key)
    if not isinstance(token, str) or not token.startswith(PREFIX):
        raise DecryptionError("Format embedding terenkripsi tidak dikenal")
    try:
        raw = base64.b64decode(token[len(PREFIX) :], validate=True)
    except (binascii.Error, ValueError) as error:
        raise DecryptionError("Embedding terenkripsi rusak") from error
    if len(raw) != NONCE_BYTES + _PAYLOAD_BYTES + TAG_BYTES:
        raise DecryptionError("Panjang embedding terenkripsi salah")
    try:
        plain = cipher.decrypt(raw[:NONCE_BYTES], raw[NONCE_BYTES:], associated_data)
    except InvalidTag as error:
        raise DecryptionError(
            "Embedding terenkripsi tidak cocok dengan kunci/pemiliknya"
        ) from error
    return np.frombuffer(plain, dtype="<f4").astype(np.float32)
