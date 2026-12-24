#!/usr/bin/env bash
# Lấy code mới nhất của nhánh đang đứng, build rồi chạy. Dùng cho cả lần đầu lẫn các lần sau.
set -euo pipefail
cd "$(dirname "$0")"

[ -f .env ] || { echo "Chưa có deploy/.env, chép từ .env.example rồi điền."; exit 1; }

git pull --ff-only
# Build trước khi đụng container đang chạy: build hỏng thì bản cũ vẫn phục vụ.
docker compose build
if ! docker compose up -d --remove-orphans --wait --wait-timeout 180; then
  echo "KHÔNG lên được. Log của server:"
  docker compose logs --tail 60 server
  exit 1
fi
# Caddyfile gắn vào container theo file nên git pull xong Caddy vẫn giữ bản cũ.
docker compose up -d --force-recreate --no-deps caddy
docker image prune -f >/dev/null
docker compose ps
echo "Đang chạy bản: $(git log -1 --format='%h %s')"
