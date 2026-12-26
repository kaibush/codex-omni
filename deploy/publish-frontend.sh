#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="${CODEX_OMNI_FRONTEND_ROOT:-/var/www/codex-omni}"

cd "$root"
# Always build the site for /. Subpath mounts such as /ca or /us belong to
# deploy/path-prefix-proxy.mjs, not to this build.
pnpm --filter @codex-omni/web build

install -d -m 755 "$dest" "$dest/assets"
# Preserve previously published hashed JS/CSS chunks for 7 days so already-open
# browser tabs lazily importing route/theme chunks never hit 404 mid-session.
rsync -a "$root/apps/web/dist/assets/" "$dest/assets/"
rsync -a --delete --exclude '/assets' "$root/apps/web/dist/" "$dest/"
find "$dest/assets" -type f -mtime +7 -delete
chmod -R a+rX "$dest"
if id caddy >/dev/null 2>&1; then
  chown -R caddy:caddy "$dest"
fi

echo "Published $root/apps/web/dist -> $dest"
