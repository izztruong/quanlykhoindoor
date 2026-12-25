#!/usr/bin/env bash
# Khai key R2 cho backup (làm một lần, hoặc khi đổi key) rồi chạy thử ngay một lần.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
old() { [ ! -f .env.backup ] || grep -E "^$1=" .env.backup | cut -d= -f2-; }
ask() { # tên biến, câu hỏi, giá trị mặc định
  local v
  read -rp "$2${3:+ [$3]}: " v
  v="${v:-$3}"
  printf -v "$1" '%s' "${v//[[:space:]]/}"
}
endpoint='' bucket='' key='' secret=''
ask endpoint "Endpoint (https://....r2.cloudflarestorage.com)" "$(old BACKUP_R2_ENDPOINT)"
ask bucket "Tên bucket" "$(old BACKUP_R2_BUCKET)"
ask key "Access Key ID" ""
read -rsp "Secret Access Key (dán vào sẽ không hiện gì): " secret
echo
secret="${secret//[[:space:]]/}"
[[ "$endpoint" == https://* && -n "$bucket" && -n "$key" && -n "$secret" ]] || { echo "Thiếu thông tin, chưa lưu gì."; exit 1; }
printf 'BACKUP_R2_ENDPOINT=%s\nBACKUP_R2_BUCKET=%s\nBACKUP_R2_ACCESS_KEY_ID=%s\nBACKUP_R2_SECRET_ACCESS_KEY=%s\nBACKUP_PING_URL=%s\n' \
  "$endpoint" "$bucket" "$key" "$secret" "$(old BACKUP_PING_URL)" > .env.backup
echo "Đã lưu. Chạy backup thử:"
bash backup/backup.sh
