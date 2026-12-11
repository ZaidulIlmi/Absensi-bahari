#!/usr/bin/env bash
# F-20: cek server setelah pasang, pulih, atau pindah (SB9-NF-08, SB9-NF-09, SB9-NF-10, SB9-NF-16,
# SB9-NF-07). Keluar 1 bila ada yang GAGAL.
#
#   verify.sh kehadiran.sdbahari9.sch.id [--insecure]   # --insecure: sertifikat self-signed (gladi)
set -euo pipefail

domain="${1:?pakai: verify.sh <domain> [--insecure]}"
insecure=""
[ "${2:-}" = "--insecure" ] && insecure="-k"
ADMIN_ENV="${SB9_ADMIN_ENV:-/etc/sb9/admin.env}"
# shellcheck disable=SC1090
source "$ADMIN_ENV"
: "${DB_NAME:=sb9}" "${BACKUP_DIR:=/var/backups/sb9}"
HERE="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$(cd "$HERE/.." && pwd)"
VENV="${SB9_VENV:-/opt/sb9/venv}"
failed=0
ok() { echo "OK     $*"; }
bad() { echo "GAGAL  $*"; failed=1; }
check() { local label="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$label"; else bad "$label"; fi; }

# Layanan (SB9-NF-09)
for unit in mariadb nginx sb9-api; do check "layanan $unit aktif" systemctl is-active --quiet "$unit"; done
for timer in sb9-backup.timer sb9-health.timer; do check "$timer aktif" systemctl is-active --quiet "$timer"; done
check "API lokal /api/health" curl -fsS --max-time 5 http://127.0.0.1:8000/api/health

# Skema database = versi rilis (SB9-NF-16)
current=$(cd "$BACKEND" && DATABASE_URL="$MIGRATE_DATABASE_URL" "$VENV/bin/alembic" current 2>/dev/null || true)
if echo "$current" | grep -q "(head)"; then ok "alembic current: $current"; else bad "alembic belum head: '$current'"; fi

# Model ONNX utuh (SHA-256), dibaca dari SB9_ML_MODELS_DIR di sb9.env
models_dir="$(python3 "$HERE/envfile.py" get /etc/sb9/sb9.env SB9_ML_MODELS_DIR || echo /opt/sb9/models)"
check "model ONNX lengkap dan hash cocok" env SB9_ML_MODELS_DIR="$models_dir" "$VENV/bin/python" -m sb9_ml.download --verify

# HTTPS dan header (SB9-NF-08). --resolve: bisa dicek sebelum DNS dipindah ke server ini.
resolve="--resolve $domain:443:127.0.0.1 --resolve $domain:80:127.0.0.1"
# shellcheck disable=SC2086
headers_root=$(curl -sS $insecure $resolve -I "https://$domain/" || true)
# shellcheck disable=SC2086
headers_api=$(curl -sS $insecure $resolve -I "https://$domain/api/health" || true)
# shellcheck disable=SC2086
http_code=$(curl -sS $resolve -o /dev/null -w '%{http_code}' "http://$domain/" || true)
echo "$headers_root" | grep -qi '^content-security-policy:' && ok "https://$domain/ berisi content-security-policy" || bad "CSP frontend tidak ada"
echo "$headers_api" | grep -qi '^strict-transport-security:' && ok "https://$domain/api/health berisi strict-transport-security" || bad "HSTS API tidak ada"
[ "$http_code" = "301" ] && ok "http:// dialihkan 301 ke https://" || bad "http:// tidak 301 (dapat $http_code)"
# shellcheck disable=SC2086
if curl -sS $insecure $resolve --tlsv1.2 --tls-max 1.2 -o /dev/null "https://$domain/" 2>/dev/null; then
  bad "TLS 1.2 masih diterima (harus hanya TLS 1.3)"
else
  ok "hanya TLS 1.3"
fi

# Log audit tidak bisa diubah/dihapus oleh user aplikasi (SB9-NF-07)
audit=$(cd "$BACKEND" && set -a && . /etc/sb9/sb9.env && set +a && "$VENV/bin/python" - <<'PY'
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError
import os
engine = create_engine(os.environ["DATABASE_URL"])
results = []
for sql in ("UPDATE audit_logs SET action = action WHERE 1 = 0", "DELETE FROM audit_logs WHERE 1 = 0"):
    try:
        with engine.begin() as conn:
            conn.execute(text(sql))
        results.append("diizinkan")
    except DBAPIError as error:
        results.append("ditolak" if error.orig.args[0] == 1142 else f"galat {error.orig.args[0]}")
print(" ".join(results))
PY
) || audit="galat"
[ "$audit" = "ditolak ditolak" ] && ok "audit_logs: UPDATE dan DELETE ditolak untuk user aplikasi" || bad "audit_logs UPDATE/DELETE: $audit"

# Cadangan terakhir ≤ 26 jam (SB9-NF-10)
if [ -f "$BACKUP_DIR/LAST_OK" ]; then
  age=$(( $(date +%s) - $(date -d "$(cat "$BACKUP_DIR/LAST_OK")" +%s) ))
  [ "$age" -le 93600 ] && ok "cadangan terakhir $(( age / 3600 )) jam lalu" || bad "cadangan terakhir $(( age / 3600 )) jam lalu (> 26 jam)"
else
  echo "INFO   belum ada cadangan (server baru); jalankan: systemctl start sb9-backup"
fi

# Jumlah data (bandingkan dengan berkas .counts cadangan sumber saat pindah server)
mysql --batch --skip-column-names "$DB_NAME" -e "
  SELECT 'users', COUNT(*) FROM users UNION ALL SELECT 'students', COUNT(*) FROM students
  UNION ALL SELECT 'teacher_attendances', COUNT(*) FROM teacher_attendances
  UNION ALL SELECT 'student_attendances', COUNT(*) FROM student_attendances
  UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs" | sed 's/^/DATA   /'

exit "$failed"
