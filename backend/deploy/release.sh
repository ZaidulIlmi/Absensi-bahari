#!/usr/bin/env bash
# F-20 (SB9-NF-16): buat paket rilis untuk server (dijalankan di komputer pengembang / CI).
#
#   backend/deploy/release.sh            # → dist-release/sb9-<versi>.tar.gz
#
# Isi: backend/ dan ml/ dari commit (git archive: tanpa .env, perf/out, model, node_modules),
# frontend/dist hasil `npm run build`, dan VERSION. Model ONNX diunduh/disalin di server.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"
dirty=""
if [ -n "$(git status --porcelain)" ]; then
  if [ "${1:-}" != "--allow-dirty" ]; then
    echo "Ada perubahan yang belum di-commit. Commit dulu (atau --allow-dirty untuk gladi)." >&2
    exit 1
  fi
  dirty="-dirty"
fi
version="$(date +%Y%m%d)-$(git rev-parse --short HEAD)$dirty"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
pkg="$work/sb9-$version"
mkdir -p "$pkg/frontend"

if [ -z "$dirty" ]; then
  git archive --format=tar HEAD backend ml | tar -x -C "$pkg"
else
  # Gladi: isi folder kerja (berkas terlacak + baru yang tidak di-ignore), aturan .gitignore tetap berlaku.
  git ls-files -z --cached --others --exclude-standard backend ml | tar --null -T - -cf - | tar -x -C "$pkg"
fi
(cd frontend && npm ci --no-audit --no-fund && npm run build)
cp -r frontend/dist "$pkg/frontend/dist"
echo "$version" > "$pkg/VERSION"
# Skrip deploy wajib LF dan bisa dijalankan (git archive mempertahankan mode 755).
chmod 755 "$pkg"/backend/deploy/*.sh

mkdir -p dist-release
tar -czf "dist-release/sb9-$version.tar.gz" -C "$work" "sb9-$version"
(cd dist-release && sha256sum "sb9-$version.tar.gz" > "sb9-$version.tar.gz.sha256")
echo "OK dist-release/sb9-$version.tar.gz"
