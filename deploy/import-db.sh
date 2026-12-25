#!/usr/bin/env bash
# Chép một database PostgreSQL khác (vd Neon) vào PostgreSQL trên VPS. Chỉ ĐỌC ở phía nguồn.
#   SOURCE_URL='postgresql://...' bash import-db.sh <tên database mới>
set -euo pipefail
cd "$(dirname "$0")"
target="${1:?thiếu tên database mới}"
[[ "$target" =~ ^[a-z][a-z0-9_]*$ ]] || { echo "Tên database chỉ gồm a-z, 0-9, _"; exit 1; }
: "${SOURCE_URL:?thiếu SOURCE_URL}"
# Qua pooler của Neon thì pg_dump không giữ được phiên, phải đi đường trực tiếp.
export SOURCE_URL="${SOURCE_URL/-pooler./.}"

umask 077
mkdir -p "$HOME/backups"
dump="$HOME/backups/import_${target}_$(date +%Y%m%d_%H%M%S).dump"
db() { docker compose exec -T db "$@"; }

docker compose up -d --wait db
# createdb báo lỗi nếu database đã có: không bao giờ ghi đè.
db createdb -U kho "$target"
docker compose exec -T -e SOURCE_URL db sh -c 'pg_dump -Fc --no-owner --no-privileges "$SOURCE_URL"' > "$dump"
db pg_restore -U kho -d "$target" --no-owner --no-privileges --exit-on-error --single-transaction < "$dump"
db vacuumdb -q -U kho --analyze "$target"

count_sql="select table_name || '=' || (xpath('/row/c/text()', query_to_xml(format('select count(*) c from %I.%I', table_schema, table_name), false, true, '')))[1] from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1"
source_counts=$(docker compose exec -T -e SOURCE_URL -e Q="$count_sql" db sh -c 'psql -XAt "$SOURCE_URL" -c "$Q"')
target_counts=$(db psql -XAt -U kho -d "$target" -c "$count_sql")
if ! diff <(echo "$source_counts") <(echo "$target_counts"); then
  echo "SỐ DÒNG LỆCH (nguồn < > đích). Có thể nguồn vẫn đang được ghi; đừng dùng bản này."
  exit 1
fi
echo "Khớp $(echo "$target_counts" | wc -l) bảng, $(echo "$target_counts" | awk -F= '{ n += $2 } END { print n }') dòng. File: $dump"
