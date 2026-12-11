"""F-20: pemasangan server, cadangan harian, pemulihan, dan pindah server.

SB9-NF-08 (HTTPS), SB9-NF-09 (ketersediaan), SB9-NF-10 (RPO ≤ 24 jam, RTO ≤ 2 jam),
SB9-NF-16 (pindah VPS Ubuntu 22.04 ≤ 4 jam), SB9-NF-07 (log audit tak bisa diubah: hak database).

Tes ini memeriksa isi skrip dan konfigurasi di repo. Gladi cadangan–pulih (MariaDB lokal) dan
protokol gladi pasang/pindah di Ubuntu 22.04 ada di
docs/backend/tasks/F-20-deploy-cadangan-pindah-server.md.
"""

from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

import pytest

from app.db.base import Base
from app.db.grants import APP_PRIVILEGES, AUDIT_PRIVILEGES, grant_statements

DEPLOY = Path(__file__).parents[1] / "deploy"
SCRIPTS = ["install.sh", "backup.sh", "restore.sh", "verify.sh", "release.sh"]


def read(name: str) -> str:
    return (DEPLOY / name).read_text(encoding="utf-8")


# --- hak database (SB9-NF-07, AGENTS.md 6.4) --------------------------------------------------


def test_user_aplikasi_dapat_hak_per_tabel_untuk_semua_tabel():
    sql = "\n".join(grant_statements("sb9_app", "localhost", "sb9"))
    for table in Base.metadata.tables:
        assert f"ON `sb9`.`{table}` TO 'sb9_app'@'localhost'" in sql, table
    # Tidak ada hak tingkat database (ON sb9.*) yang bisa melewati batas log audit.
    assert ".*" not in sql


def test_log_audit_hanya_baca_dan_tambah():
    statements = grant_statements("sb9_app", "localhost", "sb9")
    audit = [s for s in statements if "`audit_logs`" in s]
    assert audit == ["GRANT SELECT, INSERT ON `sb9`.`audit_logs` TO 'sb9_app'@'localhost';"]
    assert AUDIT_PRIVILEGES == ("SELECT", "INSERT")
    assert set(APP_PRIVILEGES) == {"SELECT", "INSERT", "UPDATE", "DELETE"}


def test_nama_user_dan_database_divalidasi():
    with pytest.raises(ValueError):
        grant_statements("sb9'; DROP USER root; --", "localhost", "sb9")
    with pytest.raises(ValueError):
        grant_statements("sb9_app", "localhost", "sb9`; --")


def test_cli_grants_mencetak_sql(capsys):
    from app.db import grants

    assert grants.main(["--user", "sb9_app", "--host", "localhost", "--database", "sb9"]) == 0
    out = capsys.readouterr().out
    assert out.count("GRANT ") == len(Base.metadata.tables)


# --- skrip shell ----------------------------------------------------------------------------


