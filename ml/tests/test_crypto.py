"""F-08: enkripsi embedding AES-256-GCM (SB9-NF-05, SB9-D-07). Foto mentah tidak pernah disimpan."""

from __future__ import annotations

import base64

import numpy as np
import pytest

from sb9_ml import DecryptionError, decrypt_embedding, encrypt_embedding, generate_key

KEY = bytes(range(32))


def vector() -> np.ndarray:
    v = np.random.default_rng(3).normal(size=128).astype(np.float32)
    return v / np.linalg.norm(v)


def test_bolak_balik_sama_persis():
    v = vector()
    token = encrypt_embedding(v, KEY, associated_data=b"teacher:7")
    back = decrypt_embedding(token, KEY, associated_data=b"teacher:7")
    assert back.dtype == np.float32
    np.testing.assert_array_equal(back, v)


def test_hasil_teks_berawalan_versi_dan_selalu_berbeda():
    v = vector()
    a = encrypt_embedding(v, KEY)
    b = encrypt_embedding(v, KEY)
    assert isinstance(a, str) and a.startswith("v1:")
    assert a != b  # nonce acak 96 bit setiap kali
    raw = base64.b64decode(a[3:])
    assert len(raw) == 12 + 128 * 4 + 16  # nonce + isi + tag GCM
    assert v.tobytes() not in raw  # tidak ada angka embedding yang terbaca


def test_kunci_salah_ditolak():
    token = encrypt_embedding(vector(), KEY)
    with pytest.raises(DecryptionError):
        decrypt_embedding(token, bytes(32))


def test_data_terkait_berbeda_ditolak():
    """Embedding guru 7 tidak bisa dipindah ke baris guru lain."""
    token = encrypt_embedding(vector(), KEY, associated_data=b"teacher:7")
    with pytest.raises(DecryptionError):
        decrypt_embedding(token, KEY, associated_data=b"teacher:8")


@pytest.mark.parametrize("token", ["v1:" + "A" * 40, "v2:abc", "bukan-token", "v1:!!!"])
def test_token_rusak_ditolak(token):
    with pytest.raises(DecryptionError):
        decrypt_embedding(token, KEY)


def test_token_diubah_satu_bit_ditolak():
    token = encrypt_embedding(vector(), KEY)
    raw = bytearray(base64.b64decode(token[3:]))
    raw[20] ^= 1
    with pytest.raises(DecryptionError):
        decrypt_embedding("v1:" + base64.b64encode(bytes(raw)).decode(), KEY)


@pytest.mark.parametrize("key", [b"", b"x" * 16, b"x" * 31, b"x" * 33])
def test_kunci_harus_32_byte(key):
    with pytest.raises(ValueError, match="32 byte"):
        encrypt_embedding(vector(), key)


def test_bentuk_embedding_diperiksa():
    with pytest.raises(ValueError):
        encrypt_embedding(np.zeros(64, dtype=np.float32), KEY)


def test_generate_key_32_byte_acak():
    a, b = generate_key(), generate_key()
    assert len(a) == 32 and len(b) == 32 and a != b
