#!/usr/bin/env bash
# F-20 (SB9-NF-10, SB9-NF-16): pulihkan database dari cadangan terenkripsi backup.sh.
# RTO ≤ 2 jam (gladi: docs/backend/tasks/F-20-deploy-cadangan-pindah-server.md).
#
#   restore.sh /var/backups/sb9/sb9-sb9-20261211-013000.sql.gz.gpg [--yes]
#
# Urutan aman: checksum → coba dekripsi utuh → cadangkan data sekarang ("sebelum-pulih") →
# baru DROP/CREATE database → impor → migrasi → hak per tabel → hidupkan API → cek kesehatan.
set -euo pipefail
umask 077

ADMIN_ENV="${SB9_ADMIN_ENV:-/etc/sb9/admin.env}"
# shellcheck disable=SC1090
source "$ADMIN_ENV"
: "${DB_NAME:=sb9}" "${BACKUP_PASSPHRASE_FILE:=/etc/sb9/backup.pass}" "${APP_DB_USER:=sb9_app}"
HERE="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$(cd "$HERE/.." && pwd)"
VENV="${SB9_VENV:-/opt/sb9/venv}"

file="" yes=0
for arg in "$@"; do
  case "$arg" in
    --yes) yes=1 ;;
    *) file="$arg" ;;
  esac
done
[ -n "$file" ] && [ -f "$file" ] || { echo "pakai: restore.sh <berkas .sql.gz.gpg> [--yes]" >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { echo "jalankan sebagai root" >&2; exit 1; }
start=$(date +%s)
log() { echo "sb9-restore [$(( $(date +%s) - start ))s]: $*"; }

# 1. Keutuhan berkas (rusak saat disalin?) dan kata sandi cadangan benar — SEBELUM menyentuh data.
if [ -f "$file.sha256" ]; then
  (cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256")
else
  echo "PERINGATAN: $file.sha256 tidak ada; keutuhan hanya dicek lewat gpg" >&2
fi
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" --decrypt "$file" | gzip -t
log "berkas utuh dan bisa didekripsi"

if [ "$yes" -ne 1 ]; then
  read -r -p "Database '$DB_NAME' akan DIGANTI isi cadangan $(basename "$file"). Ketik PULIHKAN: " answer
  [ "$answer" = "PULIHKAN" ] || { echo "dibatalkan"; exit 1; }
fi

systemctl stop sb9-api 2>/dev/null || true

# 2. Simpan keadaan sekarang dulu (bila ada isinya), agar salah pilih berkas masih bisa dibatalkan.
tables=$(mysql --batch --skip-column-names -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME'")
if [ "$tables" -gt 0 ]; then
  "$HERE/backup.sh" --label sebelum-pulih
  log "data lama dicadangkan (label sebelum-pulih)"
fi

# 3. Ganti database.
mysql -e "DROP DATABASE IF EXISTS \`$DB_NAME\`; CREATE DATABASE \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" --decrypt "$file" \
  | gunzip | mysql --default-character-set=utf8mb4 "$DB_NAME"
log "data diimpor"

# 4. Skema ke versi rilis ini (cadangan dari versi lama), lalu hak per tabel (SB9-NF-07).
(cd "$BACKEND" && DATABASE_URL="$MIGRATE_DATABASE_URL" "$VENV/bin/alembic" upgrade head)
(cd "$BACKEND" && "$VENV/bin/python" -m app.db.grants --user "$APP_DB_USER" --host localhost --database "$DB_NAME") | mysql
log "migrasi dan hak database selesai"

# 5. Hidupkan API dan tunggu sehat.
systemctl restart sb9-api
for _ in $(seq 1 60); do
  if curl -fsS --max-time 3 http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
    log "SELESAI: API sehat. Lama pemulihan $(( $(date +%s) - start )) detik"
    exit 0
  fi
  sleep 2
done
log "GAGAL: API belum sehat setelah 120 detik — cek: journalctl -u sb9-api -n 100"
exit 1