@pytest.mark.parametrize("name", SCRIPTS)
def test_skrip_ketat_dan_sintaks_benar(name):
    text = read(name)
    assert text.startswith("#!/usr/bin/env bash\n")
    assert "set -euo pipefail" in text
    assert re.search(r"SB9-NF-\d\d", text), "sebut kode spesifikasi"
    bash = shutil.which("bash")
    if bash is None:  # pragma: no cover
        pytest.skip("bash tidak ada")
    result = subprocess.run([bash, "-n", str(DEPLOY / name)], capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize("name", SCRIPTS)
def test_skrip_berakhiran_lf(name):
    # Skrip ditulis di Windows: CRLF membuat bash di server gagal ("$'\r': command not found").
    assert b"\r\n" not in (DEPLOY / name).read_bytes()


def test_gitattributes_menjaga_lf_untuk_berkas_deploy():
    attrs = (Path(__file__).parents[2] / ".gitattributes").read_text(encoding="utf-8")
    assert re.search(r"^backend/deploy/\*\* text eol=lf$", attrs, re.M)


def test_tidak_ada_rahasia_tertulis_di_skrip():
    for name in SCRIPTS:
        text = read(name)
        assert not re.search(
            r"(JWT_SECRET|FACE_EMBEDDING_KEY|PASSWORD)=['\"]?[A-Za-z0-9+/]{16,}", text
        ), name


def test_install_membuat_rahasia_acak_dan_konfigurasi_produksi():
    text = read("install.sh")
    for pattern in (
        r'envset "\$ENV" APP_ENV production',
        r'envensure "\$ENV" JWT_SECRET',
        # ensure: kunci wajah yang sudah ada tidak pernah ditimpa
        r'envensure "\$ENV" FACE_EMBEDDING_KEY',
        r'envset "\$ENV" ALLOWED_HOSTS "\$domain"',
        r'envset "\$ENV" CORS_ORIGINS "https://\$domain"',
        r'envset "\$ENV" DATABASE_URL "mysql\+pymysql://sb9_app:',
    ):
        assert re.search(pattern, text), pattern
    assert "secrets.token_urlsafe" in text and "secrets.token_bytes(32)" in text
    assert "chmod 640 /etc/sb9/sb9.env" in text
    assert "chmod 600 /etc/sb9/admin.env" in text
    # Pindah server: kunci wajah lama dipakai lagi dari kit, bukan dibuat baru.
    assert "--kit" in text and "FACE_EMBEDDING_KEY" in text
    # Python 3.11 (pyproject) di Ubuntu 22.04 (bawaan 3.10).
    assert "python3.11" in text
    assert "app.db.grants" in text
    assert re.search(r'alembic"? upgrade head', text)


def test_install_memakai_logo_sekolah_untuk_kartu_qr():
    # F-13 / D-13: kartu QR memakai logo resmi yang ikut paket rilis (frontend/dist/icon-512.png,
    # persegi transparan). ensure: logo lain yang sudah diatur admin tidak ditimpa.
    text = read("install.sh")
    assert re.search(
        r'envensure "\$ENV" SCHOOL_LOGO_PATH /opt/sb9/current/frontend/dist/icon-512\.png', text
    )


def test_install_memasang_https_firewall_dan_layanan():
    text = read("install.sh")
    assert "certbot" in text and "--self-signed" in text
    assert "ufw allow" in text
    for unit in ("sb9-api.service", "sb9-backup.timer", "sb9-health.timer"):
        assert unit in text, unit
    assert "sb9_ml.download" in text


def test_backup_terenkripsi_tanpa_berkas_polos_dan_dirotasi():
    text = read("backup.sh")
    assert "mysqldump" in text and "--single-transaction" in text
    # Dump langsung dialirkan ke gzip lalu gpg AES-256; tidak ada .sql polos di disk.
    assert re.search(r"mysqldump[^\n]*\|[^\n]*gzip[^\n]*\|[^\n]*gpg", text.replace("\\\n", " "))
    assert "--cipher-algo AES256" in text
    assert "sha256sum" in text
    assert "BACKUP_KEEP_DAYS" in text and "-mtime" in text
    assert "rclone" in text  # salinan di luar server (SB9-NF-10)


def test_restore_mengecek_checksum_sebelum_memulihkan():
    text = read("restore.sh")
    check = text.index("sha256sum -c")
    assert check < text.index("DROP DATABASE")
    assert "gpg" in text and "--decrypt" in text
    assert re.search(r'alembic"? upgrade head', text)
    assert "app.db.grants" in text  # hak per tabel dipasang ulang setelah tabel dibuat ulang
    assert "systemctl restart sb9-api" in text


def test_verify_mencakup_cek_pindah_server():
    text = read("verify.sh")
    for check in (
        "/api/health",
        "alembic",
        "sb9_ml.download --verify",
        "strict-transport-security",
        "content-security-policy",
        "audit_logs",
    ):
        assert check in text, check


def test_release_tidak_membawa_rahasia_atau_data_uji():
    text = read("release.sh")
    assert "git archive" in text  # hanya berkas yang di-commit (tanpa .env, perf/out, node_modules)
    assert "npm run build" in text
    assert "VERSION" in text


# --- systemd ------------------------------------------------------------------------------------


def test_unit_api_satu_worker_di_belakang_proxy_dan_restart_otomatis():
    unit = read("systemd/sb9-api.service")
    assert "--workers 1" in unit  # D-29
    assert "--proxy-headers --forwarded-allow-ips 127.0.0.1" in unit  # F-17
    assert "--host 127.0.0.1" in unit
    assert "Restart=always" in unit  # SB9-NF-09
    assert "EnvironmentFile=/etc/sb9/sb9.env" in unit
    assert "User=sb9" in unit
    assert "NoNewPrivileges=true" in unit


def test_cadangan_harian_rpo_24_jam():
    timer = read("systemd/sb9-backup.timer")
    assert re.search(r"OnCalendar=\*-\*-\* 0?[0-5]:\d\d:00", timer)  # sekali sehari, dini hari
    assert "Persistent=true" in timer  # terlewat karena server mati → jalan saat hidup lagi
    service = read("systemd/sb9-backup.service")
    assert "/opt/sb9/current/backend/deploy/backup.sh" in service


def test_pemeriksa_kesehatan_tiap_beberapa_menit():
    timer = read("systemd/sb9-health.timer")
    assert re.search(r"OnUnitActiveSec=[1-5]min", timer)
    service = read("systemd/sb9-health.service")
    assert "/api/health" in service and "systemctl restart sb9-api" in service


def test_nginx_contoh_berisi_domain_yang_diganti_installer():
    conf = read("nginx/sb9.conf.example")
    assert "kehadiran.sdbahari9.sch.id" in conf
    text = read("install.sh")
    assert "kehadiran.sdbahari9.sch.id" in text  # placeholder yang diganti sed


# --- deploy/envfile.py: ubah berkas .env tanpa menimpa kunci (dipakai install.sh) -------------


def _envfile():
    import importlib.util

    spec = importlib.util.spec_from_file_location("envfile", DEPLOY / "envfile.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_envfile_set_mengganti_atau_menambah_baris(tmp_path):
    envfile = _envfile()
    path = tmp_path / "sb9.env"
    path.write_text("# komentar\nAPP_ENV=development\nJWT_SECRET=lama\n", encoding="utf-8")
    envfile.main(["set", str(path), "APP_ENV", "production"])
    envfile.main(["set", str(path), "ALLOWED_HOSTS", "contoh.sch.id"])
    assert path.read_text(encoding="utf-8") == (
        "# komentar\nAPP_ENV=production\nJWT_SECRET=lama\nALLOWED_HOSTS=contoh.sch.id\n"
    )


def test_envfile_ensure_tidak_menimpa_nilai_yang_ada(tmp_path):
    envfile = _envfile()
    path = tmp_path / "sb9.env"
    path.write_text("FACE_EMBEDDING_KEY=kunci-lama\n", encoding="utf-8")
    envfile.main(["ensure", str(path), "FACE_EMBEDDING_KEY", "kunci-baru"])
    envfile.main(["ensure", str(path), "JWT_SECRET", "rahasia"])
    text = path.read_text(encoding="utf-8")
    assert "FACE_EMBEDDING_KEY=kunci-lama" in text and "kunci-baru" not in text
    assert "JWT_SECRET=rahasia" in text


def test_envfile_get_dan_password_dari_url(tmp_path, capsys):
    envfile = _envfile()
    path = tmp_path / "sb9.env"
    path.write_text(
        "DATABASE_URL=mysql+pymysql://sb9_app:p%40ss-1_x@localhost:3306/sb9\n", encoding="utf-8"
    )
    assert envfile.main(["get", str(path), "DATABASE_URL"]) == 0
    assert capsys.readouterr().out.strip().endswith("/sb9")
    assert envfile.main(["dbpass", str(path), "DATABASE_URL"]) == 0
    assert capsys.readouterr().out.strip() == "p@ss-1_x"
    assert envfile.main(["get", str(path), "TIDAK_ADA"]) == 1


def test_envfile_menolak_nilai_multibaris(tmp_path):
    envfile = _envfile()
    path = tmp_path / "sb9.env"
    path.write_text("", encoding="utf-8")
    with pytest.raises(ValueError):
        envfile.main(["set", str(path), "X", "a\nB=c"])


def test_nginx_contoh_jalan_di_nginx_1_18_ubuntu_22_04():
    # `http2 on;` baru ada di Nginx 1.25.1; Ubuntu 22.04 membawa 1.18 → `nginx -t` gagal.
    conf = read("nginx/sb9.conf.example")
    assert not re.search(r"^\s*http2\s+on;", conf, re.M)
    assert re.search(r"listen 443 ssl http2;", conf)
