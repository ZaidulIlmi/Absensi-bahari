#!/usr/bin/env bash
# F-20: pasang SB9 di VPS Ubuntu 22.04 LTS bersih (SB9-NF-16), HTTPS (SB9-NF-08), layanan yang
# hidup sendiri + cek kesehatan (SB9-NF-09), cadangan harian (SB9-NF-10). Aman diulang.
#
# Server baru:
#   sudo ./install.sh --release sb9-<versi>.tar.gz --domain kehadiran.sdbahari9.sch.id --email tu@sekolah
# Pindah server (data + kunci dari server lama, buat dengan `backup.sh --kit DIR`):
#   sudo ./install.sh --release sb9-<versi>.tar.gz --domain ... --email ... --kit DIR --restore DIR/<cadangan>.gpg
# Gladi tanpa domain/DNS (WSL, mesin uji):
#   sudo ./install.sh --release ... --domain kehadiran.sdbahari9.sch.id --self-signed --no-firewall
set -euo pipefail
umask 022

release="" domain="" email="" kit="" restore="" models_from="" self_signed=0 firewall=1
while [ $# -gt 0 ]; do
  case "$1" in
    --release) release="$2"; shift 2 ;;
    --domain) domain="$2"; shift 2 ;;
    --email) email="$2"; shift 2 ;;
    --kit) kit="$2"; shift 2 ;;
    --restore) restore="$2"; shift 2 ;;
    --models-from) models_from="$2"; shift 2 ;;
    --self-signed) self_signed=1; shift ;;
    --no-firewall) firewall=0; shift ;;
    *) echo "argumen tidak dikenal: $1" >&2; exit 2 ;;
  esac
done
[ "$(id -u)" -eq 0 ] || { echo "jalankan sebagai root (sudo)" >&2; exit 1; }
[ -f "$release" ] || { echo "--release <sb9-versi.tar.gz> wajib" >&2; exit 2; }
[[ "$domain" =~ ^[a-z0-9.-]+$ ]] || { echo "--domain wajib (huruf kecil, angka, titik, minus)" >&2; exit 2; }
[ "$self_signed" -eq 1 ] || [ -n "$email" ] || { echo "--email wajib untuk Let's Encrypt (atau --self-signed)" >&2; exit 2; }
[ -z "$kit" ] || [ -f "$kit/sb9.env" ] || { echo "--kit $kit tidak berisi sb9.env" >&2; exit 2; }
. /etc/os-release
[ "${VERSION_ID:-}" = "22.04" ] || echo "PERINGATAN: diuji untuk Ubuntu 22.04, server ini ${PRETTY_NAME:-?}" >&2

start=$(date +%s)
step() { echo; echo "== [$(( $(date +%s) - start ))s] $*"; }
secret() { python3 -c "import secrets; print(secrets.token_urlsafe($1))"; }

# ------------------------------------------------------------------------------------------------
step "1. Paket sistem (Nginx, MariaDB, Python 3.11 dari deadsnakes, certbot, ufw, rclone)"
export DEBIAN_FRONTEND=noninteractive
timedatectl set-timezone Asia/Jakarta 2>/dev/null || ln -sf /usr/share/zoneinfo/Asia/Jakarta /etc/localtime
apt-get update -q
apt-get install -y -q software-properties-common ca-certificates curl gnupg gzip
if ! command -v python3.11 >/dev/null; then
  add-apt-repository -y ppa:deadsnakes/ppa
  apt-get update -q
fi
apt-get install -y -q nginx mariadb-server python3.11 python3.11-venv certbot ufw rclone

step "2. MariaDB (UTC, utf8mb4, hanya localhost)"
cat > /etc/mysql/mariadb.conf.d/60-sb9.cnf <<'CNF'
# F-20: aplikasi memaksa UTC per koneksi (D-20); server disamakan. Hanya dari localhost.
[mysqld]
default-time-zone = '+00:00'
character-set-server = utf8mb4
collation-server = utf8mb4_unicode_ci
bind-address = 127.0.0.1
CNF
systemctl enable --now mariadb
systemctl restart mariadb

