"""F-02: hash password argon2id untuk akun admin awal (dipakai juga di F-03)."""

from app.core.security import hash_password, verify_password


def test_hash_is_argon2id_and_not_plain():
    hashed = hash_password("kata-sandi-rahasia")
    assert hashed.startswith("$argon2id$")
    assert "kata-sandi-rahasia" not in hashed


def test_verify_correct_password():
    assert verify_password("kata-sandi-rahasia", hash_password("kata-sandi-rahasia"))


def test_verify_wrong_password():
    assert not verify_password("salah", hash_password("kata-sandi-rahasia"))


def test_verify_rejects_garbage_hash():
    assert not verify_password("apa saja", "bukan-hash")


def test_same_password_gets_different_hash():
    assert hash_password("sama") != hash_password("sama")
