#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
service="${CODEX_OMNI_API_SERVICE:-codex-omni-source}"
health_url="${CODEX_OMNI_HEALTH_URL:-http://127.0.0.1:8793/api/health}"
cd "$root"

if ! systemctl cat "$service" >/dev/null 2>&1; then
  echo "Install deploy/codex-omni-source.service and set its WorkingDirectory to $root/apps/server before publishing." >&2
  exit 1
fi

service_root="$(systemctl show "$service" --property=WorkingDirectory --value)"
if [[ "$service_root" != "$root/apps/server" ]]; then
  echo "$service uses $service_root instead of $root/apps/server. Update the source service before publishing." >&2
  exit 1
fi

pnpm --filter '@codex-omni/server...' build
systemctl restart "$service"

healthy=0
for attempt in $(seq 1 40); do
  if curl -fsS --max-time 1 "$health_url" >/dev/null; then
    healthy=1
    break
  fi
  sleep 0.25
done
if [[ "$healthy" -ne 1 ]]; then
  echo "$service did not become healthy at $health_url" >&2
  systemctl status --no-pager --lines=40 "$service" >&2 || true
  exit 1
fi

echo "$service healthy at $health_url"
echo "Caddy and systemd examples are not installed by this script."
