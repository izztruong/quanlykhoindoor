#!/usr/bin/env bash
# Lấy code mới nhất của nhánh đang đứng, build rồi chạy. Dùng cho cả lần đầu lẫn các lần sau.
set -euo pipefail
cd "$(dirname "$0")"
PROXY_DIR="${PROXY_DIR:-$HOME/proxy}"
SITE="$PROXY_DIR/conf/sites/quanlykho.caddy"

[ -f .env ] || { echo "Chưa có deploy/.env, chép từ .env.example rồi điền."; exit 1; }
[ -d "$PROXY_DIR/conf/sites" ] || { echo "Chưa cài Caddy dùng chung ở $PROXY_DIR, xem deploy/README.md."; exit 1; }

env_value() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d "\r'\""; }
caddy() { docker compose --project-directory "$PROXY_DIR" exec -T caddy caddy "$@" --config /etc/caddy/Caddyfile; }

[ -n "${SKIP_PULL:-}" ] || git pull --ff-only
# Build trước khi đụng container đang chạy: build hỏng thì bản cũ vẫn phục vụ.
docker compose build
if ! docker compose up -d --remove-orphans --wait --wait-timeout 180; then
  echo "KHÔNG lên được. Log của server:"
  docker compose logs --tail 60 server
  exit 1
fi

# File tên miền hỏng thì trả lại bản cũ: để nguyên là lần Caddy khởi động sau MỌI app cùng sập.
backup=$(mktemp)
[ ! -f "$SITE" ] || cp "$SITE" "$backup"
sed "s/__WEB_DOMAIN__/$(env_value WEB_DOMAIN)/g; s/__API_DOMAIN__/$(env_value API_DOMAIN)/g" site.caddy > "$SITE"
if ! caddy validate >/dev/null || ! caddy reload; then
  if [ -s "$backup" ]; then cat "$backup" > "$SITE"; else rm -f "$SITE"; fi
  echo "Cấu hình Caddy lỗi, đã trả lại bản cũ."
  exit 1
fi
rm -f "$backup"

docker image prune -f >/dev/null
docker compose ps
echo "Đang chạy bản: $(git log -1 --format='%h %s')"
