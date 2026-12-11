#!/usr/bin/env bash
# F-20 (SB9-NF-10): cadangan database harian terenkripsi. RPO ≤ 24 jam (sb9-backup.timer 01.30).
#
#   backup.sh                 # satu cadangan ke $BACKUP_DIR, rotasi, salin ke luar server (rclone)
#   backup.sh --label NAMA    # mis. "sebelum-pulih" (dipakai restore.sh)
#   backup.sh --kit DIR       # kit pindah server: cadangan terbaru + sb9.env + backup.pass + model
#
# Dump dialirkan langsung mysqldump | gzip | gpg (AES-256); tidak pernah ada .sql polos di disk.
# Kunci embedding wajah (FACE_EMBEDDING_KEY) TIDAK ikut di cadangan database — simpan kit terpisah.
set -euo pipefail
umask 077

ADMIN_ENV="${SB9_ADMIN_ENV:-/etc/sb9/admin.env}"
# shellcheck disable=SC1090
source "$ADMIN_ENV"
: "${DB_NAME:=sb9}" "${BACKUP_DIR:=/var/backups/sb9}" "${BACKUP_KEEP_DAYS:=14}"
: "${BACKUP_PASSPHRASE_FILE:=/etc/sb9/backup.pass}" "${BACKUP_RCLONE_REMOTE:=}"

log() { echo "sb9-backup: $*"; }

label="" kit=""
while [ $# -gt 0 ]; do
  case "$1" in
    --label) label="-$2"; shift 2 ;;
    --kit) kit="$2"; shift 2 ;;
    *) echo "argumen tidak dikenal: $1" >&2; exit 2 ;;
  esac
done

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
name="sb9-${DB_NAME}-${stamp}${label}.sql.gz.gpg"
out="$BACKUP_DIR/$name"
start=$(date +%s)

mysqldump --single-transaction --quick --routines --triggers --hex-blob --default-character-set=utf8mb4 "$DB_NAME" \
  | gzip -6 \
  | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" \
      --symmetric --cipher-algo AES256 --output "$out.part"
mv "$out.part" "$out"
(cd "$BACKUP_DIR" && sha256sum "$name" > "$name.sha256")

# Ringkasan tanpa data pribadi (jumlah baris) untuk dibandingkan setelah pemulihan/pindah server.
mysql --batch --skip-column-names "$DB_NAME" -e "
  SELECT 'users', COUNT(*) FROM users UNION ALL SELECT 'students', COUNT(*) FROM students
  UNION ALL SELECT 'teacher_attendances', COUNT(*) FROM teacher_attendances
  UNION ALL SELECT 'student_attendances', COUNT(*) FROM student_attendances
  UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs" > "$out.counts" 2>/dev/null || true

size=$(du -h "$out" | cut -f1)
log "OK $out ($size, $(( $(date +%s) - start )) detik)"
date --iso-8601=seconds > "$BACKUP_DIR/LAST_OK"

# Rotasi: hapus cadangan lebih tua dari BACKUP_KEEP_DAYS hari (cadangan "-sebelum-pulih" ikut dirotasi).
find "$BACKUP_DIR" -maxdepth 1 -name 'sb9-*.sql.gz.gpg*' -mtime +"$BACKUP_KEEP_DAYS" -print -delete \
  | sed 's/^/sb9-backup: dihapus (rotasi) /'

# Salinan di luar server (wajib untuk RPO bila server hilang total). rclone dikonfigurasi admin.
if [ -n "$BACKUP_RCLONE_REMOTE" ]; then
  rclone copy "$out" "$BACKUP_RCLONE_REMOTE" && rclone copy "$out.sha256" "$BACKUP_RCLONE_REMOTE"
  rclone delete --min-age "${BACKUP_KEEP_DAYS}d" --include 'sb9-*.sql.gz.gpg*' "$BACKUP_RCLONE_REMOTE" || true
  log "disalin ke $BACKUP_RCLONE_REMOTE"
else
  log "PERINGATAN: BACKUP_RCLONE_REMOTE kosong — cadangan hanya ada di server ini (lihat deployment.md)"
fi

if [ -n "$kit" ]; then
  mkdir -p "$kit/models"
  chmod 700 "$kit"
  cp "$out" "$out.sha256" "$kit/"
  cp /etc/sb9/sb9.env "$BACKUP_PASSPHRASE_FILE" "$kit/"
  models_dir="$(python3 "$(dirname "$0")/envfile.py" get /etc/sb9/sb9.env SB9_ML_MODELS_DIR || echo /opt/sb9/models)"
  cp "$models_dir"/*.onnx "$kit/models/"
  log "kit pindah server di $kit (berisi RAHASIA: kunci wajah, JWT, kata sandi cadangan — simpan offline)"
fi