step "3. User sistem, folder, dan rilis"
id sb9 >/dev/null 2>&1 || useradd --system --home /opt/sb9 --shell /usr/sbin/nologin sb9
install -d -m 755 /opt/sb9 /opt/sb9/releases
install -d -m 755 -o sb9 -g sb9 /opt/sb9/models
install -d -m 750 -g sb9 /etc/sb9
install -d -m 700 /var/backups/sb9
tmp="$(mktemp -d)"
tar -xzf "$release" -C "$tmp"
pkg="$(find "$tmp" -mindepth 1 -maxdepth 1 -type d -name 'sb9-*' | head -1)"
version="$(cat "$pkg/VERSION")"
rm -rf "/opt/sb9/releases/$version"
mv "$pkg" "/opt/sb9/releases/$version"
rm -rf "$tmp"
ln -sfn "/opt/sb9/releases/$version" /opt/sb9/current
ln -sfn /opt/sb9/current/frontend /opt/sb9/frontend
DEPLOY=/opt/sb9/current/backend/deploy
chmod 755 "$DEPLOY"/*.sh
echo "rilis $version"

step "4. Rahasia (/etc/sb9). Yang sudah ada TIDAK ditimpa; --kit memakai kunci server lama"
ENV=/etc/sb9/sb9.env ADMIN=/etc/sb9/admin.env PASS=/etc/sb9/backup.pass
envset() { python3 "$DEPLOY/envfile.py" set "$@"; }
envensure() { python3 "$DEPLOY/envfile.py" ensure "$@"; }
if [ -n "$kit" ] && [ ! -f "$ENV" ]; then
  cp "$kit/sb9.env" "$ENV"       # JWT_SECRET, FACE_EMBEDDING_KEY, pengaturan lain dari server lama
  cp "$kit/backup.pass" "$PASS"  # agar cadangan lama bisa dibuka
fi
touch "$ENV" "$ADMIN"
chown root:sb9 "$ENV"
chmod 640 /etc/sb9/sb9.env
chmod 600 /etc/sb9/admin.env
[ -s "$PASS" ] || secret 32 > "$PASS"
chmod 600 "$PASS"
# Password user database: pakai yang sudah tercatat (pasang ulang / kit), selain itu buat baru.
app_pw="$(python3 "$DEPLOY/envfile.py" dbpass "$ENV" DATABASE_URL 2>/dev/null || true)"
[ -n "$app_pw" ] || app_pw="$(secret 24)"
mig_pw="$(python3 "$DEPLOY/envfile.py" dbpass "$ADMIN" MIGRATE_DATABASE_URL 2>/dev/null || secret 24)"
envset "$ENV" APP_ENV production
envensure "$ENV" APP_TIMEZONE Asia/Jakarta
envset "$ENV" DATABASE_URL "mysql+pymysql://sb9_app:${app_pw}@localhost:3306/sb9"
envensure "$ENV" JWT_SECRET "$(secret 48)"
envensure "$ENV" FACE_EMBEDDING_KEY "$(python3 -c 'import base64,secrets; print(base64.b64encode(secrets.token_bytes(32)).decode())')"
envset "$ENV" ALLOWED_HOSTS "$domain"
envset "$ENV" CORS_ORIGINS "https://$domain"
envset "$ENV" SB9_ML_MODELS_DIR /opt/sb9/models
# Logo kartu QR (F-13): logo resmi persegi transparan dari paket rilis; logo lain dari admin tidak ditimpa.
envensure "$ENV" SCHOOL_LOGO_PATH /opt/sb9/current/frontend/dist/icon-512.png
grep -q '^# sb9-install' "$ENV" || sed -i "1i # sb9-install: dibuat install.sh F-20. Simpan salinan offline (kit pemulihan)." "$ENV"
envset "$ADMIN" DB_NAME sb9
envset "$ADMIN" APP_DB_USER sb9_app
envset "$ADMIN" MIGRATE_DATABASE_URL "mysql+pymysql://sb9_migrate:${mig_pw}@localhost:3306/sb9"
envensure "$ADMIN" BACKUP_DIR /var/backups/sb9
envensure "$ADMIN" BACKUP_KEEP_DAYS 14
envensure "$ADMIN" BACKUP_PASSPHRASE_FILE "$PASS"
envensure "$ADMIN" BACKUP_RCLONE_REMOTE ""

step "5. Database dan user (aplikasi: hak per tabel; migrasi: penuh)"
mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`sb9\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'sb9_app'@'localhost' IDENTIFIED BY '${app_pw}';
ALTER USER 'sb9_app'@'localhost' IDENTIFIED BY '${app_pw}';
CREATE USER IF NOT EXISTS 'sb9_migrate'@'localhost' IDENTIFIED BY '${mig_pw}';
ALTER USER 'sb9_migrate'@'localhost' IDENTIFIED BY '${mig_pw}';
GRANT ALL PRIVILEGES ON \`sb9\`.* TO 'sb9_migrate'@'localhost';
SQL

step "6. Python 3.11 venv, paket ML + backend, model ONNX (SHA-256 dicek)"
[ -x /opt/sb9/venv/bin/python ] || python3.11 -m venv /opt/sb9/venv
/opt/sb9/venv/bin/pip install -q --upgrade pip
/opt/sb9/venv/bin/pip install -q /opt/sb9/current/ml /opt/sb9/current/backend
if [ -n "$models_from" ]; then src="$models_from"; elif [ -n "$kit" ] && [ -d "$kit/models" ]; then src="$kit/models"; else src=""; fi
if [ -n "$src" ]; then
  SB9_ML_MODELS_DIR=/opt/sb9/models /opt/sb9/venv/bin/python -m sb9_ml.download --from "$src"
else
  SB9_ML_MODELS_DIR=/opt/sb9/models /opt/sb9/venv/bin/python -m sb9_ml.download
fi
chown -R sb9:sb9 /opt/sb9/models

step "7. Layanan systemd (API, cadangan harian, cek kesehatan)"
cp "$DEPLOY"/systemd/sb9-api.service "$DEPLOY"/systemd/sb9-backup.service "$DEPLOY"/systemd/sb9-backup.timer \
   "$DEPLOY"/systemd/sb9-health.service "$DEPLOY"/systemd/sb9-health.timer /etc/systemd/system/
systemctl daemon-reload

step "8. Data: pulihkan dari cadangan, atau skema baru + akun Admin TU pertama"
if [ -n "$restore" ]; then
  "$DEPLOY/restore.sh" "$restore" --yes
else
  (cd /opt/sb9/current/backend && DATABASE_URL="mysql+pymysql://sb9_migrate:${mig_pw}@localhost:3306/sb9" \
    /opt/sb9/venv/bin/alembic upgrade head)
  (cd /opt/sb9/current/backend && /opt/sb9/venv/bin/python -m app.db.grants --user sb9_app --host localhost --database sb9) | mysql
  users=$(mysql --batch --skip-column-names sb9 -e "SELECT COUNT(*) FROM users")
  if [ "$users" -eq 0 ]; then
    admin_pw="$(secret 12)"
    (cd /opt/sb9/current/backend && set -a && . "$ENV" && set +a && \
      SEED_ADMIN_PASSWORD="$admin_pw" /opt/sb9/venv/bin/python -m app.db.seed)
    echo "Akun Admin TU pertama: admin / ${admin_pw}  (tampil SEKALI; ganti lewat Akun Saya setelah masuk)"
  fi
fi
systemctl enable --now sb9-api.service sb9-backup.timer sb9-health.timer
systemctl restart sb9-api

step "9. Nginx + HTTPS"
install -d -m 755 /var/www/certbot
conf=/etc/nginx/sites-available/sb9.conf
if [ "$self_signed" -eq 1 ]; then
  certdir=/etc/sb9/tls
  install -d -m 700 "$certdir"
  [ -f "$certdir/fullchain.pem" ] || openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=$domain" \
    -addext "subjectAltName=DNS:$domain" -keyout "$certdir/privkey.pem" -out "$certdir/fullchain.pem" 2>/dev/null
else
  certdir="/etc/letsencrypt/live/$domain"
  if [ ! -f "$certdir/fullchain.pem" ]; then
    # Sementara hanya HTTP untuk tantangan ACME, lalu minta sertifikat.
    cat > "$conf" <<NGX
server { listen 80; listen [::]:80; server_name $domain;
  location /.well-known/acme-challenge/ { root /var/www/certbot; }
  location / { return 503; } }
NGX
    ln -sfn "$conf" /etc/nginx/sites-enabled/sb9.conf
    rm -f /etc/nginx/sites-enabled/default
    nginx -t && systemctl reload nginx
    certbot certonly --webroot -w /var/www/certbot -d "$domain" --email "$email" --agree-tos -n \
      --deploy-hook "systemctl reload nginx"
  fi
fi
sed -e "s#/etc/letsencrypt/live/kehadiran.sdbahari9.sch.id#$certdir#g" \
    -e "s#kehadiran.sdbahari9.sch.id#$domain#g" "$DEPLOY/nginx/sb9.conf.example" > "$conf"
ln -sfn "$conf" /etc/nginx/sites-enabled/sb9.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl reload nginx || systemctl restart nginx

step "10. Firewall (hanya SSH, 80, 443)"
if [ "$firewall" -eq 1 ]; then
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable
else
  echo "dilewati (--no-firewall)"
fi

step "11. Pemeriksaan"
insecure=""
[ "$self_signed" -eq 1 ] && insecure="--insecure"
"$DEPLOY/verify.sh" "$domain" $insecure || true
echo
echo "Selesai dalam $(( $(date +%s) - start )) detik. Rilis $version di https://$domain"
echo "WAJIB: simpan salinan offline /etc/sb9/sb9.env dan /etc/sb9/backup.pass (kit pemulihan);"
echo "isi BACKUP_RCLONE_REMOTE di /etc/sb9/admin.env agar cadangan juga tersimpan di luar server."
