#!/usr/bin/env bash
# Sao lưu database của app kho rồi đẩy lên Cloudflare R2. systemd gọi mỗi đêm (kho-backup.timer).
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
env_value() { grep -E "^$1=" "${2:-.env}" | tail -1 | cut -d= -f2- | tr -d "\r'\"" || true; }

# Lấy đúng database app đang dùng, nên đổi staging sang production không phải sửa gì ở đây.
url=$(env_value DATABASE_URL)
name="${url##*/}"
name="${name%%\?*}"
[[ "$url" == *@kho-db:* && -n "$name" ]] || { echo "DATABASE_URL không trỏ vào PostgreSQL trên VPS."; exit 1; }

local_dir="$HOME/backups/$name"
file="${name}_$(date +%Y-%m-%d_%H%M).dump"
mkdir -p "$local_dir"

docker compose exec -T db pg_dump -U kho -Fc "$name" > "$local_dir/$file.part"
# Đọc lại trọn file: dump bị cắt giữa chừng thì lỗi ở đây chứ không phải vào ngày cần khôi phục.
docker compose exec -T db pg_restore -f /dev/null < "$local_dir/$file.part"
mv "$local_dir/$file.part" "$local_dir/$file"
echo "Đã sao lưu $file ($(du -h "$local_dir/$file" | cut -f1))"

# Chỉ xoá bản cũ SAU khi bản mới đã xong, nên backup hỏng nhiều ngày cũng không mất bản tốt cuối cùng.
find "$local_dir" -name '*.dump' -mtime +7 -delete
find "$local_dir" -name '*.part' -mtime +1 -delete

# Key backup nằm ở file riêng, không ở .env: .env được nạp vào container của app.
conf=.env.backup
[ -f "$conf" ] || { echo "CHƯA nối R2 (chạy backup/connect-r2.sh), bản này chỉ nằm trên VPS."; exit 1; }
export RCLONE_CONFIG=/dev/null
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare RCLONE_CONFIG_R2_REGION=auto
# Token chỉ có quyền trên một bucket nên không được phép hỏi/tạo bucket.
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
RCLONE_CONFIG_R2_ENDPOINT=$(env_value BACKUP_R2_ENDPOINT "$conf")
RCLONE_CONFIG_R2_ACCESS_KEY_ID=$(env_value BACKUP_R2_ACCESS_KEY_ID "$conf")
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=$(env_value BACKUP_R2_SECRET_ACCESS_KEY "$conf")
export RCLONE_CONFIG_R2_ENDPOINT RCLONE_CONFIG_R2_ACCESS_KEY_ID RCLONE_CONFIG_R2_SECRET_ACCESS_KEY
bucket=$(env_value BACKUP_R2_BUCKET "$conf")
[ -n "$bucket" ] || { echo "Thiếu BACKUP_R2_BUCKET trong $conf."; exit 1; }
remote="r2:$bucket/$name"

rclone copy "$local_dir/$file" "$remote/hang-ngay"
[ "$(date +%d)" != 01 ] || rclone copy "$local_dir/$file" "$remote/hang-thang"
grep -qxF "$file" <<< "$(rclone lsf "$remote/hang-ngay")"
rclone delete "$remote/hang-ngay" --min-age 30d
if [ "$(date +%d)" = 01 ]; then rclone delete "$remote/hang-thang" --min-age 366d; fi
echo "Đã lên R2: $bucket/$name/hang-ngay/$file"

# Tuỳ chọn: dịch vụ như healthchecks.io gửi email khi quá giờ mà không thấy lần gọi này.
ping=$(env_value BACKUP_PING_URL "$conf")
[ -z "$ping" ] || curl -fsS -m 10 --retry 3 -o /dev/null "$ping"
